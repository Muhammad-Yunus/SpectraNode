import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_GRAPH_CONFIG } from './data/defaultGraph';
import { DspProcessor, DspRunParams } from './dsp/dspEngine';
import { RtlSdrWebUsbDriver } from './hardware/rtlsdrWebUsb';
import {
  DspGraphConfig,
  DspNode,
  DspNodeParams,
  DspWire,
  HardwareDiagnostics,
  PresetConfig,
  RdsDecodedFrame,
  SignalOverviewRow,
} from './types/dsp';
import { TopBar } from './components/TopBar';
import { FrequencyRuler } from './components/FrequencyRuler';
import { LeftRail, RailTab } from './components/LeftRail';
import { NodeGraphCanvas } from './components/canvas/NodeGraphCanvas';
import { BottomDock } from './components/dock/BottomDock';
import { HardwareModal } from './components/HardwareModal';

function cloneDefaultGraph(): DspGraphConfig {
  return JSON.parse(JSON.stringify(DEFAULT_GRAPH_CONFIG)) as DspGraphConfig;
}

function isReachable(wires: DspWire[], startId: string, targetId: string): boolean {
  if (startId === targetId) return true;
  const visited = new Set<string>([startId]);
  const queue = [startId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const w of wires) {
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

export default function App() {
  const [graph, setGraph] = useState<DspGraphConfig>(() => cloneDefaultGraph());
  const [isPlaying, setIsPlaying] = useState(false);
  const [zoom, setZoom] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1390) {
      return Number(Math.max(0.75, (window.innerWidth - 90) / 1380).toFixed(2));
    }
    return 1;
  });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeRailTab, setActiveRailTab] = useState<RailTab>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Settings
  const [fftSmoothing, setFftSmoothing] = useState(0.58);
  const [waterfallPalette, setWaterfallPalette] = useState<'viridis' | 'plasma'>('viridis');
  const [ppmCorrection, setPpmCorrection] = useState(0);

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
    rds: IDLE_RDS,
  });

  const [rdsState, setRdsState] = useState<RdsDecodedFrame>(IDLE_RDS);
  const lastSnrRef = useRef(0);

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
    centerFreqHz: graph.centerFreqHz,
    sampleRateHz: graph.sampleRateHz,
    agcLevel: 54,
    agcConnected: true,
    firConnected: true,
    bandwidthHz: graph.bandwidthHz,
    centerOffsetHz: graph.centerOffsetHz,
    squelchEnabled: false,
    squelchThresholdDb: -48,
    wbfmConnected: true,
    rdsConnected: true,
    audioSinkConnected: true,
    deEmphasisUs: 75,
    stereoMode: true,
    demodEnabled: false,
    volume: 65,
    isPlaying: false,
  });

  useEffect(() => {
    const srcNode = graph.nodes.find((n) => n.kind === 'rtl_source');
    const agcNode = graph.nodes.find((n) => n.kind === 'dc_agc');
    const firNode = graph.nodes.find((n) => n.kind === 'freq_xlating_fir');
    const squelchNode = graph.nodes.find((n) => n.kind === 'squelch');
    const wbfmNode = graph.nodes.find((n) => n.kind === 'wbfm_demod');
    const rdsNode = graph.nodes.find((n) => n.kind === 'rds_decoder');
    const audioNode = graph.nodes.find((n) => n.kind === 'audio_sink');

    const srcId = srcNode?.id || 'node-rtl-source';
    const agcConnected = Boolean(agcNode && isReachable(graph.wires, srcId, agcNode.id));
    const firConnected = Boolean(firNode && isReachable(graph.wires, srcId, firNode.id));
    const squelchConnected = Boolean(
      squelchNode && isReachable(graph.wires, srcId, squelchNode.id)
    );
    const wbfmConnected = Boolean(
      wbfmNode && firConnected && isReachable(graph.wires, firNode!.id, wbfmNode.id)
    );
    const rdsConnected = Boolean(
      rdsNode && firConnected && isReachable(graph.wires, firNode!.id, rdsNode.id)
    );
    const audioSinkConnected = Boolean(
      audioNode && wbfmConnected && isReachable(graph.wires, wbfmNode!.id, audioNode.id)
    );

    latestParamsRef.current = {
      centerFreqHz: graph.centerFreqHz,
      sampleRateHz: graph.sampleRateHz,
      agcLevel: agcNode?.params.agcLevel ?? 54,
      agcConnected,
      firConnected,
      bandwidthHz: firNode?.params.bandwidthHz ?? graph.bandwidthHz,
      centerOffsetHz: firNode?.params.centerOffsetHz ?? graph.centerOffsetHz,
      squelchEnabled: squelchConnected,
      squelchThresholdDb: squelchNode?.params.thresholdDb ?? -48,
      wbfmConnected,
      rdsConnected,
      audioSinkConnected,
      deEmphasisUs: wbfmNode?.params.deEmphasisUs ?? 75,
      stereoMode: wbfmNode?.params.stereoMode ?? true,
      demodEnabled: Boolean(wbfmNode?.params.demodEnabled),
      volume: audioNode?.params.volume ?? 65,
      isPlaying,
    };

    if (!hardwareDiagnostics.connected) {
      setOverviewRows(buildIdleOverview(graph));
    }
  }, [graph, isPlaying, hardwareDiagnostics.connected, buildIdleOverview]);

  const updateLiveOverview = useCallback(
    (snrDb: number, rds: RdsDecodedFrame) => {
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

      setRdsState(rds);
      setOverviewRows([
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
          modulation: 'WBFM',
          snrDb: Number((snrDb * 0.94).toFixed(1)),
          status: p.firConnected ? 'Demodulating' : 'Bypassed',
          metadata: p.firConnected
            ? `BW ${(p.bandwidthHz / 1000).toFixed(0)} kHz • ${
                rds.locked ? `RT: ${rds.rt}` : 'Searching 57 kHz RDS'
              }`
            : 'Filter node unwired',
        },
        {
          id: 'row-wbfm',
          nodeService: 'WBFM Demodulator',
          frequencyMhz: `${tunedMhz} MHz`,
          modulation: 'WBFM',
          snrDb: Number((p.demodEnabled && p.wbfmConnected ? snrDb * 0.9 : 0).toFixed(1)),
          status: !p.wbfmConnected
            ? 'Bypassed'
            : p.demodEnabled
            ? snrDb > 5
              ? 'Demodulating'
              : 'Weak'
            : 'Idle',
          metadata: !p.wbfmConnected
            ? 'Demodulator unwired'
            : p.demodEnabled
            ? `${p.deEmphasisUs}µs • ${rds.stereoPilot ? 'Stereo Pilot Locked' : 'Mono Baseband'}`
            : `Audio Demodulator: Off (${p.deEmphasisUs}µs)`,
        },
      ]);
    },
    []
  );

  // Hot-plug disconnect & previously-paired WebUSB auto-reconnect
  useEffect(() => {
    const usb = usbDriverRef.current!;
    usb.onDisconnect((diag) => {
      setHardwareDiagnostics(diag);
      setIsPlaying(false);
      dspRef.current?.clearTelemetry();
      setRdsState(IDLE_RDS);
    });

    void usb
      .tryAutoReconnect(graph.centerFreqHz, graph.sampleRateHz, graph.rfGainDb)
      .then((diag) => {
        if (diag && diag.connected) {
          setHardwareDiagnostics(diag);
          setIsPlaying(true);
        }
      });
    // Only run auto-reconnect once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
          updateLiveOverview(snap.snrDb, snap.rds);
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
          updateLiveOverview(snap.snrDb, snap.rds);
        }
      }, 33);
      return () => window.clearInterval(timer);
    }

    if (!isPlaying) {
      dsp.audioSink.setEnabled(false);
    }
    return undefined;
  }, [hardwareDiagnostics.state, isPlaying, updateLiveOverview]);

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

  const handleChangeBandwidth = (bwHz: number) => {
    const bwLabel = `${Math.round(bwHz / 1000)} kHz`;
    setGraph((prev) => ({
      ...prev,
      bandwidthHz: bwHz,
      nodes: prev.nodes.map((n) =>
        n.kind === 'freq_xlating_fir'
          ? { ...n, params: { ...n.params, bandwidthHz: bwHz } }
          : n
      ),
      wires: prev.wires.map((w) =>
        w.id === 'wire-2' || w.id === 'wire-3' || w.id === 'wire-4'
          ? { ...w, badgeText: bwLabel }
          : w
      ),
    }));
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
    const bwLabel = `${Math.round(preset.bandwidthHz / 1000)} kHz`;
    const srLabel = `${(preset.sampleRateHz / 1e6).toFixed(
      preset.sampleRateHz === 2400000 || preset.sampleRateHz === 1800000 ? 1 : 3
    )} MSPS IQ`;

    setGraph((prev) => ({
      ...prev,
      centerFreqHz: preset.centerFreqHz,
      sampleRateHz: preset.sampleRateHz,
      bandwidthHz: preset.bandwidthHz,
      centerOffsetHz: 0,
      nodes: prev.nodes.map((n) => {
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
        if (n.kind === 'wbfm_demod') {
          return {
            ...n,
            params: { ...n.params, deEmphasisUs: preset.deEmphasisUs },
          };
        }
        return n;
      }),
      wires: prev.wires.map((w) => {
        if (w.id === 'wire-1') return { ...w, badgeText: srLabel };
        if (w.id === 'wire-2' || w.id === 'wire-3' || w.id === 'wire-4') {
          return { ...w, badgeText: bwLabel };
        }
        return w;
      }),
    }));

    dspRef.current?.rdsDecoder.reset();
    dspRef.current?.resetTransientState();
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
    if (patch.demodEnabled) {
      void dspRef.current?.audioSink.ensureStarted();
    }
    setGraph((prev) => ({
      ...prev,
      bandwidthHz: patch.bandwidthHz ?? prev.bandwidthHz,
      centerOffsetHz: patch.centerOffsetHz ?? prev.centerOffsetHz,
      nodes: prev.nodes.map((n) =>
        n.id === id ? { ...n, params: { ...n.params, ...patch } } : n
      ),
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

  const handleAutoLayout = () => {
    const def = cloneDefaultGraph();
    setGraph((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        const match = def.nodes.find((dn) => dn.id === n.id);
        return match ? { ...n, x: match.x, y: match.y } : n;
      }),
    }));
    setPan({ x: 0, y: 0 });
    setZoom(1);
  };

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

  const handlePlay = () => {
    if (!hardwareDiagnostics.connected) {
      setHardwareModalOpen(true);
      return;
    }
    if (hardwareDiagnostics.state === 'connected' && !usbDriverRef.current?.isOpen()) {
      setHardwareDiagnostics(usbDriverRef.current!.getDiagnostics('disconnected'));
      setHardwareModalOpen(true);
      return;
    }
    dspRef.current?.resetTransientState();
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

  const selectedNode = graph.nodes.find((n) => n.id === selectedNodeId) || null;

  return (
    <div className="w-screen h-screen flex flex-col bg-[#F1F5F9] text-[#0F172A] overflow-hidden">
      <TopBar
        centerFreqHz={graph.centerFreqHz}
        sampleRateHz={graph.sampleRateHz}
        rfGainDb={graph.rfGainDb}
        bandwidthHz={graph.bandwidthHz}
        isPlaying={isPlaying}
        hardwareDiagnostics={hardwareDiagnostics}
        searchQuery={searchQuery}
        onChangeFreqHz={handleChangeFreqHz}
        onChangeSampleRate={handleChangeSampleRate}
        onChangeGain={handleChangeGain}
        onChangeBandwidth={handleChangeBandwidth}
        onSelectPreset={handleSelectPreset}
        onPlay={handlePlay}
        onPause={() => setIsPlaying(false)}
        onRunGraph={handleReSyncHardware}
        onSearchChange={setSearchQuery}
        onOpenHardwareModal={() => setHardwareModalOpen(true)}
        onSaveGraph={handleSaveGraph}
        onLoadGraph={handleLoadGraph}
      />

      <FrequencyRuler
        centerFreqHz={graph.centerFreqHz}
        centerOffsetHz={graph.centerOffsetHz}
        bandwidthHz={graph.bandwidthHz}
        showGrid={showGrid}
        onChangeOffset={handleChangeOffset}
        onChangeBandwidth={handleChangeBandwidth}
        onZoomIn={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
        onZoomOut={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
        onAutoLayout={handleAutoLayout}
        onToggleGrid={() => setShowGrid((g) => !g)}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftRail
          activeTab={activeRailTab}
          selectedNode={selectedNode}
          hardwareDiagnostics={hardwareDiagnostics}
          fftSmoothing={fftSmoothing}
          waterfallPalette={waterfallPalette}
          onToggleTab={setActiveRailTab}
          onSpawnNode={handleSpawnNode}
          onOpenHardwareModal={() => setHardwareModalOpen(true)}
          onResetWorkspace={() => {
            setGraph(cloneDefaultGraph());
            setPan({ x: 0, y: 0 });
            setZoom(1);
          }}
          onSelectPreset={handleSelectPreset}
          onChangeFftSmoothing={setFftSmoothing}
          onChangeWaterfallPalette={setWaterfallPalette}
        />

        <NodeGraphCanvas
          nodes={graph.nodes}
          wires={graph.wires}
          zoom={zoom}
          pan={pan}
          showGrid={showGrid}
          selectedNodeId={selectedNodeId}
          searchQuery={searchQuery}
          centerFreqHz={graph.centerFreqHz}
          bandwidthHz={graph.bandwidthHz}
          centerOffsetHz={graph.centerOffsetHz}
          isPlaying={isPlaying}
          hardwareConnected={hardwareDiagnostics.connected}
          hardwareDiagnostics={hardwareDiagnostics}
          telemetryRef={telemetryRef}
          rdsState={rdsState}
          onSelectNode={setSelectedNodeId}
          onMoveNode={handleMoveNode}
          onUpdateNodeParams={handleUpdateNodeParams}
          onDeleteNode={handleDeleteNode}
          onAddWire={handleAddWire}
          onDeleteWire={handleDeleteWire}
          onZoomChange={setZoom}
          onPanChange={setPan}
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
      />

      <HardwareModal
        open={hardwareModalOpen}
        diagnostics={hardwareDiagnostics}
        pairingBusy={pairingBusy}
        ppmCorrection={ppmCorrection}
        onClose={() => setHardwareModalOpen(false)}
        onPairWebUsb={handlePairWebUsb}
        onDisconnect={handleDisconnect}
        onChangePpm={handleChangePpm}
        onLoadCu8Capture={handleLoadCu8Capture}
      />
    </div>
  );
}
