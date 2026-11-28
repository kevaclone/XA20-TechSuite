import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { CustomizeParameter, EcuId } from '../types/obd';
import { RAV4_ECUS } from '../data/rav4Database';
import { downloadTextFile } from '../utils/win7BridgeFiles';

interface CustomizeViewProps {
  parameters: CustomizeParameter[];
  selectedEcu: EcuId | 'ALL';
  onSelectEcu: (ecu: EcuId | 'ALL') => void;
  connected: boolean;
  onReadAllFromEcu: () => Promise<void>;
  onWriteParameter: (paramId: string, newValueHex: string) => Promise<void>;
  onRestoreDefaults: () => Promise<void>;
  onImportSnapshot: (updates: Record<string, string>) => void;
}

export const CustomizeView: React.FC<CustomizeViewProps> = ({
  parameters,
  selectedEcu,
  onSelectEcu,
  connected,
  onReadAllFromEcu,
  onWriteParameter,
  onRestoreDefaults,
  onImportSnapshot,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [pendingDrafts, setPendingDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [readingAll, setReadingAll] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    parameters.forEach((p) => {
      if (selectedEcu === 'ALL' || p.ecuId === selectedEcu) {
        set.add(p.category);
      }
    });
    return ['ALL', ...Array.from(set)];
  }, [parameters, selectedEcu]);

  const filtered = useMemo(() => {
    return parameters.filter((p) => {
      if (selectedEcu !== 'ALL' && p.ecuId !== selectedEcu) return false;
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.localIdHex.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [parameters, selectedEcu, categoryFilter, search]);

  const pendingCount = Object.entries(pendingDrafts).filter(([id, val]) => {
    const p = parameters.find((item) => item.id === id);
    return p && p.currentValueHex !== val;
  }).length;

  const handleReadAll = async () => {
    setReadingAll(true);
    setStatusBanner(null);
    try {
      await onReadAllFromEcu();
      setPendingDrafts({});
      setStatusBanner({
        type: 'success',
        message: 'All ACA20 customize parameters refreshed from ECU memory.',
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to read parameters.',
      });
    } finally {
      setReadingAll(false);
    }
  };

  const handleWriteSingle = async (param: CustomizeParameter) => {
    const nextVal = pendingDrafts[param.id] ?? param.currentValueHex;
    setBusyId(param.id);
    setStatusBanner(null);
    try {
      await onWriteParameter(param.id, nextVal);
      setPendingDrafts((prev) => {
        const copy = { ...prev };
        delete copy[param.id];
        return copy;
      });
      setStatusBanner({
        type: 'success',
        message: `Wrote "${param.name}" (Service 0x${param.kwpServiceWrite} Local ID 0x${param.localIdHex} = 0x${nextVal}).`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'ECU write failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleWriteAllPending = async () => {
    const entries = Object.entries(pendingDrafts).filter(([id, val]) => {
      const p = parameters.find((item) => item.id === id);
      return p && p.currentValueHex !== val;
    });
    if (entries.length === 0) return;

    setReadingAll(true);
    setStatusBanner(null);
    try {
      for (const [id, val] of entries) {
        await onWriteParameter(id, val);
      }
      setPendingDrafts({});
      setStatusBanner({
        type: 'success',
        message: `Committed ${entries.length} parameter change${entries.length > 1 ? 's' : ''} to vehicle EEPROM.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Batch ECU write interrupted.',
      });
    } finally {
      setReadingAll(false);
    }
  };

  const handleExportBackup = () => {
    const snapshot = {
      vehicle: '2004-2005 Toyota RAV4 ACA20 (2AZ-FE / U140F AWD)',
      exportedAt: new Date().toISOString(),
      values: Object.fromEntries(parameters.map((p) => [p.id, p.currentValueHex])),
    };
    downloadTextFile('rav4_aca20_ecu_backup.json', JSON.stringify(snapshot, null, 2));
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as { values?: Record<string, string> };
        if (parsed.values) {
          onImportSnapshot(parsed.values);
          setStatusBanner({
            type: 'success',
            message: 'Loaded parameter backup into pending staging. Review and commit to write to ECU.',
          });
          setPendingDrafts(parsed.values);
        }
      } catch {
        setStatusBanner({
          type: 'error',
          message: 'Invalid JSON backup file.',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            ECU Customize Parameters &amp; Reset Utilities
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Modify Main Body multiplex options, warning chimes, lighting timers, and 2AZ-FE / U140F learned values.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleReadAll}
            disabled={!connected || readingAll}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${readingAll ? 'animate-spin' : ''}`} />
            Read ECU Memory
          </button>

          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Backup JSON
          </button>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" />
            Restore Backup
            <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
          </label>

          <button
            type="button"
            onClick={onRestoreDefaults}
            disabled={!connected || readingAll}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Factory Defaults
          </button>

          {pendingCount > 0 && (
            <button
              type="button"
              onClick={handleWriteAllPending}
              disabled={!connected || readingAll}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#C81E2B] hover:bg-[#A91823] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              Write {pendingCount} Pending
            </button>
          )}
        </div>
      </div>

      {statusBanner && (
        <div
          className={`px-4 py-3 rounded-md border text-sm flex items-center justify-between gap-3 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{statusBanner.message}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-xs font-medium underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSelectEcu('ALL');
              setCategoryFilter('ALL');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              selectedEcu === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            All Modules
          </button>
          {RAV4_ECUS.filter((e) =>
            parameters.some((p) => p.ecuId === e.id)
          ).map((ecu) => (
            <button
              key={ecu.id}
              type="button"
              onClick={() => {
                onSelectEcu(ecu.id);
                setCategoryFilter('ALL');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedEcu === ecu.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {ecu.shortName}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by parameter category"
            className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:border-slate-500"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'ALL' ? 'All Categories' : cat}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter parameters or ID..."
              className="h-8 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 w-52 focus:outline-none focus:border-[#C81E2B]"
            />
          </div>
        </div>
      </div>

      {/* Parameter Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 tracking-wide">
                <th className="py-2.5 px-4">Parameter &amp; ECU</th>
                <th className="py-2.5 px-3 font-mono">KWP DID</th>
                <th className="py-2.5 px-3">Current ECU State</th>
                <th className="py-2.5 px-3">Target Setting</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.map((param) => {
                const ecu = RAV4_ECUS.find((e) => e.id === param.ecuId);
                const draftVal = pendingDrafts[param.id] ?? param.currentValueHex;
                const isDirty = draftVal !== param.currentValueHex;
                const isDefault = param.currentValueHex === param.defaultValueHex;
                const currentOpt = param.options.find((o) => o.valueHex === param.currentValueHex);

                return (
                  <tr key={param.id} className="hover:bg-slate-50/70 transition-colors align-top">
                    <td className="py-3.5 px-4 max-w-md">
                      <div className="font-medium text-slate-900">{param.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {ecu?.shortName} · {param.category}
                      </div>
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                        {param.description}
                      </p>
                      {param.cautionNote && (
                        <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>{param.cautionNote}</span>
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      <div>0x{ecu?.addressHex} · {param.kwpServiceRead}/{param.kwpServiceWrite}</div>
                      <div className="text-slate-400 mt-0.5">
                        LID {param.localIdHex} · Mask {param.bitMaskHex}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-xs">
                      <div className="font-medium text-slate-900">
                        {currentOpt?.label ?? `0x${param.currentValueHex}`}
                      </div>
                      <div className="text-slate-500 font-mono mt-0.5">
                        Raw 0x{param.currentValueHex} · {isDefault ? 'Factory' : 'Customized'}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 min-w-[230px]">
                      <select
                        value={draftVal}
                        onChange={(e) =>
                          setPendingDrafts((prev) => ({
                            ...prev,
                            [param.id]: e.target.value,
                          }))
                        }
                        aria-label={`Select value for ${param.name}`}
                        className={`w-full h-9 px-2.5 text-xs bg-white border rounded-md text-slate-900 focus:outline-none ${
                          isDirty
                            ? 'border-[#C81E2B] ring-1 ring-[#C81E2B]/20'
                            : 'border-slate-300'
                        }`}
                      >
                        {param.options.map((opt) => (
                          <option key={opt.valueHex} value={opt.valueHex}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!connected || busyId === param.id || (!isDirty && param.controlType !== 'utility')}
                        onClick={() => handleWriteSingle(param)}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          param.controlType === 'utility'
                            ? 'bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40'
                            : isDirty
                            ? 'bg-[#C81E2B] text-white hover:bg-[#A91823] disabled:opacity-40'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        {busyId === param.id
                          ? 'Writing...'
                          : param.controlType === 'utility'
                          ? 'Execute'
                          : 'Write to ECU'}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                    No customize parameters match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
