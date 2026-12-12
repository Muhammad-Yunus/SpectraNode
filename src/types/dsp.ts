export type NodeCategory = 'source' | 'filter' | 'dsp' | 'decoder' | 'sink';

export type DspNodeKind =
  | 'rtl_source'
  | 'dc_agc'
  | 'dc_blocker'
  | 'iq_balancer'
  | 'noise_blanker'
  | 'freq_xlating_fir'
  | 'ddc_mixer'
  | 'duc_upconverter'
  | 'nco_oscillator'
  | 'cordic_rotator'
  | 'cic_filter'
  | 'decimation'
  | 'interpolation'
  | 'resampler_farrow'
  | 'pfb_channelizer'
  | 'windowing'
  | 'fft_ifft'
  | 'zoom_fft'
  | 'hilbert_transform'
  | 'notch_filter'
  | 'matched_filter'
  | 'adaptive_equalizer'
  | 'pll_costas'
  | 'afc_control'
  | 'timing_recovery'
  | 'bfo_oscillator'
  | 'squelch'
  | 'wbfm_demod'
  | 'nfm_demod'
  | 'am_demod'
  | 'sam_demod'
  | 'ssb_weaver_demod'
  | 'quadrature_demod'
  | 'envelope_detector'
  | 'fm_deemphasis'
  | 'stereo_decoder'
  | 'audio_filter'
  | 'digital_nr'
  | 'wiener_nr'
  | 'cw_peak_filter'
  | 'vad_detector'
  | 'audio_limiter'
  | 'rds_decoder'
  | 'ctcss_dcs_decoder'
  | 'dtmf_decoder'
  | 'fsk_msk_demod'
  | 'psk_qam_demod'
  | 'viterbi_fec'
  | 'descrambler_lfsr'
  | 'adsb_decoder'
  | 'ais_decoder'
  | 'noaa_apt_decoder'
  | 'geo_map_tracker'
  | 's_meter'
  | 'spectrum_averaging'
  | 'audio_sink'
  | 'fft_waterfall'
  | 'iq_recorder';

export type PortSignalType = 'iq' | 'audio' | 'data';

export interface NodePort {
  id: string;
  label: string;
  direction: 'in' | 'out';
  signalType: PortSignalType;
  acceptsTypes?: PortSignalType[];
}

export type RtlDirectSamplingMode = 'off' | 'i_branch' | 'q_branch';

export interface FrequencyBookmark {
  id: string;
  label: string;
  freqHz: number;
  modulation: 'WBFM' | 'NFM' | 'AM' | 'SAM' | 'SSB';
  bandwidthHz: number;
  notes?: string;
}

export interface ScannerHit {
  freqHz: number;
  peakDbm: number;
  snrDb: number;
  timestamp: number;
}

export interface ToneDecoderSnapshot {
  ctcssHz: number | null;
  dtmfDigits: string;
  dtmfActiveDigit: string | null;
  sMeterDbm: number;
  sMeterLabel: string;
  stereoPilotLocked: boolean;
  pfbChannelDbm: number[];
}

