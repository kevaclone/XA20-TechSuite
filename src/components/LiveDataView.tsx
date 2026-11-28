import React, { useMemo, useState } from 'react';
import { Download, Pause, Play, Search } from 'lucide-react';
import { LivePidDefinition, LivePidSample } from '../types/obd';
import { downloadTextFile } from '../utils/win7BridgeFiles';

interface LiveDataViewProps {
  pids: LivePidDefinition[];
  samples: Record<string, LivePidSample[]>;
  streaming: boolean;
  connected: boolean;
  onToggleStreaming: () => void;
}

export const LiveDataView: React.FC<LiveDataViewProps> = ({
  pids,
  samples,
  streaming,
  connected,
  onToggleStreaming,
}) => {
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [chartedIds, setChartedIds] = useState<string[]>([
    'eng_rpm',
    'u140f_atf_temp',
    'eng_maf',
  ]);

  const groups = [
    'ALL',
    'Engine 2AZ-FE',
    'Transaxle U140F',
    'AWD / VSC / ABS',
    'Electrical & Body',
  ];

  const filteredPids = useMemo(() => {
    return pids.filter((p) => {
      if (groupFilter !== 'ALL' && p.group !== groupFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.shortName.toLowerCase().includes(q) ||
          p.pidHex.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [pids, groupFilter, search]);

  const toggleChartPid = (id: string) => {
    setChartedIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : prev.length >= 4
        ? [...prev.slice(1), id]
        : [...prev, id]
    );
  };

  const handleExportCsv = () => {
    const header = ['Timestamp', ...pids.map((p) => `${p.shortName} (${p.unit})`)].join(',');
    const maxLen = Math.max(0, ...pids.map((p) => (samples[p.id] || []).length));
    const rows: string[] = [header];
    for (let i = 0; i < maxLen; i++) {
      const firstPidWithSample = pids.find((p) => samples[p.id]?.[i]);
      const ts = firstPidWithSample
        ? new Date(samples[firstPidWithSample.id][i].timestamp).toISOString()
        : '';
      const cols = pids.map((p) => {
        const s = samples[p.id]?.[i];
        return s ? s.value.toFixed(p.decimals) : '';
      });
      rows.push([ts, ...cols].join(','));
    }
    downloadTextFile('rav4_aca20_datalog.csv', rows.join('\n'));
  };

  // Build SVG polylines normalized 0..100 for each charted PID
  const chartW = 880;
  const chartH = 190;

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Live Data Stream (2AZ-FE &amp; U140F)
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Real-time OBD-II Mode 01 and Toyota KWP2000 Mode 21 telemetry over ISO 9141-2.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            disabled={!connected}
            onClick={onToggleStreaming}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
              streaming
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-[#C81E2B] text-white hover:bg-[#A91823]'
            }`}
          >
            {streaming ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {streaming ? 'Pause Stream' : 'Resume Stream'}
          </button>
        </div>
      </div>

      {/* Multi-Channel Live Oscilloscope */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="text-xs font-semibold text-slate-800">
            Multi-Trace Telemetry Plotter (Select up to 4 rows below)
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            {chartedIds.map((id) => {
              const p = pids.find((x) => x.id === id);
              if (!p) return null;
              const latest = samples[id]?.[samples[id].length - 1];
              return (
                <div key={id} className="flex items-center gap-1.5 font-mono tabular-nums">
                  <span
                    className="w-2.5 h-2.5 rounded-xs inline-block"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="text-slate-600">{p.shortName}:</span>
                  <span className="font-semibold text-slate-900">
                    {latest ? `${latest.value.toFixed(p.decimals)} ${p.unit}` : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="w-full overflow-hidden rounded-md border border-slate-200 bg-[#FAFBFD]">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-48 block"
            preserveAspectRatio="none"
          >
            {[0.25, 0.5, 0.75].map((ratio) => (
              <line
                key={ratio}
                x1={0}
                y1={chartH * ratio}
                x2={chartW}
                y2={chartH * ratio}
                stroke="#E2E8F0"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
            ))}
            {chartedIds.map((id) => {
              const p = pids.find((x) => x.id === id);
              const pts = samples[id] || [];
              if (!p || pts.length < 2) return null;
              const range = Math.max(1, p.max - p.min);
              const polyline = pts
                .map((s, idx) => {
                  const x = (idx / Math.max(1, 39)) * chartW;
                  const norm = Math.min(1, Math.max(0, (s.value - p.min) / range));
                  const y = chartH - 12 - norm * (chartH - 24);
                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                })
                .join(' ');
              return (
                <polyline
                  key={id}
                  fill="none"
                  stroke={p.color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  points={polyline}
                />
              );
            })}
          </svg>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroupFilter(g)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                groupFilter === g
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {g === 'ALL' ? 'All Systems' : g}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PID or sensor..."
            className="h-8 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 w-56 focus:outline-none focus:border-[#C81E2B]"
          />
        </div>
      </div>

      {/* PID Data Grid */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Plot</th>
                <th className="py-2.5 px-3">Parameter Name</th>
                <th className="py-2.5 px-3">Subsystem</th>
                <th className="py-2.5 px-3 font-mono">Mode / PID</th>
                <th className="py-2.5 px-4 text-right">Live Value</th>
                <th className="py-2.5 px-4 text-right">Min / Max Observed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredPids.map((pid) => {
                const list = samples[pid.id] || [];
                const latest = list[list.length - 1];
                const minObs = list.length ? Math.min(...list.map((s) => s.value)) : null;
                const maxObs = list.length ? Math.max(...list.map((s) => s.value)) : null;
                const isCharted = chartedIds.includes(pid.id);

                return (
                  <tr
                    key={pid.id}
                    onClick={() => toggleChartPid(pid.id)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors h-10"
                  >
                    <td className="py-2 px-4 w-12">
                      <input
                        type="checkbox"
                        checked={isCharted}
                        onChange={() => {}}
                        aria-label={`Plot ${pid.name}`}
                        className="accent-[#C81E2B] w-3.5 h-3.5"
                      />
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-900">{pid.name}</td>
                    <td className="py-2 px-3 text-xs text-slate-500">{pid.group}</td>
                    <td className="py-2 px-3 font-mono text-xs text-slate-500">
                      0x{pid.modeHex} {pid.pidHex}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {latest ? `${latest.value.toFixed(pid.decimals)} ${pid.unit}` : '—'}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-xs text-slate-500">
                      {minObs !== null && maxObs !== null
                        ? `${minObs.toFixed(pid.decimals)} / ${maxObs.toFixed(pid.decimals)} ${pid.unit}`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
