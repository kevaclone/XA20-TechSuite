import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  RefreshCw,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import { DtcRecord, EcuId } from '../types/obd';
import { RAV4_ECUS } from '../data/rav4Database';
import { ACA20_DTC_DATABASE, DtcKnowledgeEntry } from '../data/dtcDatabase';

interface TroubleCodesViewProps {
  dtcs: DtcRecord[];
  connected: boolean;
  onScanDtcs: () => Promise<void>;
  onClearDtcs: () => Promise<void>;
}

type SubView = 'scan' | 'database';

export const TroubleCodesView: React.FC<TroubleCodesViewProps> = ({
  dtcs,
  connected,
  onScanDtcs,
  onClearDtcs,
}) => {
  const [subView, setSubView] = useState<SubView>('scan');
  const [scanning, setScanning] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string | null>(dtcs[0]?.code ?? null);

  // Database browser state
  const [dbSearch, setDbSearch] = useState('');
  const [dbEcuFilter, setDbEcuFilter] = useState<EcuId | 'ALL'>('ALL');
  const [dbSeverityFilter, setDbSeverityFilter] = useState<'ALL' | 'Critical' | 'Moderate' | 'Advisory'>('ALL');
  const [selectedDbCode, setSelectedDbCode] = useState<string>(ACA20_DTC_DATABASE[0].code);

  const activeDtc = dtcs.find((d) => d.code === selectedCode) ?? dtcs[0] ?? null;
  const activeDtcKb = useMemo(
    () => (activeDtc ? ACA20_DTC_DATABASE.find((k) => k.code === activeDtc.code) : undefined),
    [activeDtc]
  );

  const filteredDb = useMemo(() => {
    return ACA20_DTC_DATABASE.filter((entry) => {
      if (dbEcuFilter !== 'ALL' && entry.ecuId !== dbEcuFilter) return false;
      if (dbSeverityFilter !== 'ALL' && entry.severity !== dbSeverityFilter) return false;
      if (dbSearch.trim()) {
        const q = dbSearch.toLowerCase();
        return (
          entry.code.toLowerCase().includes(q) ||
          entry.title.toLowerCase().includes(q) ||
          entry.system.toLowerCase().includes(q) ||
          entry.symptoms.toLowerCase().includes(q) ||
          entry.causes.some((c) => c.toLowerCase().includes(q)) ||
          entry.fixes.some((f) => f.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [dbEcuFilter, dbSeverityFilter, dbSearch]);

  const activeDbEntry: DtcKnowledgeEntry | null =
    filteredDb.find((e) => e.code === selectedDbCode) ?? filteredDb[0] ?? null;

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

  const openInDatabase = (code: string) => {
    setDbEcuFilter('ALL');
    setDbSeverityFilter('ALL');
    setDbSearch('');
    setSelectedDbCode(code);
    setSubView('database');
  };

  return (
    <div className="space-y-5">
      {/* Header & Mode Switch */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Diagnostic Trouble Codes &amp; Repair Database
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Scan vehicle modules or look up 2004–2005 RAV4 ACA20 fault causes, known ECM/U140F issues, and repair steps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setSubView('scan')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                subView === 'scan'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Active Vehicle Scan ({dtcs.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('database')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                subView === 'database'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Trouble Code Database ({ACA20_DTC_DATABASE.length})
            </button>
          </div>

          {subView === 'scan' && (
            <>
              <button
                type="button"
                disabled={!connected || scanning}
                onClick={handleScan}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
                {scanning ? 'Scanning ECUs...' : 'Re-Scan Modules'}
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
                  <span className="text-xs font-medium text-red-900">
                    Reset MIL &amp; readiness monitors?
                  </span>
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
            </>
          )}
        </div>
      </div>

      {/* VIEW 1: ACTIVE VEHICLE SCAN */}
      {subView === 'scan' && (
        <>
          {dtcs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-3" />
              <h2 className="text-base font-semibold text-slate-900">No Trouble Codes Stored</h2>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                All 6 scanned ACA20 control modules report zero stored or pending diagnostic trouble codes.
              </p>
              <button
                type="button"
                onClick={() => setSubView('database')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Browse Trouble Code Database
              </button>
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
                      <div className="font-mono text-lg font-bold text-slate-900">
                        {activeDtc.code}
                      </div>
                      <div className="text-sm font-medium text-slate-800 mt-0.5">
                        {activeDtc.description}
                      </div>
                    </div>
                    <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-slate-700 mb-2">
                      ACA20 Root Causes
                    </h3>
                    <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                      {(activeDtcKb?.causes ?? activeDtc.possibleCauses).map((cause, idx) => (
                        <li key={idx}>{cause}</li>
                      ))}
                    </ul>
                  </div>

                  {activeDtcKb && (
                    <div className="pt-3 border-t border-slate-200">
                      <h3 className="text-xs font-semibold text-slate-700 mb-2">
                        Recommended Fixes &amp; Verification
                      </h3>
                      <ol className="space-y-1.5 text-xs text-slate-700 list-decimal pl-4">
                        {activeDtcKb.fixes.map((fix, idx) => (
                          <li key={idx}>{fix}</li>
                        ))}
                      </ol>
                      <button
                        type="button"
                        onClick={() => openInDatabase(activeDtc.code)}
                        className="mt-3 text-xs font-medium text-[#C81E2B] hover:underline"
                      >
                        Open full {activeDtc.code} entry in Database
                      </button>
                    </div>
                  )}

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
        </>
      )}

      {/* VIEW 2: TROUBLE CODE DATABASE */}
      {subView === 'database' && (
        <div className="space-y-4">
          {/* Filter & Search Bar */}
          <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDbEcuFilter('ALL')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  dbEcuFilter === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                All Modules
              </button>
              {RAV4_ECUS.filter((ecu) =>
                ACA20_DTC_DATABASE.some((entry) => entry.ecuId === ecu.id)
              ).map((ecu) => (
                <button
                  key={ecu.id}
                  type="button"
                  onClick={() => setDbEcuFilter(ecu.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    dbEcuFilter === ecu.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {ecu.shortName}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={dbSeverityFilter}
                onChange={(e) =>
                  setDbSeverityFilter(
                    e.target.value as 'ALL' | 'Critical' | 'Moderate' | 'Advisory'
                  )
                }
                aria-label="Filter by severity"
                className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:border-slate-500"
              >
                <option value="ALL">All Severities</option>
                <option value="Critical">Critical</option>
                <option value="Moderate">Moderate</option>
                <option value="Advisory">Advisory</option>
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dbSearch}
                  onChange={(e) => setDbSearch(e.target.value)}
                  placeholder="Search code (e.g. P0750), symptom, or fix..."
                  className="h-8 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 w-72 focus:outline-none focus:border-[#C81E2B]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Code Directory List */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden max-h-[620px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                  <tr className="text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Code</th>
                    <th className="py-2.5 px-3">System</th>
                    <th className="py-2.5 px-3">Severity</th>
                    <th className="py-2.5 px-4">Fault Title</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredDb.map((entry) => {
                    const selected = activeDbEntry?.code === entry.code;
                    return (
                      <tr
                        key={entry.code}
                        onClick={() => setSelectedDbCode(entry.code)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-sm font-semibold text-slate-900 whitespace-nowrap">
                          {entry.code}
                        </td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                          {entry.system}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              entry.severity === 'Critical'
                                ? 'text-red-700'
                                : entry.severity === 'Moderate'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {entry.severity}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-800">{entry.title}</td>
                      </tr>
                    );
                  })}
                  {filteredDb.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-sm text-slate-500">
                        No trouble codes match your search query.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Repair & Cause Detail Sheet */}
            {activeDbEntry && (
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                <div className="pb-4 border-b border-slate-200">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-2xl font-bold text-slate-900">
                      {activeDbEntry.code}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        activeDbEntry.severity === 'Critical'
                          ? 'text-red-700'
                          : activeDbEntry.severity === 'Moderate'
                          ? 'text-amber-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {activeDbEntry.severity} Priority
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 mt-1">
                    {activeDbEntry.title}
                  </h2>
                  <div className="text-xs text-slate-500 mt-1">
                    {RAV4_ECUS.find((e) => e.id === activeDbEntry.ecuId)?.name} · {activeDbEntry.system}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-700 mb-1.5">
                    Typical ACA20 Symptoms
                  </h3>
                  <p className="text-sm text-slate-700 leading-relaxed">{activeDbEntry.symptoms}</p>
                </div>

                <div className="pt-3 border-t border-slate-200">
                  <h3 className="text-xs font-semibold text-slate-700 mb-2">
                    Common Causes (2AZ-FE / U140F / XA20)
                  </h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                    {activeDbEntry.causes.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-200">
                  <h3 className="text-xs font-semibold text-slate-700 mb-2">
                    Diagnostic Verification &amp; Recommended Fix
                  </h3>
                  <ol className="space-y-2 text-sm text-slate-800 list-decimal pl-5">
                    {activeDbEntry.fixes.map((f, idx) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ol>
                </div>

                {activeDbEntry.techsuiteAction && (
                  <div className="pt-3 border-t border-slate-200 flex items-center gap-2.5 text-xs text-slate-700">
                    <Wrench className="w-4 h-4 text-[#C81E2B] shrink-0" />
                    <span>
                      <strong>Related XA20 TechSuite Tool:</strong> {activeDbEntry.techsuiteAction}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
