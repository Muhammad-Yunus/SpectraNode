import type {
  DspGraphConfig,
  DspNode,
  DspNodeKind,
  DspNodeParams,
  DspWire,
  PresetConfig,
  ProjectTemplateId,
} from '../types/dsp.ts';
import { NODE_CATALOG_BY_KIND } from './nodeCatalog.ts';

export const DEFAULT_GRAPH_CONFIG: DspGraphConfig = {
  version: '1.2',
  centerFreqHz: 104300000,
  sampleRateHz: 2400000,
  rfGainDb: 'auto',
  bandwidthHz: 150000,
  centerOffsetHz: 0,
  nodes: [
    {
      id: 'node-rtl-source',
      kind: 'rtl_source',
      category: 'source',
      title: 'RTL-SDR Source',
      x: 24,
      y: 128,
      width: 204,
      inputs: [],
      outputs: [{ id: 'iq-out', label: 'IQ Out', direction: 'out', signalType: 'iq' }],
      params: {
        centerFreqHz: 104300000,
        sampleRateHz: 2400000,
        rfGainDb: 'auto',
      },
    },
    {
      id: 'node-dc-agc',
      kind: 'dc_agc',
      category: 'filter',
      title: 'DC Blocker & AGC',
      x: 316,
      y: 208,
      width: 188,
      inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
      outputs: [{ id: 'iq-out', label: 'Output', direction: 'out', signalType: 'iq' }],
      params: {
        agcLevel: 54,
      },
    },
    {
      id: 'node-fir-filter',
      kind: 'freq_xlating_fir',
      category: 'dsp',
      title: 'Freq Xlating FIR Filter',
      x: 576,
      y: 120,
      width: 224,
      inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
      outputs: [{ id: 'iq-out', label: 'Filtered IQ', direction: 'out', signalType: 'iq' }],
      params: {
        bandwidthHz: 150000,
        centerOffsetHz: 0,
      },
    },
    {
      id: 'node-wbfm-demod',
      kind: 'wbfm_demod',
      category: 'source',
      title: 'WBFM Demodulator',
      x: 862,
      y: 34,
      width: 214,
      inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
      outputs: [{ id: 'audio-out', label: 'Audio Baseband', direction: 'out', signalType: 'audio' }],
      params: {
        demodEnabled: true,
        deEmphasisUs: 75,
        stereoMode: true,
      },
    },
    {
      id: 'node-rds-decoder',
      kind: 'rds_decoder',
      category: 'decoder',
      title: 'RDS Decoder',
      x: 862,
      y: 280,
      width: 214,
      inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
      outputs: [],
      params: {},
    },
    {
      id: 'node-audio-sink',
      kind: 'audio_sink',
      category: 'sink',
      title: 'Audio Sink',
      x: 1146,
      y: 16,
      width: 222,
      inputs: [{ id: 'audio-in', label: 'Audio In', direction: 'in', signalType: 'audio' }],
      outputs: [],
      params: {
        volume: 65,
        audioSampleRate: 48000,
      },
    },
    {
      id: 'node-fft-waterfall',
      kind: 'fft_waterfall',
      category: 'sink',
      title: 'FFT Spectrum & Waterfall',
      x: 1146,
      y: 254,
      width: 222,
      inputs: [
        {
          id: 'sig-in',
          label: 'IQ / Audio Tap',
          direction: 'in',
          signalType: 'iq',
          acceptsTypes: ['iq', 'audio'],
        },
      ],
      outputs: [],
      params: {},
    },
  ],
  wires: [
    {
      id: 'wire-1',
      sourceNodeId: 'node-rtl-source',
      sourcePortId: 'iq-out',
      targetNodeId: 'node-dc-agc',
      targetPortId: 'iq-in',
      badgeText: '2.4 MSPS IQ',
      badgeTone: 'cyan',
    },
    {
      id: 'wire-2',
      sourceNodeId: 'node-dc-agc',
      sourcePortId: 'iq-out',
      targetNodeId: 'node-fir-filter',
      targetPortId: 'iq-in',
      badgeText: '150 kHz',
      badgeTone: 'emerald',
    },
    {
      id: 'wire-3',
      sourceNodeId: 'node-fir-filter',
      sourcePortId: 'iq-out',
      targetNodeId: 'node-wbfm-demod',
      targetPortId: 'iq-in',
      badgeText: '150 kHz',
      badgeTone: 'violet',
    },
    {
      id: 'wire-4',
      sourceNodeId: 'node-fir-filter',
      sourcePortId: 'iq-out',
      targetNodeId: 'node-rds-decoder',
      targetPortId: 'iq-in',
      badgeText: '150 kHz',
      badgeTone: 'violet',
    },
    {
      id: 'wire-5',
      sourceNodeId: 'node-wbfm-demod',
      sourcePortId: 'audio-out',
      targetNodeId: 'node-audio-sink',
      targetPortId: 'audio-in',
      badgeText: '48 kHz Audio',
      badgeTone: 'indigo',
    },
    {
      id: 'wire-6',
      sourceNodeId: 'node-wbfm-demod',
      sourcePortId: 'audio-out',
      targetNodeId: 'node-fft-waterfall',
      targetPortId: 'sig-in',
      badgeText: '48 kHz Audio',
      badgeTone: 'indigo',
    },
  ],
};

