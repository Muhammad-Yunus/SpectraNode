import React, { useCallback, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import {
  DspNode,
  DspNodeParams,
  DspWire,
  HardwareDiagnostics,
  RdsDecodedFrame,
} from '../../types/dsp';
import { DspNodeCard } from './DspNodeCard';

interface NodeGraphCanvasProps {
  nodes: DspNode[];
  wires: DspWire[];
  zoom: number;
  pan: { x: number; y: number };
  showGrid: boolean;
  selectedNodeId: string | null;
  searchQuery: string;
  centerFreqHz: number;
  bandwidthHz: number;
  centerOffsetHz: number;
  isPlaying: boolean;
  hardwareConnected: boolean;
  hardwareDiagnostics: HardwareDiagnostics;
  telemetryRef: React.MutableRefObject<{
    iqConstellation: Float32Array;
    rdsConstellation: Float32Array;
    audioWaveform: Float32Array;
    filterResponseDb: Float32Array;
    fftDbm: Float32Array;
    rds: RdsDecodedFrame;
  }>;
  rdsState: RdsDecodedFrame;
  onSelectNode: (id: string | null) => void;
  onMoveNode: (id: string, x: number, y: number) => void;
  onUpdateNodeParams: (id: string, patch: Partial<DspNodeParams>) => void;
  onDeleteNode: (id: string) => void;
  onAddWire: (wire: Omit<DspWire, 'id'>) => void;
  onDeleteWire: (wireId: string) => void;
  onZoomChange: (zoom: number) => void;
  onPanChange: (pan: { x: number; y: number }) => void;
}

const BADGE_TONES: Record<DspWire['badgeTone'], string> = {
  cyan: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
  emerald: 'bg-[#D1FAE5] text-[#047857] border-[#A7F3D0]',
  violet: 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]',
  indigo: 'bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]',
  rose: 'bg-[#FCE7F3] text-[#BE185D] border-[#FBCFE8]',
};

const NODE_HEIGHT_EST: Record<DspNode['kind'], number> = {
  rtl_source: 146,
  dc_agc: 86,
  freq_xlating_fir: 184,
  wbfm_demod: 162,
  rds_decoder: 166,
  audio_sink: 158,
  fft_waterfall: 162,
  squelch: 100,
};

function getPortCoords(node: DspNode, direction: 'in' | 'out'): { x: number; y: number } {
  const h = NODE_HEIGHT_EST[node.kind] || 140;
  if (direction === 'in') {
    const ratio = node.kind === 'dc_agc' || node.kind === 'freq_xlating_fir' ? 0.56 : 0.46;
    return { x: node.x, y: node.y + h * ratio };
  }
  const ratio =
    node.kind === 'rtl_source'
      ? 0.83
      : node.kind === 'wbfm_demod'
      ? 0.37
      : node.kind === 'freq_xlating_fir'
      ? 0.84
      : 0.56;
  return { x: node.x + node.width, y: node.y + h * ratio };
}