export interface DspNodeParams {
  // Common bypass / enable
  bypassed?: boolean;
  // Source
  centerFreqHz?: number;
  sampleRateHz?: number;
  rfGainDb?: number | 'auto';
  ppmCorrection?: number;
  directSamplingMode?: RtlDirectSamplingMode;
  biasTeeEnabled?: boolean;
  // DC Blocker & AGC
  agcLevel?: number; // 10..100
  agcMode?: 'fast' | 'medium' | 'slow';
  dcAlpha?: number; // 0.990 .. 0.9995
  // Freq Xlating FIR / DDC / DUC / NCO / BFO / CORDIC
  bandwidthHz?: number;
  centerOffsetHz?: number;
  firTaps?: 31 | 63 | 127;
  windowType?: 'hann' | 'hamming' | 'blackman' | 'kaiser';
  ncoFreqHz?: number;
  bfoOffsetHz?: number;
  decimationFactor?: 2 | 4 | 8 | 16;
  interpolationFactor?: 2 | 4 | 8;
  cicStages?: 1 | 2 | 3 | 4 | 5;
  pfbChannels?: 4 | 8 | 16;
  pfbSelectedChannel?: number;
  fftSize?: 512 | 1024 | 2048 | 4096;
  zoomSpanKhz?: number;
  resampleRatio?: number;
  // Conditioning / Equalizer / Sync
  iqGainImbalance?: number; // -1.5 .. 1.5 dB
  iqPhaseSkewDeg?: number; // -15 .. 15 deg
  nbThreshold?: number; // 2.0 .. 12.0 sigma
  notchFreqHz?: number;
  notchQ?: number;
  rrcRollOff?: number; // 0.15 .. 0.50
  eqTaps?: number;
  eqStepMu?: number;
  pllLoopBwHz?: number;
  afcTrackRangeKhz?: number;
  tedAlgorithm?: 'gardner' | 'mueller_muller';
  symbolRateBaud?: number;
  // Demodulators
  demodEnabled?: boolean;
  deEmphasisUs?: 75 | 50 | 0;
  stereoMode?: boolean;
  nfmDeviationHz?: 2500 | 5000 | 12500;
  amAgcEnabled?: boolean;
  ssbSideband?: 'USB' | 'LSB';
  samPllBwHz?: number;
  // Audio Bandpass / NR / Limiter / CW / VAD
  audioHpfHz?: 0 | 100 | 300;
  audioLpfHz?: 3400 | 8000 | 15000;
  audioGainDb?: number;
  nrStrength?: number; // 0..100
  cwPeakFreqHz?: number; // 400..1200
  cwPeakQ?: number; // 2..20
  vadThresholdDb?: number; // -70..-20
  limiterCeilingDb?: number; // -12..0
  // Digital Demod & FEC
  fskDeviationHz?: number;
  pskOrder?: 'BPSK' | 'QPSK' | '8PSK' | '16QAM';
  fecRate?: '1/2' | '2/3' | '3/4' | '7/8';
  lfsrPoly?: 'G3RUH' | 'CCITT_V35' | 'DVB';
  // Meters & Averaging / Waterfall
  avgFrames?: number;
  sMeterHoldMs?: number;
  fftViewMode?: '2d' | '3d';
  // Audio Sink & WAV recording
  volume?: number; // 0..100
  audioSampleRate?: number;
  wavRecordingEnabled?: boolean;
  // Squelch
  thresholdDb?: number;
  squelchHysteresisDb?: number;
  // IQ Recorder (.cu8)
  recordingEnabled?: boolean;
  // Geo Map & Radar Tracker / NOAA APT / AIS / ADS-B
  trackerMode?: 'auto' | 'adsb' | 'ais' | 'noaa';
  stationLat?: number;
  stationLon?: number;
  mapRangeKm?: number;
  adsbMinSnrDb?: number;
  aisChannel?: 'A_161.975' | 'B_162.025';
  aptChannelMode?: 'APT_AB' | 'CH_A' | 'CH_B';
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
  directSamplingMode?: RtlDirectSamplingMode;
  biasTeeEnabled?: boolean;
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
  modulation: 'WBFM' | 'NFM' | 'AM' | 'SAM' | 'SSB';
  deEmphasisUs: 75 | 50 | 0;
  description: string;
  pipelineTemplate?: 'noaa_apt' | 'ais_map' | 'adsb_map';
}

export interface TrackerTarget {
  id: string;
  label: string;
  kind: 'aircraft' | 'vessel' | 'satellite';
  lat: number;
  lon: number;
  headingDeg: number;
  speedKnots?: number;
  altitudeFt?: number;
  rssiDb: number;
  lastSeenMs: number;
}

export interface GeoTrackerSnapshot {
  mode: 'adsb' | 'ais' | 'noaa' | 'standby';
  preambleHits: number;
  validFrames: number;
  carrierSnrDb: number;
  statusText: string;
  aptLineCount: number;
  aptSyncLocked: boolean;
  targets: TrackerTarget[];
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

export type DemodulatorNodeKind =
  | 'wbfm_demod'
  | 'nfm_demod'
  | 'am_demod'
  | 'sam_demod'
  | 'ssb_weaver_demod'
  | 'quadrature_demod'
  | 'envelope_detector';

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
  activeDemodKind: DemodulatorNodeKind | null;
}

export type ProjectTemplateId =
  | 'wbfm_rds'
  | 'nfm_squelch'
  | 'airband_am'
  | 'fft_monitor'
  | 'noaa_apt'
  | 'ais_map'
  | 'adsb_map';

export interface DspProject {
  id: string;
  name: string;
  description: string;
  graph: DspGraphConfig;
  bookmarks: FrequencyBookmark[];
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