export const RF_PRESETS: PresetConfig[] = [
  {
    id: 'fm-broadcast-101',
    name: 'FM Broadcast (101.0 MHz)',
    bandLabel: 'FM Band',
    centerFreqHz: 101000000,
    sampleRateHz: 2400000,
    bandwidthHz: 150000,
    modulation: 'WBFM',
    deEmphasisUs: 50,
    description: 'Wideband FM Stereo (50µs ID/EU/APAC) + 57 kHz RDS',
  },
  {
    id: 'fm-broadcast',
    name: 'FM Broadcast (104.3 MHz)',
    bandLabel: 'FM Band',
    centerFreqHz: 104300000,
    sampleRateHz: 2400000,
    bandwidthHz: 150000,
    modulation: 'WBFM',
    deEmphasisUs: 75,
    description: 'Wideband FM Stereo (75µs Americas) + 57 kHz RDS',
  },
  {
    id: 'fm-jakarta-963',
    name: 'FM RRI Pro / Metro (96.3 MHz)',
    bandLabel: 'FM Band',
    centerFreqHz: 96300000,
    sampleRateHz: 2400000,
    bandwidthHz: 150000,
    modulation: 'WBFM',
    deEmphasisUs: 50,
    description: 'Regional FM Broadcast Stereo + 57 kHz RDS Subcarrier',
  },
  {
    id: 'fm-dx-885',
    name: 'FM Narrow / DX (88.5 MHz)',
    bandLabel: 'FM Band',
    centerFreqHz: 88500000,
    sampleRateHz: 1800000,
    bandwidthHz: 100000,
    modulation: 'WBFM',
    deEmphasisUs: 50,
    description: 'Tight 100 kHz IF selectivity for adjacent FM stations',
  },
  {
    id: 'airband-tower',
    name: 'Airband Tower (118.100 MHz)',
    bandLabel: 'Airband AM',
    centerFreqHz: 118100000,
    sampleRateHz: 1800000,
    bandwidthHz: 12500,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: 'VHF Aeronautical ATC Tower Voice (AM Envelope)',
  },
  {
    id: 'airband-approach',
    name: 'Airband Approach (119.100 MHz)',
    bandLabel: 'Airband AM',
    centerFreqHz: 119100000,
    sampleRateHz: 1800000,
    bandwidthHz: 12500,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: 'Terminal Radar Approach Control (TRACON) Voice AM',
  },
  {
    id: 'airband-guard',
    name: 'Airband Guard (121.500 MHz)',
    bandLabel: 'Airband AM',
    centerFreqHz: 121500000,
    sampleRateHz: 1800000,
    bandwidthHz: 12500,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: 'International Aeronautical Emergency Channel (AM)',
  },
  {
    id: 'airband-ground',
    name: 'Airband Ground (121.900 MHz)',
    bandLabel: 'Airband AM',
    centerFreqHz: 121900000,
    sampleRateHz: 1800000,
    bandwidthHz: 12500,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: 'Airport Taxiway & Ground Movement Control (AM)',
  },
  {
    id: 'airband-atis',
    name: 'Airband ATIS (127.800 MHz)',
    bandLabel: 'Airband AM',
    centerFreqHz: 127800000,
    sampleRateHz: 1800000,
    bandwidthHz: 12500,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: 'Continuous Airport Weather & Runway Broadcast (AM)',
  },
  {
    id: 'airband-acars',
    name: 'Airband ACARS (131.550 MHz)',
    bandLabel: 'Airband AM',
    centerFreqHz: 131550000,
    sampleRateHz: 1800000,
    bandwidthHz: 25000,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: 'VHF Aircraft 2400-baud MSK ACARS Datalink Bursts',
  },
  {
    id: 'noaa-15-apt',
    name: 'NOAA-15 APT + Map (137.620 MHz)',
    bandLabel: 'NOAA APT',
    centerFreqHz: 137620000,
    sampleRateHz: 1024000,
    bandwidthHz: 40000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: 'Polar Weather Sat 2400 Hz APT Scanlines + Geo Track Map',
    pipelineTemplate: 'noaa_apt',
  },
  {
    id: 'noaa-18-apt',
    name: 'NOAA-18 APT + Map (137.9125 MHz)',
    bandLabel: 'NOAA APT',
    centerFreqHz: 137912500,
    sampleRateHz: 1024000,
    bandwidthHz: 40000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: 'NOAA-18 APT Telemetry Decoder + Live Satellite Map Tracker',
    pipelineTemplate: 'noaa_apt',
  },
  {
    id: 'noaa-19-apt',
    name: 'NOAA-19 APT + Map (137.100 MHz)',
    bandLabel: 'NOAA APT',
    centerFreqHz: 137100000,
    sampleRateHz: 1024000,
    bandwidthHz: 40000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: 'NOAA-19 APT Weather Satellite Imagery + Geo Pass Tracker',
    pipelineTemplate: 'noaa_apt',
  },
  {
    id: 'meteor-m2-lrpt',
    name: 'METEOR-M2 Sat + Map (137.900 MHz)',
    bandLabel: 'NOAA APT',
    centerFreqHz: 137900000,
    sampleRateHz: 1024000,
    bandwidthHz: 120000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: '72 kbps QPSK Weather Sat Downlink + Orbital Map Tracker',
    pipelineTemplate: 'noaa_apt',
  },
  {
    id: 'aprs-vhf',
    name: 'APRS VHF Packet (144.800 MHz)',
    bandLabel: '2m VHF',
    centerFreqHz: 144800000,
    sampleRateHz: 1024000,
    bandwidthHz: 15000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: '1200-baud AFSK AX.25 Amateur Position Telemetry',
  },
  {
    id: 'ham-2m-repeater',
    name: '2m Repeater Downlink (145.600 MHz)',
    bandLabel: '2m VHF',
    centerFreqHz: 145600000,
    sampleRateHz: 2048000,
    bandwidthHz: 15000,
    modulation: 'NFM',
    deEmphasisUs: 75,
    description: 'VHF Amateur FM Repeater Output Sub-band (NFM)',
  },
  {
    id: 'iss-aprs',
    name: 'ISS / APRS VHF (145.825 MHz)',
    bandLabel: 'APRS / Sat',
    centerFreqHz: 145825000,
    sampleRateHz: 1024000,
    bandwidthHz: 16000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: 'Space Station & VHF 1200-baud AFSK Packet Telemetry',
  },
  {
    id: 'ham-2m',
    name: '2m Amateur Simplex (146.520 MHz)',
    bandLabel: '2m VHF',
    centerFreqHz: 146520000,
    sampleRateHz: 2048000,
    bandwidthHz: 16000,
    modulation: 'NFM',
    deEmphasisUs: 75,
    description: '2-Meter VHF National Simplex Calling Channel (NFM)',
  },
  {
    id: 'pocsag-pager',
    name: 'POCSAG Pager (152.240 MHz)',
    bandLabel: 'VHF Data',
    centerFreqHz: 152240000,
    sampleRateHz: 1024000,
    bandwidthHz: 15000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: '1200/2400 bps FSK Alphanumeric Paging Burst Band',
  },
  {
    id: 'marine-dsc-70',
    name: 'Marine DSC Ch 70 (156.525 MHz)',
    bandLabel: 'Marine VHF',
    centerFreqHz: 156525000,
    sampleRateHz: 1024000,
    bandwidthHz: 16000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: 'Maritime Digital Selective Calling Distress Channel',
  },
  {
    id: 'marine-ch16',
    name: 'Marine VHF Ch 16 (156.800 MHz)',
    bandLabel: 'Marine VHF',
    centerFreqHz: 156800000,
    sampleRateHz: 1024000,
    bandwidthHz: 16000,
    modulation: 'NFM',
    deEmphasisUs: 75,
    description: 'International Maritime Calling & Distress (NFM)',
  },
  {
    id: 'ais-marine-a',
    name: 'AIS Ship Radar Ch A (161.975 MHz)',
    bandLabel: 'AIS Marine',
    centerFreqHz: 161975000,
    sampleRateHz: 1024000,
    bandwidthHz: 25000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: 'AIS Ch 87B 9600 bps GMSK Vessel Decoder + Live Maritime Map',
    pipelineTemplate: 'ais_map',
  },
  {
    id: 'ais-marine-b',
    name: 'AIS Ship Radar Ch B (162.025 MHz)',
    bandLabel: 'AIS Marine',
    centerFreqHz: 162025000,
    sampleRateHz: 1024000,
    bandwidthHz: 25000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: 'AIS Ch 88B 9600 bps GMSK Vessel Decoder + Live Maritime Map',
    pipelineTemplate: 'ais_map',
  },
  {
    id: 'noaa-wx',
    name: 'NOAA Weather Radio (162.550 MHz)',
    bandLabel: 'NOAA WX',
    centerFreqHz: 162550000,
    sampleRateHz: 1024000,
    bandwidthHz: 25000,
    modulation: 'NFM',
    deEmphasisUs: 75,
    description: 'Narrowband FM Marine & Weather Voice Broadcast',
  },
  {
    id: 'ism-315',
    name: 'ISM Keyfob / TPMS (315.000 MHz)',
    bandLabel: 'ISM 315',
    centerFreqHz: 315000000,
    sampleRateHz: 2048000,
    bandwidthHz: 50000,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: 'OOK/ASK Automotive TPMS & Remote Control Spectrum',
  },
  {
    id: 'ham-70cm',
    name: '70cm Amateur (432.100 MHz)',
    bandLabel: '70cm UHF',
    centerFreqHz: 432100000,
    sampleRateHz: 2048000,
    bandwidthHz: 16000,
    modulation: 'NFM',
    deEmphasisUs: 75,
    description: 'UHF 70-Centimeter Weak-Signal & Repeater Sub-band',
  },
  {
    id: 'ism-433',
    name: 'ISM 433 Sensors (433.920 MHz)',
    bandLabel: 'ISM 433',
    centerFreqHz: 433920000,
    sampleRateHz: 2048000,
    bandwidthHz: 50000,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: '433.92 MHz OOK/ASK Weather Stations & IoT Sensors',
  },
  {
    id: 'pmr446',
    name: 'PMR446 Ch 1 (446.006 MHz)',
    bandLabel: 'PMR446',
    centerFreqHz: 446006250,
    sampleRateHz: 1024000,
    bandwidthHz: 12500,
    modulation: 'NFM',
    deEmphasisUs: 75,
    description: 'UHF License-Free Walkie-Talkie Band (12.5 kHz NFM)',
  },
  {
    id: 'frs-gmrs',
    name: 'FRS / GMRS Ch 1 (462.5625 MHz)',
    bandLabel: 'FRS/GMRS',
    centerFreqHz: 462562500,
    sampleRateHz: 1024000,
    bandwidthHz: 12500,
    modulation: 'NFM',
    deEmphasisUs: 75,
    description: 'UHF Family Radio & General Mobile Simplex (NFM)',
  },
  {
    id: 'ism-868',
    name: 'ISM 868 LoRa / IoT (868.300 MHz)',
    bandLabel: 'ISM 868',
    centerFreqHz: 868300000,
    sampleRateHz: 2048000,
    bandwidthHz: 125000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: 'EU/ID SRD Telemetry, LoRaWAN & Smart Meter Band',
  },
  {
    id: 'ism-915',
    name: 'ISM 915 Telemetry (915.000 MHz)',
    bandLabel: 'ISM 915',
    centerFreqHz: 915000000,
    sampleRateHz: 2400000,
    bandwidthHz: 125000,
    modulation: 'NFM',
    deEmphasisUs: 0,
    description: '915 MHz Drone Telemetry, LoRa & RF Sensor Band',
  },
  {
    id: 'adsb-1090',
    name: 'ADS-B Aircraft Radar + Map (1090 MHz)',
    bandLabel: 'ADS-B',
    centerFreqHz: 1090000000,
    sampleRateHz: 2400000,
    bandwidthHz: 240000,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: '1090 MHz Mode-S Aviation Decoder + Live Radar Map Tracker',
    pipelineTemplate: 'adsb_map',
  },
  {
    id: 'hydrogen-1420',
    name: 'Hydrogen Line H-I (1420.405 MHz)',
    bandLabel: 'L-Band Astro',
    centerFreqHz: 1420405752,
    sampleRateHz: 2400000,
    bandwidthHz: 200000,
    modulation: 'AM',
    deEmphasisUs: 0,
    description: 'Galactic 21cm Neutral Hydrogen Radio Astronomy Spectral Line',
  },
  {
    id: 'hf-40m-ssb',
    name: '40m Amateur LSB (7.100 MHz)',
    bandLabel: '40m HF',
    centerFreqHz: 7100000,
    sampleRateHz: 1024000,
    bandwidthHz: 2800,
    modulation: 'SSB',
    deEmphasisUs: 0,
    description: 'HF Direct Sampling (Q-Branch) + CORDIC + Hilbert Weaver LSB',
  },
  {
    id: 'hf-sw-am',
    name: 'Shortwave Broadcast (9.500 MHz)',
    bandLabel: 'Shortwave',
    centerFreqHz: 9500000,
    sampleRateHz: 1024000,
    bandwidthHz: 10000,
    modulation: 'SAM',
    deEmphasisUs: 0,
    description: 'HF Direct Sampling + AFC + Notch + Synchronous AM (SAM)',
  },
];

export {
  NODE_CATALOG_BY_KIND,
  NODE_LIBRARY_CATALOG,
  NODE_LIBRARY_GROUPS,
  type NodeLibraryGroup,
  type NodeLibraryItem,
} from './nodeCatalog.ts';

export function getBandLabel(freqHz: number): string {
  const mhz = freqHz / 1e6;
  if (mhz >= 6.9 && mhz <= 7.4) return '40m HF';
  if (mhz >= 9.3 && mhz <= 10.1) return 'Shortwave';
  if (mhz >= 0.5 && mhz < 24.0) return 'HF Direct';
  if (mhz >= 87.5 && mhz <= 108.0) return 'FM Band';
  if (mhz > 108.0 && mhz <= 136.9) return 'Airband AM';
  if (mhz >= 137.0 && mhz <= 138.2) return 'NOAA APT';
  if (mhz >= 144.0 && mhz <= 148.0) return '2m VHF';
  if (mhz >= 152.0 && mhz <= 153.5) return 'VHF Data';
  if (mhz >= 156.0 && mhz <= 158.0) return 'Marine VHF';
  if (mhz >= 161.9 && mhz <= 162.1) return 'AIS Marine';
  if (mhz >= 162.4 && mhz <= 162.56) return 'NOAA WX';
  if (mhz >= 314.0 && mhz <= 316.0) return 'ISM 315';
  if (mhz >= 433.0 && mhz <= 434.8) return 'ISM 433';
  if (mhz >= 446.0 && mhz <= 446.2) return 'PMR446';
  if (mhz >= 462.5 && mhz <= 467.8) return 'FRS/GMRS';
  if (mhz >= 420.0 && mhz <= 450.0) return '70cm UHF';
  if (mhz >= 863.0 && mhz <= 870.0) return 'ISM 868';
  if (mhz >= 902.0 && mhz <= 928.0) return 'ISM 915';
  if (mhz >= 1088.0 && mhz <= 1092.0) return 'ADS-B';
  if (mhz >= 1400.0 && mhz <= 1430.0) return 'L-Band Astro';
  return 'VHF/UHF';
}

