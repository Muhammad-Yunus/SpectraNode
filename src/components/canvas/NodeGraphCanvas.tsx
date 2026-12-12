import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  GitBranch,
  Minus,
  Plus,
  Scan,
  X,
} from 'lucide-react';
import {
  DagAnalysisResult,
  DspNode,
  DspNodeParams,
  DspWire,
  GeoTrackerSnapshot,
  HardwareDiagnostics,
  RdsDecodedFrame,
  ToneDecoderSnapshot,
} from '../../types/dsp';
import { validateWireConnection } from '../../dsp/dagValidator';
import { DspNodeCard } from './DspNodeCard';

interface NodeGraphCanvasProps {
  nodes: DspNode[];
  wires: DspWire[];
  zoom: number;
  pan: { x: number; y: number };
  selectedNodeId: string | null;
  searchQuery: string;
  centerFreqHz: number;
  sampleRateHz: number;
  bandwidthHz: number;
  centerOffsetHz: number;
  waterfallPalette?: 'viridis' | 'plasma';
  isPlaying: boolean;
  hardwareConnected: boolean;
  hardwareDiagnostics: HardwareDiagnostics;
  dagAnalysis: DagAnalysisResult;
  recordedBytes: number;
  wavBytes: number;
  aptImageLines: number;
  onDownloadCu8: () => void;
  onClearCu8: () => void;
  onDownloadWav: () => void;
  onClearWav: () => void;
  onDownloadAptPng: () => void;
  telemetryRef: React.MutableRefObject<{
    iqConstellation: Float32Array;
    rdsConstellation: Float32Array;
    audioWaveform: Float32Array;
    filterResponseDb: Float32Array;
    fftDbm: Float32Array;
    filteredFftDbm: Float32Array;
    audioFftDbm: Float32Array;
    aptScanline: Uint8Array;
    rds: RdsDecodedFrame;
  }>;
  rdsState: RdsDecodedFrame;
  trackerState: GeoTrackerSnapshot;
  toneSnapshot: ToneDecoderSnapshot;
  onSelectNode: (id: string | null) => void;
  onMoveNode: (id: string, x: number, y: number) => void;
  onUpdateNodeParams: (id: string, patch: Partial<DspNodeParams>) => void;
  onDeleteNode: (id: string) => void;
  onAddWire: (wire: Omit<DspWire, 'id'>) => void;
  onDeleteWire: (wireId: string) => void;
  onZoomChange: (zoom: number) => void;
  onPanChange: (pan: { x: number; y: number }) => void;
  geoMapDocked?: boolean;
  onToggleGeoMapDock?: () => void;
}

const BADGE_TONES: Record<DspWire['badgeTone'], string> = {
  cyan: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
  emerald: 'bg-[#D1FAE5] text-[#047857] border-[#A7F3D0]',
  violet: 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]',
  indigo: 'bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]',
  rose: 'bg-[#FCE7F3] text-[#BE185D] border-[#FBCFE8]',
};

const NODE_HEIGHT_EST: Partial<Record<DspNode['kind'], number>> = {
  rtl_source: 158,
  dc_agc: 86,
  freq_xlating_fir: 244,
  wbfm_demod: 164,
  nfm_demod: 158,
  am_demod: 156,
  audio_filter: 146,
  rds_decoder: 166,
  audio_sink: 158,
  fft_waterfall: 162,
  iq_recorder: 132,
  squelch: 100,
  adsb_decoder: 136,
  ais_decoder: 136,
  noaa_apt_decoder: 164,
  geo_map_tracker: 222,
};

