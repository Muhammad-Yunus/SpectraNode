import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPresetPipelineGraph, DEFAULT_GRAPH_CONFIG } from './data/defaultGraph';
import { AUDIO_DEMOD_KINDS, analyzeDspDag, isPathPassingThroughKind } from './dsp/dagValidator';
import { DspProcessor, DspRunParams } from './dsp/dspEngine';
import { RtlSdrWebUsbDriver } from './hardware/rtlsdrWebUsb';
import {
  DspGraphConfig,
  DspNode,
  DspNodeParams,
  DspProject,
  DspWire,
  GeoTrackerSnapshot,
  HardwareDiagnostics,
  PresetConfig,
  ProjectTemplateId,
  RdsDecodedFrame,
  SignalOverviewRow,
} from './types/dsp';
import { TopBar } from './components/TopBar';
import { FrequencyRuler } from './components/FrequencyRuler';
import { LeftRail, RailTab } from './components/LeftRail';
import { NodeGraphCanvas } from './components/canvas/NodeGraphCanvas';
import { BottomDock } from './components/dock/BottomDock';
import { HardwareModal } from './components/HardwareModal';
import { BlockPropertiesDrawer } from './components/BlockPropertiesDrawer';

function cloneDefaultGraph(): DspGraphConfig {
  return JSON.parse(JSON.stringify(DEFAULT_GRAPH_CONFIG)) as DspGraphConfig;
}

function isReachable(
  wires: DspWire[],
  startId: string,
  targetId: string,
  invalidWireIds?: Set<string>
): boolean {
  if (startId === targetId) return true;
  const visited = new Set<string>([startId]);
  const queue = [startId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const w of wires) {
      if (invalidWireIds?.has(w.id)) continue;
      if (w.sourceNodeId === cur && !visited.has(w.targetNodeId)) {
        if (w.targetNodeId === targetId) return true;
        visited.add(w.targetNodeId);
        queue.push(w.targetNodeId);
      }
    }
  }
  return false;
}

const IDLE_RDS: RdsDecodedFrame = {
  ps: '--------',
  pi: '----',
  rt: 'Awaiting RTL2832U IQ stream...',
  pty: 'PTY 0',
  locked: false,
  stereoPilot: false,
  crcValidBlocks: 0,
};

const IDLE_TRACKER: GeoTrackerSnapshot = {
  mode: 'standby',
  preambleHits: 0,
  validFrames: 0,
  carrierSnrDb: 0,
  statusText: 'Standby — awaiting RF IQ stream',
  aptLineCount: 0,
  aptSyncLocked: false,
  targets: [],
};

