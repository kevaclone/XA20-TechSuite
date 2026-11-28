export type AdapterMode =
  | 'simulator'
  | 'webserial-elm327'
  | 'webbluetooth-elm327'
  | 'ws-j2534-minivci';

export type ProtocolType = 'ISO9141-2' | 'ISO14230-4-FAST' | 'ISO14230-4-5BAUD';

export type EcuId = 'ECM_ECT' | 'ABS_VSC' | 'BODY' | 'SRS' | 'COMBI' | 'IMMO';

export interface EcuModule {
  id: EcuId;
  name: string;
  shortName: string;
  addressHex: string;
  kwpHeaderHex: string;
  protocol: string;
  description: string;
  partNumber: string;
  calibrationId: string;
}

export type ParameterControlType = 'select' | 'toggle' | 'utility';

export interface ParameterOption {
  label: string;
  valueHex: string;
  description?: string;
}

export interface CustomizeParameter {
  id: string;
  ecuId: EcuId;
  category: string;
  name: string;
  description: string;
  kwpServiceRead: string; // e.g. "21"
  kwpServiceWrite: string; // e.g. "3B"
  localIdHex: string; // e.g. "81"
  byteIndex: number;
  bitMaskHex: string;
  controlType: ParameterControlType;
  defaultValueHex: string;
  currentValueHex: string;
  options: ParameterOption[];
  requiresIgnitionOnEngineOff: boolean;
  cautionNote?: string;
}

export interface LivePidDefinition {
  id: string;
  ecuId: EcuId;
  group: 'Engine 2AZ-FE' | 'Transaxle U140F' | 'AWD / VSC / ABS' | 'Electrical & Body';
  name: string;
  shortName: string;
  modeHex: string; // "01" or "21"
  pidHex: string;
  unit: string;
  min: number;
  max: number;
  decimals: number;
  color: string;
  parseHex: (bytes: number[]) => number;
}

export interface LivePidSample {
  timestamp: number;
  value: number;
}

export interface ActiveTestDefinition {
  id: string;
  ecuId: EcuId;
  name: string;
  system: string;
  description: string;
  kwpLocalIdHex: string;
  safetyCondition: 'KOEO' | 'KOER_IDLE' | 'KOEO_OR_IDLE';
  warningText: string;
  states: {
    label: string;
    commandByteHex: string;
    isDefault?: boolean;
  }[];
}

export interface DtcRecord {
  code: string;
  ecuId: EcuId;
  status: 'Stored' | 'Pending' | 'Permanent';
  description: string;
  possibleCauses: string[];
  freezeFrame?: {
    rpm: number;
    coolantTempC: number;
    vehicleSpeedKmh: number;
    calcLoadPct: number;
    stftB1Pct: number;
    ltftB1Pct: number;
    atfTempC: number;
  };
}

export interface BusFrame {
  id: string;
  timestamp: string;
  direction: 'TX' | 'RX' | 'INFO' | 'ERR';
  transport: string;
  ecuAddress: string;
  payloadHex: string;
  decoded: string;
}

export interface VehicleProfile {
  chassis: 'ACA20';
  years: '2004–2005';
  engine: '2AZ-FE 2.4L DOHC VVT-i';
  transaxle: 'U140F 4-Speed Automatic AWD';
  vin: string;
  odometerKm: number;
}

export interface ConnectionStatus {
  connected: boolean;
  mode: AdapterMode;
  protocol: ProtocolType;
  portOrDeviceName: string;
  adapterFirmware: string;
  batteryVoltage: number;
  ignitionOn: boolean;
  engineRunning: boolean;
}