export const NodeGraphCanvas: React.FC<NodeGraphCanvasProps> = ({
  nodes,
  wires,
  zoom,
  pan,
  showGrid,
  selectedNodeId,
  searchQuery,
  centerFreqHz,
  bandwidthHz,
  centerOffsetHz,
  isPlaying,
  hardwareConnected,
  hardwareDiagnostics,
  telemetryRef,
  rdsState,
  onSelectNode,
  onMoveNode,
  onUpdateNodeParams,
  onDeleteNode,
  onAddWire,
  onDeleteWire,
  onZoomChange,
  onPanChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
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

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    onSelectNode(null);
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
      const pt = getPortCoords(node, 'out');
      const rect = containerRef.current?.getBoundingClientRect();
      const curX = rect ? (e.clientX - rect.left - pan.x) / zoom : pt.x;
      const curY = rect ? (e.clientY - rect.top - pan.y) / zoom : pt.y;
      setWiringFrom({
        nodeId,
        portId,
        startX: pt.x,
        startY: pt.y,
        curX,
        curY,
      });
    },
    [nodes, pan.x, pan.y, zoom]
  );

  const handleCompleteWire = useCallback(
    (targetNodeId: string, targetPortId: string) => {
      if (!wiringFrom || wiringFrom.nodeId === targetNodeId) {
        setWiringFrom(null);
        return;
      }
      const alreadyExists = wires.some(
        (w) =>
          w.sourceNodeId === wiringFrom.nodeId &&
          w.targetNodeId === targetNodeId &&
          w.targetPortId === targetPortId
      );
      if (!alreadyExists) {
        onAddWire({
          sourceNodeId: wiringFrom.nodeId,
          sourcePortId: wiringFrom.portId,
          targetNodeId,
          targetPortId,
          badgeText: `${Math.round(bandwidthHz / 1000)} kHz`,
          badgeTone: 'indigo',
        });
      }
      setWiringFrom(null);
    },
    [wiringFrom, wires, onAddWire, bandwidthHz]
  );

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

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      onZoomChange(Math.max(0.45, Math.min(1.6, Number((zoom + delta).toFixed(2)))));
    }
  };

  const q = searchQuery.trim().toLowerCase();

  return (
    <div
      ref={containerRef}
      onMouseDown={handleCanvasMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      className={`relative flex-1 w-full h-full overflow-hidden select-none ${
        showGrid ? 'canvas-dot-grid' : 'bg-[#F1F5F9]'
      }`}
      style={{
        backgroundPosition: `${pan.x}px ${pan.y}px`,
        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
      }}
    >
      <div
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
              markerWidth="7"
              markerHeight="7"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <path d="M0,0.8 L6,3.5 L0,6.2 Z" fill="#818CF8" />
            </marker>
          </defs>

          {wires.map((wire) => {
            const src = nodes.find((n) => n.id === wire.sourceNodeId);
            const dst = nodes.find((n) => n.id === wire.targetNodeId);
            if (!src || !dst) return null;

            const p1 = getPortCoords(src, 'out');
            const p2 = getPortCoords(dst, 'in');
            const dx = Math.max(48, Math.abs(p2.x - p1.x) * 0.52);
            const pathD = `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x - 4} ${p2.y}`;

            const cx1 = p1.x + dx;
            const cy1 = p1.y;
            const cx2 = p2.x - dx;
            const cy2 = p2.y;
            const midX = 0.125 * p1.x + 0.375 * cx1 + 0.375 * cx2 + 0.125 * p2.x;
            const midY = 0.125 * p1.y + 0.375 * cy1 + 0.375 * cy2 + 0.125 * p2.y;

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
                  stroke="#818CF8"
                  strokeWidth={2}
                  strokeOpacity={0.85}
                  markerEnd="url(#wire-arrow)"
                  className="transition-colors group-hover/wire:stroke-indigo-600"
                />
                <foreignObject
                  x={midX - 48}
                  y={midY - 12}
                  width={96}
                  height={24}
                  className="overflow-visible pointer-events-auto"
                >
                  <div className="flex items-center justify-center w-full h-full">
                    <span
                      onDoubleClick={() => onDeleteWire(wire.id)}
                      title="Double-click wire to disconnect"
                      className={`inline-flex items-center px-2 py-[2px] rounded-full text-[10px] font-semibold border shadow-xs whitespace-nowrap cursor-pointer ${
                        BADGE_TONES[wire.badgeTone]
                      }`}
                    >
                      {wire.badgeText}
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
          {nodes.map((node) => (
            <DspNodeCard
              key={node.id}
              node={node}
              selected={selectedNodeId === node.id}
              highlighted={Boolean(q && node.title.toLowerCase().includes(q))}
              centerFreqHz={centerFreqHz}
              bandwidthHz={bandwidthHz}
              centerOffsetHz={centerOffsetHz}
              isPlaying={isPlaying}
              hardwareConnected={hardwareConnected}
              hardwareDiagnostics={hardwareDiagnostics}
              telemetryRef={telemetryRef}
              rdsState={rdsState}
              onSelect={onSelectNode}
              onDragStart={handleNodeDragStart}
              onUpdateParams={onUpdateNodeParams}
              onStartWire={handleStartWire}
              onCompleteWire={handleCompleteWire}
              onDeleteNode={onDeleteNode}
            />
          ))}
        </div>
      </div>

      {/* Bottom-Left Floating Canvas Minimap & Zoom Control */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute left-3.5 bottom-3.5 z-30 flex items-stretch gap-2 rounded-[12px] bg-white/95 border border-[#E2E8F0] p-2 shadow-[0_6px_20px_rgba(15,23,42,0.07)] backdrop-blur-sm"
      >
        <div className="flex flex-col items-center justify-between gap-1 pr-1 border-r border-slate-100">
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(1.5, Number((zoom + 0.1).toFixed(2))))}
            title="Zoom In"
            className="w-6 h-6 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-slate-100 flex items-center justify-center text-slate-600 transition-colors"
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.1).toFixed(2))))}
            title="Zoom Out"
            className="w-6 h-6 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-slate-100 flex items-center justify-center text-slate-600 transition-colors"
          >
            <Minus size={12} />
          </button>
          <span className="text-[10px] font-semibold text-slate-500 font-mono-tabular pt-0.5">
            {Math.round(zoom * 100)}%
          </span>
        </div>

        <div
          onClick={() => onPanChange({ x: 0, y: 0 })}
          title="Click to reset viewport pan"
          className="relative w-[124px] h-[76px] rounded-[7px] bg-[#F8FAFC] border border-[#E2E8F0] overflow-hidden cursor-pointer"
        >
          <svg viewBox="0 0 1400 480" className="w-full h-full">
            {wires.map((w) => {
              const s = nodes.find((n) => n.id === w.sourceNodeId);
              const d = nodes.find((n) => n.id === w.targetNodeId);
              if (!s || !d) return null;
              return (
                <line
                  key={w.id}
                  x1={s.x + s.width}
                  y1={s.y + 60}
                  x2={d.x}
                  y2={d.y + 60}
                  stroke="#94A3B8"
                  strokeWidth="8"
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
                  height={110}
                  rx={16}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth="12"
                />
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};