export default function App() {
  const [graph, setGraph] = useState<DspGraphConfig>(() => cloneDefaultGraph());
  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;
  const [zoom, setZoom] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1390) {
      return Number(Math.max(0.75, (window.innerWidth - 90) / 1380).toFixed(2));
    }
    return 1;
  });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeRailTab, setActiveRailTab] = useState<RailTab>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Settings
  const [fftSmoothing, setFftSmoothing] = useState(0.58);
  const [waterfallPalette, setWaterfallPalette] = useState<'viridis' | 'plasma'>('viridis');
  const [ppmCorrection, setPpmCorrection] = useState(0);
  const latestRfConfigRef = useRef({
    centerFreqHz: graph.centerFreqHz,
    sampleRateHz: graph.sampleRateHz,
    rfGainDb: graph.rfGainDb,
    ppmCorrection,
  });
  latestRfConfigRef.current = {
    centerFreqHz: graph.centerFreqHz,
    sampleRateHz: graph.sampleRateHz,
    rfGainDb: graph.rfGainDb,
    ppmCorrection,
  };

  // SQLite Isolated Multi-Project Workspace State
  const [projectsList, setProjectsList] = useState<DspProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectSyncState, setProjectSyncState] = useState<'synced' | 'saving' | 'error'>('synced');
  const hydratedProjectRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const skipNextAutoSaveRef = useRef(false);

  // Hardware & WebUSB state
  const usbDriverRef = useRef<RtlSdrWebUsbDriver | null>(null);
  if (!usbDriverRef.current) {
    usbDriverRef.current = new RtlSdrWebUsbDriver();
  }
  const [hardwareModalOpen, setHardwareModalOpen] = useState(false);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [hardwareDiagnostics, setHardwareDiagnostics] = useState<HardwareDiagnostics>(() =>
    usbDriverRef.current!.getDiagnostics('disconnected')
  );

  // Optional real RTL-SDR .cu8 binary capture buffer (never synthetic)
  const cu8BufferRef = useRef<{ bytes: Uint8Array; offset: number; name: string } | null>(null);

  // Real-time DSP Engine
  const dspRef = useRef<DspProcessor | null>(null);
  if (!dspRef.current) {
    dspRef.current = new DspProcessor();
  }

  const telemetryRef = useRef({
    iqConstellation: dspRef.current.iqConstellation,
    rdsConstellation: dspRef.current.rdsConstellation,
    audioWaveform: dspRef.current.audioWaveform,
    filterResponseDb: dspRef.current.filterResponseDb,
    fftDbm: dspRef.current.fftDbm,
    filteredFftDbm: dspRef.current.filteredFftDbm,
    audioFftDbm: dspRef.current.audioFftDbm,
    aptScanline: dspRef.current.aptScanline,
    rds: IDLE_RDS,
  });

  const [rdsState, setRdsState] = useState<RdsDecodedFrame>(IDLE_RDS);
  const [trackerState, setTrackerState] = useState<GeoTrackerSnapshot>(IDLE_TRACKER);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const lastSnrRef = useRef(0);

  // Directed Acyclic Graph structural & port signal-type analysis
  const dagAnalysis = useMemo(() => analyzeDspDag(graph), [graph]);

  const buildIdleOverview = useCallback(
    (g: DspGraphConfig): SignalOverviewRow[] => {
      const freqStr = `${(g.centerFreqHz / 1e6).toFixed(3)} MHz`;
      const tunedStr = `${((g.centerFreqHz + g.centerOffsetHz) / 1e6).toFixed(3)} MHz`;
      return [
        {
          id: 'row-source',
          nodeService: 'RTL-SDR Source',
          frequencyMhz: freqStr,
          modulation: 'IQ Baseband',
          snrDb: 0.0,
          status: 'Idle',
          metadata: 'Awaiting RTL2832U WebUSB stream',
        },
        {
          id: 'row-fir',
          nodeService: 'Freq Xlating FIR Filter',
          frequencyMhz: tunedStr,
          modulation: 'WBFM',
          snrDb: 0.0,
          status: 'Idle',
          metadata: `BW ${(g.bandwidthHz / 1000).toFixed(0)} kHz • Standby`,
        },
        {
          id: 'row-wbfm',
          nodeService: 'WBFM Demodulator',
          frequencyMhz: tunedStr,
          modulation: 'WBFM',
          snrDb: 0.0,
          status: 'Idle',
          metadata: 'Audio Demodulator Standby',
        },
      ];
    },
    []
  );

  const [overviewRows, setOverviewRows] = useState<SignalOverviewRow[]>(() =>
    buildIdleOverview(DEFAULT_GRAPH_CONFIG)
  );

  // Mirror graph topology & parameters for real-time DSP callback
  const latestParamsRef = useRef<DspRunParams & { isPlaying: boolean }>({
    dagCanRun: true,
    centerFreqHz: graph.centerFreqHz,
    sampleRateHz: graph.sampleRateHz,
    agcLevel: 54,
    agcConnected: true,
    dcBlockerOnly: false,
    iqBalancerConnected: false,
    iqGainImbalance: 0,
    iqPhaseSkewDeg: 0,
    noiseBlankerConnected: false,
    nbThreshold: 4.5,
    firConnected: true,
    firTaps: 63,
    windowType: 'hamming',
    bandwidthHz: graph.bandwidthHz,
    centerOffsetHz: graph.centerOffsetHz,
    bfoOffsetHz: 0,
    squelchEnabled: false,
    squelchThresholdDb: -48,
    demodMode: 'wbfm',
    ssbSideband: 'USB',
    samPllBwHz: 120,
    rdsConnected: true,
    adsbEnabled: false,
    adsbMinSnrDb: 6,
    aisEnabled: false,
    aisChannel: 'A_161.975',
    noaaAptEnabled: false,
    aptChannelMode: 'APT_AB',
    geoTrackerConnected: false,
    trackerMode: 'auto',
    stationLat: -6.2088,
    stationLon: 106.8456,
    mapRangeKm: 250,
    notchConnected: false,
    notchFreqHz: 1000,
    notchQ: 18,
    audioFilterConnected: false,
    audioSinkConnected: true,
    deEmphasisUs: 75,
    stereoMode: true,
    nfmDeviationHz: 5000,
    amAgcEnabled: true,
    audioHpfHz: 300,
    audioLpfHz: 3400,
    audioGainDb: 0,
    nrStrength: 0,
    cwPeakConnected: false,
    cwPeakFreqHz: 700,
    cwPeakQ: 10,
    vadConnected: false,
    vadThresholdDb: -42,
    limiterConnected: false,
    limiterCeilingDb: -2,
    demodEnabled: true,
    volume: 65,
    iqRecorderConnected: false,
    iqRecorderActive: false,
    iqRecorderSource: 'agc',
    isPlaying: false,
  });

  useEffect(() => {
    const { reachableFromSource, invalidWireIds } = dagAnalysis;
    const findActive = (kind: DspNode['kind']) =>
      graph.nodes.find(
        (n) => n.kind === kind && reachableFromSource.has(n.id) && !n.params.bypassed
      );

    const srcNode = graph.nodes.find((n) => n.kind === 'rtl_source');
    const agcNode = findActive('dc_agc');
    const dcBlockerNode = findActive('dc_blocker');
    const iqBalNode = findActive('iq_balancer');
    const nbNode = findActive('noise_blanker');
    const firNode = findActive('freq_xlating_fir');
    const ddcNode = findActive('ddc_mixer');
    const ncoNode = findActive('nco_oscillator');
    const cordicNode = findActive('cordic_rotator');
    const bfoNode = findActive('bfo_oscillator');
    const cicNode = findActive('cic_filter');
    const squelchNode = findActive('squelch');
    const rdsNode = graph.nodes.find(
      (n) => n.kind === 'rds_decoder' && reachableFromSource.has(n.id)
    );
    const adsbNode = findActive('adsb_decoder');
    const aisNode = findActive('ais_decoder');
    const noaaAptNode = findActive('noaa_apt_decoder');
    const geoMapNode = graph.nodes.find(
      (n) => n.kind === 'geo_map_tracker' && reachableFromSource.has(n.id)
    );
    const audioNode = graph.nodes.find(
      (n) => n.kind === 'audio_sink' && reachableFromSource.has(n.id)
    );
    const audioFilterNode = findActive('audio_filter');
    const deEmphNode = findActive('fm_deemphasis');
    const stereoNode = findActive('stereo_decoder');
    const notchNode = findActive('notch_filter');
    const dnrNode = findActive('digital_nr');
    const wienerNode = findActive('wiener_nr');
    const cwPeakNode = findActive('cw_peak_filter');
    const vadNode = findActive('vad_detector');
    const limiterNode = findActive('audio_limiter');
    const iqRecorderNode = graph.nodes.find(
      (n) => n.kind === 'iq_recorder' && reachableFromSource.has(n.id)
    );

    const demodKindSet = new Set<string>(AUDIO_DEMOD_KINDS);
    const reachableDemods = graph.nodes.filter(
      (n) => reachableFromSource.has(n.id) && !n.params.bypassed && demodKindSet.has(n.kind)
    );
    const activeDemodNode =
      (audioNode
        ? reachableDemods.find((d) =>
            isReachable(graph.wires, d.id, audioNode.id, invalidWireIds)
          )
        : undefined) ?? reachableDemods[0];

    const demodMode: DspRunParams['demodMode'] = !activeDemodNode
      ? 'none'
      : activeDemodNode.kind === 'nfm_demod' || activeDemodNode.kind === 'quadrature_demod'
      ? 'nfm'
      : activeDemodNode.kind === 'am_demod' || activeDemodNode.kind === 'envelope_detector'
      ? 'am'
      : activeDemodNode.kind === 'sam_demod'
      ? 'sam'
      : activeDemodNode.kind === 'ssb_weaver_demod'
      ? 'ssb'
      : 'wbfm';

    const isInAudioChain = (n?: DspNode) =>
      Boolean(
        n &&
          activeDemodNode &&
          audioNode &&
          isReachable(graph.wires, activeDemodNode.id, n.id, invalidWireIds) &&
          isReachable(graph.wires, n.id, audioNode.id, invalidWireIds)
      );

    const agcConnected = Boolean(agcNode || dcBlockerNode);
    const dcBlockerOnly = Boolean(!agcNode && dcBlockerNode);
    const firConnected = Boolean(firNode || ddcNode || cicNode);
    const rdsConnected = Boolean(rdsNode);
    const audioSinkConnected = Boolean(
      audioNode &&
        activeDemodNode &&
        isReachable(graph.wires, activeDemodNode.id, audioNode.id, invalidWireIds)
    );
    const audioFilterConnected = isInAudioChain(audioFilterNode);
    const notchConnected = isInAudioChain(notchNode);
    const cwPeakConnected = isInAudioChain(cwPeakNode);
    const vadConnected = isInAudioChain(vadNode);
    const limiterConnected = isInAudioChain(limiterNode);
    const activeNrStrength = Math.max(
      isInAudioChain(dnrNode) ? dnrNode?.params.nrStrength ?? 50 : 0,
      isInAudioChain(wienerNode) ? wienerNode?.params.nrStrength ?? 55 : 0
    );

    const combinedOffsetHz =
      (firNode ? firNode.params.centerOffsetHz ?? graph.centerOffsetHz : 0) +
      (ddcNode?.params.ncoFreqHz ?? 0) +
      (ncoNode?.params.ncoFreqHz ?? 0) +
      (cordicNode?.params.ncoFreqHz ?? 0);

    let iqRecorderSource: 'raw' | 'agc' | 'fir' = 'agc';
    if (iqRecorderNode && srcNode) {
      const incoming = graph.wires.find(
        (w) => w.targetNodeId === iqRecorderNode.id && !invalidWireIds.has(w.id)
      );
      const driver = incoming ? graph.nodes.find((n) => n.id === incoming.sourceNodeId) : null;
      if (driver?.kind === 'rtl_source') {
        iqRecorderSource = 'raw';
      } else if (
        driver?.kind === 'freq_xlating_fir' ||
        isPathPassingThroughKind(
          graph.nodes,
          graph.wires,
          srcNode.id,
          iqRecorderNode.id,
          'freq_xlating_fir',
          invalidWireIds
        )
      ) {
        iqRecorderSource = 'fir';
      } else {
        iqRecorderSource = 'agc';
      }
    }

    latestParamsRef.current = {
      dagCanRun: dagAnalysis.canRun,
      centerFreqHz: graph.centerFreqHz,
      sampleRateHz: graph.sampleRateHz,
      agcLevel: agcNode?.params.agcLevel ?? 54,
      agcConnected,
      dcBlockerOnly,
      iqBalancerConnected: Boolean(iqBalNode),
      iqGainImbalance: iqBalNode?.params.iqGainImbalance ?? 0,
      iqPhaseSkewDeg: iqBalNode?.params.iqPhaseSkewDeg ?? 0,
      noiseBlankerConnected: Boolean(nbNode),
      nbThreshold: nbNode?.params.nbThreshold ?? 4.5,
      firConnected,
      firTaps: firNode?.params.firTaps ?? 63,
      windowType: firNode?.params.windowType ?? 'hamming',
      bandwidthHz: firNode?.params.bandwidthHz ?? ddcNode?.params.bandwidthHz ?? graph.bandwidthHz,
      centerOffsetHz: combinedOffsetHz,
      bfoOffsetHz: bfoNode?.params.bfoOffsetHz ?? 0,
      squelchEnabled: Boolean(squelchNode),
      squelchThresholdDb: squelchNode?.params.thresholdDb ?? -48,
      demodMode,
      ssbSideband: activeDemodNode?.params.ssbSideband ?? 'USB',
      samPllBwHz: activeDemodNode?.params.samPllBwHz ?? 120,
      rdsConnected,
      adsbEnabled: Boolean(adsbNode),
      adsbMinSnrDb: adsbNode?.params.adsbMinSnrDb ?? 6,
      aisEnabled: Boolean(aisNode),
      aisChannel: aisNode?.params.aisChannel ?? 'A_161.975',
      noaaAptEnabled: Boolean(noaaAptNode),
      aptChannelMode: noaaAptNode?.params.aptChannelMode ?? 'APT_AB',
      geoTrackerConnected: Boolean(geoMapNode),
      trackerMode: geoMapNode?.params.trackerMode ?? 'auto',
      stationLat: geoMapNode?.params.stationLat ?? -6.2088,
      stationLon: geoMapNode?.params.stationLon ?? 106.8456,
      mapRangeKm: geoMapNode?.params.mapRangeKm ?? 250,
      notchConnected,
      notchFreqHz: notchNode?.params.notchFreqHz ?? 1000,
      notchQ: notchNode?.params.notchQ ?? 18,
      audioFilterConnected,
      audioSinkConnected,
      deEmphasisUs:
        isInAudioChain(deEmphNode)
          ? deEmphNode?.params.deEmphasisUs ?? 75
          : activeDemodNode?.params.deEmphasisUs ?? 75,
      stereoMode:
        isInAudioChain(stereoNode)
          ? stereoNode?.params.stereoMode ?? true
          : activeDemodNode?.params.stereoMode ?? true,
      nfmDeviationHz: activeDemodNode?.params.nfmDeviationHz ?? 5000,
      amAgcEnabled: activeDemodNode?.params.amAgcEnabled ?? true,
      audioHpfHz: audioFilterNode?.params.audioHpfHz ?? 300,
      audioLpfHz: audioFilterNode?.params.audioLpfHz ?? 3400,
      audioGainDb: audioFilterNode?.params.audioGainDb ?? 0,
      nrStrength: activeNrStrength,
      cwPeakConnected,
      cwPeakFreqHz: cwPeakNode?.params.cwPeakFreqHz ?? 700,
      cwPeakQ: cwPeakNode?.params.cwPeakQ ?? 10,
      vadConnected,
      vadThresholdDb: vadNode?.params.vadThresholdDb ?? -42,
      limiterConnected,
      limiterCeilingDb: limiterNode?.params.limiterCeilingDb ?? -2,
      demodEnabled: Boolean(activeDemodNode?.params.demodEnabled),
      volume: audioNode?.params.volume ?? 65,
      iqRecorderConnected: Boolean(iqRecorderNode),
      iqRecorderActive: Boolean(iqRecorderNode?.params.recordingEnabled),
      iqRecorderSource,
      isPlaying,
    };

    if (!hardwareDiagnostics.connected) {
      setOverviewRows(buildIdleOverview(graph));
    }
  }, [graph, dagAnalysis, isPlaying, hardwareDiagnostics.connected, buildIdleOverview]);

  const updateLiveOverview = useCallback(
    (snrDb: number, rds: RdsDecodedFrame, tracker?: GeoTrackerSnapshot) => {
      const p = latestParamsRef.current;
      lastSnrRef.current = snrDb;
      const srcMhz = (p.centerFreqHz / 1e6).toFixed(3);
      const tunedMhz = ((p.centerFreqHz + p.centerOffsetHz) / 1e6).toFixed(3);
      const srcStatus: SignalOverviewRow['status'] =
        snrDb > 10 ? 'Locked' : snrDb > 3 ? 'Demodulating' : 'Weak';

      const usbDiag = usbDriverRef.current?.isOpen()
        ? usbDriverRef.current.getDiagnostics('connected')
        : null;
      const pllTag = usbDiag ? (usbDiag.pllLocked ? 'PLL Locked' : 'PLL Unlock') : 'Capture';
      const adcTag = usbDiag?.adcSummary ? ` • ${usbDiag.adcSummary}` : '';

      const demodTitle =
        p.demodMode === 'nfm'
          ? 'NFM Demodulator'
          : p.demodMode === 'am'
          ? 'AM Demodulator'
          : p.demodMode === 'sam'
          ? 'Synchronous AM'
          : p.demodMode === 'ssb'
          ? 'SSB Weaver Demodulator'
          : 'WBFM Demodulator';
      const modLabel =
        p.demodMode === 'nfm'
          ? 'NFM'
          : p.demodMode === 'am'
          ? 'AM'
          : p.demodMode === 'sam'
          ? 'SAM'
          : p.demodMode === 'ssb'
          ? p.ssbSideband
          : 'WBFM';

      setRdsState(rds);
      if (tracker) setTrackerState(tracker);

      const rows: SignalOverviewRow[] = [
        {
          id: 'row-source',
          nodeService: 'RTL-SDR Source',
          frequencyMhz: `${srcMhz} MHz`,
          modulation: 'IQ Baseband',
          snrDb: Number(snrDb.toFixed(1)),
          status: srcStatus,
          metadata: rds.locked
            ? `PS: ${rds.ps} | PI: ${rds.pi} • ${pllTag}${adcTag}`
            : `${(p.sampleRateHz / 1e6).toFixed(2)} MSPS • ${pllTag}${adcTag}`,
        },
        {
          id: 'row-fir',
          nodeService: 'Freq Xlating FIR Filter',
          frequencyMhz: `${tunedMhz} MHz`,
          modulation: modLabel,
          snrDb: Number((snrDb * 0.94).toFixed(1)),
          status: !p.dagCanRun ? 'Idle' : p.firConnected ? 'Demodulating' : 'Bypassed',
          metadata: !p.dagCanRun
            ? 'DAG error — resolve cycle or incompatible link'
            : p.firConnected
            ? `BW ${(p.bandwidthHz / 1000).toFixed(0)} kHz • ${
                rds.locked ? `RT: ${rds.rt}` : 'Channel Selectivity Active'
              }`
            : 'Filter node unwired (wideband bypass)',
        },
        {
          id: 'row-wbfm',
          nodeService: demodTitle,
          frequencyMhz: `${tunedMhz} MHz`,
          modulation: modLabel,
          snrDb: Number(
            (p.dagCanRun && p.demodEnabled && p.demodMode !== 'none' ? snrDb * 0.9 : 0).toFixed(1)
          ),
          status:
            !p.dagCanRun || p.demodMode === 'none'
              ? 'Bypassed'
              : p.demodEnabled
              ? snrDb > 5
                ? 'Demodulating'
                : 'Weak'
              : 'Idle',
          metadata: !p.dagCanRun
            ? 'Halted by DAG validation error'
            : p.demodMode === 'none'
            ? 'No active demodulator in DAG'
            : p.demodEnabled
            ? p.demodMode === 'wbfm'
              ? `${p.deEmphasisUs}µs • ${rds.stereoPilot ? 'Stereo Pilot Locked' : 'Mono Baseband'}`
              : p.demodMode === 'nfm'
              ? `±${(p.nfmDeviationHz / 1000).toFixed(1)} kHz dev • ${p.deEmphasisUs}µs`
              : p.demodMode === 'sam'
              ? `PLL ${p.samPllBwHz} Hz • Sync Carrier`
              : p.demodMode === 'ssb'
              ? `${p.ssbSideband} Weaver • BFO ${p.bfoOffsetHz} Hz`
              : `Envelope AGC ${p.amAgcEnabled ? 'On' : 'Off'}`
            : `Audio Demodulator: Off (${p.deEmphasisUs}µs)`,
        },
      ];

      if (tracker && (p.adsbEnabled || p.aisEnabled || p.noaaAptEnabled || p.geoTrackerConnected)) {
        rows.push({
          id: 'row-telemetry',
          nodeService: p.adsbEnabled
            ? 'ADS-B 1090 Decoder'
            : p.aisEnabled
            ? 'AIS Marine Decoder'
            : p.noaaAptEnabled
            ? 'NOAA APT Decoder'
            : 'Geo Map Tracker',
          frequencyMhz: `${tunedMhz} MHz`,
          modulation: p.adsbEnabled ? 'PPM' : p.aisEnabled ? 'GMSK' : 'APT',
          snrDb: Number(snrDb.toFixed(1)),
          status:
            tracker.validFrames > 0 || tracker.aptSyncLocked
              ? 'Locked'
              : snrDb > 3
              ? 'Demodulating'
              : 'Weak',
          metadata: tracker.statusText,
        });
      }

      setOverviewRows(rows);
    },
    []
  );

  // Hot-plug disconnect, previously-paired WebUSB auto-reconnect (always stopped on fresh load), & clean unload
  useEffect(() => {
    let mounted = true;
    const usb = usbDriverRef.current!;
    usb.onDisconnect((diag) => {
      setHardwareDiagnostics(diag);
      setIsPlaying(false);
      dspRef.current?.clearTelemetry();
      setRdsState(IDLE_RDS);
      setTrackerState(IDLE_TRACKER);
    });

    const initialRf = { ...latestRfConfigRef.current };
    void usb
      .tryAutoReconnect(initialRf.centerFreqHz, initialRf.sampleRateHz, initialRf.rfGainDb)
      .then(async (diag) => {
        if (!mounted || !diag || !diag.connected) return;
        const target = latestRfConfigRef.current;
        if (target.ppmCorrection !== 0 && usb.isOpen()) {
          await usb.setFreqCorrectionPpm(target.ppmCorrection);
        }
        if (
          usb.isOpen() &&
          (target.centerFreqHz !== initialRf.centerFreqHz ||
            target.sampleRateHz !== initialRf.sampleRateHz ||
            target.rfGainDb !== initialRf.rfGainDb)
        ) {
          await usb.resync(target.centerFreqHz, target.sampleRateHz, target.rfGainDb, false);
        }
        if (!mounted) return;
        if (usb.isOpen()) {
          setHardwareDiagnostics(usb.getDiagnostics('connected'));
        } else {
          setHardwareDiagnostics(diag);
        }
        dspRef.current?.audioSink.setEnabled(false);
        setIsPlaying(false);
      });

    const handlePageHide = () => {
      usb.stopStreaming();
      dspRef.current?.audioSink.setEnabled(false);
      void usb.close();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      mounted = false;
      window.removeEventListener('pagehide', handlePageHide);
      usb.stopStreaming();
      dspRef.current?.audioSink.setEnabled(false);
    };
    // Only run auto-reconnect once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Unlock browser Web Audio API on first user gesture when auto-reconnected stream is running
  useEffect(() => {
    if (!isPlaying || !hardwareDiagnostics.connected) return;
    const sink = dspRef.current?.audioSink;
    if (!sink || sink.getContextState() === 'running') return;

    const unlock = () => {
      if (dspRef.current?.audioSink.getContextState() !== 'running') {
        void dspRef.current?.audioSink.ensureStarted();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [isPlaying, hardwareDiagnostics.connected]);

  // Real-Time WebUSB Bulk IQ Pump (starts/stops cleanly with Play/Pause & connection state)
  useEffect(() => {
    const dsp = dspRef.current!;
    const usb = usbDriverRef.current!;
    let lastUiSync = 0;

    if (hardwareDiagnostics.state === 'connected' && usb.isOpen() && isPlaying) {
      dsp.resetTransientState();
      usb.startStreaming((iqInterleaved, sampleCount) => {
        const p = latestParamsRef.current;
        if (!p.isPlaying) {
          dsp.audioSink.setEnabled(false);
          return;
        }
        const snap = dsp.processIqBlock(iqInterleaved, sampleCount, p);
        telemetryRef.current.rds = snap.rds;
        const now = performance.now();
        if (now - lastUiSync > 200) {
          lastUiSync = now;
          updateLiveOverview(snap.snrDb, snap.rds, snap.tracker);
          setRecordedBytes(dsp.getRecordedByteCount());
          if (usb.isOpen()) {
            setHardwareDiagnostics(usb.getDiagnostics('connected'));
          }
        }
      });
      return () => {
        usb.stopStreaming();
        dsp.audioSink.setEnabled(false);
      };
    }

    dsp.audioSink.setEnabled(false);
    return undefined;
  }, [hardwareDiagnostics.state, isPlaying, updateLiveOverview]);

  // Real .cu8 RTL-SDR Capture Playback Loop
  useEffect(() => {
    const dsp = dspRef.current!;
    let lastUiSync = 0;

    if (hardwareDiagnostics.state === 'capture_file' && cu8BufferRef.current && isPlaying) {
      const floatBuf = new Float32Array(16384 * 2);
      const timer = window.setInterval(() => {
        const cap = cu8BufferRef.current;
        const p = latestParamsRef.current;
        if (!cap || !p.isPlaying) return;

        const samplesPerChunk = Math.min(16384, Math.round(p.sampleRateHz / 30));
        const byteCount = samplesPerChunk * 2;
        for (let i = 0; i < byteCount; i++) {
          const b = cap.bytes[(cap.offset + i) % cap.bytes.length];
          floatBuf[i] = (b - 127.5) / 127.5;
        }
        cap.offset = (cap.offset + byteCount) % cap.bytes.length;

        const snap = dsp.processIqBlock(floatBuf, samplesPerChunk, p);
        telemetryRef.current.rds = snap.rds;
        const now = performance.now();
        if (now - lastUiSync > 200) {
          lastUiSync = now;
          updateLiveOverview(snap.snrDb, snap.rds, snap.tracker);
          setRecordedBytes(dsp.getRecordedByteCount());
        }
      }, 33);
      return () => window.clearInterval(timer);
    }

    if (!isPlaying) {
      dsp.audioSink.setEnabled(false);
    }
    return undefined;
  }, [hardwareDiagnostics.state, isPlaying, updateLiveOverview]);

  const applyProjectState = useCallback(
    (proj: DspProject) => {
      skipNextAutoSaveRef.current = true;
      setActiveProjectId(proj.id);
      setGraph(proj.graph);
      setZoom(proj.zoom);
      setPan({ x: proj.panX, y: proj.panY });
      setFftSmoothing(proj.fftSmoothing);
      setWaterfallPalette(proj.waterfallPalette);
      setPpmCorrection(proj.ppmCorrection);
      setSelectedNodeId(null);

      dspRef.current?.rdsDecoder.reset();
      dspRef.current?.resetTransientState();
      dspRef.current?.clearRecordedCu8();
      setRecordedBytes(0);
      setRdsState(IDLE_RDS);
      setTrackerState(IDLE_TRACKER);

      if ((!usbDriverRef.current?.isOpen() && !cu8BufferRef.current) || !isPlayingRef.current) {
        setOverviewRows(buildIdleOverview(proj.graph));
      }

      if (usbDriverRef.current?.isOpen()) {
        void usbDriverRef.current.setFreqCorrectionPpm(proj.ppmCorrection);
        void usbDriverRef.current
          .resync(
            proj.graph.centerFreqHz,
            proj.graph.sampleRateHz,
            proj.graph.rfGainDb,
            isPlayingRef.current
          )
          .then(() => {
            if (usbDriverRef.current?.isOpen()) {
              setHardwareDiagnostics(usbDriverRef.current.getDiagnostics('connected'));
            }
          });
      }
    },
    [buildIdleOverview]
  );

  // Load isolated projects from SQLite on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/projects');
        if (!res.ok) throw new Error('Failed to fetch projects');
        const data = (await res.json()) as { projects: DspProject[] };
        if (cancelled || !Array.isArray(data.projects) || data.projects.length === 0) return;
        setProjectsList(data.projects);
        const active = data.projects.find((p) => p.isActive) ?? data.projects[0];
        applyProjectState(active);
        hydratedProjectRef.current = true;
        setProjectSyncState('synced');
      } catch {
        if (!cancelled) {
          setProjectSyncState('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistActiveProjectNow = useCallback(
    async (projectId: string) => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      setProjectSyncState('saving');
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            graph,
            zoom,
            panX: pan.x,
            panY: pan.y,
            fftSmoothing,
            waterfallPalette,
            ppmCorrection,
          }),
        });
        if (!res.ok) throw new Error('Save failed');
        const data = (await res.json()) as { project: DspProject };
        setProjectsList((prev) =>
          prev.map((p) => (p.id === data.project.id ? data.project : p))
        );
        setProjectSyncState('synced');
      } catch {
        setProjectSyncState('error');
      }
    },
    [graph, zoom, pan.x, pan.y, fftSmoothing, waterfallPalette, ppmCorrection]
  );

  // Debounced auto-save for the currently active isolated project
  useEffect(() => {
    if (!hydratedProjectRef.current || !activeProjectId) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }

    setProjectsList((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? {
              ...p,
              graph,
              zoom,
              panX: pan.x,
              panY: pan.y,
              fftSmoothing,
              waterfallPalette,
              ppmCorrection,
              updatedAt: Date.now(),
            }
          : p
      )
    );

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    setProjectSyncState('saving');
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistActiveProjectNow(activeProjectId);
    }, 450);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [
    activeProjectId,
    graph,
    zoom,
    pan.x,
    pan.y,
    fftSmoothing,
    waterfallPalette,
    ppmCorrection,
    persistActiveProjectNow,
  ]);

  const handleCreateProject = async (name: string, template: ProjectTemplateId) => {
    if (activeProjectId) {
      await persistActiveProjectNow(activeProjectId);
    }
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, template, activate: true }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { project: DspProject };
    setProjectsList((prev) => [
      data.project,
      ...prev.map((p) => ({ ...p, isActive: false })),
    ]);
    applyProjectState(data.project);
    setProjectSyncState('synced');
  };

  const handleSelectProject = async (projectId: string) => {
    if (projectId === activeProjectId) return;
    if (activeProjectId) {
      await persistActiveProjectNow(activeProjectId);
    }
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/activate`, {
      method: 'POST',
    });
    if (!res.ok) return;
    const data = (await res.json()) as { project: DspProject };
    setProjectsList((prev) =>
      prev.map((p) =>
        p.id === data.project.id ? data.project : { ...p, isActive: false }
      )
    );
    applyProjectState(data.project);
    setProjectSyncState('synced');
  };

  const handleRenameProject = async (projectId: string, name: string) => {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { project: DspProject };
    setProjectsList((prev) =>
      prev.map((p) => (p.id === data.project.id ? data.project : p))
    );
  };

  const handleDuplicateProject = async (projectId: string) => {
    if (activeProjectId) {
      await persistActiveProjectNow(activeProjectId);
    }
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/duplicate`, {
      method: 'POST',
    });
    if (!res.ok) return;
    const data = (await res.json()) as { project: DspProject };
    setProjectsList((prev) => [
      data.project,
      ...prev.map((p) => ({ ...p, isActive: false })),
    ]);
    applyProjectState(data.project);
    setProjectSyncState('synced');
  };

  const handleDeleteProject = async (projectId: string) => {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) return;
    const data = (await res.json()) as { projects: DspProject[] };
    setProjectsList(data.projects);
    if (projectId === activeProjectId) {
      const nextActive = data.projects.find((p) => p.isActive) ?? data.projects[0];
      if (nextActive) {
        applyProjectState(nextActive);
      }
    }
    setProjectSyncState('synced');
  };

  // Hardware & RF Parameter Handlers
  const handleChangeFreqHz = (hz: number) => {
    setGraph((prev) => ({
      ...prev,
      centerFreqHz: hz,
      nodes: prev.nodes.map((n) =>
        n.kind === 'rtl_source' ? { ...n, params: { ...n.params, centerFreqHz: hz } } : n
      ),
    }));
    dspRef.current?.rdsDecoder.reset();
    if (usbDriverRef.current?.isOpen()) {
      void usbDriverRef.current.setCenterFreq(hz).then(() => {
        if (usbDriverRef.current?.isOpen()) {
          setHardwareDiagnostics(usbDriverRef.current.getDiagnostics('connected'));
        }
      });
    }
  };

  const handleChangeSampleRate = (hz: number) => {
    const label = `${(hz / 1e6).toFixed(
      hz === 2400000 || hz === 1800000 ? 1 : 3
    )} MSPS IQ`;
    setGraph((prev) => ({
      ...prev,
      sampleRateHz: hz,
      nodes: prev.nodes.map((n) =>
        n.kind === 'rtl_source' ? { ...n, params: { ...n.params, sampleRateHz: hz } } : n
      ),
      wires: prev.wires.map((w) => (w.id === 'wire-1' ? { ...w, badgeText: label } : w)),
    }));
    if (usbDriverRef.current?.isOpen()) {
      void usbDriverRef.current.setSampleRate(hz);
    }
  };

  const handleChangeGain = (gain: number | 'auto') => {
    setGraph((prev) => ({
      ...prev,
      rfGainDb: gain,
      nodes: prev.nodes.map((n) =>
        n.kind === 'rtl_source' ? { ...n, params: { ...n.params, rfGainDb: gain } } : n
      ),
    }));
    if (usbDriverRef.current?.isOpen()) {
      void usbDriverRef.current.setGain(gain);
    }
  };

  const handleChangeOffset = (offsetHz: number) => {
    setGraph((prev) => ({
      ...prev,
      centerOffsetHz: offsetHz,
      nodes: prev.nodes.map((n) =>
        n.kind === 'freq_xlating_fir'
          ? { ...n, params: { ...n.params, centerOffsetHz: offsetHz } }
          : n
      ),
    }));
    dspRef.current?.rdsDecoder.reset();
  };

  const handleSelectPreset = (preset: PresetConfig) => {
    if (preset.pipelineTemplate) {
      const templated = createPresetPipelineGraph(preset);
      templated.rfGainDb = graph.rfGainDb;
      setGraph(templated);
      setSelectedNodeId(null);
      dspRef.current?.rdsDecoder.reset();
      dspRef.current?.resetTransientState();
      setTrackerState(IDLE_TRACKER);
      if (usbDriverRef.current?.isOpen()) {
        void usbDriverRef.current
          .resync(preset.centerFreqHz, preset.sampleRateHz, graph.rfGainDb, isPlaying)
          .then(() => {
            if (usbDriverRef.current?.isOpen()) {
              setHardwareDiagnostics(usbDriverRef.current.getDiagnostics('connected'));
            }
          });
      }
      return;
    }

    const bwLabel = `${Math.round(preset.bandwidthHz / 1000)} kHz`;
    const srLabel = `${(preset.sampleRateHz / 1e6).toFixed(
      preset.sampleRateHz === 2400000 || preset.sampleRateHz === 1800000 ? 1 : 3
    )} MSPS IQ`;
    const targetDemodKind: DspNode['kind'] =
      preset.modulation === 'NFM'
        ? 'nfm_demod'
        : preset.modulation === 'AM'
        ? 'am_demod'
        : 'wbfm_demod';
    const targetDemodTitle =
      preset.modulation === 'NFM'
        ? 'NFM Demodulator'
        : preset.modulation === 'AM'
        ? 'AM Demodulator'
        : 'WBFM Demodulator';

    setGraph((prev) => {
      const wasTelemetryGraph =
        prev.nodes.some(
          (n) =>
            n.kind === 'adsb_decoder' ||
            n.kind === 'ais_decoder' ||
            n.kind === 'noaa_apt_decoder' ||
            n.kind === 'geo_map_tracker'
        ) ||
        !prev.nodes.some(
          (n) =>
            n.kind === 'wbfm_demod' || n.kind === 'nfm_demod' || n.kind === 'am_demod'
        );
      const base = wasTelemetryGraph ? { ...cloneDefaultGraph(), rfGainDb: prev.rfGainDb } : prev;

      return {
        ...base,
        centerFreqHz: preset.centerFreqHz,
        sampleRateHz: preset.sampleRateHz,
        bandwidthHz: preset.bandwidthHz,
        centerOffsetHz: 0,
        nodes: base.nodes.map((n) => {
          if (n.kind === 'rtl_source') {
            return {
              ...n,
              params: {
                ...n.params,
                centerFreqHz: preset.centerFreqHz,
                sampleRateHz: preset.sampleRateHz,
              },
            };
          }
          if (n.kind === 'freq_xlating_fir') {
            return {
              ...n,
              params: { ...n.params, bandwidthHz: preset.bandwidthHz, centerOffsetHz: 0 },
            };
          }
          if (n.kind === 'wbfm_demod' || n.kind === 'nfm_demod' || n.kind === 'am_demod') {
            return {
              ...n,
              kind: targetDemodKind,
              title: targetDemodTitle,
              category: targetDemodKind === 'wbfm_demod' ? 'source' : 'dsp',
              params: {
                ...n.params,
                deEmphasisUs: preset.deEmphasisUs,
                nfmDeviationHz: n.params.nfmDeviationHz ?? 5000,
                amAgcEnabled: n.params.amAgcEnabled ?? true,
              },
            };
          }
          return n;
        }),
        wires: base.wires.map((w) => {
          if (w.id === 'wire-1') return { ...w, badgeText: srLabel };
          if (w.id === 'wire-2' || w.id === 'wire-3' || w.id === 'wire-4') {
            return { ...w, badgeText: bwLabel };
          }
          return w;
        }),
      };
    });

    dspRef.current?.rdsDecoder.reset();
    dspRef.current?.resetTransientState();
    setTrackerState(IDLE_TRACKER);
    if (usbDriverRef.current?.isOpen()) {
      void usbDriverRef.current
        .resync(preset.centerFreqHz, preset.sampleRateHz, graph.rfGainDb, isPlaying)
        .then(() => {
          if (usbDriverRef.current?.isOpen()) {
            setHardwareDiagnostics(usbDriverRef.current.getDiagnostics('connected'));
          }
        });
    }
  };

  // Node Graph CRUD
  const handleMoveNode = useCallback((id: string, x: number, y: number) => {
    setGraph((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)),
    }));
  }, []);

  const handleUpdateNodeParams = useCallback((id: string, patch: Partial<DspNodeParams>) => {
    if (
      patch.demodEnabled !== undefined ||
      patch.volume !== undefined ||
      patch.audioGainDb !== undefined
    ) {
      void dspRef.current?.audioSink.ensureStarted();
    }
    if (patch.centerOffsetHz !== undefined) {
      dspRef.current?.rdsDecoder.reset();
    }
    const bwLabel =
      patch.bandwidthHz !== undefined
        ? `${Number((patch.bandwidthHz / 1000).toFixed(patch.bandwidthHz % 1000 === 0 ? 0 : 1))} kHz`
        : null;
    setGraph((prev) => ({
      ...prev,
      bandwidthHz: patch.bandwidthHz ?? prev.bandwidthHz,
      centerOffsetHz: patch.centerOffsetHz ?? prev.centerOffsetHz,
      nodes: prev.nodes.map((n) =>
        n.id === id ? { ...n, params: { ...n.params, ...patch } } : n
      ),
      wires: bwLabel
        ? prev.wires.map((w) =>
            w.sourceNodeId === id || w.targetNodeId === id
              ? { ...w, badgeText: bwLabel }
              : w
          )
        : prev.wires,
    }));
  }, []);

  const handleDeleteNode = useCallback((id: string) => {
    setGraph((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => n.id !== id),
      wires: prev.wires.filter((w) => w.sourceNodeId !== id && w.targetNodeId !== id),
    }));
    setSelectedNodeId((cur) => (cur === id ? null : cur));
  }, []);

  const handleSpawnNode = useCallback((node: DspNode) => {
    setGraph((prev) => ({
      ...prev,
      nodes: [...prev.nodes, node],
    }));
    setSelectedNodeId(node.id);
  }, []);

  const handleAddWire = useCallback((wire: Omit<DspWire, 'id'>) => {
    setGraph((prev) => ({
      ...prev,
      wires: [...prev.wires, { ...wire, id: `wire-${Date.now()}` }],
    }));
  }, []);

  const handleDeleteWire = useCallback((wireId: string) => {
    setGraph((prev) => ({
      ...prev,
      wires: prev.wires.filter((w) => w.id !== wireId),
    }));
  }, []);

  // JSON Graph Save / Load
  const handleSaveGraph = () => {
    const json = JSON.stringify(graph, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rtlsdr-dsp-graph-${(graph.centerFreqHz / 1e6).toFixed(3)}MHz.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadGraph = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as DspGraphConfig;
      if (Array.isArray(parsed.nodes) && Array.isArray(parsed.wires)) {
        setGraph(parsed);
      }
    } catch {
      // Ignore invalid JSON gracefully
    }
  };

  // WebUSB Pairing & Real .cu8 Capture File Loading
  const handlePairWebUsb = async () => {
    setPairingBusy(true);
    setIsPlaying(false);
    if (usbDriverRef.current?.isOpen()) {
      await usbDriverRef.current.close();
    }
    cu8BufferRef.current = null;
    dspRef.current?.clearTelemetry();
    setRdsState(IDLE_RDS);
    setTrackerState(IDLE_TRACKER);
    setHardwareDiagnostics((prev) => ({ ...prev, state: 'connecting', connected: false }));

    const diag = await usbDriverRef.current!.pairAndOpen(
      graph.centerFreqHz,
      graph.sampleRateHz,
      graph.rfGainDb
    );
    setHardwareDiagnostics(diag);
    if (diag.connected) {
      dspRef.current?.resetTransientState();
      setIsPlaying(true);
      void dspRef.current?.audioSink.ensureStarted();
      setHardwareModalOpen(false);
    }
    setPairingBusy(false);
  };

  const handleDisconnect = async () => {
    setIsPlaying(false);
    await usbDriverRef.current!.close();
    cu8BufferRef.current = null;
    dspRef.current?.clearTelemetry();
    setRdsState(IDLE_RDS);
    setTrackerState(IDLE_TRACKER);
    setHardwareDiagnostics(usbDriverRef.current!.getDiagnostics('disconnected'));
    setOverviewRows(buildIdleOverview(graph));
  };

  const handleLoadCu8Capture = async (file: File) => {
    setIsPlaying(false);
    await usbDriverRef.current!.close();
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length < 4096) return;
    dspRef.current?.clearTelemetry();
    setTrackerState(IDLE_TRACKER);
    cu8BufferRef.current = { bytes, offset: 0, name: file.name };
    setHardwareDiagnostics({
      supported: RtlSdrWebUsbDriver.isWebUsbSupported(),
      state: 'capture_file',
      connected: true,
      deviceName: file.name,
      tunerChip: 'RTL2832U Unsigned 8-bit IQ (.cu8)',
      ppmCorrection,
      captureFileName: file.name,
    });
    setIsPlaying(true);
    void dspRef.current?.audioSink.ensureStarted();
    setHardwareModalOpen(false);
  };

  const handleChangePpm = (ppm: number) => {
    setPpmCorrection(ppm);
    void usbDriverRef.current?.setFreqCorrectionPpm(ppm);
    setHardwareDiagnostics((prev) => ({ ...prev, ppmCorrection: ppm }));
  };

  const playResyncLockRef = useRef(false);

  const handlePlay = async () => {
    if (playResyncLockRef.current) return;
    if (!hardwareDiagnostics.connected) {
      setHardwareModalOpen(true);
      return;
    }
    if (hardwareDiagnostics.state === 'connected' && !usbDriverRef.current?.isOpen()) {
      setHardwareDiagnostics(usbDriverRef.current!.getDiagnostics('disconnected'));
      setHardwareModalOpen(true);
      return;
    }

    // Unlock Web Audio synchronously inside user gesture before async USB control transfers
    void dspRef.current?.audioSink.ensureStarted();
    dspRef.current?.rdsDecoder.reset();
    dspRef.current?.resetTransientState();

    if (hardwareDiagnostics.state === 'connected' && usbDriverRef.current?.isOpen()) {
      playResyncLockRef.current = true;
      try {
        await usbDriverRef.current.resync(
          graph.centerFreqHz,
          graph.sampleRateHz,
          graph.rfGainDb,
          false
        );
        if (usbDriverRef.current.isOpen()) {
          setHardwareDiagnostics(usbDriverRef.current.getDiagnostics('connected'));
        }
      } catch {
        // Let WebUSB error handler or state check surface diagnostics if device dropped
      } finally {
        playResyncLockRef.current = false;
      }

      if (!usbDriverRef.current?.isOpen()) {
        setHardwareDiagnostics(usbDriverRef.current!.getDiagnostics('disconnected'));
        setHardwareModalOpen(true);
        return;
      }
    }

    setIsPlaying(true);
    void dspRef.current?.audioSink.ensureStarted();
  };

  const handleReSyncHardware = () => {
    if (!hardwareDiagnostics.connected) {
      setHardwareModalOpen(true);
      return;
    }
    if (hardwareDiagnostics.state === 'connected' && !usbDriverRef.current?.isOpen()) {
      setHardwareDiagnostics(usbDriverRef.current!.getDiagnostics('disconnected'));
      setHardwareModalOpen(true);
      return;
    }
    dspRef.current?.rdsDecoder.reset();
    dspRef.current?.resetTransientState();
    setIsPlaying(true);
    void dspRef.current?.audioSink.ensureStarted();
    if (usbDriverRef.current?.isOpen()) {
      void usbDriverRef.current
        .resync(graph.centerFreqHz, graph.sampleRateHz, graph.rfGainDb, true)
        .then(() => {
          if (usbDriverRef.current?.isOpen()) {
            setHardwareDiagnostics(usbDriverRef.current.getDiagnostics('connected'));
          }
        });
    }
  };

  const handleDownloadCu8 = useCallback(() => {
    const blob = dspRef.current?.buildRecordedCu8Blob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spectranode-${(graph.centerFreqHz / 1e6).toFixed(3)}MHz-${Math.round(
      graph.sampleRateHz / 1000
    )}k.cu8`;
    a.click();
    URL.revokeObjectURL(url);
  }, [graph.centerFreqHz, graph.sampleRateHz]);

  const handleClearCu8 = useCallback(() => {
    dspRef.current?.clearRecordedCu8();
    setRecordedBytes(0);
  }, []);

  const selectedNode = graph.nodes.find((n) => n.id === selectedNodeId) || null;

  return (
    <div className="w-screen h-screen flex flex-col bg-[#F1F5F9] text-[#0F172A] overflow-hidden">
      <TopBar
        centerFreqHz={graph.centerFreqHz}
        sampleRateHz={graph.sampleRateHz}
        rfGainDb={graph.rfGainDb}
        isPlaying={isPlaying}
        hardwareDiagnostics={hardwareDiagnostics}
        searchQuery={searchQuery}
        onChangeFreqHz={handleChangeFreqHz}
        onChangeSampleRate={handleChangeSampleRate}
        onChangeGain={handleChangeGain}
        onPlay={() => void handlePlay()}
        onPause={() => setIsPlaying(false)}
        onSearchChange={setSearchQuery}
        onOpenHardwareModal={() => setHardwareModalOpen(true)}
        onSaveGraph={handleSaveGraph}
        onLoadGraph={handleLoadGraph}
      />

      <FrequencyRuler
        centerFreqHz={graph.centerFreqHz}
        centerOffsetHz={graph.centerOffsetHz}
        bandwidthHz={graph.bandwidthHz}
        onChangeFreqHz={handleChangeFreqHz}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftRail
          activeTab={activeRailTab}
          hardwareDiagnostics={hardwareDiagnostics}
          projects={projectsList}
          activeProjectId={activeProjectId}
          projectSyncState={projectSyncState}
          onToggleTab={setActiveRailTab}
          onSpawnNode={handleSpawnNode}
          onOpenHardwareModal={() => setHardwareModalOpen(true)}
          onResetWorkspace={() => {
            setGraph(cloneDefaultGraph());
            setPan({ x: 0, y: 0 });
            setZoom(1);
          }}
          onCreateProject={handleCreateProject}
          onSelectProject={handleSelectProject}
          onRenameProject={handleRenameProject}
          onDuplicateProject={handleDuplicateProject}
          onDeleteProject={handleDeleteProject}
          onSelectPreset={handleSelectPreset}
        />

        <NodeGraphCanvas
          nodes={graph.nodes}
          wires={graph.wires}
          zoom={zoom}
          pan={pan}
          selectedNodeId={selectedNodeId}
          searchQuery={searchQuery}
          centerFreqHz={graph.centerFreqHz}
          sampleRateHz={graph.sampleRateHz}
          bandwidthHz={graph.bandwidthHz}
          centerOffsetHz={graph.centerOffsetHz}
          waterfallPalette={waterfallPalette}
          isPlaying={isPlaying}
          hardwareConnected={hardwareDiagnostics.connected}
          hardwareDiagnostics={hardwareDiagnostics}
          dagAnalysis={dagAnalysis}
          recordedBytes={recordedBytes}
          onDownloadCu8={handleDownloadCu8}
          onClearCu8={handleClearCu8}
          telemetryRef={telemetryRef}
          rdsState={rdsState}
          trackerState={trackerState}
          onSelectNode={setSelectedNodeId}
          onMoveNode={handleMoveNode}
          onUpdateNodeParams={handleUpdateNodeParams}
          onDeleteNode={handleDeleteNode}
          onAddWire={handleAddWire}
          onDeleteWire={handleDeleteWire}
          onZoomChange={setZoom}
          onPanChange={setPan}
        />

        <BlockPropertiesDrawer
          node={selectedNode}
          nodes={graph.nodes}
          wires={graph.wires}
          dagAnalysis={dagAnalysis}
          centerFreqHz={graph.centerFreqHz}
          sampleRateHz={graph.sampleRateHz}
          rfGainDb={graph.rfGainDb}
          ppmCorrection={ppmCorrection}
          bandwidthHz={graph.bandwidthHz}
          centerOffsetHz={graph.centerOffsetHz}
          hardwareDiagnostics={hardwareDiagnostics}
          rdsState={rdsState}
          trackerState={trackerState}
          lastSnrDb={lastSnrRef.current}
          recordedBytes={recordedBytes}
          onClose={() => setSelectedNodeId(null)}
          onSelectNode={setSelectedNodeId}
          onDeleteNode={handleDeleteNode}
          onUpdateNodeParams={handleUpdateNodeParams}
          onChangeFreqHz={handleChangeFreqHz}
          onChangeSampleRate={handleChangeSampleRate}
          onChangeGain={handleChangeGain}
          onChangePpm={handleChangePpm}
          onOpenHardwareModal={() => setHardwareModalOpen(true)}
        />
      </div>

      <BottomDock
        centerFreqHz={graph.centerFreqHz}
        sampleRateHz={graph.sampleRateHz}
        centerOffsetHz={graph.centerOffsetHz}
        bandwidthHz={graph.bandwidthHz}
        isPlaying={isPlaying}
        hardwareConnected={hardwareDiagnostics.connected}
        fftSmoothing={fftSmoothing}
        waterfallPalette={waterfallPalette}
        telemetryRef={telemetryRef}
        overviewRows={overviewRows}
        onRefreshOverview={() => {
          if (hardwareDiagnostics.connected) {
            updateLiveOverview(lastSnrRef.current, telemetryRef.current.rds);
          } else {
            setOverviewRows(buildIdleOverview(graph));
          }
        }}
        onOpenHardwareModal={() => setHardwareModalOpen(true)}
        onTuneFreqHz={(hz) => {
          handleChangeFreqHz(hz);
          handleChangeOffset(0);
        }}
        onChangeFftSmoothing={setFftSmoothing}
        onChangeWaterfallPalette={setWaterfallPalette}
      />

      <HardwareModal
        open={hardwareModalOpen}
        diagnostics={hardwareDiagnostics}
        pairingBusy={pairingBusy}
        ppmCorrection={ppmCorrection}
        onClose={() => setHardwareModalOpen(false)}
        onPairWebUsb={handlePairWebUsb}
        onDisconnect={handleDisconnect}
        onReSync={handleReSyncHardware}
        onChangePpm={handleChangePpm}
        onLoadCu8Capture={handleLoadCu8Capture}
      />
    </div>
  );
}
