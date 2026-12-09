import { AdapterMode, BusFrame, EcuId, ProtocolType } from '../types/obd';
import { RAV4_ECUS } from '../data/rav4Database';

export type FrameListener = (frame: BusFrame) => void;

export interface TransportConfig {
  mode: AdapterMode;
  protocol: ProtocolType;
  baudRate?: number;
  wsUrl?: string;
  targetComPort?: string;
}

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

function nowTimestamp(): string {
  const d = new Date();
  return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

function makeFrameId(): string {
  return Math.random().toString(36).slice(2, 10);
}

// Type augmentation for Web Serial / Web Bluetooth in browsers
interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<BluetoothRemoteGATTServerLike>;
    disconnect(): void;
  };
}

interface BluetoothRemoteGATTServerLike {
  getPrimaryServices(): Promise<BluetoothRemoteGATTServiceLike[]>;
}

interface BluetoothRemoteGATTServiceLike {
  uuid: string;
  getCharacteristics(): Promise<BluetoothRemoteGATTCharacteristicLike[]>;
}

interface BluetoothRemoteGATTCharacteristicLike {
  uuid: string;
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
    notify: boolean;
  };
  writeValue(value: BufferSource): Promise<void>;
  startNotifications(): Promise<BluetoothRemoteGATTCharacteristicLike>;
  addEventListener(type: string, listener: (ev: Event) => void): void;
}

export class Rav4ObdTransport {
  private mode: AdapterMode = 'simulator';
  private protocol: ProtocolType = 'ISO9141-2';
  private connected = false;
  private listeners: Set<FrameListener> = new Set();

  // Web Serial state
  private serialPort: SerialPortLike | null = null;
  private serialReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private serialWriter: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private rxBuffer = '';

  // Web Bluetooth state
  private bleDevice: BluetoothDeviceLike | null = null;
  private bleWriteChar: BluetoothRemoteGATTCharacteristicLike | null = null;
  private bleNotifyResolve: ((line: string) => void) | null = null;

  // WebSocket J2534 / Win7 Bridge state
  private ws: WebSocket | null = null;
  private wsPending: Map<string, { resolve: (data: unknown) => void; reject: (err: Error) => void }> =
    new Map();

  // Simulator memory store for KWP2000 parameters & state
  private simMemory: Map<string, string> = new Map();
  private simTick = 0;
  private activeTestOverrides: Map<string, string> = new Map();

  public deviceName = 'Not Connected';
  public adapterFirmware = '—';

