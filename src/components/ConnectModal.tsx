import React, { useState } from 'react';
import { Bluetooth, Cable, Cpu, Usb, X, AlertCircle } from 'lucide-react';
import { AdapterMode, ProtocolType } from '../types/obd';

interface ConnectModalProps {
  open: boolean;
  onClose: () => void;
  onConnect: (opts: {
    mode: AdapterMode;
    protocol: ProtocolType;
    baudRate: number;
    wsUrl: string;
    targetComPort: string;
  }) => Promise<void>;
  currentMode: AdapterMode;
}

export const ConnectModal: React.FC<ConnectModalProps> = ({
  open,
  onClose,
  onConnect,
  currentMode,
}) => {
  const [selectedMode, setSelectedMode] = useState<AdapterMode>(currentMode);
  const [protocol, setProtocol] = useState<ProtocolType>('ISO9141-2');
  const [baudRate, setBaudRate] = useState<number>(38400);
  const [wsUrl, setWsUrl] = useState<string>('ws://127.0.0.1:2534');
  const [targetComPort, setTargetComPort] = useState<string>('AUTO');
  const [connecting, setConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const modes: {
    id: AdapterMode;
    title: string;
    subtitle: string;
    compatibility: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'ws-j2534-minivci',
      title: 'J2534 MINI-VCI USB / Win7+ Bridge',
      subtitle: 'Connects to XHorse MVCI32.dll or Win7 Bluetooth COM port via local bridge.',
      compatibility: 'Windows 7 SP1 / 8 / 10 / 11 · Recommended for Body & ABS writes',
      icon: <Cable className="w-5 h-5 text-slate-700" />,
    },
    {
      id: 'webserial-elm327',
      title: 'Bluetooth SPP / USB ELM327 (Direct Serial)',
      subtitle: 'Direct browser serial link to a paired Bluetooth COM port or USB FTDI ELM327.',
      compatibility: 'Windows 10 / 11 Chrome & Edge · Baud 38400 or 115200',
      icon: <Usb className="w-5 h-5 text-slate-700" />,
    },
    {
      id: 'webbluetooth-elm327',
      title: 'Bluetooth Low Energy (BLE 4.0+) Adapter',
      subtitle: 'Wireless GATT link for Vgate iCar Pro BLE, OBDLink CX, and Veepeak BLE+.',
      compatibility: 'Windows 10 / 11 · Direct BLE pairing',
      icon: <Bluetooth className="w-5 h-5 text-slate-700" />,
    },
    {
      id: 'simulator',
      title: 'ACA20 Bench ECU Emulator',
      subtitle: 'Local 2AZ-FE + U140F + Body ECU KWP2000 protocol simulator for offline verification.',
      compatibility: 'No vehicle hardware required · Full read/write simulation',
      icon: <Cpu className="w-5 h-5 text-slate-700" />,
    },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConnecting(true);
    try {
      await onConnect({
        mode: selectedMode,
        protocol,
        baudRate,
        wsUrl,
        targetComPort,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to initialize hardware link.');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-modal-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="connect-modal-title" className="text-lg font-semibold text-slate-900">
              Select Vehicle Interface
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              2004–2005 Toyota RAV4 ACA20 · 2AZ-FE 2.4L · U140F AWD · Pin 7 K-Line
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-md transition-colors"
            aria-label="Close connection dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-1 gap-2.5">
            {modes.map((m) => {
              const active = selectedMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMode(m.id)}
                  className={`w-full text-left p-3.5 rounded-md border transition-colors flex items-start gap-3.5 ${
                    active
                      ? 'border-[#C81E2B] bg-[#C81E2B]/[0.03]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">{m.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">{m.title}</span>
                      <span
                        className={`text-xs font-medium whitespace-nowrap ${
                          active ? 'text-[#C81E2B]' : 'text-slate-400'
                        }`}
                      >
                        {active ? 'Selected' : 'Select'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{m.subtitle}</p>
                    <p className="text-[11px] text-slate-500 mt-1">{m.compatibility}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                OBD-II / Toyota Protocol
              </label>
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as ProtocolType)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#C81E2B]"
              >
                <option value="ISO9141-2">ISO 9141-2 (10,400 baud · ACA20 Default)</option>
                <option value="ISO14230-4-5BAUD">ISO 14230-4 KWP2000 (5-Baud Init)</option>
                <option value="ISO14230-4-FAST">ISO 14230-4 KWP2000 (Fast Init)</option>
              </select>
            </div>

            {selectedMode === 'webserial-elm327' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Serial Adapter Baud Rate
                </label>
                <select
                  value={baudRate}
                  onChange={(e) => setBaudRate(Number(e.target.value))}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 font-mono focus:outline-none focus:border-[#C81E2B]"
                >
                  <option value={38400}>38400 bps (Standard ELM327)</option>
                  <option value={115200}>115200 bps (High-Speed FTDI / STN)</option>
                  <option value={9600}>9600 bps (Legacy Clone)</option>
                </select>
              </div>
            )}

            {selectedMode === 'ws-j2534-minivci' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Bridge Target (AUTO = J2534, or COMx)
                </label>
                <input
                  type="text"
                  value={targetComPort}
                  onChange={(e) => setTargetComPort(e.target.value)}
                  placeholder="AUTO or COM4"
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 font-mono focus:outline-none focus:border-[#C81E2B]"
                />
              </div>
            )}
          </div>

          {selectedMode === 'ws-j2534-minivci' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Windows 7+ Local Bridge Socket
              </label>
              <input
                type="text"
                value={wsUrl}
                onChange={(e) => setWsUrl(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 font-mono focus:outline-none focus:border-[#C81E2B]"
              />
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-md border border-red-200 bg-red-50 flex items-start gap-2.5 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={connecting}
              className="px-5 py-2 text-sm font-medium text-white bg-[#C81E2B] hover:bg-[#A91823] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {connecting ? 'Initializing K-Line...' : 'Connect to Vehicle'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
