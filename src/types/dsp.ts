export type NodeCategory = 'source' | 'filter' | 'dsp' | 'decoder' | 'sink';

export type DspNodeKind =
  | 'rtl_source'
  | 'dc_agc'
  | 'freq_xlating_fir'
  | 'wbfm_demod'
  | 'rds_decoder'
  | 'audio_sink'
  | 'fft_waterfall'
  | 'squelch';

export interface NodePort {
  id: string;
  label: string;
  direction: 'in' | 'out';
  signalType: 'iq' | 'audio' | 'data';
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
  // WBFM Demodulator
  demodEnabled?: boolean;
  deEmphasisUs?: 75 | 50;
  stereoMode?: boolean;
  // Audio Sink
  volume?: number; // 0..100
  audioSampleRate?: number;
  // Squelch
  thresholdDb?: number;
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
  deEmphasisUs: 75 | 50;
  description: string;
}
