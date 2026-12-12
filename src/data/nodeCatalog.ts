import type { DspNode, DspNodeKind, DspNodeParams, NodePort } from '../types/dsp.ts';

export type NodeLibraryGroup =
  | 'all'
  | 'rf_mixer'
  | 'rate_transform'
  | 'filter_sync'
  | 'demodulators'
  | 'audio_fec'
  | 'scope_sink';

export interface NodeLibraryItem {
  kind: DspNodeKind;
  category: DspNode['category'];
  group: Exclude<NodeLibraryGroup, 'all'>;
  title: string;
  description: string;
  engineeringSummary: string;
  ioSignature: string;
  createNode: (x: number, y: number) => DspNode;
}

export const NODE_LIBRARY_GROUPS: Array<{ id: NodeLibraryGroup; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'rf_mixer', label: 'RF & Mixer' },
  { id: 'rate_transform', label: 'Rate & FFT' },
  { id: 'filter_sync', label: 'Filter & Sync' },
  { id: 'demodulators', label: 'Demod' },
  { id: 'audio_fec', label: 'Audio & FEC' },
  { id: 'scope_sink', label: 'Scope & Sink' },
];

function makeNode(
  kind: DspNodeKind,
  category: DspNode['category'],
  title: string,
  width: number,
  inputs: NodePort[],
  outputs: NodePort[],
  params: DspNodeParams
): (x: number, y: number) => DspNode {
  return (x, y) => ({
    id: `node-${kind}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    kind,
    category,
    title,
    x,
    y,
    width,
    inputs: inputs.map((p) => ({ ...p })),
    outputs: outputs.map((p) => ({ ...p })),
    params: { ...params },
  });
}

const IQ_IN: NodePort = { id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' };
const IQ_OUT: NodePort = { id: 'iq-out', label: 'IQ Out', direction: 'out', signalType: 'iq' };
const AUDIO_IN: NodePort = { id: 'audio-in', label: 'Audio In', direction: 'in', signalType: 'audio' };
const AUDIO_OUT: NodePort = { id: 'audio-out', label: 'Audio Out', direction: 'out', signalType: 'audio' };
const DATA_IN: NodePort = { id: 'data-in', label: 'Bits In', direction: 'in', signalType: 'data' };
const DATA_OUT: NodePort = { id: 'data-out', label: 'Bits Out', direction: 'out', signalType: 'data' };
const POLY_IN: NodePort = {
  id: 'sig-in',
  label: 'IQ / Audio',
  direction: 'in',
  signalType: 'iq',
  acceptsTypes: ['iq', 'audio'],
};
const POLY_OUT: NodePort = {
  id: 'sig-out',
  label: 'IQ Out',
  direction: 'out',
  signalType: 'iq',
};
const AUDIO_OR_IQ_IN: NodePort = {
  id: 'sig-in',
  label: 'Audio / IQ',
  direction: 'in',
  signalType: 'audio',
  acceptsTypes: ['audio', 'iq'],
};
const ANY_SIG_IN: NodePort = {
  id: 'sig-in',
  label: 'Decoder / IQ',
  direction: 'in',
  signalType: 'data',
  acceptsTypes: ['data', 'iq', 'audio'],
};

export const NODE_LIBRARY_CATALOG: NodeLibraryItem[] = [
  // --- RF & Mixer ---
  {
    kind: 'dc_agc',
    category: 'filter',
    group: 'rf_mixer',
    title: 'DC Blocker & AGC',
    description: 'Single-pole IIR DC spike removal + RMS gain normalization.',
    engineeringSummary: 'Zero-IF 1st-order high-pass DC nuller coupled with RMS envelope feedback AGC.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode(
      'dc_agc',
      'filter',
      'DC Blocker & AGC',
      214,
      [IQ_IN],
      [{ ...IQ_OUT, label: 'Output' }],
      { agcLevel: 55, agcMode: 'medium', dcAlpha: 0.999 }
    ),
  },
  {
    kind: 'dc_blocker',
    category: 'filter',
    group: 'rf_mixer',
    title: 'DC Offset Removal',
    description: 'Standalone zero-IF DC carrier spike nulling filter.',
    engineeringSummary: 'y[n] = x[n] - x[n-1] + alpha * y[n-1] IIR DC removal without gain scaling.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('dc_blocker', 'filter', 'DC Offset Removal', 208, [IQ_IN], [IQ_OUT], {
      dcAlpha: 0.999,
      bypassed: false,
    }),
  },
  {
    kind: 'iq_balancer',
    category: 'filter',
    group: 'rf_mixer',
    title: 'IQ Imbalance Correction',
    description: 'Quadrature gain & phase skew corrector for image rejection.',
    engineeringSummary: 'Corrects R820T2 / mixer amplitude mismatch and orthogonality skew via Gram-Schmidt.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('iq_balancer', 'filter', 'IQ Imbalance Correction', 214, [IQ_IN], [IQ_OUT], {
      iqGainImbalance: 0,
      iqPhaseSkewDeg: 0,
      bypassed: false,
    }),
  },
  {
    kind: 'freq_xlating_fir',
    category: 'dsp',
    group: 'rf_mixer',
    title: 'Freq Xlating FIR Filter',
    description: 'Complex NCO frequency shifter + windowed-sinc bandpass decimator.',
    engineeringSummary: 'Translates target channel to DC via complex NCO and applies linear-phase FIR.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode(
      'freq_xlating_fir',
      'dsp',
      'Freq Xlating FIR Filter',
      228,
      [IQ_IN],
      [{ ...IQ_OUT, label: 'Filtered IQ' }],
      { bandwidthHz: 150000, centerOffsetHz: 0, firTaps: 63, windowType: 'hamming' }
    ),
  },
  {
    kind: 'ddc_mixer',
    category: 'dsp',
    group: 'rf_mixer',
    title: 'DDC (Digital Down Converter)',
    description: 'NCO quadrature down-mixer + cascaded decimation stage.',
    engineeringSummary: 'Shifts RF sub-band to complex baseband (0 Hz) and decimates to channel rate.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('ddc_mixer', 'dsp', 'DDC (Digital Down Converter)', 222, [IQ_IN], [IQ_OUT], {
      ncoFreqHz: 0,
      decimationFactor: 8,
      bandwidthHz: 150000,
    }),
  },
  {
    kind: 'duc_upconverter',
    category: 'dsp',
    group: 'rf_mixer',
    title: 'DUC (Digital Up Converter)',
    description: 'Interpolator + complex NCO frequency up-shifter.',
    engineeringSummary: 'Zero-stuffs, anti-image filters, and translates baseband IQ to IF offset.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('duc_upconverter', 'dsp', 'DUC (Digital Up Converter)', 222, [IQ_IN], [IQ_OUT], {
      ncoFreqHz: 100000,
      interpolationFactor: 4,
    }),
  },
  {
    kind: 'nco_oscillator',
    category: 'dsp',
    group: 'rf_mixer',
    title: 'NCO Frequency Shifter',
    description: 'Numerically controlled complex sine/cosine mixer.',
    engineeringSummary: 'Phase-accumulator e^(-j 2 pi f_nco n / Fs) frequency translator.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('nco_oscillator', 'dsp', 'NCO Frequency Shifter', 214, [IQ_IN], [IQ_OUT], {
      ncoFreqHz: 0,
    }),
  },
  {
    kind: 'cordic_rotator',
    category: 'dsp',
    group: 'rf_mixer',
    title: 'CORDIC Phase Rotator',
    description: 'Shift-add iterative complex vector angle & frequency rotator.',
    engineeringSummary: 'Multiplierless circular CORDIC phase/frequency fine tuning in complex plane.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('cordic_rotator', 'dsp', 'CORDIC Phase Rotator', 214, [IQ_IN], [IQ_OUT], {
      ncoFreqHz: 0,
      iqPhaseSkewDeg: 0,
    }),
  },
  {
    kind: 'bfo_oscillator',
    category: 'dsp',
    group: 'rf_mixer',
    title: 'BFO (Beat Freq Oscillator)',
    description: 'Fine carrier pitch offset oscillator for CW and SSB reception.',
    engineeringSummary: 'Injects +/- 3 kHz tone beat offset for Morse CW and carrier-suppressed SSB.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('bfo_oscillator', 'dsp', 'BFO (Beat Freq Oscillator)', 214, [IQ_IN], [IQ_OUT], {
      bfoOffsetHz: 700,
    }),
  },

  // --- Rate & Transforms ---
  {
    kind: 'cic_filter',
    category: 'dsp',
    group: 'rate_transform',
    title: 'CIC Decimation Filter',
    description: 'Multiplierless Cascaded Integrator-Comb wideband decimator.',
    engineeringSummary: 'N-stage integrator + comb filter for efficient high-ratio RF decimation.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('cic_filter', 'dsp', 'CIC Decimation Filter', 214, [IQ_IN], [IQ_OUT], {
      cicStages: 3,
      decimationFactor: 8,
    }),
  },
  {
    kind: 'decimation',
    category: 'dsp',
    group: 'rate_transform',
    title: 'Decimation (Downsample)',
    description: 'Anti-aliased integer rate reduction ÷M stage.',
    engineeringSummary: 'Applies half-band low-pass anti-aliasing and retains every M-th IQ sample.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('decimation', 'dsp', 'Decimation (Downsample)', 212, [IQ_IN], [IQ_OUT], {
      decimationFactor: 4,
    }),
  },
  {
    kind: 'interpolation',
    category: 'dsp',
    group: 'rate_transform',
    title: 'Interpolation (Upsample)',
    description: 'Zero-stuffing + anti-imaging ×L upsampling filter.',
    engineeringSummary: 'Expands sample rate by L with polyphase low-pass spectral image suppression.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('interpolation', 'dsp', 'Interpolation (Upsample)', 212, [IQ_IN], [IQ_OUT], {
      interpolationFactor: 4,
    }),
  },
  {
    kind: 'resampler_farrow',
    category: 'dsp',
    group: 'rate_transform',
    title: 'Resampler / Farrow Filter',
    description: 'Fractional arbitrary sample-rate converter (cubic Lagrange).',
    engineeringSummary: 'Continuously interpolates fractional timing delays for arbitrary clock ratios.',
    ioSignature: 'IQ/Aud -> IQ',
    createNode: makeNode('resampler_farrow', 'dsp', 'Resampler / Farrow Filter', 216, [POLY_IN], [POLY_OUT], {
      resampleRatio: 1.0,
    }),
  },
  {
    kind: 'pfb_channelizer',
    category: 'dsp',
    group: 'rate_transform',
    title: 'Polyphase Channelizer (PFB)',
    description: 'Simultaneous multi-channel polyphase filter bank splitter.',
    engineeringSummary: 'FFT-accelerated uniform channel bank extracting M narrow channels in parallel.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('pfb_channelizer', 'dsp', 'Polyphase Channelizer (PFB)', 222, [IQ_IN], [IQ_OUT], {
      pfbChannels: 8,
      bandwidthHz: 25000,
    }),
  },
  {
    kind: 'windowing',
    category: 'dsp',
    group: 'rate_transform',
    title: 'Windowing Function',
    description: 'Hann, Hamming, Blackman-Harris, or Kaiser spectral taper.',
    engineeringSummary: 'Reduces spectral sidelobe leakage prior to FFT or overlap-add processing.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('windowing', 'dsp', 'Windowing Function', 208, [IQ_IN], [IQ_OUT], {
      windowType: 'blackman',
    }),
  },
  {
    kind: 'fft_ifft',
    category: 'dsp',
    group: 'rate_transform',
    title: 'FFT / IFFT Processor',
    description: 'Fast Fourier spectral domain transform & inverse synthesis.',
    engineeringSummary: 'Forward complex Radix-2 FFT into fast convolution / spectral gating and IFFT.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('fft_ifft', 'dsp', 'FFT / IFFT Processor', 212, [IQ_IN], [IQ_OUT], {
      fftSize: 2048,
      windowType: 'hann',
    }),
  },
  {
    kind: 'zoom_fft',
    category: 'dsp',
    group: 'rate_transform',
    title: 'Zoom FFT',
    description: 'Mixer-decimated ultra-fine frequency resolution analyzer.',
    engineeringSummary: 'Shifts region of interest to baseband, decimates, and runs narrow-span FFT.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('zoom_fft', 'dsp', 'Zoom FFT', 208, [IQ_IN], [IQ_OUT], {
      ncoFreqHz: 0,
      zoomSpanKhz: 50,
      fftSize: 2048,
    }),
  },
  {
    kind: 'hilbert_transform',
    category: 'dsp',
    group: 'rate_transform',
    title: 'Hilbert Transform',
    description: '90-degree phase quadrature analytic signal generator.',
    engineeringSummary: 'Converts real audio or shifts IQ phase by pi/2 radians for SSB phasing.',
    ioSignature: 'IQ/Aud -> IQ',
    createNode: makeNode('hilbert_transform', 'dsp', 'Hilbert Transform', 210, [POLY_IN], [IQ_OUT], {
      firTaps: 63,
    }),
  },

  // --- Filters, Noise & Sync ---
  {
    kind: 'noise_blanker',
    category: 'filter',
    group: 'filter_sync',
    title: 'Noise Blanker (NB)',
    description: 'Time-domain impulse & ignition spike suppression gate.',
    engineeringSummary: 'Detects wideband pulse transients above sigma * RMS and blanks prior to FIR.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('noise_blanker', 'filter', 'Noise Blanker (NB)', 210, [IQ_IN], [IQ_OUT], {
      nbThreshold: 4.5,
      bypassed: false,
    }),
  },
  {
    kind: 'notch_filter',
    category: 'filter',
    group: 'filter_sync',
    title: 'Notch Filter',
    description: 'High-Q narrowband carrier / tone interference rejector.',
    engineeringSummary: '2nd-order IIR biquad notch attenuating spur carriers or 1 kHz audio whistles.',
    ioSignature: 'IQ/Aud -> IQ',
    createNode: makeNode('notch_filter', 'filter', 'Notch Filter', 208, [POLY_IN], [POLY_OUT], {
      notchFreqHz: 1000,
      notchQ: 18,
      bypassed: false,
    }),
  },
  {
    kind: 'squelch',
    category: 'filter',
    group: 'filter_sync',
    title: 'Power Squelch Gate',
    description: 'Threshold-based carrier gate for clean NFM/AM audio muting.',
    engineeringSummary: 'Mutes demodulation whenever channel peak power drops below dBm threshold.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode(
      'squelch',
      'filter',
      'Power Squelch Gate',
      214,
      [IQ_IN],
      [{ ...IQ_OUT, label: 'Gated IQ' }],
      { thresholdDb: -48, squelchHysteresisDb: 3 }
    ),
  },
  {
    kind: 'matched_filter',
    category: 'filter',
    group: 'filter_sync',
    title: 'Matched Filter / Correlator',
    description: 'Root-Raised-Cosine (RRC) pulse-shaping SNR maximizer.',
    engineeringSummary: 'Maximizes symbol-edge SNR with zero inter-symbol interference (ISI).',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('matched_filter', 'filter', 'Matched Filter / Correlator', 216, [IQ_IN], [IQ_OUT], {
      rrcRollOff: 0.35,
      symbolRateBaud: 9600,
    }),
  },
  {
    kind: 'adaptive_equalizer',
    category: 'dsp',
    group: 'filter_sync',
    title: 'Adaptive Equalizer (LMS/RLS)',
    description: 'Least-Mean-Squares multipath distortion compensator.',
    engineeringSummary: 'Continuously updates FIR tap weights to cancel channel fading and ISI.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('adaptive_equalizer', 'dsp', 'Adaptive Equalizer (LMS)', 216, [IQ_IN], [IQ_OUT], {
      eqTaps: 15,
      eqStepMu: 0.02,
    }),
  },
  {
    kind: 'pll_costas',
    category: 'dsp',
    group: 'filter_sync',
    title: 'PLL / Costas Loop',
    description: 'Coherent carrier phase & frequency lock tracking loop.',
    engineeringSummary: 'Recovers suppressed carrier phase for BPSK, QPSK, and synchronous AM.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('pll_costas', 'dsp', 'PLL / Costas Loop', 212, [IQ_IN], [IQ_OUT], {
      pllLoopBwHz: 150,
      pskOrder: 'BPSK',
    }),
  },
  {
    kind: 'afc_control',
    category: 'dsp',
    group: 'filter_sync',
    title: 'AFC (Auto Freq Control)',
    description: 'Dynamic frequency drift tracker & NCO centering servo.',
    engineeringSummary: 'Measures spectral power centroid and compensates crystal thermal drift.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('afc_control', 'dsp', 'AFC (Auto Freq Control)', 212, [IQ_IN], [IQ_OUT], {
      afcTrackRangeKhz: 10,
    }),
  },
  {
    kind: 'timing_recovery',
    category: 'dsp',
    group: 'filter_sync',
    title: 'Timing Recovery / TED',
    description: 'Gardner / Mueller & Muller symbol clock error detector.',
    engineeringSummary: 'Aligns sample strobe to optimal symbol eye-opening without external clock.',
    ioSignature: 'IQ -> IQ',
    createNode: makeNode('timing_recovery', 'dsp', 'Timing Recovery (TED)', 214, [IQ_IN], [IQ_OUT], {
      tedAlgorithm: 'gardner',
      symbolRateBaud: 9600,
    }),
  },

  // --- Demodulators ---
  {
    kind: 'wbfm_demod',
    category: 'source',
    group: 'demodulators',
    title: 'WBFM Demodulator',
    description: 'Polar discriminator + De-Emphasis (75us/50us) + stereo multiplex.',
    engineeringSummary: 'atan2 phase discriminator for wideband FM broadcast with 19 kHz pilot tracking.',
    ioSignature: 'IQ -> Audio',
    createNode: makeNode(
      'wbfm_demod',
      'source',
      'WBFM Demodulator',
      220,
      [IQ_IN],
      [{ ...AUDIO_OUT, label: 'Audio Baseband' }],
      { demodEnabled: true, deEmphasisUs: 75, stereoMode: true }
    ),
  },
  {
    kind: 'nfm_demod',
    category: 'dsp',
    group: 'demodulators',
    title: 'NFM Demodulator',
    description: 'Narrowband FM voice discriminator (±2.5 / ±5 kHz) for VHF/UHF.',
    engineeringSummary: 'High-sensitivity narrow FM discriminator for ham repeaters, marine, & NOAA.',
    ioSignature: 'IQ -> Audio',
    createNode: makeNode('nfm_demod', 'dsp', 'NFM Demodulator', 220, [IQ_IN], [AUDIO_OUT], {
      demodEnabled: true,
      nfmDeviationHz: 5000,
      deEmphasisUs: 75,
    }),
  },
  {
    kind: 'am_demod',
    category: 'dsp',
    group: 'demodulators',
    title: 'AM Demodulator',
    description: 'Envelope magnitude detector + DC carrier blocker for Airband.',
    engineeringSummary: 'Rectifies carrier envelope sqrt(I^2+Q^2) with DC strip & voice AGC.',
    ioSignature: 'IQ -> Audio',
    createNode: makeNode('am_demod', 'dsp', 'AM Demodulator', 220, [IQ_IN], [AUDIO_OUT], {
      demodEnabled: true,
      amAgcEnabled: true,
    }),
  },
  {
    kind: 'sam_demod',
    category: 'dsp',
    group: 'demodulators',
    title: 'Synchronous AM (SAM)',
    description: 'Carrier-locked PLL AM demodulator eliminating selective fading.',
    engineeringSummary: 'Locks local NCO to AM carrier phase and extracts coherent in-phase envelope.',
    ioSignature: 'IQ -> Audio',
    createNode: makeNode('sam_demod', 'dsp', 'Synchronous AM (SAM)', 220, [IQ_IN], [AUDIO_OUT], {
      demodEnabled: true,
      samPllBwHz: 120,
      amAgcEnabled: true,
    }),
  },
  {
    kind: 'ssb_weaver_demod',
    category: 'dsp',
    group: 'demodulators',
    title: 'SSB Weaver Demodulator',
    description: 'Phasing quadrature USB / LSB single-sideband demodulator.',
    engineeringSummary: 'Complex quadrature mixing + Hilbert sideband cancellation for amateur voice.',
    ioSignature: 'IQ -> Audio',
    createNode: makeNode('ssb_weaver_demod', 'dsp', 'SSB Weaver Demodulator', 220, [IQ_IN], [AUDIO_OUT], {
      demodEnabled: true,
      ssbSideband: 'USB',
      bfoOffsetHz: 0,
    }),
  },
  {
    kind: 'quadrature_demod',
    category: 'dsp',
    group: 'demodulators',
    title: 'Quadrature Demodulator',
    description: 'Raw FM/PM instantaneous frequency discriminator.',
    engineeringSummary: 'Computes arg(x[n] * conj(x[n-1])) angular velocity without de-emphasis.',
    ioSignature: 'IQ -> Audio',
    createNode: makeNode('quadrature_demod', 'dsp', 'Quadrature Demodulator', 218, [IQ_IN], [AUDIO_OUT], {
      demodEnabled: true,
      nfmDeviationHz: 5000,
      deEmphasisUs: 0,
    }),
  },
  {
    kind: 'envelope_detector',
    category: 'dsp',
    group: 'demodulators',
    title: 'Envelope Detector',
    description: 'Amplitude magnitude detector for AM, OOK, and ASK bursts.',
    engineeringSummary: 'Computes baseband magnitude |I + jQ| with configurable carrier DC removal.',
    ioSignature: 'IQ -> Audio',
    createNode: makeNode('envelope_detector', 'dsp', 'Envelope Detector', 214, [IQ_IN], [AUDIO_OUT], {
      demodEnabled: true,
      amAgcEnabled: true,
    }),
  },
  {
    kind: 'fsk_msk_demod',
    category: 'decoder',
    group: 'demodulators',
    title: 'FSK / MSK Demodulator',
    description: 'Frequency-shift keying discriminator & digital symbol slicer.',
    engineeringSummary: 'Extracts NRZ/Manchester bitstream for AIS, APRS, pager, & telemetry bursts.',
    ioSignature: 'IQ -> Bits',
    createNode: makeNode('fsk_msk_demod', 'decoder', 'FSK / MSK Demodulator', 216, [IQ_IN], [DATA_OUT], {
      fskDeviationHz: 4800,
      symbolRateBaud: 9600,
    }),
  },
  {
    kind: 'psk_qam_demod',
    category: 'decoder',
    group: 'demodulators',
    title: 'PSK / QAM Demodulator',
    description: 'Coherent BPSK / QPSK / 16-QAM constellation slicer.',
    engineeringSummary: 'Symbol-decision mapper with Costas phase lock for digital satellite links.',
    ioSignature: 'IQ -> Bits',
    createNode: makeNode('psk_qam_demod', 'decoder', 'PSK / QAM Demodulator', 216, [IQ_IN], [DATA_OUT], {
      pskOrder: 'QPSK',
      symbolRateBaud: 9600,
    }),
  },

  // --- Audio Conditioning & Digital Decoders / FEC ---
  {
    kind: 'fm_deemphasis',
    category: 'filter',
    group: 'audio_fec',
    title: 'FM De-Emphasis',
    description: 'Standalone 50us / 75us 1-pole high-frequency roll-off filter.',
    engineeringSummary: 'Compensates broadcast FM pre-emphasis boost to restore flat audio response.',
    ioSignature: 'Audio -> Audio',
    createNode: makeNode('fm_deemphasis', 'filter', 'FM De-Emphasis', 208, [AUDIO_IN], [AUDIO_OUT], {
      deEmphasisUs: 75,
    }),
  },
  {
    kind: 'stereo_decoder',
    category: 'dsp',
    group: 'audio_fec',
    title: 'Stereo Decoder (MPX PLL)',
    description: '19 kHz pilot PLL & 38 kHz L-R multiplex stereo matrix.',
    engineeringSummary: 'Recovers 19 kHz pilot phase to dematrix FM MPX L+R and L-R sub-bands.',
    ioSignature: 'IQ/Aud -> Audio',
    createNode: makeNode('stereo_decoder', 'dsp', 'Stereo Decoder (MPX PLL)', 216, [POLY_IN], [AUDIO_OUT], {
      stereoMode: true,
      deEmphasisUs: 75,
    }),
  },
  {
    kind: 'audio_filter',
    category: 'filter',
    group: 'audio_fec',
    title: 'Audio Bandpass Filter',
    description: '48 kHz HPF/LPF voice & music conditioning stage with gain trim.',
    engineeringSummary: 'Isolates 300-3400 Hz voice or 15 kHz music passband with output dB trim.',
    ioSignature: 'Audio -> Audio',
    createNode: makeNode(
      'audio_filter',
      'filter',
      'Audio Bandpass Filter',
      218,
      [AUDIO_IN],
      [{ ...AUDIO_OUT, label: 'Filtered Audio' }],
      { audioHpfHz: 300, audioLpfHz: 3400, audioGainDb: 0 }
    ),
  },
  {
    kind: 'digital_nr',
    category: 'filter',
    group: 'audio_fec',
    title: 'Digital Noise Reduction',
    description: 'Adaptive audio noise floor gate & hiss suppressor.',
    engineeringSummary: 'Tracks real-time audio noise floor and attenuates quiet background static.',
    ioSignature: 'Audio -> Audio',
    createNode: makeNode('digital_nr', 'filter', 'Digital Noise Reduction', 214, [AUDIO_IN], [AUDIO_OUT], {
      nrStrength: 45,
      bypassed: false,
    }),
  },
  {
    kind: 'wiener_nr',
    category: 'filter',
    group: 'audio_fec',
    title: 'Spectral NR / Wiener Filter',
    description: 'MMSE spectral subtraction noise reduction processor.',
    engineeringSummary: 'Estimates per-band noise PSD and applies Wiener gain H(w)=SNR/(SNR+1).',
    ioSignature: 'IQ/Aud -> Audio',
    createNode: makeNode('wiener_nr', 'filter', 'Spectral NR / Wiener', 214, [POLY_IN], [AUDIO_OUT], {
      nrStrength: 55,
      bypassed: false,
    }),
  },
  {
    kind: 'cw_peak_filter',
    category: 'filter',
    group: 'audio_fec',
    title: 'CW Peak Filter',
    description: 'High-Q resonant audio peaking filter (400-1200 Hz) for Morse.',
    engineeringSummary: '2nd-order biquad bandpass resonator centered at BFO CW pitch.',
    ioSignature: 'Audio -> Audio',
    createNode: makeNode('cw_peak_filter', 'filter', 'CW Peak Filter', 208, [AUDIO_IN], [AUDIO_OUT], {
      cwPeakFreqHz: 700,
      cwPeakQ: 10,
      bypassed: false,
    }),
  },
  {
    kind: 'vad_detector',
    category: 'filter',
    group: 'audio_fec',
    title: 'Voice Activity Detector',
    description: 'Energy-based speech squelch & silence suppression gate.',
    engineeringSummary: 'Gates non-speech background hiss below voice threshold in dBFS.',
    ioSignature: 'Audio -> Audio',
    createNode: makeNode('vad_detector', 'filter', 'Voice Activity Detector', 214, [AUDIO_IN], [AUDIO_OUT], {
      vadThresholdDb: -42,
      bypassed: false,
    }),
  },
  {
    kind: 'audio_limiter',
    category: 'filter',
    group: 'audio_fec',
    title: 'Audio Limiter / Compressor',
    description: 'Soft-knee peak limiter preventing speaker clipping on transients.',
    engineeringSummary: 'Fast attack / smooth release dynamic compressor capped at ceiling dBFS.',
    ioSignature: 'Audio -> Audio',
    createNode: makeNode('audio_limiter', 'filter', 'Audio Limiter', 210, [AUDIO_IN], [AUDIO_OUT], {
      limiterCeilingDb: -2,
      bypassed: false,
    }),
  },
  {
    kind: 'rds_decoder',
    category: 'decoder',
    group: 'audio_fec',
    title: 'RDS Decoder',
    description: '57 kHz BPSK subcarrier phase tracker & PS/PI/RT packet parser.',
    engineeringSummary: 'Costas loop + 1187.5 bps biphase symbol clock + IEC 62106 CRC-10 decoder.',
    ioSignature: 'IQ -> RDS',
    createNode: makeNode('rds_decoder', 'decoder', 'RDS Decoder', 224, [IQ_IN], [], {}),
  },
  {
    kind: 'ctcss_dcs_decoder',
    category: 'decoder',
    group: 'audio_fec',
    title: 'CTCSS / DCS Decoder',
    description: 'Sub-audible PL tone (67-254 Hz) & digital squelch detector.',
    engineeringSummary: 'Goertzel tone bank measuring sub-300 Hz repeater access tones.',
    ioSignature: 'Audio -> Bits',
    createNode: makeNode('ctcss_dcs_decoder', 'decoder', 'CTCSS / DCS Decoder', 214, [AUDIO_IN], [DATA_OUT], {}),
  },
  {
    kind: 'dtmf_decoder',
    category: 'decoder',
    group: 'audio_fec',
    title: 'DTMF Decoder',
    description: 'Dual-tone multi-frequency Goertzel keypad digit detector.',
    engineeringSummary: 'Monitors 697-941 Hz row & 1209-1633 Hz column tones to decode 0-9 A-D * #.',
    ioSignature: 'Audio -> Bits',
    createNode: makeNode('dtmf_decoder', 'decoder', 'DTMF Decoder', 212, [AUDIO_IN], [DATA_OUT], {}),
  },
  {
    kind: 'viterbi_fec',
    category: 'decoder',
    group: 'audio_fec',
    title: 'Viterbi / FEC Decoder',
    description: 'Convolutional trellis forward error correction decoder.',
    engineeringSummary: 'Maximum-likelihood soft/hard Viterbi path decoder (rate 1/2 to 7/8).',
    ioSignature: 'Bits -> Bits',
    createNode: makeNode('viterbi_fec', 'decoder', 'Viterbi / FEC Decoder', 214, [DATA_IN], [DATA_OUT], {
      fecRate: '1/2',
    }),
  },
  {
    kind: 'descrambler_lfsr',
    category: 'decoder',
    group: 'audio_fec',
    title: 'Scrambler / Descrambler',
    description: 'Self-synchronizing LFSR polynomial bitstream descrambler.',
    engineeringSummary: 'Applies G3RUH (1+x^12+x^17) or CCITT V.35 LFSR XOR polynomial.',
    ioSignature: 'Bits -> Bits',
    createNode: makeNode('descrambler_lfsr', 'decoder', 'LFSR Descrambler', 214, [DATA_IN], [DATA_OUT], {
      lfsrPoly: 'G3RUH',
    }),
  },
  {
    kind: 'adsb_decoder',
    category: 'decoder',
    group: 'audio_fec',
    title: 'ADS-B 1090 Decoder',
    description: 'Mode-S 1090 MHz PPM preamble detector & CRC-24 ICAO frame parser.',
    engineeringSummary:
      'Detects 8 us 4-pulse Mode-S preambles in wideband 2+ MSPS IQ and verifies 24-bit CRC.',
    ioSignature: 'IQ -> Targets',
    createNode: makeNode('adsb_decoder', 'decoder', 'ADS-B 1090 Decoder', 222, [IQ_IN], [DATA_OUT], {
      adsbMinSnrDb: 6,
    }),
  },
  {
    kind: 'ais_decoder',
    category: 'decoder',
    group: 'audio_fec',
    title: 'AIS Ship Decoder',
    description: '161.975 / 162.025 MHz 9600 bps GMSK HDLC vessel transponder decoder.',
    engineeringSummary:
      'Slices NRZI GMSK maritime bursts, checks 0x7E HDLC flags & CRC-16 for MMSI/lat/lon.',
    ioSignature: 'IQ -> Vessels',
    createNode: makeNode(
      'ais_decoder',
      'decoder',
      'AIS Ship Decoder',
      222,
      [{ ...ANY_SIG_IN, label: 'IQ / NFM' }],
      [DATA_OUT],
      { aisChannel: 'A_161.975', symbolRateBaud: 9600 }
    ),
  },
  {
    kind: 'noaa_apt_decoder',
    category: 'decoder',
    group: 'audio_fec',
    title: 'NOAA APT Decoder',
    description: '137 MHz 2400 Hz AM subcarrier weather satellite scanline demodulator.',
    engineeringSummary:
      'Recovers 2400 Hz AM envelope & 1040 Hz sync pulses at 2 lines/sec for live APT imagery.',
    ioSignature: 'Aud -> APT Img',
    createNode: makeNode(
      'noaa_apt_decoder',
      'decoder',
      'NOAA APT Decoder',
      226,
      [AUDIO_OR_IQ_IN],
      [DATA_OUT],
      { aptChannelMode: 'APT_AB' }
    ),
  },

  // --- Meters & Sinks ---
  {
    kind: 'geo_map_tracker',
    category: 'sink',
    group: 'scope_sink',
    title: 'Geo Map & Radar Tracker',
    description: 'Live radar range rings, coordinates & track map for ADS-B, AIS & NOAA.',
    engineeringSummary:
      'Plots decoded aircraft, vessels, and satellite telemetry around configurable station coordinates.',
    ioSignature: 'Data -> Map',
    createNode: makeNode('geo_map_tracker', 'sink', 'Geo Map & Radar Tracker', 256, [ANY_SIG_IN], [], {
      trackerMode: 'auto',
      stationLat: -6.2088,
      stationLon: 106.8456,
      mapRangeKm: 250,
    }),
  },
  {
    kind: 's_meter',
    category: 'sink',
    group: 'scope_sink',
    title: 'S-Meter / RSSI Estimator',
    description: 'Calibrated RF signal strength meter (S1-S9+40 dB & dBm).',
    engineeringSummary: 'Integrates channel power PSD into standard IARU S-unit telemetry.',
    ioSignature: 'IQ -> Meter',
    createNode: makeNode('s_meter', 'sink', 'S-Meter / RSSI', 214, [IQ_IN], [], {
      sMeterHoldMs: 250,
    }),
  },
  {
    kind: 'spectrum_averaging',
    category: 'sink',
    group: 'scope_sink',
    title: 'Spectrum Averaging',
    description: 'Multi-frame EMA/RMS waterfall variance reducer.',
    engineeringSummary: 'Smooths weak-signal FFT traces across N frames to reveal buried carriers.',
    ioSignature: 'IQ/Aud -> Scope',
    createNode: makeNode('spectrum_averaging', 'sink', 'Spectrum Averaging', 216, [POLY_IN], [], {
      avgFrames: 8,
    }),
  },
  {
    kind: 'audio_sink',
    category: 'sink',
    group: 'scope_sink',
    title: 'Audio Sink',
    description: '48 kHz Web Audio API ring-buffered oscilloscope & speaker output.',
    engineeringSummary: 'Streams demodulated 48 kHz PCM audio into browser AudioContext speaker.',
    ioSignature: 'Audio -> Speaker',
    createNode: makeNode('audio_sink', 'sink', 'Audio Sink', 222, [AUDIO_IN], [], {
      volume: 65,
      audioSampleRate: 48000,
    }),
  },
  {
    kind: 'fft_waterfall',
    category: 'sink',
    group: 'scope_sink',
    title: 'FFT Spectrum & Waterfall',
    description: 'Auto-detecting RF / Channel IQ / Audio PSD & spectrogram.',
    engineeringSummary: 'Automatically adapts span & axes for Wideband RF, Channel IQ, or 0-24 kHz Audio.',
    ioSignature: 'IQ/Aud -> Scope',
    createNode: makeNode('fft_waterfall', 'sink', 'FFT Spectrum & Waterfall', 222, [POLY_IN], [], {}),
  },
  {
    kind: 'iq_recorder',
    category: 'sink',
    group: 'scope_sink',
    title: 'IQ Recorder (.cu8)',
    description: 'Captures live 8-bit unsigned IQ stream into downloadable .cu8 file.',
    engineeringSummary: 'Serializes complex baseband samples directly to RTL-SDR compatible .cu8 binary.',
    ioSignature: 'IQ -> File',
    createNode: makeNode('iq_recorder', 'sink', 'IQ Recorder (.cu8)', 222, [IQ_IN], [], {
      recordingEnabled: false,
    }),
  },
];

export const NODE_CATALOG_BY_KIND = new Map<DspNodeKind, NodeLibraryItem>(
  NODE_LIBRARY_CATALOG.map((item) => [item.kind, item])
);
