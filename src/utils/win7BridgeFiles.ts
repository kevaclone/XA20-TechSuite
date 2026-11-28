export const WIN7_BRIDGE_PYTHON = `#!/usr/bin/env python3
"""
XA20 TechSuite - Windows 7+ J2534 MINI-VCI & Bluetooth COM Bridge
Target Vehicle: 2004-2005 Toyota RAV4 ACA20 (2AZ-FE / U140F AWD)
Protocol: ISO 9141-2 / ISO 14230-4 (KWP2000) @ 10,400 baud (Pin 7 K-Line)

Supports:
  1. J2534 MINI-VCI USB Cable (XHorse MVCI32.dll via Windows Registry PassThruSupport.04.04)
  2. Bluetooth SPP / USB ELM327 Virtual COM Port (via native Win32 API - zero pip deps)
  3. Built-in RFC 6455 WebSocket Server on ws://127.0.0.1:2534 for XA20 TechSuite UI
  4. Standalone Windows 7 Command Prompt (--cli) mode

IMPORTANT FOR WINDOWS 7/10/11 MINI-VCI USERS:
  MVCI32.dll is a 32-bit DLL. You MUST run this script using 32-bit Python 3.8+
  (Python 3.8.10 x86 is the final release supporting Windows 7 SP1).
"""

import argparse
import base64
import ctypes
from ctypes import wintypes
import hashlib
import json
import os
import socket
import struct
import sys
import threading
import time
import winreg

WS_HOST = "127.0.0.1"
WS_PORT = 2534

# SAE J2534-1 Constants
ISO9141 = 0x03
ISO14230 = 0x04
ISO9141_NO_CHECKSUM = 0x0200
FIVE_BAUD_INIT = 0x04
FAST_INIT = 0x05
SET_CONFIG = 0x02
CLEAR_RX_BUFFER = 0x08
DATA_RATE = 0x01
P1_MAX = 0x07
P3_MIN = 0x0A
P4_MIN = 0x0C


class SConfig(ctypes.Structure):
    _fields_ = [("Parameter", ctypes.c_ulong), ("Value", ctypes.c_ulong)]


class SConfigList(ctypes.Structure):
    _fields_ = [("NumOfParams", ctypes.c_ulong), ("ConfigPtr", ctypes.POINTER(SConfig))]


class SByteArray(ctypes.Structure):
    _fields_ = [("NumOfBytes", ctypes.c_ulong), ("BytePtr", ctypes.POINTER(ctypes.c_ubyte))]


class PassThruMsg(ctypes.Structure):
    _fields_ = [
        ("ProtocolID", ctypes.c_ulong),
        ("RxStatus", ctypes.c_ulong),
        ("TxFlags", ctypes.c_ulong),
        ("Timestamp", ctypes.c_ulong),
        ("DataSize", ctypes.c_ulong),
        ("ExtraDataIndex", ctypes.c_ulong),
        ("Data", ctypes.c_ubyte * 4128),
    ]


def find_j2534_dll():
    """Discover installed J2534 PassThru DLLs (MVCI32.dll, Tactrix, etc.) from Windows Registry."""
    reg_paths = [
        r"SOFTWARE\\WOW6432Node\\PassThruSupport.04.04",
        r"SOFTWARE\\PassThruSupport.04.04",
    ]
    candidates = []
    for base_path in reg_paths:
        try:
            key = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, base_path)
            idx = 0
            while True:
                try:
                    sub_name = winreg.EnumKey(key, idx)
                    sub_key = winreg.OpenKey(key, sub_name)
                    try:
                        dll_path, _ = winreg.QueryValueEx(sub_key, "FunctionLibrary")
                        name, _ = winreg.QueryValueEx(sub_key, "Name")
                        if os.path.exists(dll_path):
                            candidates.append((name, dll_path))
                    except FileNotFoundError:
                        pass
                    idx += 1
                except OSError:
                    break
        except FileNotFoundError:
            continue

    # Direct fallback for standard XHorse MVCI installer path
    default_mvci = r"C:\\Program Files (x86)\\XHorse Electronics\\MVCI Driver for TOYOTA TIS\\MVCI32.dll"
    if os.path.exists(default_mvci) and not any(p == default_mvci for _, p in candidates):
        candidates.insert(0, ("XHorse MVCI MINI-VCI", default_mvci))

    return candidates


class J2534Driver:
    def __init__(self, dll_path):
        self.dll_path = dll_path
        self.dll = ctypes.WinDLL(dll_path)
        self.device_id = ctypes.c_ulong(0)
        self.channel_id = ctypes.c_ulong(0)
        self.protocol_id = ISO9141
        self.active_ecu = None

    def open(self, protocol="ISO9141-2", baud_rate=10400):
        res = self.dll.PassThruOpen(None, ctypes.byref(self.device_id))
        if res != 0:
            raise RuntimeError(f"PassThruOpen failed with J2534 error code {res}")

        self.protocol_id = ISO9141 if protocol == "ISO9141-2" else ISO14230
        res = self.dll.PassThruConnect(
            self.device_id,
            ctypes.c_ulong(self.protocol_id),
            ctypes.c_ulong(0),
            ctypes.c_ulong(baud_rate),
            ctypes.byref(self.channel_id),
        )
        if res != 0:
            raise RuntimeError(f"PassThruConnect failed with error {res}")

        # Set Toyota K-Line timings (P1_MAX=20ms, P3_MIN=55ms)
        cfg = (SConfig * 2)(
            SConfig(P1_MAX, 40),
            SConfig(P3_MIN, 110),
        )
        cfg_list = SConfigList(2, cfg)
        self.dll.PassThruIoctl(self.channel_id, SET_CONFIG, ctypes.byref(cfg_list), None)

        # Perform initial 5-baud init to Engine ECM (0x33 functional address)
        self._init_ecu("33")

        fw = (ctypes.c_char * 80)()
        dll_v = (ctypes.c_char * 80)()
        api_v = (ctypes.c_char * 80)()
        self.dll.PassThruReadVersion(self.device_id, fw, dll_v, api_v)
        return fw.value.decode("ascii", errors="ignore") or "J2534 MVCI"

    def _init_ecu(self, addr_hex):
        if self.active_ecu == addr_hex:
            return
        addr_byte = int(addr_hex, 16)
        in_arr = (ctypes.c_ubyte * 1)(addr_byte)
        out_arr = (ctypes.c_ubyte * 16)()
        in_s = SByteArray(1, in_arr)
        out_s = SByteArray(16, out_arr)
        self.dll.PassThruIoctl(self.channel_id, CLEAR_RX_BUFFER, None, None)
        res = self.dll.PassThruIoctl(self.channel_id, FIVE_BAUD_INIT, ctypes.byref(in_s), ctypes.byref(out_s))
        if res == 0:
            self.active_ecu = addr_hex

    def transact(self, ecu_address, header_hex, payload_hex):
        # Switch K-line 5-baud init target when changing ECUs (0x10 ECM vs 0x40 Body vs 0x28 ABS)
        init_addr = "33" if header_hex.upper().startswith("68") else ecu_address
        self._init_ecu(init_addr)

        raw_bytes = [int(b, 16) for b in (header_hex + " " + payload_hex).split()]
        msg = PassThruMsg()
        msg.ProtocolID = self.protocol_id
        msg.TxFlags = 0
        msg.DataSize = len(raw_bytes)
        for i, b in enumerate(raw_bytes):
            msg.Data[i] = b

        num_msgs = ctypes.c_ulong(1)
        res = self.dll.PassThruWriteMsgs(self.channel_id, ctypes.byref(msg), ctypes.byref(num_msgs), ctypes.c_ulong(1000))
        if res != 0:
            raise RuntimeError(f"PassThruWriteMsgs error {res}")

        rx_msg = PassThruMsg()
        rx_num = ctypes.c_ulong(1)
        res = self.dll.PassThruReadMsgs(self.channel_id, ctypes.byref(rx_msg), ctypes.byref(rx_num), ctypes.c_ulong(2000))
        if res != 0 or rx_num.value == 0:
            return "NO DATA"

        return " ".join(f"{rx_msg.Data[i]:02X}" for i in range(rx_msg.DataSize))

    def close(self):
        if self.channel_id.value:
            self.dll.PassThruDisconnect(self.channel_id)
        if self.device_id.value:
            self.dll.PassThruClose(self.device_id)


class Win32SerialELM:
    """Zero-dependency Windows COM Port ELM327 driver (works with Bluetooth SPP & USB adapters on Win7)."""
    def __init__(self, com_port, baud=38400):
        self.port_name = f"\\\\\\\\.\\\\{com_port}"
        self.baud = baud
        self.handle = None
        self.k32 = ctypes.windll.kernel32

    def open(self, protocol="ISO9141-2"):
        GENERIC_READ_WRITE = 0xC0000000
        OPEN_EXISTING = 3
        self.handle = self.k32.CreateFileW(self.port_name, GENERIC_READ_WRITE, 0, None, OPEN_EXISTING, 0, None)
        if self.handle in (-1, 0):
            raise RuntimeError(f"Failed to open {self.port_name}. Check Bluetooth COM port in Device Manager.")
        self._cmd("ATZ", 1.5)
        self._cmd("ATE0")
        self._cmd("ATL0")
        self._cmd("ATH1")
        self._cmd("ATSP3" if protocol == "ISO9141-2" else "ATSP4")
        return "Bluetooth/Serial ELM327"

    def _cmd(self, text, wait=0.4):
        data = (text + "\\r").encode("ascii")
        written = wintypes.DWORD(0)
        self.k32.WriteFile(self.handle, data, len(data), ctypes.byref(written), None)
        time.sleep(wait)
        buf = ctypes.create_string_buffer(512)
        read = wintypes.DWORD(0)
        self.k32.ReadFile(self.handle, buf, 512, ctypes.byref(read), None)
        return buf.raw[:read.value].decode("ascii", errors="ignore").replace(">", "").strip()

    def transact(self, ecu_address, header_hex, payload_hex):
        self._cmd(f"ATSH {header_hex}", 0.1)
        return self._cmd(payload_hex.replace(" ", ""), 0.5)

    def close(self):
        if self.handle:
            self.k32.CloseHandle(self.handle)
            self.handle = None


# Pure-Python RFC 6455 WebSocket Handler
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
active_driver = None


def ws_recv_frame(conn):
    hdr = conn.recv(2)
    if len(hdr) < 2:
        return None
    opcode = hdr[0] & 0x0F
    if opcode == 0x8:
        return None
    masked = hdr[1] & 0x80
    length = hdr[1] & 0x7F
    if length == 126:
        length = struct.unpack("!H", conn.recv(2))[0]
    elif length == 127:
        length = struct.unpack("!Q", conn.recv(8))[0]
    mask = conn.recv(4) if masked else b""
    payload = bytearray()
    while len(payload) < length:
        chunk = conn.recv(length - len(payload))
        if not chunk:
            break
        payload.extend(chunk)
    if masked:
        payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    return payload.decode("utf-8", errors="ignore")


def ws_send_text(conn, text):
    data = text.encode("utf-8")
    header = bytearray([0x81])
    if len(data) < 126:
        header.append(len(data))
    elif len(data) < 65536:
        header.append(126)
        header.extend(struct.pack("!H", len(data)))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", len(data)))
    conn.sendall(bytes(header) + data)


def handle_client(conn, addr):
    global active_driver
    req = conn.recv(4096).decode("utf-8", errors="ignore")
    key_line = [l for l in req.split("\\r\\n") if l.lower().startswith("sec-websocket-key:")]
    if not key_line:
        conn.close()
        return
    key = key_line[0].split(":", 1)[1].strip()
    accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
    conn.sendall(
        (
            "HTTP/1.1 101 Switching Protocols\\r\\n"
            "Upgrade: websocket\\r\\n"
            "Connection: Upgrade\\r\\n"
            f"Sec-WebSocket-Accept: {accept}\\r\\n\\r\\n"
        ).encode()
    )
    print(f"[Bridge] UI connected from {addr}")

    try:
        while True:
            msg = ws_recv_frame(conn)
            if msg is None:
                break
            packet = json.loads(msg)
            req_id = packet.get("id")
            method = packet.get("method")
            params = packet.get("params", {})
            try:
                if method == "open":
                    com_port = params.get("comPort", "AUTO")
                    protocol = params.get("protocol", "ISO9141-2")
                    if com_port and com_port.upper().startswith("COM"):
                        active_driver = Win32SerialELM(com_port)
                        fw = active_driver.open(protocol)
                        res = {"deviceName": f"ELM327 ({com_port})", "firmware": fw}
                    else:
                        dlls = find_j2534_dll()
                        if not dlls:
                            raise RuntimeError(
                                "No J2534 PassThru DLL found. Install XHorse MVCI Driver for TOYOTA TIS."
                            )
                        name, dll_path = dlls[0]
                        active_driver = J2534Driver(dll_path)
                        fw = active_driver.open(protocol, params.get("baudRate", 10400))
                        res = {"deviceName": name, "firmware": fw}
                    ws_send_text(conn, json.dumps({"id": req_id, "result": res}))
                elif method == "transact":
                    if not active_driver:
                        raise RuntimeError("Adapter not opened")
                    rx_hex = active_driver.transact(
                        params["ecuAddress"], params["headerHex"], params["payloadHex"]
                    )
                    ws_send_text(conn, json.dumps({"id": req_id, "result": {"rxHex": rx_hex}}))
                elif method == "close":
                    if active_driver:
                        active_driver.close()
                        active_driver = None
                    ws_send_text(conn, json.dumps({"id": req_id, "result": True}))
            except Exception as exc:
                ws_send_text(conn, json.dumps({"id": req_id, "error": str(exc)}))
    finally:
        if active_driver:
            active_driver.close()
            active_driver = None
        conn.close()
        print("[Bridge] UI disconnected")


def run_cli():
    print("=== XA20 TechSuite CLI (2004-2005 RAV4 ACA20 2AZ-FE / U140F) ===")
    dlls = find_j2534_dll()
    if not dlls:
        print("No J2534 DLL detected in registry. Pass --com COM3 for Bluetooth ELM327.")
        return
    name, path = dlls[0]
    print(f"Found J2534 Adapter: {name} ({path})")
    drv = J2534Driver(path)
    fw = drv.open("ISO9141-2", 10400)
    print(f"Connected! Firmware: {fw}")
    try:
        while True:
            cmd = input("Enter [ECU_ADDR HEX_PAYLOAD] (e.g. '10 010C' or '40 2181') or 'quit': ").strip()
            if cmd.lower() in ("quit", "exit"):
                break
            parts = cmd.split(maxsplit=1)
            if len(parts) != 2:
                continue
            addr, payload = parts
            hdr = "68 6A F1" if addr == "10" else f"82 {addr} F1"
            print("RX:", drv.transact(addr, hdr, payload))
    finally:
        drv.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cli", action="store_true", help="Run standalone Windows Command Prompt CLI")
    args = parser.parse_args()

    bits = struct.calcsize("P") * 8
    print(f"XA20 TechSuite Bridge starting (Python {sys.version.split()[0]} {bits}-bit)")
    if bits != 32:
        print("[WARNING] 64-bit Python detected. 32-bit MVCI32.dll requires 32-bit Python (x86) on Windows.")

    if args.cli:
        run_cli()
    else:
        srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        srv.bind((WS_HOST, WS_PORT))
        srv.listen(4)
        print(f"Listening for XA20 TechSuite UI at ws://{WS_HOST}:{WS_PORT} ...")
        while True:
            client, addr = srv.accept()
            threading.Thread(target=handle_client, args=(client, addr), daemon=True).start()
`;

