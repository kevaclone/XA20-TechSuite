import React, { useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { ActiveTestDefinition } from '../types/obd';
import { RAV4_ECUS } from '../data/rav4Database';

interface ActiveTestsViewProps {
  tests: ActiveTestDefinition[];
  activeStates: Record<string, string>;
  connected: boolean;
  onTriggerTest: (test: ActiveTestDefinition, commandByteHex: string) => Promise<void>;
  onResetAllTests: () => Promise<void>;
}

export const ActiveTestsView: React.FC<ActiveTestsViewProps> = ({
  tests,
  activeStates,
  connected,
  onTriggerTest,
  onResetAllTests,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeOverrideCount = tests.filter((t) => {
    const def = t.states.find((s) => s.isDefault)?.commandByteHex ?? '00';
    return (activeStates[t.id] ?? def) !== def;
  }).length;

  const handleStateClick = async (test: ActiveTestDefinition, cmdHex: string) => {
    setBusyId(test.id);
    setErrorMsg(null);
    try {
      await onTriggerTest(test, cmdHex);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to actuate component.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Bi-Directional Active Tests (KWP2000 Mode 0x30)
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Command relays, 2AZ-FE VVT-i &amp; EVAP valves, U140F shift/lock-up solenoids, and Body ECU actuators.
          </p>
        </div>

        <button
          type="button"
          disabled={!connected || activeOverrideCount === 0}
          onClick={onResetAllTests}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Release All Overrides ({activeOverrideCount})
        </button>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-md border border-red-200 bg-red-50 text-sm text-red-900">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {tests.map((test) => {
          const ecu = RAV4_ECUS.find((e) => e.id === test.ecuId);
          const defaultHex = test.states.find((s) => s.isDefault)?.commandByteHex ?? '00';
          const currentHex = activeStates[test.id] ?? defaultHex;
          const isOverridden = currentHex !== defaultHex;

          return (
            <div
              key={test.id}
              className={`bg-white border rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors ${
                isOverridden ? 'border-[#C81E2B]' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{test.name}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {ecu?.shortName} · {test.system} · <span className="font-mono">0x30 {test.kwpLocalIdHex}</span>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium whitespace-nowrap ${
                      isOverridden ? 'text-[#C81E2B]' : 'text-slate-500'
                    }`}
                  >
                    {isOverridden ? 'Active Override' : 'ECU Auto'}
                  </span>
                </div>

                <p className="text-xs text-slate-600 mt-2.5 leading-relaxed">{test.description}</p>

                <div className="mt-3 flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50/70 border border-amber-200/80 rounded-md px-2.5 py-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Condition: <strong>{test.safetyCondition.replace('_', ' ')}</strong> — {test.warningText}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                {test.states.map((st) => {
                  const selected = currentHex === st.commandByteHex;
                  return (
                    <button
                      key={st.commandByteHex}
                      type="button"
                      disabled={!connected || busyId === test.id}
                      onClick={() => handleStateClick(test, st.commandByteHex)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                        selected
                          ? st.isDefault
                            ? 'bg-slate-900 text-white'
                            : 'bg-[#C81E2B] text-white'
                          : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
