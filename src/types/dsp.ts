export type NodeCategory = 'source' | 'filter' | 'dsp' | 'decoder' | 'sink';

export type DspNodeKind =
  | 'rtl_source'
  | 'dc_agc'
  | 'freq_xlating_fir'
  | 'wbfm_demod'
  | 'nfm_demod'
  | 'am_demod'
  | 'audio_filter'
  | 'rds_decoder'
  | 'audio_sink'
  | 'fft_waterfall'
  | 'squelch'
  | 'iq_recorder';

export type PortSignalType = 'iq' | 'audio' | 'data';

export interface NodePort {
  id: string;
  label: string;
  direction: 'in' | 'out';
  signalType: PortSignalType;
  acceptsTypes?: PortSignalType[];
}

export interface DspNodeParams {
  // Source
  centerFreqHz?: number;
  sampleRateHz?: number;
  rfGainDb?: number | 'auto';
  ppmCorrection?: number;
  // DC Blocker & AGC
  agcLevel?: number; // 10..100
  // Freq Xlating FIR Filter
  bandwidthHz?: number;
  centerOffsetHz?: number;
  // WBFM / NFM / AM Demodulators
  demodEnabled?: boolean;
  deEmphasisUs?: 75 | 50 | 0;
  stereoMode?: boolean;
  nfmDeviationHz?: 2500 | 5000;
  amAgcEnabled?: boolean;
  // Audio Bandpass Filter
  audioHpfHz?: 0 | 100 | 300;
  audioLpfHz?: 3400 | 8000 | 15000;
  audioGainDb?: number;
  // Audio Sink
  volume?: number; // 0..100
  audioSampleRate?: number;
  // Squelch
  thresholdDb?: number;
  // IQ Recorder (.cu8)
  recordingEnabled?: boolean;
}

export interface DspNode {
  id: string;
  kind: DspNodeKind;
  category: NodeCategory;
  title: string;
  x: number;
  y: number;
  width: number;
  inputs: NodePort[];
  outputs: NodePort[];
  params: DspNodeParams;
}

export interface DspWire {
  id: string;
  sourceNodeId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetPortId: string;
  badgeText: string;
  badgeTone: 'cyan' | 'emerald' | 'violet' | 'indigo' | 'rose';
}

export interface DspGraphConfig {
  version: string;
  centerFreqHz: number;
  sampleRateHz: number;
  rfGainDb: number | 'auto';
  bandwidthHz: number;
  centerOffsetHz: number;
  nodes: DspNode[];
  wires: DspWire[];
}

export type HardwareConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'capture_file'
  | 'error';

export interface HardwareDiagnostics {
  supported: boolean;
  state: HardwareConnectionState;
  connected: boolean;
  deviceName: string;
  tunerChip: string;
  usbVendorId?: number;
  usbProductId?: number;
  endpointNumber?: number;
  ppmCorrection: number;
  pllLocked?: boolean;
  adcSummary?: string;
  captureFileName?: string;
  errorTitle?: string;
  errorDetail?: string;
  errorTip?: string;
}

export interface RdsDecodedFrame {
  ps: string;
  pi: string;
  rt: string;
  pty: string;
  locked: boolean;
  stereoPilot: boolean;
  crcValidBlocks: number;
}

export interface SignalOverviewRow {
  id: string;
  nodeService: string;
  frequencyMhz: string;
  modulation: string;
  snrDb: number;
  status: 'Locked' | 'Demodulating' | 'Weak' | 'Idle' | 'Bypassed';
  metadata: string;
}

export interface PresetConfig {
  id: string;
  name: string;
  bandLabel: string;
  centerFreqHz: number;
  sampleRateHz: number;
  bandwidthHz: number;
  modulation: 'WBFM' | 'NFM' | 'AM';
  deEmphasisUs: 75 | 50 | 0;
  description: string;
}

export type DagValidationSeverity = 'ok' | 'warning' | 'error';

export interface DagIssue {
  id: string;
  severity: 'warning' | 'error';
  code:
    | 'CYCLE'
    | 'TYPE_MISMATCH'
    | 'FAN_IN_CONFLICT'
    | 'UNREACHABLE'
    | 'DEAD_END'
    | 'MISSING_SOURCE'
    | 'MISSING_CHANNELIZER'
    | 'MISSING_DEMOD_FOR_AUDIO';
  message: string;
  nodeId?: string;
  wireId?: string;
}

export interface DagAnalysisResult {
  status: DagValidationSeverity;
  canRun: boolean;
  hasCycle: boolean;
  topologicalOrder: string[];
  reachableFromSource: Set<string>;
  invalidWireIds: Set<string>;
  cyclicNodeIds: Set<string>;
  nodeIssues: Record<string, DagIssue[]>;
  issues: DagIssue[];
  activeDemodKind: 'wbfm_demod' | 'nfm_demod' | 'am_demod' | null;
}

export type ProjectTemplateId = 'wbfm_rds' | 'nfm_squelch' | 'airband_am' | 'fft_monitor';

export interface DspProject {
  id: string;
  name: string;
  description: string;
  graph: DspGraphConfig;
  zoom: number;
  panX: number;
  panY: number;
  fftSmoothing: number;
  waterfallPalette: 'viridis' | 'plasma';
  ppmCorrection: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

