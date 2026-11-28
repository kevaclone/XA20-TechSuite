import React, { useCallback, useEffect, useState } from 'react';
import {
  ActiveTestDefinition,
  AdapterMode,
  BusFrame,
  ConnectionStatus,
  CustomizeParameter,
  DtcRecord,
  EcuId,
  LivePidSample,
  ProtocolType,
} from './types/obd';
import {
  DEFAULT_VEHICLE_PROFILE,
  INITIAL_CUSTOMIZE_PARAMETERS,
  INITIAL_DTCS,
  RAV4_ACTIVE_TESTS,
  RAV4_ECUS,
  RAV4_LIVE_PIDS,
} from './data/rav4Database';
import { obdTransport } from './obd/transport';
import { ConnectModal } from './components/ConnectModal';
import { CustomizeView } from './components/CustomizeView';
import { LiveDataView } from './components/LiveDataView';
import { ActiveTestsView } from './components/ActiveTestsView';
import { TroubleCodesView } from './components/TroubleCodesView';
import { Win7BridgeView } from './components/Win7BridgeView';

type WorkspaceTab = 'customize' | 'livedata' | 'activetests' | 'dtcs' | 'bridge';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('customize');
  const [selectedEcu, setSelectedEcu] = useState<EcuId | 'ALL'>('ALL');
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  const [connection, setConnection] = useState<ConnectionStatus>({
    connected: false,
    mode: 'ws-j2534-minivci',
    protocol: 'ISO9141-2',
    portOrDeviceName: 'Not Connected',
    adapterFirmware: '—',
    batteryVoltage: 12.6,
    ignitionOn: true,
    engineRunning: false,
  });

  const [parameters, setParameters] = useState<CustomizeParameter[]>(INITIAL_CUSTOMIZE_PARAMETERS);
  const [dtcs, setDtcs] = useState<DtcRecord[]>(INITIAL_DTCS);
  const [activeTestStates, setActiveTestStates] = useState<Record<string, string>>({});
  const [pidSamples, setPidSamples] = useState<Record<string, LivePidSample[]>>({});
  const [streaming, setStreaming] = useState<boolean>(true);
  const [busFrames, setBusFrames] = useState<BusFrame[]>([]);

  // Subscribe to protocol bus monitor frames
  useEffect(() => {
    const unsub = obdTransport.subscribeFrames((frame) => {
      setBusFrames((prev) => [frame, ...prev].slice(0, 200));
    });
    return unsub;
  }, []);

  // Poll live PIDs when connected and streaming
  useEffect(() => {
    if (!connection.connected || !streaming) return;

    let cancelled = false;
    const poll = async () => {
      // Poll all PIDs when on Live Data tab, or just battery voltage & RPM on other tabs
      const targetPids =
        activeTab === 'livedata'
          ? RAV4_LIVE_PIDS
          : RAV4_LIVE_PIDS.filter((p) => p.id === 'elec_batt_v' || p.id === 'eng_rpm');

      const now = Date.now();
      for (const pid of targetPids) {
        if (cancelled) return;
        try {
          const bytes = await obdTransport.readPidBytes(pid.ecuId, pid.modeHex, pid.pidHex);
          if (bytes.length > 0) {
            const val = pid.parseHex(bytes);
            if (!Number.isNaN(val)) {
              setPidSamples((prev) => {
                const existing = prev[pid.id] || [];
                const updated = [...existing, { timestamp: now, value: val }].slice(-40);
                return { ...prev, [pid.id]: updated };
              });
              if (pid.id === 'elec_batt_v') {
                setConnection((c) => ({ ...c, batteryVoltage: Number(val.toFixed(2)) }));
              }
              if (pid.id === 'eng_rpm') {
                setConnection((c) => ({ ...c, engineRunning: val > 350 }));
              }
            }
          }
        } catch {
          // keep polling remaining PIDs cleanly
        }
      }
    };

    poll();
    const interval = setInterval(poll, activeTab === 'livedata' ? 850 : 2500);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [connection.connected, streaming, activeTab]);

  const handleConnect = async (opts: {
    mode: AdapterMode;
    protocol: ProtocolType;
    baudRate: number;
    wsUrl: string;
    targetComPort: string;
  }) => {
    await obdTransport.connect(opts);
    setConnection({
      connected: true,
      mode: opts.mode,
      protocol: opts.protocol,
      portOrDeviceName: obdTransport.deviceName,
      adapterFirmware: obdTransport.adapterFirmware,
      batteryVoltage: 13.8,
      ignitionOn: true,
      engineRunning: opts.mode === 'simulator',
    });
  };

  const handleDisconnect = async () => {
    await obdTransport.disconnect();
    setConnection((prev) => ({
      ...prev,
      connected: false,
      portOrDeviceName: 'Not Connected',
      adapterFirmware: '—',
    }));
  };

  const handleReadAllParameters = useCallback(async () => {
    const updated: CustomizeParameter[] = [];
    for (const p of parameters) {
      const val = await obdTransport.readCustomizeParameter(
        p.ecuId,
        p.localIdHex,
        p.currentValueHex
      );
      updated.push({ ...p, currentValueHex: val });
    }
    setParameters(updated);
  }, [parameters]);

  const handleWriteParameter = useCallback(
    async (paramId: string, newValueHex: string) => {
      const target = parameters.find((p) => p.id === paramId);
      if (!target) return;
      await obdTransport.writeCustomizeParameter(
        target.ecuId,
        target.kwpServiceWrite,
        target.localIdHex,
        newValueHex,
        target.name
      );
      setParameters((prev) =>
        prev.map((p) =>
          p.id === paramId
            ? {
                ...p,
                currentValueHex: p.controlType === 'utility' ? '00' : newValueHex,
              }
            : p
        )
      );
    },
    [parameters]
  );

  const handleRestoreDefaults = useCallback(async () => {
    const nextParams: CustomizeParameter[] = [];
    for (const p of parameters) {
      if (p.controlType !== 'utility' && p.currentValueHex !== p.defaultValueHex) {
        await obdTransport.writeCustomizeParameter(
          p.ecuId,
          p.kwpServiceWrite,
          p.localIdHex,
          p.defaultValueHex,
          p.name
        );
      }
      nextParams.push({ ...p, currentValueHex: p.defaultValueHex });
    }
    setParameters(nextParams);
  }, [parameters]);

  const handleTriggerActiveTest = useCallback(
    async (test: ActiveTestDefinition, commandByteHex: string) => {
      await obdTransport.runActiveTest(
        test.ecuId,
        test.kwpLocalIdHex,
        commandByteHex,
        test.name
      );
      setActiveTestStates((prev) => ({ ...prev, [test.id]: commandByteHex }));
    },
    []
  );

  const handleResetAllActiveTests = useCallback(async () => {
    for (const test of RAV4_ACTIVE_TESTS) {
      const def = test.states.find((s) => s.isDefault)?.commandByteHex ?? '00';
      if ((activeTestStates[test.id] ?? def) !== def) {
        await obdTransport.runActiveTest(test.ecuId, test.kwpLocalIdHex, def, test.name);
      }
    }
    setActiveTestStates({});
  }, [activeTestStates]);

  const handleScanDtcs = useCallback(async () => {
    await obdTransport.sendRawCommand('03', 'ECM_ECT');
    await obdTransport.sendRawCommand('18 00 FF 00', 'ABS_VSC');
    await obdTransport.sendRawCommand('18 00 FF 00', 'BODY');
  }, []);

  const handleClearDtcs = useCallback(async () => {
    await obdTransport.clearAllDtcs();
    setDtcs([]);
  }, []);

  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'customize', label: 'Customize' },
    { id: 'livedata', label: 'Live Data' },
    { id: 'activetests', label: 'Active Tests' },
    { id: 'dtcs', label: 'Trouble Codes' },
    { id: 'bridge', label: 'Win7 Bridge' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F5F7] text-slate-900">
      {/* Top Bar Contract: Brand wordmark — 5 nav links — 1 primary action */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('customize');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            XA20 TechSuite
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#C81E2B] text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            {connection.connected ? (
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConnectModalOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#C81E2B] hover:bg-[#A91823] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Connect Vehicle
              </button>
            )}
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <div className="md:hidden border-t border-slate-200 px-4 flex items-center gap-4 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-2.5 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'border-[#C81E2B] text-slate-900'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Workstation Canvas */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Sidebar (264px) */}
        <aside className="w-full lg:w-[264px] shrink-0 space-y-5">
          {/* Vehicle Identity */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div>
              <div className="text-xs font-semibold text-slate-500">Target Vehicle</div>
              <div className="text-sm font-semibold text-slate-900 mt-1">
                {DEFAULT_VEHICLE_PROFILE.years} Toyota RAV4 ({DEFAULT_VEHICLE_PROFILE.chassis})
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                {DEFAULT_VEHICLE_PROFILE.engine}
              </div>
              <div className="text-xs text-slate-600">
                {DEFAULT_VEHICLE_PROFILE.transaxle}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">VIN</span>
                <span className="font-mono text-slate-800">{DEFAULT_VEHICLE_PROFILE.vin}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Bus Link</span>
                <span
                  className={`font-medium ${
                    connection.connected ? 'text-emerald-700' : 'text-slate-600'
                  }`}
                >
                  {connection.connected ? 'Online' : 'Offline'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Protocol</span>
                <span className="font-mono text-slate-800">{connection.protocol}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Battery</span>
                <span className="font-mono tabular-nums text-slate-800">
                  {connection.connected ? `${connection.batteryVoltage.toFixed(2)} V` : '—'}
                </span>
              </div>
            </div>

            {connection.connected && (
              <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-500">
                <div className="truncate font-medium text-slate-700">
                  {connection.portOrDeviceName}
                </div>
                <div className="font-mono truncate mt-0.5">{connection.adapterFirmware}</div>
              </div>
            )}
          </div>

          {/* Control Module Tree */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">ACA20 Control Modules</span>
              <button
                type="button"
                onClick={() => setSelectedEcu('ALL')}
                className="text-[11px] font-medium text-[#C81E2B] hover:underline"
              >
                Show All
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {RAV4_ECUS.map((ecu) => {
                const isSelected = selectedEcu === ecu.id;
                const ecuDtcCount = dtcs.filter((d) => d.ecuId === ecu.id).length;
                return (
                  <button
                    key={ecu.id}
                    type="button"
                    onClick={() => {
                      setSelectedEcu(ecu.id);
                      if (activeTab !== 'customize' && activeTab !== 'dtcs') {
                        setActiveTab('customize');
                      }
                    }}
                    className={`w-full text-left px-4 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                      isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 truncate">
                        {ecu.shortName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        0x{ecu.addressHex} · {ecu.partNumber}
                      </div>
                    </div>
                    {ecuDtcCount > 0 && (
                      <span className="text-[11px] font-mono font-semibold text-amber-700 shrink-0">
                        {ecuDtcCount} DTC
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Main Workspace Viewport */}
        <main className="flex-1 min-w-0 w-full space-y-5">
          {!connection.connected && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  No OBD-II Interface Connected
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Connect your J2534 MINI-VCI cable (Windows 7+ Bridge), Bluetooth ELM327 adapter, or launch the ACA20 Bench Emulator to test parameter writes.
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    handleConnect({
                      mode: 'simulator',
                      protocol: 'ISO9141-2',
                      baudRate: 38400,
                      wsUrl: 'ws://127.0.0.1:2534',
                      targetComPort: 'AUTO',
                    })
                  }
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Launch Bench Emulator
                </button>
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#C81E2B] hover:bg-[#A91823] rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Connect Hardware
                </button>
              </div>
            </div>
          )}

          {activeTab === 'customize' && (
            <CustomizeView
              parameters={parameters}
              selectedEcu={selectedEcu}
              onSelectEcu={setSelectedEcu}
              connected={connection.connected}
              onReadAllFromEcu={handleReadAllParameters}
              onWriteParameter={handleWriteParameter}
              onRestoreDefaults={handleRestoreDefaults}
              onImportSnapshot={(updates) => {
                // Handled via pending drafts inside CustomizeView; keep parameters intact until committed
                void updates;
              }}
            />
          )}

          {activeTab === 'livedata' && (
            <LiveDataView
              pids={RAV4_LIVE_PIDS}
              samples={pidSamples}
              streaming={streaming}
              connected={connection.connected}
              onToggleStreaming={() => setStreaming((s) => !s)}
            />
          )}

          {activeTab === 'activetests' && (
            <ActiveTestsView
              tests={RAV4_ACTIVE_TESTS}
              activeStates={activeTestStates}
              connected={connection.connected}
              onTriggerTest={handleTriggerActiveTest}
              onResetAllTests={handleResetAllActiveTests}
            />
          )}

          {activeTab === 'dtcs' && (
            <TroubleCodesView
              dtcs={dtcs}
              connected={connection.connected}
              onScanDtcs={handleScanDtcs}
              onClearDtcs={handleClearDtcs}
            />
          )}

          {activeTab === 'bridge' && (
            <Win7BridgeView
              frames={busFrames}
              connected={connection.connected}
              onSendManualFrame={async (raw, ecu) => {
                await obdTransport.sendRawCommand(raw, ecu);
              }}
              onClearFrames={() => setBusFrames([])}
            />
          )}
        </main>
      </div>

      <ConnectModal
        open={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        onConnect={handleConnect}
        currentMode={connection.mode}
      />
    </div>
  );
}
