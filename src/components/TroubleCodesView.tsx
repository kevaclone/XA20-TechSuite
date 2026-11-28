import React, { useState } from 'react';
import { CheckCircle2, RefreshCw, Trash2, AlertCircle } from 'lucide-react';
import { DtcRecord } from '../types/obd';
import { RAV4_ECUS } from '../data/rav4Database';

interface TroubleCodesViewProps {
  dtcs: DtcRecord[];
  connected: boolean;
  onScanDtcs: () => Promise<void>;
  onClearDtcs: () => Promise<void>;
}

export const TroubleCodesView: React.FC<TroubleCodesViewProps> = ({
  dtcs,
  connected,
  onScanDtcs,
  onClearDtcs,
}) => {
  const [scanning, setScanning] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string | null>(dtcs[0]?.code ?? null);

  const activeDtc = dtcs.find((d) => d.code === selectedCode) ?? dtcs[0] ?? null;

  const handleScan = async () => {
    setScanning(true);
    try {
      await onScanDtcs();
    } finally {
      setScanning(false);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearDtcs();
      setConfirmClear(false);
      setSelectedCode(null);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Diagnostic Trouble Codes &amp; Freeze Frame
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Scan stored, pending, and history DTCs across Engine/ECT, ABS/VSC/TRAC, Body, SRS, and Immobilizer.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={!connected || scanning}
            onClick={handleScan}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning ECUs...' : 'Re-Scan All Modules'}
          </button>

          {!confirmClear ? (
            <button
              type="button"
              disabled={!connected || dtcs.length === 0 || clearing}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#C81E2B] hover:bg-[#A91823] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear DTCs (Mode 04)
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-md px-3 py-1.5">
              <span className="text-xs font-medium text-red-900">Reset MIL &amp; readiness monitors?</span>
              <button
                type="button"
                onClick={handleClear}
                disabled={clearing}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-[#C81E2B] rounded hover:bg-[#A91823] whitespace-nowrap"
              >
                {clearing ? 'Clearing...' : 'Confirm Clear'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {dtcs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">No Trouble Codes Stored</h2>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            All 6 scanned ACA20 control modules report zero stored or pending diagnostic trouble codes.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* DTC Table */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-3">Module</th>
                  <th className="py-2.5 px-3">State</th>
                  <th className="py-2.5 px-4">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {dtcs.map((d) => {
                  const ecu = RAV4_ECUS.find((e) => e.id === d.ecuId);
                  const active = activeDtc?.code === d.code;
                  return (
                    <tr
                      key={d.code}
                      onClick={() => setSelectedCode(d.code)}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {d.code}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {ecu?.shortName}
                      </td>
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            d.status === 'Pending'
                              ? 'text-amber-700'
                              : d.status === 'Permanent'
                              ? 'text-red-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {d.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-800">{d.description}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Detail & Freeze Frame */}
          {activeDtc && (
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <div className="font-mono text-lg font-bold text-slate-900">{activeDtc.code}</div>
                  <div className="text-sm font-medium text-slate-800 mt-0.5">
                    {activeDtc.description}
                  </div>
                </div>
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-700 mb-2">
                  ACA20 Diagnostic Notes &amp; Common Causes
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                  {activeDtc.possibleCauses.map((cause, idx) => (
                    <li key={idx}>{cause}</li>
                  ))}
                </ul>
              </div>

              {activeDtc.freezeFrame && (
                <div className="pt-3 border-t border-slate-200">
                  <h3 className="text-xs font-semibold text-slate-700 mb-2.5">
                    Mode 02 Freeze Frame Snapshot
                  </h3>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Engine Speed</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {activeDtc.freezeFrame.rpm} rpm
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Vehicle Speed</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {activeDtc.freezeFrame.vehicleSpeedKmh} km/h
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Coolant (ECT)</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {activeDtc.freezeFrame.coolantTempC} °C
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">U140F ATF Temp</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {activeDtc.freezeFrame.atfTempC} °C
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Calc Load</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {activeDtc.freezeFrame.calcLoadPct} %
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">STFT / LTFT B1</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {activeDtc.freezeFrame.stftB1Pct}% / {activeDtc.freezeFrame.ltftB1Pct}%
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