export const WIN7_BATCH_LAUNCHER = `@echo off
title XA20 TechSuite - Windows 7+ J2534 MINI-VCI & Bluetooth Bridge
echo ============================================================================
echo  XA20 TechSuite Hardware Bridge (2004-2005 Toyota RAV4 ACA20 2AZ-FE / U140F)
echo  Supports: J2534 MINI-VCI USB (MVCI32.dll) & Bluetooth SPP ELM327 COM Ports
echo ============================================================================
echo.
where py >nul 2>nul
if %errorlevel%==0 (
  echo Launching with 32-bit Python launcher...
  py -3-32 "%~dp0rav4_win7_bridge.py"
  if %errorlevel% neq 0 python "%~dp0rav4_win7_bridge.py"
) else (
  python "%~dp0rav4_win7_bridge.py"
)
pause
`;

export const WIN7_README_TEXT = `XA20 TechSuite — Windows 7 SP1 / 8 / 10 / 11 Hardware Setup Guide
Target Vehicle: 2004-2005 Toyota RAV4 (ACA20, 2AZ-FE 2.4L, U140F 4-Speed AWD)

1. USING A J2534 MINI-VCI OBD2-TO-USB CABLE (Recommended for Body/ABS/ECM Write)
   a) Install the XHorse "MVCI Driver for TOYOTA TIS" (places MVCI32.dll in
      C:\\Program Files (x86)\\XHorse Electronics\\MVCI Driver for TOYOTA TIS\\).
   b) Install 32-bit Python 3.8.10 (Windows x86 executable installer — the final
      Python release supporting Windows 7 SP1; required because MVCI32.dll is 32-bit).
   c) Plug the MINI-VCI cable into your laptop USB port and the RAV4 OBD-II port
      under the driver-side dash. Turn Ignition Key to ON (engine off for Customize).
   d) Double-click run_bridge_win7.bat. Leave the console window open.
   e) In XA20 TechSuite, click "Connect Vehicle" -> "J2534 MINI-VCI (Win7+ Bridge)".

2. USING A BLUETOOTH ELM327 ADAPTER ON WINDOWS 7 / 10 / 11
   a) Pair the Bluetooth OBD-II adapter in Windows Control Panel -> Devices and Printers
      (PIN is usually 1234 or 0000).
   b) Open Device Manager -> Ports (COM & LPT) and note the Outgoing Serial Port
      (e.g., COM4).
   c) Either:
      - On Windows 10/11 Chrome/Edge: Click "Connect Vehicle" -> "Bluetooth / USB Serial"
        and pick the COM port directly in the browser.
      - On Windows 7 (any browser): Run run_bridge_win7.bat, click "Connect Vehicle" ->
        "J2534 MINI-VCI / Win7 Bridge", and enter "COM4" in the COM Override field.

3. STANDALONE COMMAND-LINE MODE (No Browser Required)
   Run:  py -3-32 rav4_win7_bridge.py --cli
`;

export function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