function getPortCoords(node: DspNode, direction: 'in' | 'out'): { x: number; y: number } {
  const h = NODE_HEIGHT_EST[node.kind] || 140;
  if (direction === 'in') {
    const ratio =
      node.kind === 'dc_agc'
        ? 0.65
        : node.kind === 'freq_xlating_fir'
        ? 0.44
        : node.kind === 'wbfm_demod' || node.kind === 'nfm_demod' || node.kind === 'am_demod'
        ? 0.36
        : node.kind === 'fft_waterfall' || node.kind === 'geo_map_tracker'
        ? 0.52
        : 0.48;
    return { x: node.x, y: node.y + h * ratio };
  }
  const ratio =
    node.kind === 'rtl_source'
      ? 0.89
      : node.kind === 'dc_agc'
      ? 0.65
      : node.kind === 'wbfm_demod' || node.kind === 'nfm_demod' || node.kind === 'am_demod'
      ? 0.36
      : node.kind === 'freq_xlating_fir'
      ? 0.91
      : 0.56;
  return { x: node.x + node.width, y: node.y + h * ratio };
}

export const NodeGraphCanvas: React.FC<NodeGraphCanvasProps> = ({
  nodes,
  wires,
  zoom,
  pan,
  selectedNodeId,
  searchQuery,
  centerFreqHz,
  sampleRateHz,
  bandwidthHz,
  centerOffsetHz,
  waterfallPalette = 'viridis',
  isPlaying,
  hardwareConnected,
  hardwareDiagnostics,
  dagAnalysis,
  recordedBytes,
  wavBytes,
  aptImageLines,
  onDownloadCu8,
  onClearCu8,
  onDownloadWav,
  onClearWav,
  onDownloadAptPng,
  telemetryRef,
  rdsState,
  trackerState,
  toneSnapshot,
  onSelectNode,
  onMoveNode,
  onUpdateNodeParams,
  onDeleteNode,
  onAddWire,
  onDeleteWire,
  onZoomChange,
  onPanChange,
  geoMapDocked = false,
  onToggleGeoMapDock,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  const onPanChangeRef = useRef(onPanChange);
  onPanChangeRef.current = onPanChange;
  const [portCoords, setPortCoords] = useState<Record<string, { x: number; y: number }>>({});
  const [draggingNode, setDraggingNode] = useState<{
    id: string;
    startMouseX: number;
    startMouseY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [panning, setPanning] = useState<{
    startMouseX: number;
    startMouseY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const [wiringFrom, setWiringFrom] = useState<{
    nodeId: string;
    portId: string;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const [wireErrorToast, setWireErrorToast] = useState<string | null>(null);
  const [dagPopoverOpen, setDagPopoverOpen] = useState(false);

  const measurePorts = useCallback(() => {
    const worldEl = worldRef.current;
    if (!worldEl) return;
    const worldRect = worldEl.getBoundingClientRect();
    const portEls = worldEl.querySelectorAll<HTMLElement>('[data-port-anchor]');
    const next: Record<string, { x: number; y: number }> = {};
    portEls.forEach((el) => {
      const key = el.dataset.portAnchor;
      if (!key) return;
      const r = el.getBoundingClientRect();
      const pt = {
        x: (r.left + r.width / 2 - worldRect.left) / zoom,
        y: (r.top + r.height / 2 - worldRect.top) / zoom,
      };
      next[key] = pt;
      const parts = key.split(':');
      if (parts.length >= 2) {
        next[`${parts[0]}:${parts[1]}`] = pt;
      }
    });
    setPortCoords((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (prevKeys.length === nextKeys.length) {
        let same = true;
        for (const k of nextKeys) {
          const a = prev[k];
          const b = next[k];
          if (!a || Math.abs(a.x - b.x) > 0.25 || Math.abs(a.y - b.y) > 0.25) {
            same = false;
            break;
          }
        }
        if (same) return prev;
      }
      return next;
    });
  }, [zoom]);

  useLayoutEffect(() => {
    measurePorts();
  }, [measurePorts, nodes, wires, recordedBytes, rdsState]);

  useEffect(() => {
    const worldEl = worldRef.current;
    window.addEventListener('resize', measurePorts);
    if (!worldEl || typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', measurePorts);
    }
    const ro = new ResizeObserver(() => {
      measurePorts();
    });
    const cards = worldEl.querySelectorAll<HTMLElement>('[data-node-card]');
    cards.forEach((card) => ro.observe(card));
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measurePorts);
    };
  }, [measurePorts, nodes.length]);

  useEffect(() => {
    if (!wireErrorToast) return;
    const t = window.setTimeout(() => setWireErrorToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [wireErrorToast]);

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    onSelectNode(null);
    setDagPopoverOpen(false);
    setPanning({
      startMouseX: e.clientX,
      startMouseY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    });
  };

  const handleNodeDragStart = useCallback(
    (e: React.MouseEvent, nodeId: string) => {
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return;
      setDraggingNode({
        id: nodeId,
        startMouseX: e.clientX,
        startMouseY: e.clientY,
        origX: node.x,
        origY: node.y,
      });
    },
    [nodes]
  );

  const handleStartWire = useCallback(
    (e: React.MouseEvent, nodeId: string, portId: string) => {
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return;
      const measured = portCoords[`${nodeId}:out:${portId}`];
      let pt = measured ?? getPortCoords(node, 'out');
      if (worldRef.current && e.currentTarget instanceof HTMLElement) {
        const wr = worldRef.current.getBoundingClientRect();
        const pr = e.currentTarget.getBoundingClientRect();
        pt = {
          x: (pr.left + pr.width / 2 - wr.left) / zoom,
          y: (pr.top + pr.height / 2 - wr.top) / zoom,
        };
      }
      const rect = containerRef.current?.getBoundingClientRect();
      const curX = rect ? (e.clientX - rect.left - pan.x) / zoom : pt.x;
      const curY = rect ? (e.clientY - rect.top - pan.y) / zoom : pt.y;
      setWiringFrom({
        nodeId,
        portId,
        startX: pt.x + 5.5,
        startY: pt.y,
        curX,
        curY,
      });
    },
    [nodes, portCoords, pan.x, pan.y, zoom]
  );

  const handleCompleteWire = useCallback(
    (targetNodeId: string, targetPortId: string) => {
      if (!wiringFrom) return;
      if (wiringFrom.nodeId === targetNodeId) {
        setWireErrorToast('Self-loop blocked: Cannot connect a node back to itself.');
        setWiringFrom(null);
        return;
      }

      const check = validateWireConnection(
        nodes,
        wires,
        wiringFrom.nodeId,
        wiringFrom.portId,
        targetNodeId,
        targetPortId,
        sampleRateHz,
        bandwidthHz
      );

      if (!check.valid) {
        setWireErrorToast(check.reason || 'Incompatible wire connection.');
        setWiringFrom(null);
        return;
      }

      onAddWire({
        sourceNodeId: wiringFrom.nodeId,
        sourcePortId: wiringFrom.portId,
        targetNodeId,
        targetPortId,
        badgeText: check.badgeText || `${Math.round(bandwidthHz / 1000)} kHz`,
        badgeTone: check.badgeTone || 'indigo',
      });
      setWireErrorToast(null);
      setWiringFrom(null);
    },
    [wiringFrom, nodes, wires, onAddWire, sampleRateHz, bandwidthHz]
  );

  const inputCompatibilityMap = useMemo(() => {
    if (!wiringFrom) return null;
    const map = new Map<string, { active: boolean; valid: boolean; reason?: string }>();
    for (const node of nodes) {
      if (node.inputs.length === 0) continue;
      const firstInput = node.inputs[0];
      const check = validateWireConnection(
        nodes,
        wires,
        wiringFrom.nodeId,
        wiringFrom.portId,
        node.id,
        firstInput.id,
        sampleRateHz,
        bandwidthHz
      );
      map.set(node.id, {
        active: true,
        valid: check.valid,
        reason: check.reason,
      });
    }
    return map;
  }, [wiringFrom, nodes, wires, sampleRateHz, bandwidthHz]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (draggingNode) {
      const dx = (e.clientX - draggingNode.startMouseX) / zoom;
      const dy = (e.clientY - draggingNode.startMouseY) / zoom;
      onMoveNode(
        draggingNode.id,
        Math.round(draggingNode.origX + dx),
        Math.round(draggingNode.origY + dy)
      );
      return;
    }
    if (panning) {
      onPanChange({
        x: panning.origPanX + (e.clientX - panning.startMouseX),
        y: panning.origPanY + (e.clientY - panning.startMouseY),
      });
      return;
    }
    if (wiringFrom && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setWiringFrom({
        ...wiringFrom,
        curX: (e.clientX - rect.left - pan.x) / zoom,
        curY: (e.clientY - rect.top - pan.y) / zoom,
      });
    }
  };

  const handleMouseUp = () => {
    setDraggingNode(null);
    setPanning(null);
    setWiringFrom(null);
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleNativeWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.dsp-scroll')) return;
      if (Math.abs(e.deltaY) < 0.01) return;

      e.preventDefault();
      const curZoom = zoomRef.current;
      const curPan = panRef.current;
      const clampedDelta = Math.max(-140, Math.min(140, e.deltaY));
      const scaleFactor = Math.exp(-clampedDelta * 0.0014);
      const nextZoom = Math.max(
        0.35,
        Math.min(1.8, Number((curZoom * scaleFactor).toFixed(3)))
      );
      if (Math.abs(nextZoom - curZoom) < 0.001) return;

      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const worldX = (cursorX - curPan.x) / curZoom;
      const worldY = (cursorY - curPan.y) / curZoom;
      const nextPan = {
        x: Math.round(cursorX - worldX * nextZoom),
        y: Math.round(cursorY - worldY * nextZoom),
      };

      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      onZoomChangeRef.current(nextZoom);
      onPanChangeRef.current(nextPan);
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleNativeWheel);
    };
  }, []);

  const zoomAroundViewportCenter = useCallback(
    (nextZoomRaw: number) => {
      const nextZoom = Math.max(0.35, Math.min(1.8, Number(nextZoomRaw.toFixed(2))));
      const el = containerRef.current;
      if (!el) {
        onZoomChange(nextZoom);
        return;
      }
      const cx = el.clientWidth * 0.5;
      const cy = el.clientHeight * 0.5;
      const wx = (cx - pan.x) / zoom;
      const wy = (cy - pan.y) / zoom;
      onZoomChange(nextZoom);
      onPanChange({
        x: Math.round(cx - wx * nextZoom),
        y: Math.round(cy - wy * nextZoom),
      });
    },
    [zoom, pan.x, pan.y, onZoomChange, onPanChange]
  );

  const graphBounds = useMemo(() => {
    if (nodes.length === 0) {
      return { minX: 0, minY: 0, maxX: 1400, maxY: 480, width: 1400, height: 480 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      const h = NODE_HEIGHT_EST[n.kind] ?? 138;
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + h > maxY) maxY = n.y + h;
    }
    const padX = 72;
    const padY = 56;
    minX -= padX;
    minY -= padY;
    maxX += padX;
    maxY += padY;
    return {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(420, maxX - minX),
      height: Math.max(240, maxY - minY),
    };
  }, [nodes]);

  const handleFitToView = useCallback(() => {
    const el = containerRef.current;
    if (!el || nodes.length === 0) {
      onZoomChange(1);
      onPanChange({ x: 0, y: 0 });
      return;
    }
    const rect = el.getBoundingClientRect();
    const cw = Math.max(320, rect.width);
    const ch = Math.max(200, rect.height);
    const contentW = Math.max(260, graphBounds.width - 96);
    const contentH = Math.max(160, graphBounds.height - 72);
    const nextZoom = Math.max(
      0.42,
      Math.min(1.15, Number(Math.min((cw - 48) / contentW, (ch - 48) / contentH).toFixed(2)))
    );
    const cx = (graphBounds.minX + graphBounds.maxX) * 0.5;
    const cy = (graphBounds.minY + graphBounds.maxY) * 0.5;
    onZoomChange(nextZoom);
    onPanChange({
      x: Math.round(cw * 0.5 - cx * nextZoom),
      y: Math.round(ch * 0.5 - cy * nextZoom),
    });
  }, [nodes.length, graphBounds, onZoomChange, onPanChange]);

  const q = searchQuery.trim().toLowerCase();

  return (
    <div
      ref={containerRef}
      onMouseDown={handleCanvasMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      className="relative flex-1 w-full h-full overflow-hidden select-none canvas-dot-grid"
      style={{
        backgroundPosition: `${pan.x}px ${pan.y}px`,
        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
      }}
    >
      <div
        ref={worldRef}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0 pointer-events-none"
      >
        <svg className="overflow-visible w-[3000px] h-[2000px] pointer-events-auto">
          <defs>
            <marker
              id="wire-arrow"
              markerUnits="userSpaceOnUse"
              markerWidth="9"
              markerHeight="9"
              refX="8.5"
              refY="4.5"
              orient="auto"
            >
              <path d="M0.5,1.2 L8.5,4.5 L0.5,7.8 Z" fill="#818CF8" />
            </marker>
            <marker
              id="wire-arrow-err"
              markerUnits="userSpaceOnUse"
              markerWidth="9"
              markerHeight="9"
              refX="8.5"
              refY="4.5"
              orient="auto"
            >
              <path d="M0.5,1.2 L8.5,4.5 L0.5,7.8 Z" fill="#EF4444" />
            </marker>
          </defs>

          {wires.map((wire) => {
            const src = nodes.find((n) => n.id === wire.sourceNodeId);
            const dst = nodes.find((n) => n.id === wire.targetNodeId);
            if (!src || !dst) return null;

            const isInvalid = dagAnalysis.invalidWireIds.has(wire.id);
            const wireIssue = dagAnalysis.issues.find((i) => i.wireId === wire.id);

            const srcCenter =
              portCoords[`${src.id}:out:${wire.sourcePortId}`] ??
              portCoords[`${src.id}:out`] ??
              getPortCoords(src, 'out');
            const dstCenter =
              portCoords[`${dst.id}:in:${wire.targetPortId}`] ??
              portCoords[`${dst.id}:in`] ??
              getPortCoords(dst, 'in');

            const startX = srcCenter.x + 5.5;
            const startY = srcCenter.y;
            const endX = dstCenter.x - 5.5;
            const endY = dstCenter.y;
            const dx = Math.max(44, Math.abs(endX - startX) * 0.5);
            const pathD = `M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`;

            const cx1 = startX + dx;
            const cy1 = startY;
            const cx2 = endX - dx;
            const cy2 = endY;
            const midX = 0.125 * startX + 0.375 * cx1 + 0.375 * cx2 + 0.125 * endX;
            const midY = 0.125 * startY + 0.375 * cy1 + 0.375 * cy2 + 0.125 * endY;

            return (
              <g key={wire.id} className="group/wire">
                <path
                  d={pathD}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  className="cursor-pointer"
                  onDoubleClick={() => onDeleteWire(wire.id)}
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke={isInvalid ? '#EF4444' : '#818CF8'}
                  strokeWidth={isInvalid ? 2.2 : 2}
                  strokeOpacity={0.88}
                  strokeDasharray={isInvalid ? '5 4' : undefined}
                  markerEnd={isInvalid ? 'url(#wire-arrow-err)' : 'url(#wire-arrow)'}
                  className="transition-colors group-hover/wire:stroke-indigo-600"
                />
                <foreignObject
                  x={midX - 54}
                  y={midY - 12}
                  width={108}
                  height={24}
                  className="overflow-visible pointer-events-auto"
                >
                  <div className="flex items-center justify-center w-full h-full">
                    <span
                      onDoubleClick={() => onDeleteWire(wire.id)}
                      title={
                        wireIssue
                          ? `${wireIssue.message} (Double-click wire to remove)`
                          : 'Double-click wire to disconnect'
                      }
                      className={`inline-flex items-center px-2 py-[2px] rounded-full text-[10px] font-semibold border shadow-xs whitespace-nowrap cursor-pointer ${
                        isInvalid
                          ? 'bg-rose-50 text-rose-700 border-rose-300'
                          : BADGE_TONES[wire.badgeTone]
                      }`}
                    >
                      {isInvalid ? 'Invalid Link' : wire.badgeText}
                    </span>
                  </div>
                </foreignObject>
              </g>
            );
          })}

          {wiringFrom && (
            <path
              d={`M ${wiringFrom.startX} ${wiringFrom.startY} C ${wiringFrom.startX + 60} ${wiringFrom.startY}, ${
                wiringFrom.curX - 60
              } ${wiringFrom.curY}, ${wiringFrom.curX} ${wiringFrom.curY}`}
              fill="none"
              stroke="#4F46E5"
              strokeWidth={2}
              strokeDasharray="5 4"
            />
          )}
        </svg>

        <div className="pointer-events-auto">
          {nodes.map((node) => {
            let fftSourceMode: 'audio' | 'channel_iq' | 'rf_iq' | undefined;
            if (node.kind === 'fft_waterfall') {
              const incoming = wires.find(
                (w) => w.targetNodeId === node.id && !dagAnalysis.invalidWireIds.has(w.id)
              );
              const driver = incoming ? nodes.find((n) => n.id === incoming.sourceNodeId) : null;
              const driverOut = driver?.outputs.find(
                (o) => !incoming || o.id === incoming.sourcePortId
              );
              if (driverOut?.signalType === 'audio') {
                fftSourceMode = 'audio';
              } else if (
                driver?.kind === 'freq_xlating_fir' ||
                driver?.kind === 'squelch' ||
                driver?.kind === 'ddc_mixer' ||
                driver?.kind === 'cic_filter' ||
                driver?.kind === 'pfb_channelizer'
              ) {
                fftSourceMode = 'channel_iq';
              } else {
                fftSourceMode = 'rf_iq';
              }
            }
            return (
              <DspNodeCard
                key={node.id}
                node={node}
                selected={selectedNodeId === node.id}
                highlighted={Boolean(q && node.title.toLowerCase().includes(q))}
                centerFreqHz={centerFreqHz}
                sampleRateHz={sampleRateHz}
                bandwidthHz={bandwidthHz}
                centerOffsetHz={centerOffsetHz}
                fftSourceMode={fftSourceMode}
                waterfallPalette={waterfallPalette}
                isPlaying={isPlaying}
                hardwareConnected={hardwareConnected}
                hardwareDiagnostics={hardwareDiagnostics}
                dagIssues={dagAnalysis.nodeIssues[node.id]}
                inputWireCompatibility={inputCompatibilityMap?.get(node.id)}
                recordedBytes={recordedBytes}
                wavBytes={wavBytes}
                aptImageLines={aptImageLines}
                onDownloadCu8={onDownloadCu8}
                onClearCu8={onClearCu8}
                onDownloadWav={onDownloadWav}
                onClearWav={onClearWav}
                onDownloadAptPng={onDownloadAptPng}
                telemetryRef={telemetryRef}
                rdsState={rdsState}
                trackerState={trackerState}
                toneSnapshot={toneSnapshot}
                onSelect={onSelectNode}
                onDragStart={handleNodeDragStart}
                onUpdateParams={onUpdateNodeParams}
                onStartWire={handleStartWire}
                onCompleteWire={handleCompleteWire}
                onDeleteNode={onDeleteNode}
                geoMapDocked={geoMapDocked}
                onToggleGeoMapDock={onToggleGeoMapDock}
              />
            );
          })}
        </div>
      </div>

      {/* Top-Right Compact DAG Flow Validation Pill & Expandable Diagnostics */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute right-3.5 top-3 z-30 flex flex-col items-end gap-1.5"
      >
        <button
          type="button"
          onClick={() => setDagPopoverOpen((v) => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] border text-[11px] font-semibold shadow-sm backdrop-blur-sm transition-colors cursor-pointer ${
            dagAnalysis.status === 'error'
              ? 'bg-rose-50/95 border-rose-300 text-rose-800 hover:bg-rose-100'
              : dagAnalysis.status === 'warning'
              ? 'bg-amber-50/95 border-amber-300 text-amber-800 hover:bg-amber-100'
              : 'bg-white/95 border-[#E2E8F0] text-slate-700 hover:bg-slate-50'
          }`}
        >
          {dagAnalysis.status === 'error' ? (
            <AlertCircle size={13} className="text-rose-600" />
          ) : dagAnalysis.status === 'warning' ? (
            <AlertTriangle size={13} className="text-amber-600" />
          ) : (
            <CheckCircle2 size={13} className="text-emerald-600" />
          )}
          <span>
            {dagAnalysis.status === 'error'
              ? `DAG Blocked (${dagAnalysis.issues.filter((i) => i.severity === 'error').length})`
              : dagAnalysis.status === 'warning'
              ? `DAG Warning (${dagAnalysis.issues.length})`
              : `DAG Valid (${dagAnalysis.reachableFromSource.size} active)`}
          </span>
          <ChevronDown
            size={12}
            className={`transition-transform ${dagPopoverOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {dagPopoverOpen && (
          <div className="w-[310px] max-h-[260px] overflow-y-auto dsp-scroll rounded-[12px] bg-white/98 border border-[#E2E8F0] shadow-[0_12px_30px_rgba(15,23,42,0.14)] p-3 text-[11px] space-y-2">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <GitBranch size={13} className="text-indigo-600" />
                Directed Acyclic Graph Status
              </span>
              <span className="text-[10px] font-mono-tabular text-slate-500">
                {dagAnalysis.topologicalOrder.length}/{nodes.length} topo
              </span>
            </div>

            {dagAnalysis.issues.length === 0 ? (
              <div className="p-2 rounded-[8px] bg-emerald-50 border border-emerald-200 text-emerald-800">
                Acyclic signal flow verified. All port types (IQ / Audio) and upstream DSP stages
                match runtime rules.
              </div>
            ) : (
              <div className="space-y-1.5">
                {dagAnalysis.issues.map((issue) => (
                  <div
                    key={issue.id}
                    onClick={() => issue.nodeId && onSelectNode(issue.nodeId)}
                    className={`p-2 rounded-[8px] border cursor-pointer transition-colors ${
                      issue.severity === 'error'
                        ? 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100/70'
                        : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100/70'
                    }`}
                  >
                    <div className="font-semibold text-[10.5px] flex items-center gap-1">
                      {issue.severity === 'error' ? (
                        <AlertCircle size={11} />
                      ) : (
                        <AlertTriangle size={11} />
                      )}
                      <span>{issue.code}</span>
                    </div>
                    <div className="text-[10.5px] mt-0.5 leading-snug">{issue.message}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-100">
              Rules: IQ↔IQ, IQ→Demod→Audio, single-driver inputs, cycle-free topology. Double-click
              any wire to disconnect.
            </div>
          </div>
        )}
      </div>

      {/* Top-Center Non-Blocking Wire Validation Toast */}
      {wireErrorToast && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute left-1/2 -translate-x-1/2 top-3 z-40 max-w-[460px] flex items-center gap-2 px-3 py-2 rounded-[10px] bg-rose-600 text-white shadow-[0_10px_24px_rgba(225,29,72,0.32)] text-[11.5px] font-medium"
        >
          <AlertCircle size={15} className="shrink-0" />
          <span className="leading-snug">{wireErrorToast}</span>
          <button
            type="button"
            onClick={() => setWireErrorToast(null)}
            className="p-0.5 rounded hover:bg-rose-500 ml-1 shrink-0 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Bottom-Left Compact Floating Canvas Navigation */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute left-3 bottom-3 z-30 flex flex-col gap-1.5 rounded-[10px] bg-white/95 border border-[#E2E8F0] p-1.5 shadow-[0_6px_20px_rgba(15,23,42,0.08)] backdrop-blur-md"
      >
        <div
          onClick={(e) => {
            const el = e.currentTarget;
            const rect = el.getBoundingClientRect();
            const cEl = containerRef.current;
            if (!cEl) {
              onPanChange({ x: 0, y: 0 });
              return;
            }
            const rx = (e.clientX - rect.left) / Math.max(1, rect.width);
            const ry = (e.clientY - rect.top) / Math.max(1, rect.height);
            const targetWorldX = graphBounds.minX + rx * graphBounds.width;
            const targetWorldY = graphBounds.minY + ry * graphBounds.height;
            onPanChange({
              x: Math.round(cEl.clientWidth * 0.5 - targetWorldX * zoom),
              y: Math.round(cEl.clientHeight * 0.5 - targetWorldY * zoom),
            });
          }}
          title="Click anywhere on minimap to center viewport"
          className="relative w-[136px] h-[56px] rounded-[6px] bg-[#F8FAFC] border border-slate-200/80 overflow-hidden cursor-crosshair"
        >
          <svg
            viewBox={`${graphBounds.minX} ${graphBounds.minY} ${graphBounds.width} ${graphBounds.height}`}
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full"
          >
            {wires.map((w) => {
              const s = nodes.find((n) => n.id === w.sourceNodeId);
              const d = nodes.find((n) => n.id === w.targetNodeId);
              if (!s || !d) return null;
              return (
                <line
                  key={w.id}
                  x1={s.x + s.width}
                  y1={s.y + 56}
                  x2={d.x}
                  y2={d.y + 56}
                  stroke={dagAnalysis.invalidWireIds.has(w.id) ? '#EF4444' : '#94A3B8'}
                  strokeWidth={Math.max(8, graphBounds.width * 0.006)}
                />
              );
            })}
            {nodes.map((n) => {
              const fill =
                n.category === 'source'
                  ? '#DBEAFE'
                  : n.category === 'filter'
                  ? '#D1FAE5'
                  : n.category === 'dsp'
                  ? '#EDE9FE'
                  : n.category === 'decoder'
                  ? '#FCE7F3'
                  : '#E0E7FF';
              const stroke =
                n.category === 'source'
                  ? '#60A5FA'
                  : n.category === 'filter'
                  ? '#34D399'
                  : n.category === 'dsp'
                  ? '#A78BFA'
                  : n.category === 'decoder'
                  ? '#F472B6'
                  : '#818CF8';
              return (
                <rect
                  key={n.id}
                  x={n.x}
                  y={n.y}
                  width={n.width}
                  height={NODE_HEIGHT_EST[n.kind] ?? 116}
                  rx={14}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={Math.max(10, graphBounds.width * 0.008)}
                />
              );
            })}
            {containerRef.current && (
              <rect
                x={-pan.x / zoom}
                y={-pan.y / zoom}
                width={containerRef.current.clientWidth / zoom}
                height={containerRef.current.clientHeight / zoom}
                rx={16}
                fill="rgba(79, 70, 229, 0.06)"
                stroke="#6366F1"
                strokeWidth={Math.max(10, graphBounds.width * 0.007)}
                strokeOpacity={0.65}
              />
            )}
          </svg>
        </div>

        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center bg-slate-100/85 rounded-[6px] p-[2px] border border-slate-200/70">
            <button
              type="button"
              onClick={() => zoomAroundViewportCenter(zoom - 0.1)}
              title="Zoom Out"
              className="w-[20px] h-[18px] rounded-[4px] hover:bg-white flex items-center justify-center text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <Minus size={11} />
            </button>
            <button
              type="button"
              onClick={() => {
                onZoomChange(1);
                onPanChange({ x: 0, y: 0 });
              }}
              title="Reset zoom to 100%"
              className="px-1.5 h-[18px] text-[10px] font-semibold text-slate-600 hover:text-indigo-700 font-mono-tabular cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => zoomAroundViewportCenter(zoom + 0.1)}
              title="Zoom In"
              className="w-[20px] h-[18px] rounded-[4px] hover:bg-white flex items-center justify-center text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <Plus size={11} />
            </button>
          </div>

          <button
            type="button"
            onClick={handleFitToView}
            title="Fit all DSP blocks to canvas"
            className="h-[22px] px-2 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-slate-600 text-[10px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Scan size={10.5} />
            <span>Fit</span>
          </button>
        </div>
      </div>
    </div>
  );
};