  public subscribeFrames(fn: FrameListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emitFrame(
    direction: BusFrame['direction'],
    ecuAddress: string,
    payloadHex: string,
    decoded: string
  ) {
    const frame: BusFrame = {
      id: makeFrameId(),
      timestamp: nowTimestamp(),
      direction,
      transport: this.mode,
      ecuAddress,
      payloadHex,
      decoded,
    };
    this.listeners.forEach((fn) => fn(frame));
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public getMode(): AdapterMode {
    return this.mode;
  }

  public getProtocol(): ProtocolType {
    return this.protocol;
  }

  public setSimParam(localIdHex: string, valueHex: string) {
    this.simMemory.set(localIdHex.toUpperCase(), valueHex.toUpperCase());
  }

  public setActiveTestOverride(localIdHex: string, stateHex: string) {
    this.activeTestOverrides.set(localIdHex.toUpperCase(), stateHex.toUpperCase());
  }

  public async connect(config: TransportConfig): Promise<void> {
    if (this.connected) {
      await this.disconnect();
    }

    this.mode = config.mode;
    this.protocol = config.protocol;

    if (config.mode === 'simulator') {
      await delay(280);
      this.connected = true;
      this.deviceName = 'ACA20 Bench ECU Emulator (2AZ-FE + U140F)';
      this.adapterFirmware = 'SIM-KWP2000 v1.4';
      this.emitFrame(
        'INFO',
        'BUS',
        '55 08 08',
        '5-Baud Init OK (0x33) · Sync 0x55 · Keywords 08 08 (ISO 9141-2 10.4 kbps)'
      );
      return;
    }

    if (config.mode === 'webserial-elm327') {
      const nav = navigator as unknown as {
        serial?: { requestPort: () => Promise<SerialPortLike> };
      };
      if (!nav.serial) {
        throw new Error(
          'Web Serial API is not available in this browser. On Windows 7, use the Win7 J2534/COM Bridge option instead.'
        );
      }

      const port = await nav.serial.requestPort();
      const baud = config.baudRate || 38400;
      await port.open({ baudRate: baud });
      this.serialPort = port;
      this.serialWriter = port.writable ? port.writable.getWriter() : null;
      this.serialReader = port.readable ? port.readable.getReader() : null;
      this.rxBuffer = '';
      this.connected = true;

      const info = port.getInfo ? port.getInfo() : {};
      this.deviceName = info.usbVendorId
        ? `USB/BT Serial ELM327 (VID:${info.usbVendorId.toString(16).toUpperCase()})`
        : `Serial ELM327 @ ${baud} bps`;

      await this.initElm327(config.protocol);
      return;
    }

    if (config.mode === 'webbluetooth-elm327') {
      const nav = navigator as unknown as {
        bluetooth?: {
          requestDevice: (opts: {
            acceptAllDevices?: boolean;
            optionalServices?: string[];
          }) => Promise<BluetoothDeviceLike>;
        };
      };
      if (!nav.bluetooth) {
        throw new Error(
          'Web Bluetooth API is not supported in this browser. Pair the adapter as a Windows Bluetooth COM port and use Serial or the Win7 Bridge.'
        );
      }

      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [
          '0000fff0-0000-1000-8000-00805f9b34fb',
          '0000ffe0-0000-1000-8000-00805f9b34fb',
          '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
          'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
        ],
      });

      if (!device.gatt) {
        throw new Error('Selected Bluetooth device does not expose GATT services.');
      }

      const server = await device.gatt.connect();
      const services = await server.getPrimaryServices();

      let writeChar: BluetoothRemoteGATTCharacteristicLike | null = null;
      let notifyChar: BluetoothRemoteGATTCharacteristicLike | null = null;

      for (const svc of services) {
        const chars = await svc.getCharacteristics();
        for (const c of chars) {
          if (!writeChar && (c.properties.write || c.properties.writeWithoutResponse)) {
            writeChar = c;
          }
          if (!notifyChar && c.properties.notify) {
            notifyChar = c;
          }
        }
      }

      if (!writeChar || !notifyChar) {
        device.gatt.disconnect();
        throw new Error(
          'Could not locate OBD-II BLE TX/RX GATT characteristics on the selected Bluetooth device.'
        );
      }

      this.bleDevice = device;
      this.bleWriteChar = writeChar;
      this.rxBuffer = '';

      await notifyChar.startNotifications();
      notifyChar.addEventListener('characteristicvaluechanged', (event: Event) => {
        const target = event.target as unknown as { value?: DataView };
        if (!target.value) return;
        const chunk = new TextDecoder().decode(target.value);
        this.rxBuffer += chunk;
        if (this.rxBuffer.includes('>') && this.bleNotifyResolve) {
          const out = this.rxBuffer.split('>')[0].trim();
          this.rxBuffer = '';
          const r = this.bleNotifyResolve;
          this.bleNotifyResolve = null;
          r(out);
        }
      });

      this.connected = true;
      this.deviceName = device.name || 'Bluetooth BLE OBD-II Adapter';
      await this.initElm327(config.protocol);
      return;
    }

    if (config.mode === 'ws-j2534-minivci') {
      const wsUrl = config.wsUrl || 'ws://127.0.0.1:2534';
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        const timer = setTimeout(() => {
          ws.close();
          reject(
            new Error(
              `Timed out connecting to Windows 7+ J2534 Bridge at ${wsUrl}. Ensure rav4_win7_bridge.py is running.`
            )
          );
        }, 3500);

        ws.onopen = async () => {
          clearTimeout(timer);
          this.ws = ws;
          this.connected = true;
          try {
            const resp = (await this.sendBridgeRpc('open', {
              protocol: config.protocol,
              comPort: config.targetComPort || 'AUTO',
              baudRate: 10400,
            })) as { deviceName?: string; firmware?: string };
            this.deviceName = resp.deviceName || 'J2534 MINI-VCI (MVCI32.dll)';
            this.adapterFirmware = resp.firmware || 'J2534 v04.04';
            this.emitFrame(
              'INFO',
              'J2534',
              'PassThruConnect(ISO9141, 10400)',
              `Connected via ${this.deviceName} (${this.adapterFirmware})`
            );
            resolve();
          } catch (err) {
            reject(err);
          }
        };

        ws.onerror = () => {
          clearTimeout(timer);
          reject(
            new Error(
              `Cannot reach Windows 7+ Bridge at ${wsUrl}. Download and run run_bridge_win7.bat from the Win7 Bridge tab.`
            )
          );
        };

        ws.onmessage = (msg) => {
          try {
            const parsed = JSON.parse(String(msg.data)) as {
              id?: string;
              result?: unknown;
              error?: string;
            };
            if (parsed.id && this.wsPending.has(parsed.id)) {
              const handler = this.wsPending.get(parsed.id)!;
              this.wsPending.delete(parsed.id);
              if (parsed.error) handler.reject(new Error(parsed.error));
              else handler.resolve(parsed.result);
            }
          } catch {
            // ignore malformed bridge message
          }
        };

        ws.onclose = () => {
          if (this.connected && this.mode === 'ws-j2534-minivci') {
            this.connected = false;
            this.emitFrame('ERR', 'J2534', 'DISCONNECTED', 'Local J2534 Bridge socket closed.');
          }
        };
      });
    }
  }

  public async disconnect(): Promise<void> {
    this.connected = false;
    if (this.serialReader) {
      try {
        await this.serialReader.cancel();
      } catch {
        // ignore
      }
      this.serialReader = null;
    }
    if (this.serialWriter) {
      try {
        this.serialWriter.releaseLock();
      } catch {
        // ignore
      }
      this.serialWriter = null;
    }
    if (this.serialPort) {
      try {
        await this.serialPort.close();
      } catch {
        // ignore
      }
      this.serialPort = null;
    }
    if (this.bleDevice?.gatt?.connected) {
      this.bleDevice.gatt.disconnect();
      this.bleDevice = null;
      this.bleWriteChar = null;
    }
    if (this.ws) {
      try {
        await this.sendBridgeRpc('close', {});
      } catch {
        // ignore
      }
      this.ws.close();
      this.ws = null;
    }
    this.deviceName = 'Not Connected';
    this.adapterFirmware = '—';
    this.emitFrame('INFO', 'BUS', 'CLOSE', 'Diagnostic link closed.');
  }

  private async sendBridgeRpc(method: string, params: Record<string, unknown>): Promise<unknown> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Windows 7+ Bridge WebSocket is not connected.');
    }
    const id = makeFrameId();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.wsPending.delete(id);
        reject(new Error(`Bridge RPC '${method}' timed out.`));
      }, 6000);
      this.wsPending.set(id, {
        resolve: (res) => {
          clearTimeout(timeout);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(timeout);
          reject(err);
        },
      });
      this.ws!.send(JSON.stringify({ id, method, params }));
    });
  }

  private async sendElmRaw(cmd: string, timeoutMs = 2500): Promise<string> {
    if (this.mode === 'webserial-elm327' && this.serialWriter && this.serialReader) {
      const encoded = new TextEncoder().encode(cmd + '\r');
      await this.serialWriter.write(encoded);

      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const result = await Promise.race([
          this.serialReader.read(),
          delay(250).then(() => ({ value: undefined, done: false })),
        ]);
        if (result.value) {
          this.rxBuffer += new TextDecoder().decode(result.value);
          if (this.rxBuffer.includes('>')) {
            const response = this.rxBuffer.split('>')[0].trim();
            this.rxBuffer = '';
            return response;
          }
        }
        if (result.done) break;
      }
      throw new Error(`Timeout waiting for ELM327 response to '${cmd}'`);
    }

    if (this.mode === 'webbluetooth-elm327' && this.bleWriteChar) {
      const encoded = new TextEncoder().encode(cmd + '\r');
      const responsePromise = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.bleNotifyResolve = null;
          reject(new Error(`BLE timeout on '${cmd}'`));
        }, timeoutMs);
        this.bleNotifyResolve = (val) => {
          clearTimeout(timer);
          resolve(val);
        };
      });
      await this.bleWriteChar.writeValue(encoded);
      return responsePromise;
    }

    throw new Error('No active ELM327 stream.');
  }

  private async initElm327(protocol: ProtocolType): Promise<void> {
    const protoCmd =
      protocol === 'ISO9141-2' ? 'ATSP3' : protocol === 'ISO14230-4-5BAUD' ? 'ATSP4' : 'ATSP5';
    const cmds = ['ATZ', 'ATE0', 'ATL0', 'ATS1', 'ATH1', 'ATST64', protoCmd];
    for (const c of cmds) {
      const resp = await this.sendElmRaw(c, c === 'ATZ' ? 3500 : 1800);
      if (c === 'ATZ') {
        this.adapterFirmware = resp.replace(/\r|\n/g, ' ').trim() || 'ELM327';
      }
      this.emitFrame('TX', 'ELM', c, `Init command ${c} -> ${resp.replace(/\r|\n/g, ' ')}`);
    }
  }

  public async sendRawCommand(rawText: string, ecuId: EcuId = 'ECM_ECT'): Promise<string> {
    const clean = rawText.trim().toUpperCase();
    const ecu = RAV4_ECUS.find((e) => e.id === ecuId) || RAV4_ECUS[0];
    this.emitFrame('TX', `0x${ecu.addressHex}`, clean, `Manual frame to ${ecu.shortName}`);

    if (this.mode === 'simulator') {
      await delay(90);
      const reply = this.simulateKwpReply(ecuId, clean);
      this.emitFrame('RX', `0x${ecu.addressHex}`, reply, 'Simulated ECU response');
      return reply;
    }

    if (this.mode === 'ws-j2534-minivci') {
      const res = (await this.sendBridgeRpc('transact', {
        ecuAddress: ecu.addressHex,
        headerHex: ecu.kwpHeaderHex,
        payloadHex: clean,
      })) as { rxHex: string };
      this.emitFrame('RX', `0x${ecu.addressHex}`, res.rxHex, 'J2534 PassThruReadMsgs');
      return res.rxHex;
    }

    // ELM327 serial or BLE
    await this.sendElmRaw(`ATSH ${ecu.kwpHeaderHex}`);
    const resp = await this.sendElmRaw(clean, 3000);
    this.emitFrame('RX', `0x${ecu.addressHex}`, resp, 'ELM327 K-Line response');
    return resp;
  }

  public async readCustomizeParameter(
    ecuId: EcuId,
    localIdHex: string,
    fallbackHex: string
  ): Promise<string> {
    const ecu = RAV4_ECUS.find((e) => e.id === ecuId) || RAV4_ECUS[0];
    const req = `21 ${localIdHex}`;
    this.emitFrame('TX', `0x${ecu.addressHex}`, `${ecu.kwpHeaderHex} ${req}`, `Read Parameter 0x${localIdHex}`);

    if (this.mode === 'simulator') {
      await delay(55);
      const val = this.simMemory.get(localIdHex.toUpperCase()) ?? fallbackHex;
      const rx = `61 ${localIdHex} ${val}`;
      this.emitFrame('RX', `0x${ecu.addressHex}`, rx, `Positive Response (0x${val})`);
      return val;
    }

    if (this.mode === 'ws-j2534-minivci') {
      const res = (await this.sendBridgeRpc('transact', {
        ecuAddress: ecu.addressHex,
        headerHex: ecu.kwpHeaderHex,
        payloadHex: req,
      })) as { rxHex: string };
      this.emitFrame('RX', `0x${ecu.addressHex}`, res.rxHex, `Read Parameter 0x${localIdHex}`);
      const bytes = this.extractPayloadBytes(res.rxHex);
      return bytes[2] !== undefined ? bytes[2].toString(16).padStart(2, '0').toUpperCase() : fallbackHex;
    }

    await this.sendElmRaw(`ATSH ${ecu.kwpHeaderHex}`);
    const resp = await this.sendElmRaw(req.replace(/\s+/g, ''), 2500);
    this.emitFrame('RX', `0x${ecu.addressHex}`, resp, `Read Parameter 0x${localIdHex}`);
    const bytes = this.extractPayloadBytes(resp);
    return bytes[2] !== undefined ? bytes[2].toString(16).padStart(2, '0').toUpperCase() : fallbackHex;
  }

  public async writeCustomizeParameter(
    ecuId: EcuId,
    serviceWriteHex: string,
    localIdHex: string,
    valueHex: string,
    paramName: string
  ): Promise<boolean> {
    const ecu = RAV4_ECUS.find((e) => e.id === ecuId) || RAV4_ECUS[0];
    const req = `${serviceWriteHex} ${localIdHex} ${valueHex}`;
    this.emitFrame(
      'TX',
      `0x${ecu.addressHex}`,
      `${ecu.kwpHeaderHex} ${req}`,
      `Write "${paramName}" -> 0x${valueHex}`
    );

    if (this.mode === 'simulator') {
      await delay(140);
      this.simMemory.set(localIdHex.toUpperCase(), valueHex.toUpperCase());
      const positiveSid = (parseInt(serviceWriteHex, 16) + 0x40)
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
      const rx = `${positiveSid} ${localIdHex} ${valueHex}`;
      this.emitFrame('RX', `0x${ecu.addressHex}`, rx, `ECU EEPROM Write Confirmed`);
      return true;
    }

    if (this.mode === 'ws-j2534-minivci') {
      const res = (await this.sendBridgeRpc('transact', {
        ecuAddress: ecu.addressHex,
        headerHex: ecu.kwpHeaderHex,
        payloadHex: req,
      })) as { rxHex: string };
      this.emitFrame('RX', `0x${ecu.addressHex}`, res.rxHex, `Write Response`);
      return !res.rxHex.includes('7F');
    }

    await this.sendElmRaw(`ATSH ${ecu.kwpHeaderHex}`);
    const resp = await this.sendElmRaw(req.replace(/\s+/g, ''), 3000);
    this.emitFrame('RX', `0x${ecu.addressHex}`, resp, `Write Response`);
    if (resp.includes('NO DATA') || resp.includes('ERROR') || resp.includes('7F')) {
      throw new Error(`ECU rejected write request: ${resp}`);
    }
    return true;
  }

  public async runActiveTest(
    ecuId: EcuId,
    localIdHex: string,
    commandByteHex: string,
    testName: string
  ): Promise<boolean> {
    const ecu = RAV4_ECUS.find((e) => e.id === ecuId) || RAV4_ECUS[0];
    const req = `30 ${localIdHex} ${commandByteHex}`;
    this.emitFrame(
      'TX',
      `0x${ecu.addressHex}`,
      `${ecu.kwpHeaderHex} ${req}`,
      `Active Test: ${testName} (0x${commandByteHex})`
    );

    if (this.mode === 'simulator') {
      await delay(110);
      this.activeTestOverrides.set(localIdHex.toUpperCase(), commandByteHex);
      const rx = `70 ${localIdHex} ${commandByteHex}`;
      this.emitFrame('RX', `0x${ecu.addressHex}`, rx, `Actuator Command Accepted`);
      return true;
    }

    if (this.mode === 'ws-j2534-minivci') {
      const res = (await this.sendBridgeRpc('transact', {
        ecuAddress: ecu.addressHex,
        headerHex: ecu.kwpHeaderHex,
        payloadHex: req,
      })) as { rxHex: string };
      this.emitFrame('RX', `0x${ecu.addressHex}`, res.rxHex, `Active Test Reply`);
      return !res.rxHex.includes('7F');
    }

    await this.sendElmRaw(`ATSH ${ecu.kwpHeaderHex}`);
    const resp = await this.sendElmRaw(req.replace(/\s+/g, ''), 2500);
    this.emitFrame('RX', `0x${ecu.addressHex}`, resp, `Active Test Reply`);
    return !resp.includes('7F') && !resp.includes('NO DATA');
  }

  public async readPidBytes(ecuId: EcuId, modeHex: string, pidHex: string): Promise<number[]> {
    if (this.mode === 'simulator') {
      this.simTick += 1;
      return this.generateSimPidBytes(modeHex, pidHex);
    }

    const ecu = RAV4_ECUS.find((e) => e.id === ecuId) || RAV4_ECUS[0];
    const req = `${modeHex} ${pidHex}`;

    if (this.mode === 'ws-j2534-minivci') {
      const res = (await this.sendBridgeRpc('transact', {
        ecuAddress: ecu.addressHex,
        headerHex: ecu.kwpHeaderHex,
        payloadHex: req,
      })) as { rxHex: string };
      const bytes = this.extractPayloadBytes(res.rxHex);
      return bytes.slice(2);
    }

    await this.sendElmRaw(`ATSH ${ecu.kwpHeaderHex}`);
    const resp = await this.sendElmRaw(req.replace(/\s+/g, ''), 1600);
    const bytes = this.extractPayloadBytes(resp);
    return bytes.slice(2);
  }

  public async clearAllDtcs(): Promise<void> {
    this.emitFrame('TX', '0x10', '68 6A F1 04', 'Clear Emissions & Stored DTCs (Mode 04)');
    if (this.mode === 'simulator') {
      await delay(220);
      this.emitFrame('RX', '0x10', '48 6B 10 44', 'Mode 04 Positive Response (MIL Off)');
      this.emitFrame('TX', '0x28', '82 28 F1 14 FF 00', 'Clear ABS/VSC/TRAC DTCs');
      await delay(100);
      this.emitFrame('RX', '0x28', '83 F1 28 54 FF 00', 'ABS/VSC DTC Memory Cleared');
      this.emitFrame('TX', '0x40', '82 40 F1 14 FF 00', 'Clear Main Body DTCs');
      await delay(90);
      this.emitFrame('RX', '0x40', '83 F1 40 54 FF 00', 'Main Body DTC Memory Cleared');
      return;
    }

    if (this.mode === 'ws-j2534-minivci') {
      await this.sendBridgeRpc('transact', {
        ecuAddress: '10',
        headerHex: '68 6A F1',
        payloadHex: '04',
      });
      return;
    }

    await this.sendElmRaw('ATSH 68 6A F1');
    const resp = await this.sendElmRaw('04', 2500);
    this.emitFrame('RX', '0x10', resp, 'Clear DTC Response');
  }

  private extractPayloadBytes(hexLine: string): number[] {
    const tokens = hexLine
      .replace(/\r|\n/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((t) => /^[0-9A-Fa-f]{2}$/.test(t))
      .map((t) => parseInt(t, 16));

    // Strip standard 3-byte ISO 9141/KWP2000 header if present (e.g., 48 6B 10 ... or 8X F1 XX ...)
    if (tokens.length >= 5 && (tokens[0] === 0x48 || (tokens[0] & 0x80) === 0x80)) {
      // Remove 3 header bytes and trailing checksum if present
      return tokens.slice(3, tokens.length - 1);
    }
    return tokens;
  }

  private simulateKwpReply(ecuId: EcuId, cmd: string): string {
    const clean = cmd.replace(/\s+/g, '');
    if (clean.startsWith('0100')) return '48 6B 10 41 00 BE 3E B8 11';
    if (clean.startsWith('0902')) return '48 6B 10 49 02 01 4A 54 45 48';
    if (clean.startsWith('03')) return '48 6B 10 43 04 20 00 00 00 00';
    if (clean.startsWith('21')) {
      const lid = clean.slice(2, 4) || '00';
      const v = this.simMemory.get(lid) || '01';
      return `83 F1 ${RAV4_ECUS.find((e) => e.id === ecuId)?.addressHex || '10'} 61 ${lid} ${v}`;
    }
    return `82 F1 ${RAV4_ECUS.find((e) => e.id === ecuId)?.addressHex || '10'} 7F ${clean.slice(0, 2) || '00'} 11`;
  }

  private generateSimPidBytes(modeHex: string, pidHex: string): number[] {
    const t = this.simTick * 0.18;
    const key = `${modeHex}${pidHex}`.toUpperCase();
    const fanForced = this.activeTestOverrides.get('15') === '01';
    const vvtiForced = this.activeTestOverrides.get('18') === '01';
    const injCut = this.activeTestOverrides.get('11');
    const injTrim = this.activeTestOverrides.get('13');
    const etcsOverride = this.activeTestOverrides.get('14');
    const acForced = this.activeTestOverrides.get('19') === '01';
    const gearOverride = this.activeTestOverrides.get('24');
    const sltOverride = this.activeTestOverrides.get('26');

    switch (key) {
      case '010C': {
        // RPM ~ 735 idle, drops on VVT-i OCV force or single-cylinder injector cut
        let baseRpm = 735;
        if (vvtiForced) baseRpm = 540;
        else if (injCut && injCut !== '00') baseRpm = 610;
        else if (acForced) baseRpm = 810;
        const rpm = baseRpm + Math.sin(t * (injCut && injCut !== '00' ? 5 : 1)) * 22;
        const raw = Math.round(rpm * 4);
        return [(raw >> 8) & 0xff, raw & 0xff];
      }
      case '0105': {
        // Coolant temp 86-91°C
        const ect = fanForced ? 83 + Math.sin(t * 0.2) * 1 : 89 + Math.sin(t * 0.3) * 1.5;
        return [Math.round(ect + 40)];
      }
      case '0110': {
        // MAF 2.35 - 2.65 g/s at idle
        const maf = (acForced ? 3.15 : 2.48) + Math.sin(t * 1.4) * 0.12;
        const raw = Math.round(maf * 100);
        return [(raw >> 8) & 0xff, raw & 0xff];
      }
      case '0111': {
        // ETCS-i Throttle Position ~ 11.8% idle, or active sweep override
        let tps = 11.8 + Math.sin(t * 0.8) * 0.4;
        if (etcsOverride === '01') tps = 4.5;
        else if (etcsOverride === '02') tps = 50.0;
        else if (etcsOverride === '03') tps = 88.2;
        return [Math.round((tps * 255) / 100)];
      }
      case '0106': {
        // STFT B1 reacts to Injection Volume Trim active test
        let baseStft = 1.4;
        if (injTrim === 'F6') baseStft = 12.5;
        else if (injTrim === 'FA') baseStft = 6.2;
        else if (injTrim === '0A') baseStft = -12.5;
        else if (injTrim === '14') baseStft = -21.0;
        const stft = baseStft + Math.sin(t * 1.9) * 1.2;
        return [Math.round((stft * 128) / 100 + 128)];
      }
      case '0107': {
        // LTFT B1 ~ +2.8%
        return [Math.round((2.8 * 128) / 100 + 128)];
      }
      case '010E': {
        // Timing Advance ~ 12.5 deg BTDC
        const adv = 12.5 + Math.sin(t * 1.5) * 1.0;
        return [Math.round((adv + 64) * 2)];
      }
      case '2144': {
        // VVT-i Intake Cam Angle
        const angle = vvtiForced ? 34.5 : 1.5 + Math.max(0, Math.sin(t * 0.6)) * 2.0;
        return [Math.round(angle * 2)];
      }
      case '2182': {
        // U140F ATF Temp ~ 68-73 C
        const atf = 71 + Math.sin(t * 0.15) * 1.2;
        return [Math.round(atf + 40)];
      }
      case '2183': {
        // Turbine RPM ~ 680 in P/N
        const nt = 685 + Math.sin(t) * 16;
        const raw = Math.round(nt * 4);
        return [(raw >> 8) & 0xff, raw & 0xff];
      }
      case '2185': {
        // SLT Line Pressure Current (lower mA = higher hydraulic pressure in Toyota U140F)
        let ma = 780 + Math.sin(t * 0.9) * 15;
        if (sltOverride === '01') ma = 220; // High line pressure
        else if (sltOverride === '02') ma = 980; // Low line pressure
        return [Math.round(ma / 5)];
      }
      case '2184': {
        // Commanded Gear
        const g = gearOverride && gearOverride !== '00' ? parseInt(gearOverride, 16) : 1;
        return [g];
      }
      case '010D': {
        return [0]; // Stationary 0 km/h
      }
      case '2121': {
        return [128]; // 0.0 deg/s yaw
      }
      case '2122': {
        const raw = 32768 + Math.round(Math.sin(t * 0.2) * 5);
        return [(raw >> 8) & 0xff, raw & 0xff];
      }
      case '0142': {
        // 13.85V alternator charging
        const mv = Math.round((13.86 + Math.sin(t * 0.7) * 0.08) * 1000);
        return [(mv >> 8) & 0xff, mv & 0xff];
      }
      case '2161': {
        // All 5 doors closed (0x00)
        return [0x00];
      }
      case '2162': {
        // Key-in-ignition switch ON (bit 0 = 1), driver seatbelt unbuckled (0)
        return [0x01];
      }
      default:
        return [0x00, 0x00];
    }
  }
}

export const obdTransport = new Rav4ObdTransport();
