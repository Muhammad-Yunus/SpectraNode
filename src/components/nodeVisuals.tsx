import React from 'react';
import {
  Activity,
  AudioWaveform,
  Ban,
  Binary,
  Compass,
  Cpu,
  Crosshair,
  Disc,
  Filter,
  Gauge,
  Globe,
  Grid2x2,
  Hash,
  Headphones,
  Layers,
  MapPin,
  Mic,
  Phone,
  Plane,
  Radio,
  RefreshCw,
  Satellite,
  Search,
  Shield,
  Ship,
  Shuffle,
  SlidersHorizontal,
  Split,
  Timer,
  TrendingUp,
  Usb,
  Volume2,
  VolumeX,
  Waves,
  ZapOff,
} from 'lucide-react';
import type { DspNodeKind } from '../types/dsp';
import type { NodeLibraryGroup } from '../data/nodeCatalog';

export interface GroupVisualTheme {
  label: string;
  accentHex: string;
  bgTint: string;
  borderTint: string;
  hoverBorder: string;
  badgeBg: string;
  badgeText: string;
  dotColor: string;
}

export const NODE_GROUP_THEME: Record<Exclude<NodeLibraryGroup, 'all'>, GroupVisualTheme> = {
  rf_mixer: {
    label: 'RF & Mixer',
    accentHex: '#2563EB',
    bgTint: '#EFF6FF',
    borderTint: '#BFDBFE',
    hoverBorder: '#60A5FA',
    badgeBg: '#DBEAFE',
    badgeText: '#1D4ED8',
    dotColor: '#3B82F6',
  },
  rate_transform: {
    label: 'Rate & FFT',
    accentHex: '#4F46E5',
    bgTint: '#EEF2FF',
    borderTint: '#C7D2FE',
    hoverBorder: '#818CF8',
    badgeBg: '#E0E7FF',
    badgeText: '#4338CA',
    dotColor: '#6366F1',
  },
  filter_sync: {
    label: 'Filter & Sync',
    accentHex: '#059669',
    bgTint: '#ECFDF5',
    borderTint: '#A7F3D0',
    hoverBorder: '#34D399',
    badgeBg: '#D1FAE5',
    badgeText: '#047857',
    dotColor: '#10B981',
  },
  demodulators: {
    label: 'Demod',
    accentHex: '#7C3AED',
    bgTint: '#F5F3FF',
    borderTint: '#DDD6FE',
    hoverBorder: '#A78BFA',
    badgeBg: '#EDE9FE',
    badgeText: '#6D28D9',
    dotColor: '#8B5CF6',
  },
  audio_fec: {
    label: 'Audio & FEC',
    accentHex: '#DB2777',
    bgTint: '#FDF2F8',
    borderTint: '#FBCFE8',
    hoverBorder: '#F472B6',
    badgeBg: '#FCE7F3',
    badgeText: '#BE185D',
    dotColor: '#EC4899',
  },
  scope_sink: {
    label: 'Scope & Sink',
    accentHex: '#0891B2',
    bgTint: '#ECFEFF',
    borderTint: '#A5F3FC',
    hoverBorder: '#22D3EE',
    badgeBg: '#CFFAFE',
    badgeText: '#0E7490',
    dotColor: '#06B6D4',
  },
};

export function renderDspNodeIcon(
  kind: DspNodeKind,
  color = '#475569',
  size = 14
): React.ReactNode {
  const props = { size, strokeWidth: 2, color };
  switch (kind) {
    case 'rtl_source':
      return <Usb {...props} />;
    case 'dc_agc':
    case 'dc_blocker':
      return <Crosshair {...props} />;
    case 'iq_balancer':
      return <Compass {...props} />;
    case 'freq_xlating_fir':
      return <Filter {...props} />;
    case 'ddc_mixer':
      return <ArrowDownUpLike size={size} color={color} />;
    case 'duc_upconverter':
      return <TrendingUp {...props} />;
    case 'nco_oscillator':
    case 'cordic_rotator':
      return <RefreshCw {...props} />;
    case 'bfo_oscillator':
      return <Waves {...props} />;
    case 'cic_filter':
    case 'decimation':
      return <Layers {...props} />;
    case 'interpolation':
    case 'resampler_farrow':
      return <Shuffle {...props} />;
    case 'pfb_channelizer':
      return <Split {...props} />;
    case 'windowing':
      return <SlidersHorizontal {...props} />;
    case 'fft_ifft':
    case 'fft_waterfall':
      return <AudioWaveform {...props} />;
    case 'zoom_fft':
      return <Search {...props} />;
    case 'hilbert_transform':
      return <Activity {...props} />;
    case 'noise_blanker':
      return <ZapOff {...props} />;
    case 'notch_filter':
      return <Ban {...props} />;
    case 'squelch':
      return <VolumeX {...props} />;
    case 'matched_filter':
      return <Activity {...props} />;
    case 'adaptive_equalizer':
      return <SlidersHorizontal {...props} />;
    case 'pll_costas':
    case 'afc_control':
      return <Compass {...props} />;
    case 'timing_recovery':
      return <Timer {...props} />;
    case 'wbfm_demod':
      return <Headphones {...props} />;
    case 'nfm_demod':
    case 'quadrature_demod':
      return <Radio {...props} />;
    case 'am_demod':
    case 'sam_demod':
    case 'envelope_detector':
    case 'ssb_weaver_demod':
      return <Waves {...props} />;
    case 'fsk_msk_demod':
      return <Binary {...props} />;
    case 'psk_qam_demod':
      return <Grid2x2 {...props} />;
    case 'fm_deemphasis':
    case 'audio_filter':
    case 'cw_peak_filter':
      return <SlidersHorizontal {...props} />;
    case 'stereo_decoder':
      return <Headphones {...props} />;
    case 'digital_nr':
    case 'wiener_nr':
      return <Shield {...props} />;
    case 'vad_detector':
      return <Mic {...props} />;
    case 'audio_limiter':
      return <Gauge {...props} />;
    case 'rds_decoder':
      return <Radio {...props} />;
    case 'ctcss_dcs_decoder':
      return <Hash {...props} />;
    case 'dtmf_decoder':
      return <Phone {...props} />;
    case 'viterbi_fec':
      return <Cpu {...props} />;
    case 'descrambler_lfsr':
      return <Shuffle {...props} />;
    case 'adsb_decoder':
      return <Plane {...props} />;
    case 'ais_decoder':
      return <Ship {...props} />;
    case 'noaa_apt_decoder':
      return <Satellite {...props} />;
    case 'geo_map_tracker':
      return <Globe {...props} />;
    case 's_meter':
      return <Gauge {...props} />;
    case 'spectrum_averaging':
      return <Activity {...props} />;
    case 'audio_sink':
      return <Volume2 {...props} />;
    case 'iq_recorder':
      return <Disc {...props} />;
    default:
      return <MapPin {...props} />;
  }
}

function ArrowDownUpLike({ size, color }: { size: number; color: string }) {
  return <Activity size={size} strokeWidth={2} color={color} />;
}