export function createProjectTemplateGraph(
  template: ProjectTemplateId,
  customFreqHz?: number,
  customSampleRateHz?: number,
  customBandwidthHz?: number
): DspGraphConfig {
  const base = JSON.parse(JSON.stringify(DEFAULT_GRAPH_CONFIG)) as DspGraphConfig;

  if (template === 'wbfm_rds') {
    return base;
  }

  if (template === 'noaa_apt') {
    const freq = customFreqHz ?? 137_100_000;
    const sr = customSampleRateHz ?? 1_024_000;
    const bw = customBandwidthHz ?? 40_000;
    return {
      version: '1.2',
      centerFreqHz: freq,
      sampleRateHz: sr,
      rfGainDb: 'auto',
      bandwidthHz: bw,
      centerOffsetHz: 0,
      nodes: [
        { ...base.nodes[0], x: 24, y: 120, params: { centerFreqHz: freq, sampleRateHz: sr, rfGainDb: 'auto' } },
        { ...base.nodes[1], x: 266, y: 162 },
        {
          ...base.nodes[2],
          x: 492,
          y: 96,
          params: { bandwidthHz: bw, centerOffsetHz: 0, firTaps: 63, windowType: 'hamming' },
        },
        {
          id: 'node-nfm-noaa',
          kind: 'nfm_demod',
          category: 'dsp',
          title: 'NFM Demodulator',
          x: 758,
          y: 30,
          width: 214,
          inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
          outputs: [{ id: 'audio-out', label: 'Audio Out', direction: 'out', signalType: 'audio' }],
          params: { demodEnabled: true, nfmDeviationHz: 12500, deEmphasisUs: 0 },
        },
        {
          id: 'node-noaa-apt',
          kind: 'noaa_apt_decoder',
          category: 'decoder',
          title: 'NOAA APT Decoder',
          x: 1018,
          y: 26,
          width: 226,
          inputs: [
            {
              id: 'sig-in',
              label: 'Audio / IQ',
              direction: 'in',
              signalType: 'audio',
              acceptsTypes: ['audio', 'iq'],
            },
          ],
          outputs: [{ id: 'data-out', label: 'Bits Out', direction: 'out', signalType: 'data' }],
          params: { aptChannelMode: 'APT_AB' },
        },
        {
          id: 'node-geo-map',
          kind: 'geo_map_tracker',
          category: 'sink',
          title: 'Geo Map & Radar Tracker',
          x: 1286,
          y: 24,
          width: 256,
          inputs: [
            {
              id: 'sig-in',
              label: 'Decoder / IQ',
              direction: 'in',
              signalType: 'data',
              acceptsTypes: ['data', 'iq', 'audio'],
            },
          ],
          outputs: [],
          params: {
            trackerMode: 'noaa',
            stationLat: -6.2088,
            stationLon: 106.8456,
            mapRangeKm: 1200,
          },
        },
        { ...base.nodes[5], x: 1018, y: 212 },
        { ...base.nodes[6], x: 758, y: 248 },
      ],
      wires: [
        {
          id: 'wire-1',
          sourceNodeId: 'node-rtl-source',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-dc-agc',
          targetPortId: 'iq-in',
          badgeText: `${(sr / 1e6).toFixed(3)} MSPS IQ`,
          badgeTone: 'cyan',
        },
        {
          id: 'wire-2',
          sourceNodeId: 'node-dc-agc',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-fir-filter',
          targetPortId: 'iq-in',
          badgeText: `${Math.round(bw / 1000)} kHz`,
          badgeTone: 'emerald',
        },
        {
          id: 'wire-3',
          sourceNodeId: 'node-fir-filter',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-nfm-noaa',
          targetPortId: 'iq-in',
          badgeText: `${Math.round(bw / 1000)} kHz`,
          badgeTone: 'violet',
        },
        {
          id: 'wire-4',
          sourceNodeId: 'node-nfm-noaa',
          sourcePortId: 'audio-out',
          targetNodeId: 'node-noaa-apt',
          targetPortId: 'sig-in',
          badgeText: '2400 Hz APT',
          badgeTone: 'indigo',
        },
        {
          id: 'wire-5',
          sourceNodeId: 'node-noaa-apt',
          sourcePortId: 'data-out',
          targetNodeId: 'node-geo-map',
          targetPortId: 'sig-in',
          badgeText: 'APT Pass',
          badgeTone: 'rose',
        },
        {
          id: 'wire-6',
          sourceNodeId: 'node-nfm-noaa',
          sourcePortId: 'audio-out',
          targetNodeId: 'node-audio-sink',
          targetPortId: 'audio-in',
          badgeText: '48 kHz Audio',
          badgeTone: 'indigo',
        },
        {
          id: 'wire-7',
          sourceNodeId: 'node-fir-filter',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-fft-waterfall',
          targetPortId: 'sig-in',
          badgeText: 'Channel IQ',
          badgeTone: 'violet',
        },
      ],
    };
  }

  if (template === 'ais_map') {
    const freq = customFreqHz ?? 161_975_000;
    const sr = customSampleRateHz ?? 1_024_000;
    const bw = customBandwidthHz ?? 25_000;
    const aisCh = Math.abs(freq - 162_025_000) < 15_000 ? 'B_162.025' : 'A_161.975';
    return {
      version: '1.2',
      centerFreqHz: freq,
      sampleRateHz: sr,
      rfGainDb: 'auto',
      bandwidthHz: bw,
      centerOffsetHz: 0,
      nodes: [
        { ...base.nodes[0], x: 24, y: 120, params: { centerFreqHz: freq, sampleRateHz: sr, rfGainDb: 'auto' } },
        { ...base.nodes[1], x: 268, y: 162 },
        {
          ...base.nodes[2],
          x: 496,
          y: 96,
          params: { bandwidthHz: bw, centerOffsetHz: 0, firTaps: 63, windowType: 'hamming' },
        },
        {
          id: 'node-ais-decoder',
          kind: 'ais_decoder',
          category: 'decoder',
          title: 'AIS Ship Decoder',
          x: 774,
          y: 28,
          width: 222,
          inputs: [
            {
              id: 'sig-in',
              label: 'IQ / NFM',
              direction: 'in',
              signalType: 'data',
              acceptsTypes: ['data', 'iq', 'audio'],
            },
          ],
          outputs: [{ id: 'data-out', label: 'Bits Out', direction: 'out', signalType: 'data' }],
          params: { aisChannel: aisCh, symbolRateBaud: 9600 },
        },
        {
          id: 'node-geo-map',
          kind: 'geo_map_tracker',
          category: 'sink',
          title: 'Geo Map & Radar Tracker',
          x: 1054,
          y: 24,
          width: 256,
          inputs: [
            {
              id: 'sig-in',
              label: 'Decoder / IQ',
              direction: 'in',
              signalType: 'data',
              acceptsTypes: ['data', 'iq', 'audio'],
            },
          ],
          outputs: [],
          params: {
            trackerMode: 'ais',
            stationLat: -6.2088,
            stationLon: 106.8456,
            mapRangeKm: 120,
          },
        },
        {
          id: 'node-nfm-ais',
          kind: 'nfm_demod',
          category: 'dsp',
          title: 'NFM Demodulator',
          x: 774,
          y: 210,
          width: 214,
          inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
          outputs: [{ id: 'audio-out', label: 'Audio Out', direction: 'out', signalType: 'audio' }],
          params: { demodEnabled: false, nfmDeviationHz: 5000, deEmphasisUs: 0 },
        },
        { ...base.nodes[5], x: 1054, y: 266 },
        { ...base.nodes[6], x: 496, y: 344 },
      ],
      wires: [
        {
          id: 'wire-1',
          sourceNodeId: 'node-rtl-source',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-dc-agc',
          targetPortId: 'iq-in',
          badgeText: `${(sr / 1e6).toFixed(3)} MSPS IQ`,
          badgeTone: 'cyan',
        },
        {
          id: 'wire-2',
          sourceNodeId: 'node-dc-agc',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-fir-filter',
          targetPortId: 'iq-in',
          badgeText: `${Math.round(bw / 1000)} kHz`,
          badgeTone: 'emerald',
        },
        {
          id: 'wire-3',
          sourceNodeId: 'node-fir-filter',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-ais-decoder',
          targetPortId: 'sig-in',
          badgeText: '9600 GMSK',
          badgeTone: 'violet',
        },
        {
          id: 'wire-4',
          sourceNodeId: 'node-ais-decoder',
          sourcePortId: 'data-out',
          targetNodeId: 'node-geo-map',
          targetPortId: 'sig-in',
          badgeText: 'AIS Vessels',
          badgeTone: 'rose',
        },
        {
          id: 'wire-5',
          sourceNodeId: 'node-fir-filter',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-nfm-ais',
          targetPortId: 'iq-in',
          badgeText: `${Math.round(bw / 1000)} kHz`,
          badgeTone: 'violet',
        },
        {
          id: 'wire-6',
          sourceNodeId: 'node-nfm-ais',
          sourcePortId: 'audio-out',
          targetNodeId: 'node-audio-sink',
          targetPortId: 'audio-in',
          badgeText: '48 kHz Audio',
          badgeTone: 'indigo',
        },
        {
          id: 'wire-7',
          sourceNodeId: 'node-dc-agc',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-fft-waterfall',
          targetPortId: 'sig-in',
          badgeText: 'RF IQ',
          badgeTone: 'emerald',
        },
      ],
    };
  }

  if (template === 'adsb_map') {
    const freq = customFreqHz ?? 1_090_000_000;
    const sr = customSampleRateHz ?? 2_400_000;
    return {
      version: '1.2',
      centerFreqHz: freq,
      sampleRateHz: sr,
      rfGainDb: 'auto',
      bandwidthHz: 240_000,
      centerOffsetHz: 0,
      nodes: [
        { ...base.nodes[0], x: 24, y: 120, params: { centerFreqHz: freq, sampleRateHz: sr, rfGainDb: 'auto' } },
        { ...base.nodes[1], x: 290, y: 160, params: { agcLevel: 60 } },
        {
          id: 'node-adsb-decoder',
          kind: 'adsb_decoder',
          category: 'decoder',
          title: 'ADS-B 1090 Decoder',
          x: 560,
          y: 66,
          width: 222,
          inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
          outputs: [{ id: 'data-out', label: 'Bits Out', direction: 'out', signalType: 'data' }],
          params: { adsbMinSnrDb: 6 },
        },
        {
          id: 'node-geo-map',
          kind: 'geo_map_tracker',
          category: 'sink',
          title: 'Geo Map & Radar Tracker',
          x: 846,
          y: 34,
          width: 260,
          inputs: [
            {
              id: 'sig-in',
              label: 'Decoder / IQ',
              direction: 'in',
              signalType: 'data',
              acceptsTypes: ['data', 'iq', 'audio'],
            },
          ],
          outputs: [],
          params: {
            trackerMode: 'adsb',
            stationLat: -6.2088,
            stationLon: 106.8456,
            mapRangeKm: 300,
          },
        },
        { ...base.nodes[6], x: 560, y: 244 },
      ],
      wires: [
        {
          id: 'wire-1',
          sourceNodeId: 'node-rtl-source',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-dc-agc',
          targetPortId: 'iq-in',
          badgeText: '2.4 MSPS IQ',
          badgeTone: 'cyan',
        },
        {
          id: 'wire-2',
          sourceNodeId: 'node-dc-agc',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-adsb-decoder',
          targetPortId: 'iq-in',
          badgeText: '1090 Mode-S',
          badgeTone: 'emerald',
        },
        {
          id: 'wire-3',
          sourceNodeId: 'node-adsb-decoder',
          sourcePortId: 'data-out',
          targetNodeId: 'node-geo-map',
          targetPortId: 'sig-in',
          badgeText: 'ADS-B Tracks',
          badgeTone: 'rose',
        },
        {
          id: 'wire-4',
          sourceNodeId: 'node-dc-agc',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-fft-waterfall',
          targetPortId: 'sig-in',
          badgeText: '2.4 MHz RF',
          badgeTone: 'emerald',
        },
      ],
    };
  }

  if (template === 'nfm_squelch') {
    const freq = 162_400_000;
    const bw = 25_000;
    return {
      version: '1.2',
      centerFreqHz: freq,
      sampleRateHz: 2_400_000,
      rfGainDb: 'auto',
      bandwidthHz: bw,
      centerOffsetHz: 0,
      nodes: [
        { ...base.nodes[0], params: { centerFreqHz: freq, sampleRateHz: 2_400_000, rfGainDb: 'auto' } },
        { ...base.nodes[1], x: 290, y: 205 },
        { ...base.nodes[2], x: 525, y: 118, params: { bandwidthHz: bw, centerOffsetHz: 0 } },
        {
          id: 'node-squelch-1',
          kind: 'squelch',
          category: 'filter',
          title: 'Power Squelch Gate',
          x: 796,
          y: 170,
          width: 210,
          inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
          outputs: [{ id: 'iq-out', label: 'Gated IQ', direction: 'out', signalType: 'iq' }],
          params: { thresholdDb: -48 },
        },
        {
          id: 'node-nfm-1',
          kind: 'nfm_demod',
          category: 'dsp',
          title: 'NFM Demodulator',
          x: 1052,
          y: 36,
          width: 216,
          inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
          outputs: [{ id: 'audio-out', label: 'Audio Out', direction: 'out', signalType: 'audio' }],
          params: { demodEnabled: true, nfmDeviationHz: 5000, deEmphasisUs: 75 },
        },
        { ...base.nodes[5], x: 1322, y: 18 },
        { ...base.nodes[6], x: 1322, y: 248 },
      ],
      wires: [
        {
          id: 'wire-1',
          sourceNodeId: 'node-rtl-source',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-dc-agc',
          targetPortId: 'iq-in',
          badgeText: '2.4 MSPS IQ',
          badgeTone: 'cyan',
        },
        {
          id: 'wire-2',
          sourceNodeId: 'node-dc-agc',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-fir-filter',
          targetPortId: 'iq-in',
          badgeText: '25 kHz',
          badgeTone: 'emerald',
        },
        {
          id: 'wire-3',
          sourceNodeId: 'node-fir-filter',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-squelch-1',
          targetPortId: 'iq-in',
          badgeText: '25 kHz',
          badgeTone: 'violet',
        },
        {
          id: 'wire-4',
          sourceNodeId: 'node-squelch-1',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-nfm-1',
          targetPortId: 'iq-in',
          badgeText: 'Gated IQ',
          badgeTone: 'emerald',
        },
        {
          id: 'wire-5',
          sourceNodeId: 'node-nfm-1',
          sourcePortId: 'audio-out',
          targetNodeId: 'node-audio-sink',
          targetPortId: 'audio-in',
          badgeText: '48 kHz Audio',
          badgeTone: 'indigo',
        },
        {
          id: 'wire-6',
          sourceNodeId: 'node-nfm-1',
          sourcePortId: 'audio-out',
          targetNodeId: 'node-fft-waterfall',
          targetPortId: 'sig-in',
          badgeText: 'Audio Tap',
          badgeTone: 'indigo',
        },
      ],
    };
  }

  if (template === 'airband_am') {
    const freq = 118_500_000;
    const bw = 12_500;
    return {
      version: '1.2',
      centerFreqHz: freq,
      sampleRateHz: 1_800_000,
      rfGainDb: 'auto',
      bandwidthHz: bw,
      centerOffsetHz: 0,
      nodes: [
        { ...base.nodes[0], params: { centerFreqHz: freq, sampleRateHz: 1_800_000, rfGainDb: 'auto' } },
        { ...base.nodes[1], x: 290, y: 205 },
        { ...base.nodes[2], x: 525, y: 118, params: { bandwidthHz: bw, centerOffsetHz: 0 } },
        {
          id: 'node-am-1',
          kind: 'am_demod',
          category: 'dsp',
          title: 'AM Demodulator',
          x: 804,
          y: 66,
          width: 216,
          inputs: [{ id: 'iq-in', label: 'IQ In', direction: 'in', signalType: 'iq' }],
          outputs: [{ id: 'audio-out', label: 'Audio Out', direction: 'out', signalType: 'audio' }],
          params: { demodEnabled: true, amAgcEnabled: true },
        },
        {
          id: 'node-audio-flt-1',
          kind: 'audio_filter',
          category: 'filter',
          title: 'Audio Bandpass Filter',
          x: 1072,
          y: 66,
          width: 216,
          inputs: [{ id: 'audio-in', label: 'Audio In', direction: 'in', signalType: 'audio' }],
          outputs: [{ id: 'audio-out', label: 'Filtered Audio', direction: 'out', signalType: 'audio' }],
          params: { audioHpfHz: 300, audioLpfHz: 3400, audioGainDb: 0 },
        },
        { ...base.nodes[5], x: 1344, y: 22 },
        { ...base.nodes[6], x: 1344, y: 254 },
      ],
      wires: [
        {
          id: 'wire-1',
          sourceNodeId: 'node-rtl-source',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-dc-agc',
          targetPortId: 'iq-in',
          badgeText: '1.8 MSPS IQ',
          badgeTone: 'cyan',
        },
        {
          id: 'wire-2',
          sourceNodeId: 'node-dc-agc',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-fir-filter',
          targetPortId: 'iq-in',
          badgeText: '12.5 kHz',
          badgeTone: 'emerald',
        },
        {
          id: 'wire-3',
          sourceNodeId: 'node-fir-filter',
          sourcePortId: 'iq-out',
          targetNodeId: 'node-am-1',
          targetPortId: 'iq-in',
          badgeText: '12.5 kHz',
          badgeTone: 'violet',
        },
        {
          id: 'wire-4',
          sourceNodeId: 'node-am-1',
          sourcePortId: 'audio-out',
          targetNodeId: 'node-audio-flt-1',
          targetPortId: 'audio-in',
          badgeText: '48 kHz Audio',
          badgeTone: 'indigo',
        },
        {
          id: 'wire-5',
          sourceNodeId: 'node-audio-flt-1',
          sourcePortId: 'audio-out',
          targetNodeId: 'node-audio-sink',
          targetPortId: 'audio-in',
          badgeText: 'Voice 300-3.4k',
          badgeTone: 'emerald',
        },
        {
          id: 'wire-6',
          sourceNodeId: 'node-am-1',
          sourcePortId: 'audio-out',
          targetNodeId: 'node-fft-waterfall',
          targetPortId: 'sig-in',
          badgeText: 'Audio Tap',
          badgeTone: 'indigo',
        },
      ],
    };
  }

  // 'fft_monitor' minimal RF spectrum & IQ recording setup
  return {
    version: '1.2',
    centerFreqHz: 433_920_000,
    sampleRateHz: 2_400_000,
    rfGainDb: 'auto',
    bandwidthHz: 150_000,
    centerOffsetHz: 0,
    nodes: [
      {
        ...base.nodes[0],
        params: { centerFreqHz: 433_920_000, sampleRateHz: 2_400_000, rfGainDb: 'auto' },
      },
      { ...base.nodes[1], x: 320, y: 180 },
      { ...base.nodes[6], x: 610, y: 120 },
    ],
    wires: [
      {
        id: 'wire-1',
        sourceNodeId: 'node-rtl-source',
        sourcePortId: 'iq-out',
        targetNodeId: 'node-dc-agc',
        targetPortId: 'iq-in',
        badgeText: '2.4 MSPS IQ',
        badgeTone: 'cyan',
      },
      {
        id: 'wire-2',
        sourceNodeId: 'node-dc-agc',
        sourcePortId: 'iq-out',
        targetNodeId: 'node-fft-waterfall',
        targetPortId: 'sig-in',
        badgeText: 'IQ Spectrum',
        badgeTone: 'emerald',
      },
    ],
  };
}

