import React, { useState } from 'react';
import { Download, Send, Terminal, Trash2 } from 'lucide-react';
import { BusFrame, EcuId } from '../types/obd';
import { RAV4_ECUS } from '../data/rav4Database';
import {
  WIN7_BATCH_LAUNCHER,
  WIN7_BRIDGE_PYTHON,
  WIN7_README_TEXT,
  downloadTextFile,
} from '../utils/win7BridgeFiles';

interface Win7BridgeViewProps {
  frames: BusFrame[];
  connected: boolean;
  onSendManualFrame: (rawHex: string, ecuId: EcuId) => Promise<void>;
  onClearFrames: () => void;
}

export const Win7BridgeView: React.FC<Win7BridgeViewProps> = ({
  frames,
  connected,
  onSendManualFrame,
  onClearFrames,
}) => {
  const [targetEcu, setTargetEcu] = useState<EcuId>('ECM_ECT');
  const [manualCmd, setManualCmd] = useState('010C');
  const [sending, setSending] = useState(false);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCmd.trim() || !connected) return;
    setSending(true);
    try {
      await onSendManualFrame(manualCmd, targetEcu);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Windows 7+ J2534 MINI-VCI Bridge &amp; K-Line Terminal
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Download the zero-dependency Windows 7 SP1+ PassThru bridge for XHorse MVCI32.dll or Bluetooth COM ports.
          </p>
        </div>
      </div>

      {/* Native C++ Visual Studio Build Option */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Native C++17 Visual Studio Solution (Zero Node.js / Zero Python)
          </h2>
          <span className="font-mono text-xs text-slate-600">cpp\XA20TechSuite.sln</span>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          For a standalone Windows 7 SP1+ desktop executable with no Node.js or Python installation, open{' '}
          <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">cpp\XA20TechSuite.sln</span>{' '}
          in Visual Studio (2019 or 2022 with Desktop C++), select{' '}
          <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">Release | Win32</span>, and press{' '}
          <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">Ctrl+Shift+B</span>. The resulting{' '}
          <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">XA20TechSuite.exe</span>{' '}
          loads 32-bit <span className="font-mono text-xs">MVCI32.dll</span> and Bluetooth <span className="font-mono text-xs">COMx</span> ports natively via Win32.
        </p>
      </div>

      {/* Downloadable Windows 7+ Driver Bridge Package */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Windows 7 SP1 / 8 / 10 / 11 Local Hardware Bridge
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Web browsers cannot directly load 32-bit Windows J2534 kernel drivers such as{' '}
              <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">MVCI32.dll</span>.
              Place the three files on the right into one folder on your Windows 7+ laptop and run{' '}
              <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">run_bridge_win7.bat</span>{' '}
              to bridge your MINI-VCI cable or paired Bluetooth COM port to this console on{' '}
              <span className="font-mono text-xs">ws://127.0.0.1:2534</span>.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-xs text-slate-700">
              <div className="border-t border-slate-200 pt-2.5">
                <div className="font-semibold text-slate-900">J2534 MINI-VCI USB Cable</div>
                <p className="text-slate-600 mt-1">
                  Auto-discovers <span className="font-mono">PassThruSupport.04.04</span> in Windows Registry and executes native 5-baud ISO 9141-2 / KWP2000 init at 10,400 baud. Requires 32-bit Python 3.8+ (x86).
                </p>
              </div>
              <div className="border-t border-slate-200 pt-2.5">
                <div className="font-semibold text-slate-900">Bluetooth ELM327 on Win7</div>
                <p className="text-slate-600 mt-1">
                  Includes a native Win32 <span className="font-mono">CreateFileW(&quot;\\.\COMx&quot;)</span> SPP driver so Bluetooth adapters work on Windows 7 without Chrome Web Serial or pip packages.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-2.5">
            <button
              type="button"
              onClick={() => downloadTextFile('rav4_win7_bridge.py', WIN7_BRIDGE_PYTHON)}
              className="w-full flex items-center justify-between px-4 py-2.5 text-left bg-slate-900 hover:bg-slate-800 text-white rounded-md transition-colors"
            >
              <div>
                <div className="text-xs font-semibold">1. rav4_win7_bridge.py</div>
                <div className="text-[11px] text-slate-300">
                  J2534 MVCI32.dll + Win32 COM + Standalone --cli
                </div>
              </div>
              <Download className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => downloadTextFile('run_bridge_win7.bat', WIN7_BATCH_LAUNCHER)}
              className="w-full flex items-center justify-between px-4 py-2.5 text-left bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 rounded-md transition-colors"
            >
              <div>
                <div className="text-xs font-semibold">2. run_bridge_win7.bat</div>
                <div className="text-[11px] text-slate-500">
                  Windows 7+ 32-bit Python Auto-Launcher
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-600 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => downloadTextFile('README_WIN7.txt', WIN7_README_TEXT)}
              className="w-full flex items-center justify-between px-4 py-2.5 text-left bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 rounded-md transition-colors"
            >
              <div>
                <div className="text-xs font-semibold">3. README_WIN7.txt</div>
                <div className="text-[11px] text-slate-500">
                  Driver, COM Port &amp; Python 3.8.10 x86 Instructions
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-600 shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* Live ISO 9141-2 / KWP2000 Hex Bus Monitor */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-slate-700" />
            <h2 className="text-xs font-semibold text-slate-900">
              ISO 9141-2 / KWP2000 Protocol Bus Monitor
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <form onSubmit={handleSend} className="flex items-center gap-2">
              <select
                value={targetEcu}
                onChange={(e) => setTargetEcu(e.target.value as EcuId)}
                aria-label="Target ECU for raw frame"
                className="h-8 px-2 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
              >
                {RAV4_ECUS.map((ecu) => (
                  <option key={ecu.id} value={ecu.id}>
                    0x{ecu.addressHex} · {ecu.shortName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={manualCmd}
                onChange={(e) => setManualCmd(e.target.value)}
                placeholder="Hex payload e.g. 21 81"
                className="h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 w-40 focus:outline-none focus:border-[#C81E2B]"
              />
              <button
                type="submit"
                disabled={!connected || sending}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-[#C81E2B] hover:bg-[#A91823] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-3 h-3" />
                Send
              </button>
            </form>

            <button
              type="button"
              onClick={onClearFrames}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 bg-white rounded-md whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 font-mono text-xs">
          {frames.length === 0 ? (
            <div className="py-10 text-center text-slate-500 font-sans">
              Connect an interface or send a command to inspect live K-Line hex frames.
            </div>
          ) : (
            frames.map((f) => (
              <div key={f.id} className="px-4 py-2 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 hover:bg-slate-50">
                <span className="text-slate-400 tabular-nums shrink-0">{f.timestamp}</span>
                <span
                  className={`font-semibold w-10 shrink-0 ${
                    f.direction === 'TX'
                      ? 'text-[#C81E2B]'
                      : f.direction === 'RX'
                      ? 'text-emerald-700'
                      : f.direction === 'ERR'
                      ? 'text-red-700'
                      : 'text-slate-600'
                  }`}
                >
                  {f.direction}
                </span>
                <span className="text-slate-500 w-14 shrink-0">{f.ecuAddress}</span>
                <span className="text-slate-900 font-medium min-w-[200px]">{f.payloadHex}</span>
                <span className="text-slate-500 font-sans truncate">{f.decoded}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
