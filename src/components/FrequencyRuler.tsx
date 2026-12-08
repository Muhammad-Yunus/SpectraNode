import React, { useRef, useState } from 'react';
import { LayoutGrid, SlidersHorizontal, ZoomIn, ZoomOut } from 'lucide-react';

interface FrequencyRulerProps {
  centerFreqHz: number;
  centerOffsetHz: number;
  bandwidthHz: number;
  showGrid: boolean;
  onChangeOffset: (offsetHz: number) => void;
  onChangeBandwidth: (bwHz: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onAutoLayout: () => void;
  onToggleGrid: () => void;
}

export const FrequencyRuler: React.FC<FrequencyRulerProps> = ({
  centerFreqHz,
  centerOffsetHz,
  bandwidthHz,
  showGrid,
  onChangeOffset,
  onChangeBandwidth,
  onZoomIn,
  onZoomOut,
  onAutoLayout,
  onToggleGrid,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragMode, setDragMode] = useState<'center' | 'left' | 'right' | null>(null);

  // Visible span across the ruler: +/- 320 kHz (0.64 MHz total, centered so 104.1..104.5 sit nicely)
  const totalSpanHz = 660000;
  const minFreqHz = centerFreqHz - totalSpanHz / 2;
  const maxFreqHz = centerFreqHz + totalSpanHz / 2;

  const freqToPct = (hz: number) => ((hz - minFreqHz) / totalSpanHz) * 100;

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragMode || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
    const pointerHz = minFreqHz + ratio * totalSpanHz;

    if (dragMode === 'center') {
      const nextOffset = Math.round((pointerHz - centerFreqHz) / 5000) * 5000;
      onChangeOffset(Math.max(-240000, Math.min(240000, nextOffset)));
    } else if (dragMode === 'left' || dragMode === 'right') {
      const centerPos = centerFreqHz + centerOffsetHz;
      const halfBw = Math.abs(pointerHz - centerPos);
      const nextBw = Math.round((halfBw * 2) / 5000) * 5000;
      onChangeBandwidth(Math.max(12500, Math.min(260000, nextBw)));
    }
  };

  const handleMouseUp = () => {
    setDragMode(null);
  };

  // Generate ticks every 10 kHz (0.01 MHz), major every 100 kHz (0.1 MHz)
  const startStep = Math.ceil(minFreqHz / 10000) * 10000;
  const ticks: Array<{ hz: number; isMajor: boolean; isMid: boolean; pct: number }> = [];
  for (let f = startStep; f <= maxFreqHz; f += 10000) {
    const khz = Math.round(f / 1000);
    const isMajor = khz % 100 === 0;
    const isMid = !isMajor && khz % 50 === 0;
    ticks.push({ hz: f, isMajor, isMid, pct: freqToPct(f) });
  }

  const passCenterHz = centerFreqHz + centerOffsetHz;
  const leftPct = Math.max(2, freqToPct(passCenterHz - bandwidthHz / 2));
  const rightPct = Math.min(98, freqToPct(passCenterHz + bandwidthHz / 2));
  const centerPct = freqToPct(passCenterHz);

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      className="h-[40px] w-full bg-[#FFFFFF] border-b border-[#E2E8F0] px-3 flex items-center justify-between gap-3 select-none shrink-0 z-30"
    >
      {/* Left Anchor Icon */}
      <button
        type="button"
        onClick={() => onChangeOffset(0)}
        title="Center Passband Offset (0.0 kHz)"
        className="w-[26px] h-[26px] rounded-[7px] border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-slate-100 flex items-center justify-center text-slate-500 shrink-0"
      >
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
          <circle cx="5" cy="5" r="1.5" fill="currentColor" />
          <circle cx="11" cy="5" r="1.5" fill="currentColor" />
          <circle cx="5" cy="11" r="1.5" fill="currentColor" />
          <circle cx="11" cy="11" r="1.5" fill="currentColor" />
        </svg>
      </button>

      {/* Interactive Frequency Ruler Track */}
      <div ref={trackRef} className="relative flex-1 h-full flex flex-col justify-center overflow-hidden">
        {/* Horizontal axis baseline */}
        <div className="relative w-full h-[18px]">
          <div className="absolute left-0 right-0 top-[7px] h-[1px] bg-[#E2E8F0]" />