interface PresetNodeSpec {
  key: string;
  kind: DspNodeKind;
  col: number;
  row: number;
  params?: Partial<DspNodeParams>;
}

interface PresetWireSpec {
  from: string;
  to: string;
  badge?: string;
  tone?: DspWire['badgeTone'];
}

function buildPresetGraphSpec(
  preset: PresetConfig,
  nodeSpecs: PresetNodeSpec[],
  wireSpecs: PresetWireSpec[]
): DspGraphConfig {
  const rtlTemplate = DEFAULT_GRAPH_CONFIG.nodes[0];
  const isHfDirect = preset.centerFreqHz < 24_000_000;
  const nodesByKey = new Map<string, DspNode>();
  const nodes: DspNode[] = [];

  for (let i = 0; i < nodeSpecs.length; i++) {
    const spec = nodeSpecs[i];
    const x = Math.round(24 + spec.col * 268);
    const y = Math.round(24 + spec.row * 225);
    let node: DspNode;
    if (spec.kind === 'rtl_source') {
      node = {
        ...rtlTemplate,
        id: 'node-rtl-source',
        x,
        y,
        inputs: [],
        outputs: rtlTemplate.outputs.map((p) => ({ ...p })),
        params: {
          centerFreqHz: preset.centerFreqHz,
          sampleRateHz: preset.sampleRateHz,
          rfGainDb: 'auto',
          directSamplingMode: isHfDirect ? 'q_branch' : 'off',
          ...(spec.params ?? {}),
        },
      };
    } else {
      const catItem = NODE_CATALOG_BY_KIND.get(spec.kind);
      if (!catItem) {
        throw new Error(`Unknown DSP node kind in preset "${preset.id}": ${spec.kind}`);
      }
      const created = catItem.createNode(x, y);
      node = {
        ...created,
        id: `node-${preset.id}-${spec.key}-${i}`,
        params: {
          ...created.params,
          ...(spec.params ?? {}),
        },
      };
    }
    nodesByKey.set(spec.key, node);
    nodes.push(node);
  }

  const srLabel = `${(preset.sampleRateHz / 1e6).toFixed(
    preset.sampleRateHz === 2_400_000 || preset.sampleRateHz === 1_800_000 ? 1 : 3
  )} MSPS IQ`;
  const bwLabel = `${Number((preset.bandwidthHz / 1000).toFixed(preset.bandwidthHz % 1000 === 0 ? 0 : 1))} kHz`;

  const wires: DspWire[] = wireSpecs.map((ws, idx) => {
    const src = nodesByKey.get(ws.from);
    const dst = nodesByKey.get(ws.to);
    if (!src || !dst || src.outputs.length === 0 || dst.inputs.length === 0) {
      throw new Error(`Invalid wire "${ws.from} -> ${ws.to}" in preset "${preset.id}"`);
    }
    const outPort = src.outputs[0];
    const inPort = dst.inputs[0];

    let defaultBadge = bwLabel;
    let defaultTone: DspWire['badgeTone'] = 'violet';
    if (src.kind === 'rtl_source') {
      defaultBadge = srLabel;
      defaultTone = 'cyan';
    } else if (src.kind === 'dc_agc' || src.kind === 'dc_blocker' || src.kind === 'iq_balancer' || src.kind === 'noise_blanker' || src.kind === 'squelch') {
      defaultBadge = src.kind === 'squelch' ? 'Gated IQ' : 'IQ Stream';
      defaultTone = 'emerald';
    } else if (outPort.signalType === 'data' || src.category === 'decoder') {
      defaultBadge = `${src.params.symbolRateBaud ?? 9600} bps`;
      defaultTone = 'rose';
    } else if (outPort.signalType === 'audio') {
      defaultBadge = dst.kind === 'fft_waterfall' ? 'Audio Tap' : '48 kHz Audio';
      defaultTone = 'indigo';
    }

    return {
      id: `wire-${preset.id}-${idx + 1}`,
      sourceNodeId: src.id,
      sourcePortId: outPort.id,
      targetNodeId: dst.id,
      targetPortId: inPort.id,
      badgeText: ws.badge ?? defaultBadge,
      badgeTone: ws.tone ?? defaultTone,
    };
  });

  return {
    version: '1.2',
    centerFreqHz: preset.centerFreqHz,
    sampleRateHz: preset.sampleRateHz,
    rfGainDb: 'auto',
    bandwidthHz: preset.bandwidthHz,
    centerOffsetHz: 0,
    nodes,
    wires,
  };
}