          {/* Tick marks */}
          {ticks.map((t) => (
            <div
              key={t.hz}
              style={{ left: `${t.pct}%` }}
              className="absolute top-[2px] -translate-x-1/2 flex flex-col items-center pointer-events-none"
            >
              <div
                className={
                  t.isMajor
                    ? 'w-[1.5px] h-[11px] bg-[#64748B]'
                    : t.isMid
                    ? 'w-[1px] h-[8px] bg-[#94A3B8]'
                    : 'w-[1px] h-[5px] bg-[#CBD5E1]'
                }
              />
            </div>
          ))}

          {/* Draggable Blue Passband Range Bracket */}
          <div
            style={{
              left: `${leftPct}%`,
              width: `${Math.max(1.5, rightPct - leftPct)}%`,
            }}
            className="absolute top-[5px] h-[4px] bg-[#6366F1]/75 rounded-full pointer-events-none"
          />

          {/* Left Bandwidth Edge Handle */}
          <div
            onMouseDown={(e) => {
              e.stopPropagation();
              setDragMode('left');
            }}
            style={{ left: `${leftPct}%` }}
            title="Drag to adjust filter bandwidth"
            className="absolute top-[1px] -translate-x-1/2 w-[5px] h-[12px] rounded-full bg-white border-[1.5px] border-[#6366F1] cursor-ew-resize hover:scale-110 transition-transform z-10"
          />

          {/* Right Bandwidth Edge Handle */}
          <div
            onMouseDown={(e) => {
              e.stopPropagation();
              setDragMode('right');
            }}
            style={{ left: `${rightPct}%` }}
            title="Drag to adjust filter bandwidth"
            className="absolute top-[1px] -translate-x-1/2 w-[5px] h-[12px] rounded-full bg-white border-[1.5px] border-[#6366F1] cursor-ew-resize hover:scale-110 transition-transform z-10"
          />

          {/* Center Frequency Offset Pill Handle */}
          <div
            onMouseDown={(e) => {
              e.stopPropagation();
              setDragMode('center');
            }}
            style={{ left: `${centerPct}%` }}
            title="Drag to shift NCO center offset"
            className="absolute -top-[1px] -translate-x-1/2 w-[7px] h-[16px] rounded-full bg-[#818CF8] border-[1.5px] border-[#4F46E5] shadow-xs cursor-ew-resize hover:scale-110 transition-transform z-20"
          />
        </div>

        {/* Major Frequency Labels */}
        <div className="relative w-full h-[14px]">
          {ticks
            .filter((t) => t.isMajor && t.pct > 5 && t.pct < 95)
            .map((t) => (
              <span
                key={`lbl-${t.hz}`}
                style={{ left: `${t.pct}%` }}
                className="absolute -translate-x-1/2 text-[10px] font-medium text-[#64748B] font-mono-tabular leading-none"
              >
                {(t.hz / 1e6).toFixed(1)}
              </span>
            ))}
        </div>
      </div>

      {/* Right Canvas Toolbar Icons */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom In Canvas"
          className="w-[28px] h-[28px] rounded-[7px] border border-[#E2E8F0] bg-[#FFFFFF] hover:bg-slate-50 flex items-center justify-center text-slate-600 transition-colors"
        >
          <ZoomIn size={14} />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom Out Canvas"
          className="w-[28px] h-[28px] rounded-[7px] border border-[#E2E8F0] bg-[#FFFFFF] hover:bg-slate-50 flex items-center justify-center text-slate-600 transition-colors"
        >
          <ZoomOut size={14} />
        </button>
        <button
          type="button"
          onClick={onAutoLayout}
          title="Auto-Layout Default Graph"
          className="w-[28px] h-[28px] rounded-[7px] border border-[#E2E8F0] bg-[#FFFFFF] hover:bg-slate-50 flex items-center justify-center text-slate-600 transition-colors"
        >
          <SlidersHorizontal size={14} />
        </button>
        <button
          type="button"
          onClick={onToggleGrid}
          title="Toggle Dot Grid"
          className={`w-[28px] h-[28px] rounded-[7px] border flex items-center justify-center transition-colors ${
            showGrid
              ? 'border-[#C7D2FE] bg-[#EEF2FF] text-[#4F46E5]'
              : 'border-[#E2E8F0] bg-[#FFFFFF] text-slate-600 hover:bg-slate-50'
          }`}
        >
          <LayoutGrid size={14} />
        </button>
      </div>
    </div>
  );
};