export function createPresetPipelineGraph(preset: PresetConfig): DspGraphConfig {
  const bw = preset.bandwidthHz;
  switch (preset.id) {
    case 'fm-broadcast-101':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.7 },
          { key: 'bal', kind: 'iq_balancer', col: 1, row: 0.7 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.7, params: { bandwidthHz: bw, centerOffsetHz: 0 } },
          { key: 'wbfm', kind: 'wbfm_demod', col: 3, row: 0, params: { demodEnabled: true, deEmphasisUs: 0, stereoMode: false } },
          { key: 'deemph', kind: 'fm_deemphasis', col: 4, row: 0, params: { deEmphasisUs: 50 } },
          { key: 'stereo', kind: 'stereo_decoder', col: 5, row: 0, params: { stereoMode: true, deEmphasisUs: 50 } },
          { key: 'lim', kind: 'audio_limiter', col: 6, row: 0, params: { limiterCeilingDb: -1 } },
          { key: 'audio', kind: 'audio_sink', col: 7, row: 0, params: { volume: 65, audioSampleRate: 48000 } },
          { key: 'rds', kind: 'rds_decoder', col: 3, row: 0.95 },
          { key: 'smeter', kind: 's_meter', col: 3, row: 1.75 },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 1.1 },
        ],
        [
          { from: 'src', to: 'bal' },
          { from: 'bal', to: 'fir', badge: 'Balanced IQ', tone: 'emerald' },
          { from: 'fir', to: 'wbfm' },
          { from: 'wbfm', to: 'deemph', badge: 'MPX Baseband', tone: 'indigo' },
          { from: 'deemph', to: 'stereo', badge: '50µs MPX', tone: 'indigo' },
          { from: 'stereo', to: 'lim', badge: 'L/R Stereo', tone: 'indigo' },
          { from: 'lim', to: 'audio', badge: '48 kHz Audio', tone: 'indigo' },
          { from: 'fir', to: 'rds' },
          { from: 'fir', to: 'smeter', badge: 'Channel RSSI', tone: 'violet' },
          { from: 'fir', to: 'fft', badge: 'Channel IQ', tone: 'violet' },
        ]
      );

    case 'fm-broadcast':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.6 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.6, params: { agcLevel: 54 } },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.5, params: { bandwidthHz: bw, centerOffsetHz: 0 } },
          { key: 'wbfm', kind: 'wbfm_demod', col: 3, row: 0, params: { demodEnabled: true, deEmphasisUs: 75, stereoMode: true } },
          { key: 'audio', kind: 'audio_sink', col: 4, row: 0, params: { volume: 65, audioSampleRate: 48000 } },
          { key: 'rds', kind: 'rds_decoder', col: 3, row: 0.95 },
          { key: 'rec', kind: 'iq_recorder', col: 2, row: 1.45, params: { recordingEnabled: false } },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 0.95 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'fir' },
          { from: 'fir', to: 'wbfm' },
          { from: 'wbfm', to: 'audio' },
          { from: 'fir', to: 'rds' },
          { from: 'agc', to: 'rec', badge: '.cu8 Capture', tone: 'emerald' },
          { from: 'wbfm', to: 'fft', badge: '48 kHz Audio', tone: 'indigo' },
        ]
      );

    case 'fm-jakarta-963':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.6 },
          { key: 'dcb', kind: 'dc_blocker', col: 1, row: 0.6 },
          { key: 'ddc', kind: 'ddc_mixer', col: 2, row: 0.6, params: { ncoFreqHz: 0, decimationFactor: 8, bandwidthHz: bw } },
          { key: 'wbfm', kind: 'wbfm_demod', col: 3, row: 0, params: { demodEnabled: true, deEmphasisUs: 50, stereoMode: true } },
          { key: 'wiener', kind: 'wiener_nr', col: 4, row: 0, params: { nrStrength: 35 } },
          { key: 'audio', kind: 'audio_sink', col: 5, row: 0 },
          { key: 'smeter', kind: 's_meter', col: 3, row: 0.95 },
          { key: 'avg', kind: 'spectrum_averaging', col: 3, row: 1.75, params: { avgFrames: 12 } },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 1.05 },
        ],
        [
          { from: 'src', to: 'dcb' },
          { from: 'dcb', to: 'ddc', badge: 'Zero-IF IQ', tone: 'emerald' },
          { from: 'ddc', to: 'wbfm', badge: 'DDC 150 kHz', tone: 'violet' },
          { from: 'wbfm', to: 'wiener' },
          { from: 'wiener', to: 'audio' },
          { from: 'ddc', to: 'smeter', badge: 'Channel RSSI', tone: 'violet' },
          { from: 'ddc', to: 'avg', badge: '12-Frame EMA', tone: 'violet' },
          { from: 'ddc', to: 'fft', badge: 'DDC Spectrum', tone: 'violet' },
        ]
      );

    case 'fm-dx-885':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'notch', kind: 'notch_filter', col: 2, row: 0.5, params: { notchFreqHz: 19000, notchQ: 20 } },
          { key: 'afc', kind: 'afc_control', col: 3, row: 0.5, params: { afcTrackRangeKhz: 15 } },
          { key: 'fir', kind: 'freq_xlating_fir', col: 4, row: 0.5, params: { bandwidthHz: bw, firTaps: 127, windowType: 'blackman' } },
          { key: 'wbfm', kind: 'wbfm_demod', col: 5, row: 0, params: { demodEnabled: true, deEmphasisUs: 50, stereoMode: false } },
          { key: 'dnr', kind: 'digital_nr', col: 6, row: 0, params: { nrStrength: 55 } },
          { key: 'resamp', kind: 'resampler_farrow', col: 7, row: 0, params: { resampleRatio: 1.0 } },
          { key: 'audio', kind: 'audio_sink', col: 8, row: 0 },
          { key: 'fft', kind: 'fft_waterfall', col: 5, row: 1.0 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'notch' },
          { from: 'notch', to: 'afc', badge: 'Notched IQ', tone: 'emerald' },
          { from: 'afc', to: 'fir', badge: 'AFC Centered', tone: 'violet' },
          { from: 'fir', to: 'wbfm', badge: '100 kHz DX', tone: 'violet' },
          { from: 'wbfm', to: 'dnr' },
          { from: 'dnr', to: 'resamp' },
          { from: 'resamp', to: 'audio', badge: '48 kHz Farrow', tone: 'indigo' },
          { from: 'fir', to: 'fft', badge: '100 kHz IF', tone: 'violet' },
        ]
      );

    case 'airband-tower':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'nb', kind: 'noise_blanker', col: 2, row: 0.5, params: { nbThreshold: 4.0 } },
          { key: 'fir', kind: 'freq_xlating_fir', col: 3, row: 0.5, params: { bandwidthHz: bw } },
          { key: 'sq', kind: 'squelch', col: 4, row: 0, params: { thresholdDb: -48 } },
          { key: 'am', kind: 'am_demod', col: 5, row: 0, params: { demodEnabled: true, amAgcEnabled: true } },
          { key: 'af', kind: 'audio_filter', col: 6, row: 0, params: { audioHpfHz: 300, audioLpfHz: 3400 } },
          { key: 'vad', kind: 'vad_detector', col: 7, row: 0, params: { vadThresholdDb: -44 } },
          { key: 'audio', kind: 'audio_sink', col: 8, row: 0 },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 1.0 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'nb' },
          { from: 'nb', to: 'fir', badge: 'Impulse Clean', tone: 'emerald' },
          { from: 'fir', to: 'sq' },
          { from: 'sq', to: 'am' },
          { from: 'am', to: 'af' },
          { from: 'af', to: 'vad', badge: '300-3.4k Voice', tone: 'indigo' },
          { from: 'vad', to: 'audio', badge: 'VAD Gated', tone: 'indigo' },
          { from: 'fir', to: 'fft', badge: '12.5 kHz AM', tone: 'violet' },
        ]
      );

    case 'airband-approach':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.6 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.6 },
          { key: 'cic', kind: 'cic_filter', col: 2, row: 0.6, params: { cicStages: 3, decimationFactor: 16 } },
          { key: 'nco', kind: 'nco_oscillator', col: 3, row: 0.6, params: { ncoFreqHz: 0 } },
          { key: 'am', kind: 'am_demod', col: 4, row: 0, params: { demodEnabled: true, amAgcEnabled: true } },
          { key: 'dnr', kind: 'digital_nr', col: 5, row: 0, params: { nrStrength: 45 } },
          { key: 'lim', kind: 'audio_limiter', col: 6, row: 0, params: { limiterCeilingDb: -2 } },
          { key: 'audio', kind: 'audio_sink', col: 7, row: 0 },
          { key: 'smeter', kind: 's_meter', col: 4, row: 0.95 },
          { key: 'fft', kind: 'fft_waterfall', col: 5, row: 1.0 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'cic' },
          { from: 'cic', to: 'nco', badge: '÷16 CIC IQ', tone: 'violet' },
          { from: 'nco', to: 'am', badge: 'NCO Tuned', tone: 'violet' },
          { from: 'am', to: 'dnr' },
          { from: 'dnr', to: 'lim' },
          { from: 'lim', to: 'audio' },
          { from: 'cic', to: 'smeter', badge: 'CIC RSSI', tone: 'violet' },
          { from: 'cic', to: 'fft', badge: 'CIC IQ', tone: 'violet' },
        ]
      );

    case 'airband-guard':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.5, params: { bandwidthHz: bw } },
          { key: 'sq', kind: 'squelch', col: 3, row: 0, params: { thresholdDb: -50 } },
          { key: 'sam', kind: 'sam_demod', col: 4, row: 0, params: { demodEnabled: true, samPllBwHz: 120, amAgcEnabled: true } },
          { key: 'af', kind: 'audio_filter', col: 5, row: 0, params: { audioHpfHz: 300, audioLpfHz: 3400 } },
          { key: 'audio', kind: 'audio_sink', col: 6, row: 0 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.0 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'fir' },
          { from: 'fir', to: 'sq' },
          { from: 'sq', to: 'sam' },
          { from: 'sam', to: 'af', badge: 'PLL Sync AM', tone: 'indigo' },
          { from: 'af', to: 'audio' },
          { from: 'fir', to: 'fft', badge: '121.5 Guard', tone: 'violet' },
        ]
      );

    case 'airband-ground':
    case 'airband-atis':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'dcb', kind: 'dc_blocker', col: 1, row: 0.5 },
          { key: 'ddc', kind: 'ddc_mixer', col: 2, row: 0.5, params: { ncoFreqHz: 0, decimationFactor: 16, bandwidthHz: bw } },
          { key: 'sam', kind: 'sam_demod', col: 3, row: 0, params: { demodEnabled: true, samPllBwHz: 100 } },
          { key: 'wiener', kind: 'wiener_nr', col: 4, row: 0, params: { nrStrength: 50 } },
          { key: 'audio', kind: 'audio_sink', col: 5, row: 0 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.0 },
        ],
        [
          { from: 'src', to: 'dcb' },
          { from: 'dcb', to: 'ddc' },
          { from: 'ddc', to: 'sam', badge: 'DDC 12.5 kHz', tone: 'violet' },
          { from: 'sam', to: 'wiener' },
          { from: 'wiener', to: 'audio' },
          { from: 'ddc', to: 'fft', badge: 'DDC Baseband', tone: 'violet' },
        ]
      );

    case 'airband-acars':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.6 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.6 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.6, params: { bandwidthHz: bw } },
          { key: 'mf', kind: 'matched_filter', col: 3, row: 0, params: { symbolRateBaud: 2400, rrcRollOff: 0.35 } },
          { key: 'ted', kind: 'timing_recovery', col: 4, row: 0, params: { symbolRateBaud: 2400, tedAlgorithm: 'gardner' } },
          { key: 'fsk', kind: 'fsk_msk_demod', col: 5, row: 0, params: { fskDeviationHz: 1200, symbolRateBaud: 2400 } },
          { key: 'vit', kind: 'viterbi_fec', col: 6, row: 0, params: { fecRate: '1/2' } },
          { key: 'env', kind: 'envelope_detector', col: 3, row: 0.9, params: { demodEnabled: true } },
          { key: 'audio', kind: 'audio_sink', col: 4, row: 0.9 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.75 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'fir' },
          { from: 'fir', to: 'mf', badge: '2400 RRC', tone: 'violet' },
          { from: 'mf', to: 'ted' },
          { from: 'ted', to: 'fsk' },
          { from: 'fsk', to: 'vit', badge: '2400 MSK', tone: 'rose' },
          { from: 'fir', to: 'env' },
          { from: 'env', to: 'audio', badge: 'ACARS Tone', tone: 'indigo' },
          { from: 'fir', to: 'fft', badge: 'ACARS 25k', tone: 'violet' },
        ]
      );

    case 'noaa-15-apt':
    case 'noaa-18-apt':
    case 'noaa-19-apt':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.6 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.6 },
          { key: 'afc', kind: 'afc_control', col: 2, row: 0.6, params: { afcTrackRangeKhz: 8 } },
          { key: 'fir', kind: 'freq_xlating_fir', col: 3, row: 0.6, params: { bandwidthHz: bw } },
          { key: 'nfm', kind: 'nfm_demod', col: 4, row: 0, params: { demodEnabled: true, nfmDeviationHz: 12500, deEmphasisUs: 0 } },
          { key: 'apt', kind: 'noaa_apt_decoder', col: 5, row: 0, params: { aptChannelMode: 'APT_AB' } },
          { key: 'map', kind: 'geo_map_tracker', col: 6, row: 0, params: { trackerMode: 'noaa', stationLat: -6.2088, stationLon: 106.8456, mapRangeKm: 1200 } },
          { key: 'audio', kind: 'audio_sink', col: 5, row: 0.95 },
          { key: 'smeter', kind: 's_meter', col: 4, row: 0.95 },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 1.7 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'afc' },
          { from: 'afc', to: 'fir', badge: 'Doppler Track', tone: 'violet' },
          { from: 'fir', to: 'nfm' },
          { from: 'nfm', to: 'apt', badge: '2400 Hz APT', tone: 'indigo' },
          { from: 'apt', to: 'map', badge: 'APT Pass', tone: 'rose' },
          { from: 'nfm', to: 'audio' },
          { from: 'fir', to: 'smeter', badge: 'Sat RSSI', tone: 'violet' },
          { from: 'fir', to: 'fft', badge: '40 kHz Sat', tone: 'violet' },
        ]
      );

    case 'meteor-m2-lrpt':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.5, params: { bandwidthHz: bw } },
          { key: 'mf', kind: 'matched_filter', col: 3, row: 0, params: { symbolRateBaud: 72000, rrcRollOff: 0.6 } },
          { key: 'costas', kind: 'pll_costas', col: 4, row: 0, params: { pskOrder: 'QPSK', pllLoopBwHz: 250 } },
          { key: 'ted', kind: 'timing_recovery', col: 5, row: 0, params: { symbolRateBaud: 72000, tedAlgorithm: 'gardner' } },
          { key: 'psk', kind: 'psk_qam_demod', col: 6, row: 0, params: { pskOrder: 'QPSK', symbolRateBaud: 72000 } },
          { key: 'vit', kind: 'viterbi_fec', col: 7, row: 0, params: { fecRate: '1/2' } },
          { key: 'lfsr', kind: 'descrambler_lfsr', col: 8, row: 0, params: { lfsrPoly: 'DVB' } },
          { key: 'map', kind: 'geo_map_tracker', col: 9, row: 0, params: { trackerMode: 'noaa', stationLat: -6.2088, stationLon: 106.8456, mapRangeKm: 1400 } },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.0 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'fir' },
          { from: 'fir', to: 'mf', badge: '120 kHz LRPT', tone: 'violet' },
          { from: 'mf', to: 'costas', badge: 'RRC IQ', tone: 'emerald' },
          { from: 'costas', to: 'ted', badge: 'QPSK Locked', tone: 'violet' },
          { from: 'ted', to: 'psk', badge: '72 ksps', tone: 'violet' },
          { from: 'psk', to: 'vit', badge: '72 kbps', tone: 'rose' },
          { from: 'vit', to: 'lfsr', badge: 'Viterbi 1/2', tone: 'rose' },
          { from: 'lfsr', to: 'map', badge: 'LRPT Track', tone: 'rose' },
          { from: 'fir', to: 'fft', badge: 'LRPT QPSK', tone: 'violet' },
        ]
      );

    case 'aprs-vhf':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.5, params: { bandwidthHz: bw } },
          { key: 'mf', kind: 'matched_filter', col: 3, row: 0, params: { symbolRateBaud: 1200 } },
          { key: 'fsk', kind: 'fsk_msk_demod', col: 4, row: 0, params: { fskDeviationHz: 2200, symbolRateBaud: 1200 } },
          { key: 'quad', kind: 'quadrature_demod', col: 3, row: 0.85, params: { demodEnabled: true, nfmDeviationHz: 5000 } },
          { key: 'audio', kind: 'audio_sink', col: 4, row: 0.85 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.7 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'fir' },
          { from: 'fir', to: 'mf' },
          { from: 'mf', to: 'fsk', badge: '1200 AFSK', tone: 'emerald' },
          { from: 'fir', to: 'quad' },
          { from: 'quad', to: 'audio', badge: 'Packet Audio', tone: 'indigo' },
          { from: 'fir', to: 'fft', badge: '15 kHz APRS', tone: 'violet' },
        ]
      );

    case 'ham-2m-repeater':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.6 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.6 },
          { key: 'pfb', kind: 'pfb_channelizer', col: 2, row: 0.6, params: { pfbChannels: 8, bandwidthHz: bw, pfbSelectedChannel: 4 } },
          { key: 'sq', kind: 'squelch', col: 3, row: 0, params: { thresholdDb: -50 } },
          { key: 'nfm', kind: 'nfm_demod', col: 4, row: 0, params: { demodEnabled: true, nfmDeviationHz: 5000, deEmphasisUs: 75 } },
          { key: 'af', kind: 'audio_filter', col: 5, row: 0, params: { audioHpfHz: 300, audioLpfHz: 3400 } },
          { key: 'audio', kind: 'audio_sink', col: 6, row: 0 },
          { key: 'ctcss', kind: 'ctcss_dcs_decoder', col: 5, row: 0.85 },
          { key: 'dtmf', kind: 'dtmf_decoder', col: 5, row: 1.55 },
          { key: 'smeter', kind: 's_meter', col: 3, row: 0.95 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.75 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'pfb' },
          { from: 'pfb', to: 'sq', badge: 'PFB Ch 4', tone: 'violet' },
          { from: 'sq', to: 'nfm' },
          { from: 'nfm', to: 'af' },
          { from: 'af', to: 'audio' },
          { from: 'nfm', to: 'ctcss', badge: 'Sub-Audible PL', tone: 'indigo' },
          { from: 'nfm', to: 'dtmf', badge: 'DTMF Tones', tone: 'indigo' },
          { from: 'pfb', to: 'smeter', badge: 'PFB RSSI', tone: 'violet' },
          { from: 'pfb', to: 'fft', badge: 'PFB Channel', tone: 'violet' },
        ]
      );

    case 'iss-aprs':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'afc', kind: 'afc_control', col: 2, row: 0.5, params: { afcTrackRangeKhz: 10 } },
          { key: 'fir', kind: 'freq_xlating_fir', col: 3, row: 0.5, params: { bandwidthHz: bw } },
          { key: 'ted', kind: 'timing_recovery', col: 4, row: 0, params: { symbolRateBaud: 1200 } },
          { key: 'fsk', kind: 'fsk_msk_demod', col: 5, row: 0, params: { symbolRateBaud: 1200, fskDeviationHz: 2400 } },
          { key: 'lfsr', kind: 'descrambler_lfsr', col: 6, row: 0, params: { lfsrPoly: 'G3RUH' } },
          { key: 'nfm', kind: 'nfm_demod', col: 4, row: 0.85, params: { demodEnabled: true, nfmDeviationHz: 5000 } },
          { key: 'audio', kind: 'audio_sink', col: 5, row: 0.85 },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 1.7 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'afc' },
          { from: 'afc', to: 'fir', badge: 'ISS Doppler', tone: 'violet' },
          { from: 'fir', to: 'ted' },
          { from: 'ted', to: 'fsk' },
          { from: 'fsk', to: 'lfsr', badge: 'AX.25 Bits', tone: 'rose' },
          { from: 'fir', to: 'nfm' },
          { from: 'nfm', to: 'audio' },
          { from: 'fir', to: 'fft', badge: '145.825 MHz', tone: 'violet' },
        ]
      );

    case 'ham-2m':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'cordic', kind: 'cordic_rotator', col: 2, row: 0.5 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 3, row: 0.5, params: { bandwidthHz: bw } },
          { key: 'sq', kind: 'squelch', col: 4, row: 0, params: { thresholdDb: -48 } },
          { key: 'nfm', kind: 'nfm_demod', col: 5, row: 0, params: { demodEnabled: true, nfmDeviationHz: 5000, deEmphasisUs: 75 } },
          { key: 'dnr', kind: 'digital_nr', col: 6, row: 0, params: { nrStrength: 45 } },
          { key: 'lim', kind: 'audio_limiter', col: 7, row: 0 },
          { key: 'audio', kind: 'audio_sink', col: 8, row: 0 },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 1.0 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'cordic' },
          { from: 'cordic', to: 'fir', badge: 'CORDIC IQ', tone: 'violet' },
          { from: 'fir', to: 'sq' },
          { from: 'sq', to: 'nfm' },
          { from: 'nfm', to: 'dnr' },
          { from: 'dnr', to: 'lim' },
          { from: 'lim', to: 'audio' },
          { from: 'fir', to: 'fft', badge: '2m Simplex', tone: 'violet' },
        ]
      );

    case 'pocsag-pager':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'decim', kind: 'decimation', col: 2, row: 0.5, params: { decimationFactor: 8 } },
          { key: 'mf', kind: 'matched_filter', col: 3, row: 0, params: { symbolRateBaud: 1200 } },
          { key: 'ted', kind: 'timing_recovery', col: 4, row: 0, params: { symbolRateBaud: 1200 } },
          { key: 'fsk', kind: 'fsk_msk_demod', col: 5, row: 0, params: { fskDeviationHz: 4500, symbolRateBaud: 1200 } },
          { key: 'vit', kind: 'viterbi_fec', col: 6, row: 0, params: { fecRate: '1/2' } },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 0.95 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'decim' },
          { from: 'decim', to: 'mf', badge: '÷8 Decimated', tone: 'violet' },
          { from: 'mf', to: 'ted' },
          { from: 'ted', to: 'fsk' },
          { from: 'fsk', to: 'vit', badge: 'POCSAG Bits', tone: 'rose' },
          { from: 'decim', to: 'fft', badge: 'Pager Band', tone: 'violet' },
        ]
      );

    case 'marine-dsc-70':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'cic', kind: 'cic_filter', col: 2, row: 0.5, params: { cicStages: 3, decimationFactor: 8 } },
          { key: 'eq', kind: 'adaptive_equalizer', col: 3, row: 0, params: { eqTaps: 15, eqStepMu: 0.02 } },
          { key: 'fsk', kind: 'fsk_msk_demod', col: 4, row: 0, params: { fskDeviationHz: 1700, symbolRateBaud: 1200 } },
          { key: 'quad', kind: 'quadrature_demod', col: 3, row: 0.85, params: { demodEnabled: true, nfmDeviationHz: 2500 } },
          { key: 'audio', kind: 'audio_sink', col: 4, row: 0.85 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.7 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'cic' },
          { from: 'cic', to: 'eq', badge: '÷8 CIC IQ', tone: 'violet' },
          { from: 'eq', to: 'fsk', badge: 'LMS Equalized', tone: 'violet' },
          { from: 'cic', to: 'quad' },
          { from: 'quad', to: 'audio', badge: 'DSC Monitor', tone: 'indigo' },
          { from: 'cic', to: 'fft', badge: 'Ch 70 DSC', tone: 'violet' },
        ]
      );

    case 'marine-ch16':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.6 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.6 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.6, params: { bandwidthHz: bw } },
          { key: 'sq', kind: 'squelch', col: 3, row: 0, params: { thresholdDb: -48 } },
          { key: 'nfm', kind: 'nfm_demod', col: 4, row: 0, params: { demodEnabled: true, nfmDeviationHz: 5000, deEmphasisUs: 75 } },
          { key: 'dnr', kind: 'digital_nr', col: 5, row: 0, params: { nrStrength: 45 } },
          { key: 'vad', kind: 'vad_detector', col: 6, row: 0, params: { vadThresholdDb: -42 } },
          { key: 'audio', kind: 'audio_sink', col: 7, row: 0 },
          { key: 'smeter', kind: 's_meter', col: 3, row: 0.95 },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 1.0 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'fir' },
          { from: 'fir', to: 'sq' },
          { from: 'sq', to: 'nfm' },
          { from: 'nfm', to: 'dnr' },
          { from: 'dnr', to: 'vad' },
          { from: 'vad', to: 'audio' },
          { from: 'fir', to: 'smeter', badge: 'Ch 16 RSSI', tone: 'violet' },
          { from: 'fir', to: 'fft', badge: 'Marine Ch 16', tone: 'violet' },
        ]
      );

    case 'ais-marine-a':
    case 'ais-marine-b': {
      const aisCh = Math.abs(preset.centerFreqHz - 162_025_000) < 15_000 ? 'B_162.025' : 'A_161.975';
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.55 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.55 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.55, params: { bandwidthHz: bw } },
          { key: 'mf', kind: 'matched_filter', col: 3, row: 0, params: { symbolRateBaud: 9600, rrcRollOff: 0.35 } },
          { key: 'ais', kind: 'ais_decoder', col: 4, row: 0, params: { aisChannel: aisCh, symbolRateBaud: 9600 } },
          { key: 'map', kind: 'geo_map_tracker', col: 5, row: 0, params: { trackerMode: 'ais', stationLat: -6.2088, stationLon: 106.8456, mapRangeKm: 120 } },
          { key: 'nfm', kind: 'nfm_demod', col: 3, row: 0.95, params: { demodEnabled: false, nfmDeviationHz: 5000, deEmphasisUs: 0 } },
          { key: 'audio', kind: 'audio_sink', col: 4, row: 0.95 },
          { key: 'fft', kind: 'fft_waterfall', col: 2, row: 1.55 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'fir' },
          { from: 'fir', to: 'mf', badge: '9600 GMSK', tone: 'violet' },
          { from: 'mf', to: 'ais', badge: 'Matched IQ', tone: 'emerald' },
          { from: 'ais', to: 'map', badge: 'AIS Vessels', tone: 'rose' },
          { from: 'fir', to: 'nfm' },
          { from: 'nfm', to: 'audio' },
          { from: 'agc', to: 'fft', badge: 'RF IQ', tone: 'emerald' },
        ]
      );
    }

    case 'noaa-wx':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.5, params: { bandwidthHz: bw } },
          { key: 'nfm', kind: 'nfm_demod', col: 3, row: 0, params: { demodEnabled: true, nfmDeviationHz: 5000, deEmphasisUs: 75 } },
          { key: 'af', kind: 'audio_filter', col: 4, row: 0, params: { audioHpfHz: 300, audioLpfHz: 3400 } },
          { key: 'lim', kind: 'audio_limiter', col: 5, row: 0 },
          { key: 'audio', kind: 'audio_sink', col: 6, row: 0 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.0 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'fir' },
          { from: 'fir', to: 'nfm' },
          { from: 'nfm', to: 'af' },
          { from: 'af', to: 'lim' },
          { from: 'lim', to: 'audio' },
          { from: 'fir', to: 'fft', badge: 'NOAA WX', tone: 'violet' },
        ]
      );

    case 'ism-315':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 2, row: 0.5, params: { bandwidthHz: bw } },
          { key: 'env', kind: 'envelope_detector', col: 3, row: 0, params: { demodEnabled: true, amAgcEnabled: true } },
          { key: 'audio', kind: 'audio_sink', col: 4, row: 0 },
          { key: 'rec', kind: 'iq_recorder', col: 3, row: 0.85, params: { recordingEnabled: false } },
          { key: 'fft', kind: 'fft_waterfall', col: 2, row: 1.5 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'fir' },
          { from: 'fir', to: 'env', badge: '50 kHz OOK', tone: 'violet' },
          { from: 'env', to: 'audio', badge: 'ASK Bursts', tone: 'indigo' },
          { from: 'fir', to: 'rec', badge: 'Record Burst', tone: 'violet' },
          { from: 'agc', to: 'fft', badge: '315 MHz ISM', tone: 'emerald' },
        ]
      );

    case 'ham-70cm':
    case 'hf-40m-ssb': {
      const sideband = preset.id === 'hf-40m-ssb' ? 'LSB' : 'USB';
      const cwHz = preset.id === 'hf-40m-ssb' ? 750 : 700;
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'cordic', kind: 'cordic_rotator', col: 2, row: 0.5 },
          { key: 'fir', kind: 'freq_xlating_fir', col: 3, row: 0.5, params: { bandwidthHz: Math.min(bw, 3600) } },
          { key: 'bfo', kind: 'bfo_oscillator', col: 4, row: 0, params: { bfoOffsetHz: cwHz } },
          { key: 'hilb', kind: 'hilbert_transform', col: 5, row: 0, params: { firTaps: 63 } },
          { key: 'ssb', kind: 'ssb_weaver_demod', col: 6, row: 0, params: { demodEnabled: true, ssbSideband: sideband, bfoOffsetHz: 0 } },
          { key: 'cw', kind: 'cw_peak_filter', col: 7, row: 0, params: { cwPeakFreqHz: cwHz, cwPeakQ: 10 } },
          { key: 'wiener', kind: 'wiener_nr', col: 8, row: 0, params: { nrStrength: 50 } },
          { key: 'audio', kind: 'audio_sink', col: 9, row: 0 },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 1.0 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'cordic' },
          { from: 'cordic', to: 'fir' },
          { from: 'fir', to: 'bfo', badge: `${sideband} Passband`, tone: 'violet' },
          { from: 'bfo', to: 'hilb', badge: 'BFO Shift', tone: 'violet' },
          { from: 'hilb', to: 'ssb', badge: '90° Analytic', tone: 'violet' },
          { from: 'ssb', to: 'cw', badge: `${sideband} Audio`, tone: 'indigo' },
          { from: 'cw', to: 'wiener', badge: `${cwHz} Hz Peak`, tone: 'emerald' },
          { from: 'wiener', to: 'audio' },
          { from: 'fir', to: 'fft', badge: 'SSB IF', tone: 'violet' },
        ]
      );
    }

    case 'hf-sw-am':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.6 },
          { key: 'dcb', kind: 'dc_blocker', col: 1, row: 0.6 },
          { key: 'afc', kind: 'afc_control', col: 2, row: 0.6, params: { afcTrackRangeKhz: 5 } },
          { key: 'fir', kind: 'freq_xlating_fir', col: 3, row: 0.6, params: { bandwidthHz: bw } },
          { key: 'notch', kind: 'notch_filter', col: 4, row: 0, params: { notchFreqHz: 5000, notchQ: 22 } },
          { key: 'sam', kind: 'sam_demod', col: 5, row: 0, params: { demodEnabled: true, samPllBwHz: 120, amAgcEnabled: true } },
          { key: 'dnr', kind: 'digital_nr', col: 6, row: 0, params: { nrStrength: 40 } },
          { key: 'audio', kind: 'audio_sink', col: 7, row: 0 },
          { key: 'smeter', kind: 's_meter', col: 4, row: 0.9 },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 1.65 },
        ],
        [
          { from: 'src', to: 'dcb' },
          { from: 'dcb', to: 'afc' },
          { from: 'afc', to: 'fir' },
          { from: 'fir', to: 'notch' },
          { from: 'notch', to: 'sam', badge: 'Carrier Notch', tone: 'emerald' },
          { from: 'sam', to: 'dnr' },
          { from: 'dnr', to: 'audio' },
          { from: 'fir', to: 'smeter', badge: 'SW RSSI', tone: 'violet' },
          { from: 'fir', to: 'fft', badge: '10 kHz SW', tone: 'violet' },
        ]
      );

    case 'ism-433':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.55 },
          { key: 'dcb', kind: 'dc_blocker', col: 1, row: 0.55 },
          { key: 'nb', kind: 'noise_blanker', col: 2, row: 0.55, params: { nbThreshold: 4.5 } },
          { key: 'decim', kind: 'decimation', col: 3, row: 0.55, params: { decimationFactor: 4 } },
          { key: 'env', kind: 'envelope_detector', col: 4, row: 0, params: { demodEnabled: true } },
          { key: 'vad', kind: 'vad_detector', col: 5, row: 0, params: { vadThresholdDb: -40 } },
          { key: 'audio', kind: 'audio_sink', col: 6, row: 0 },
          { key: 'rec', kind: 'iq_recorder', col: 4, row: 0.85, params: { recordingEnabled: false } },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.55 },
        ],
        [
          { from: 'src', to: 'dcb' },
          { from: 'dcb', to: 'nb' },
          { from: 'nb', to: 'decim' },
          { from: 'decim', to: 'env', badge: '÷4 ASK IQ', tone: 'violet' },
          { from: 'env', to: 'vad' },
          { from: 'vad', to: 'audio' },
          { from: 'decim', to: 'rec', badge: 'Record Sensor', tone: 'violet' },
          { from: 'nb', to: 'fft', badge: '433.92 ISM', tone: 'emerald' },
        ]
      );

    case 'pmr446':
    case 'frs-gmrs':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.55 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.55 },
          { key: 'pfb', kind: 'pfb_channelizer', col: 2, row: 0.55, params: { pfbChannels: 8, bandwidthHz: bw, pfbSelectedChannel: 4 } },
          { key: 'sq', kind: 'squelch', col: 3, row: 0, params: { thresholdDb: -48 } },
          { key: 'nfm', kind: 'nfm_demod', col: 4, row: 0, params: { demodEnabled: true, nfmDeviationHz: 2500, deEmphasisUs: 75 } },
          { key: 'af', kind: 'audio_filter', col: 5, row: 0, params: { audioHpfHz: 300, audioLpfHz: 3400 } },
          { key: 'audio', kind: 'audio_sink', col: 6, row: 0 },
          { key: 'ctcss', kind: 'ctcss_dcs_decoder', col: 5, row: 0.85 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.1 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'pfb' },
          { from: 'pfb', to: 'sq', badge: '8-Ch PFB', tone: 'violet' },
          { from: 'sq', to: 'nfm' },
          { from: 'nfm', to: 'af' },
          { from: 'af', to: 'audio' },
          { from: 'nfm', to: 'ctcss', badge: 'Privacy PL', tone: 'indigo' },
          { from: 'pfb', to: 'fft', badge: '12.5 kHz Ch', tone: 'violet' },
        ]
      );

    case 'ism-868':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.5 },
          { key: 'win', kind: 'windowing', col: 2, row: 0, params: { windowType: 'blackman' } },
          { key: 'fftproc', kind: 'fft_ifft', col: 3, row: 0, params: { fftSize: 2048, windowType: 'hann' } },
          { key: 'duc', kind: 'duc_upconverter', col: 4, row: 0, params: { ncoFreqHz: 100000, interpolationFactor: 4 } },
          { key: 'interp', kind: 'interpolation', col: 5, row: 0, params: { interpolationFactor: 4 } },
          { key: 'fft', kind: 'fft_waterfall', col: 6, row: 0 },
          { key: 'rec', kind: 'iq_recorder', col: 2, row: 1.0, params: { recordingEnabled: false } },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'win' },
          { from: 'win', to: 'fftproc', badge: 'Windowed IQ', tone: 'violet' },
          { from: 'fftproc', to: 'duc', badge: '2048-pt FFT', tone: 'violet' },
          { from: 'duc', to: 'interp', badge: '+100 kHz IF', tone: 'violet' },
          { from: 'interp', to: 'fft', badge: '×4 Upsampled', tone: 'violet' },
          { from: 'agc', to: 'rec', badge: 'LoRa Capture', tone: 'emerald' },
        ]
      );

    case 'ism-915':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.55 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.55 },
          { key: 'decim', kind: 'decimation', col: 2, row: 0.55, params: { decimationFactor: 4 } },
          { key: 'eq', kind: 'adaptive_equalizer', col: 3, row: 0, params: { eqTaps: 15, eqStepMu: 0.02 } },
          { key: 'costas', kind: 'pll_costas', col: 4, row: 0, params: { pskOrder: 'QPSK', pllLoopBwHz: 150 } },
          { key: 'psk', kind: 'psk_qam_demod', col: 5, row: 0, params: { pskOrder: 'QPSK', symbolRateBaud: 9600 } },
          { key: 'lfsr', kind: 'descrambler_lfsr', col: 6, row: 0, params: { lfsrPoly: 'G3RUH' } },
          { key: 'smeter', kind: 's_meter', col: 3, row: 0.85 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.6 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'decim' },
          { from: 'decim', to: 'eq', badge: '÷4 IQ', tone: 'violet' },
          { from: 'eq', to: 'costas', badge: 'LMS Equalized', tone: 'violet' },
          { from: 'costas', to: 'psk', badge: 'QPSK Carrier', tone: 'violet' },
          { from: 'psk', to: 'lfsr', badge: '9600 bps', tone: 'rose' },
          { from: 'decim', to: 'smeter', badge: '915 RSSI', tone: 'violet' },
          { from: 'decim', to: 'fft', badge: '915 Telemetry', tone: 'violet' },
        ]
      );

    case 'adsb-1090':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.55 },
          { key: 'agc', kind: 'dc_agc', col: 1, row: 0.55, params: { agcLevel: 60 } },
          { key: 'nb', kind: 'noise_blanker', col: 2, row: 0.55, params: { nbThreshold: 5.5 } },
          { key: 'adsb', kind: 'adsb_decoder', col: 3, row: 0, params: { adsbMinSnrDb: 6 } },
          { key: 'map', kind: 'geo_map_tracker', col: 4, row: 0, params: { trackerMode: 'adsb', stationLat: -6.2088, stationLon: 106.8456, mapRangeKm: 300 } },
          { key: 'smeter', kind: 's_meter', col: 3, row: 0.85 },
          { key: 'fft', kind: 'fft_waterfall', col: 3, row: 1.6 },
        ],
        [
          { from: 'src', to: 'agc' },
          { from: 'agc', to: 'nb' },
          { from: 'nb', to: 'adsb', badge: '1090 Mode-S', tone: 'emerald' },
          { from: 'adsb', to: 'map', badge: 'ADS-B Tracks', tone: 'rose' },
          { from: 'nb', to: 'smeter', badge: '2.4 MHz RSSI', tone: 'emerald' },
          { from: 'nb', to: 'fft', badge: '1090 MHz RF', tone: 'emerald' },
        ]
      );

    case 'hydrogen-1420':
      return buildPresetGraphSpec(
        preset,
        [
          { key: 'src', kind: 'rtl_source', col: 0, row: 0.5 },
          { key: 'dcb', kind: 'dc_blocker', col: 1, row: 0.5 },
          { key: 'bal', kind: 'iq_balancer', col: 2, row: 0.5 },
          { key: 'zoom', kind: 'zoom_fft', col: 3, row: 0.5, params: { zoomSpanKhz: 50, fftSize: 2048 } },
          { key: 'win', kind: 'windowing', col: 4, row: 0, params: { windowType: 'blackman' } },
          { key: 'fftproc', kind: 'fft_ifft', col: 5, row: 0, params: { fftSize: 2048, windowType: 'blackman' } },
          { key: 'avg', kind: 'spectrum_averaging', col: 6, row: 0, params: { avgFrames: 32 } },
          { key: 'fft', kind: 'fft_waterfall', col: 4, row: 0.95 },
        ],
        [
          { from: 'src', to: 'dcb' },
          { from: 'dcb', to: 'bal' },
          { from: 'bal', to: 'zoom', badge: 'Balanced IQ', tone: 'emerald' },
          { from: 'zoom', to: 'win', badge: '50 kHz Zoom', tone: 'violet' },
          { from: 'win', to: 'fftproc' },
          { from: 'fftproc', to: 'avg', badge: '32-Frame Int', tone: 'violet' },
          { from: 'zoom', to: 'fft', badge: '1420.4 MHz H-I', tone: 'violet' },
        ]
      );

    default:
      return createProjectTemplateGraph(
        preset.pipelineTemplate ?? 'wbfm_rds',
        preset.centerFreqHz,
        preset.sampleRateHz,
        preset.bandwidthHz
      );
  }
}

