import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FrequencyBookmark } from '../types/dsp';

interface FrequencyRulerProps {
  centerFreqHz: number;
  minFreqHz?: number;
  centerOffsetHz: number;
  bandwidthHz: number;
  bookmarks?: FrequencyBookmark[];
  onChangeFreqHz: (hz: number) => void;
  onSelectBookmark?: (bookmark: FrequencyBookmark) => void;
}

const DEFAULT_MIN_RTL_FREQ_HZ = 24_000_000;
const MAX_RTL_FREQ_HZ = 1_766_000_000;

export const FrequencyRuler: React.FC<FrequencyRulerProps> = ({
  centerFreqHz,
  minFreqHz: minLimitHz = DEFAULT_MIN_RTL_FREQ_HZ,
  centerOffsetHz,
  bandwidthHz,
  bookmarks = [],
  onChangeFreqHz,
  onSelectBookmark,
}) => {
  const clampFreq = (hz: number): number =>
    Math.max(minLimitHz, Math.min(MAX_RTL_FREQ_HZ, Math.round(hz)));
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<{
    startX: number;
    startFreqHz: number;
    moved: boolean;
  } | null>(null);
  const [hoverFreqHz, setHoverFreqHz] = useState<{ hz: number; pct: number } | null>(null);

  // Quick frequency ruler window: 2.0 MHz visible span (+/- 1.0 MHz around centerFreqHz)
  const totalSpanHz = 2_000_000;
  const minFreqHz = centerFreqHz - totalSpanHz / 2;
  const maxFreqHz = centerFreqHz + totalSpanHz / 2;

  const freqToPct = (hz: number) => ((hz - minFreqHz) / totalSpanHz) * 100;

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (rawDelta === 0) return;
    const stepHz = e.shiftKey ? 200_000 : e.altKey ? 10_000 : 50_000;
    const dir = rawDelta > 0 ? 1 : -1;
    onChangeFreqHz(clampFreq(centerFreqHz + dir * stepHz));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setDragState({
      startX: e.clientX,
      startFreqHz: centerFreqHz,
      moved: false,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const pointerHz = Math.round((minFreqHz + ratio * totalSpanHz) / 10_000) * 10_000;
    setHoverFreqHz({ hz: clampFreq(pointerHz), pct: ratio * 100 });

    if (dragState) {
      const dx = e.clientX - dragState.startX;
      if (Math.abs(dx) > 4 || dragState.moved) {
        const hzPerPx = totalSpanHz / Math.max(1, rect.width);
        const deltaHz = Math.round((-dx * hzPerPx) / 10_000) * 10_000;
        if (!dragState.moved) {
          setDragState({ ...dragState, moved: true });
        }
        onChangeFreqHz(clampFreq(dragState.startFreqHz + deltaHz));
      }
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (dragState && !dragState.moved && trackRef.current) {
      const rect = trackRef.current.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const clickedHz = Math.round((minFreqHz + ratio * totalSpanHz) / 10_000) * 10_000;
      onChangeFreqHz(clampFreq(clickedHz));
    }
    setDragState(null);
  };

  // Ticks every 25 kHz, medium every 100 kHz, major label every 200 kHz
  const startStep = Math.ceil(minFreqHz / 25_000) * 25_000;
  const ticks: Array<{ hz: number; isMajor: boolean; isMid: boolean; pct: number }> = [];
  for (let f = startStep; f <= maxFreqHz; f += 25_000) {
    const khz = Math.round(f / 1000);
    const isMajor = khz % 200 === 0;
    const isMid = !isMajor && khz % 100 === 0;
    ticks.push({ hz: f, isMajor, isMid, pct: freqToPct(f) });
  }

  const passCenterHz = centerFreqHz + centerOffsetHz;
  const passLeftPct = Math.max(1, freqToPct(passCenterHz - bandwidthHz / 2));
  const passRightPct = Math.min(99, freqToPct(passCenterHz + bandwidthHz / 2));

  return (
    <div
      onWheel={handleWheel}
      className="h-[40px] w-full bg-[#FFFFFF] border-b border-[#E2E8F0] px-3 flex items-center justify-between gap-2 select-none shrink-0 z-30"
    >
      {/* Left Quick Step Left */}
      <button
        type="button"
        onClick={() => onChangeFreqHz(clampFreq(centerFreqHz - 100_000))}
        title="Step frequency -100 kHz (or scroll mouse wheel left/up)"
        className="w-[26px] h-[26px] rounded-[7px] border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-slate-100 flex items-center justify-center text-slate-600 shrink-0 cursor-pointer"
      >
        <ChevronLeft size={14} />
      </button>

      {/* Interactive Quick Frequency Ruler Track */}
      <div
        ref={trackRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setDragState(null);
          setHoverFreqHz(null);
        }}
        title="Quick Frequency Ruler: Scroll wheel to navigate left/right, click to tune, or drag scale"
        className="relative flex-1 h-full flex flex-col justify-center overflow-hidden cursor-ew-resize"
      >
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
                    : 'w-[1px] h-[4px] bg-[#CBD5E1]'
                }
              />
            </div>
          ))}

          {/* Read-only FIR Passband Footprints Indicator */}
          <div
            style={{
              left: `${passLeftPct}%`,
              width: `${Math.max(0.8, passRightPct - passLeftPct)}%`,
            }}
            className="absolute top-[5px] h-[4px] bg-[#6366F1]/55 rounded-full pointer-events-none"
          />

          {/* Project Frequency Bookmark Markers */}
          {bookmarks
            .filter((bm) => bm.freqHz >= minFreqHz && bm.freqHz <= maxFreqHz)
            .map((bm) => {
              const pct = freqToPct(bm.freqHz);
              return (
                <button
                  key={bm.id}
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onSelectBookmark) onSelectBookmark(bm);
                    else onChangeFreqHz(bm.freqHz);
                  }}
                  style={{ left: `${pct}%` }}
                  title={`${bm.label} (${(bm.freqHz / 1e6).toFixed(3)} MHz • ${bm.modulation})`}
                  className="absolute -top-[1px] -translate-x-1/2 px-1 py-[0.5px] rounded bg-amber-500 hover:bg-amber-600 text-white text-[8px] font-bold leading-none shadow-xs z-20 cursor-pointer"
                >
                  {bm.label.slice(0, 8)}
                </button>
              );
            })}

          {/* Center Tuned Frequency Needle */}
          <div
            style={{ left: '50%' }}
            className="absolute -top-[1px] -translate-x-1/2 flex flex-col items-center pointer-events-none z-20"
          >
            <div className="w-[2px] h-[16px] bg-[#4F46E5] rounded-full shadow-xs" />
          </div>

          {/* Hover Cursor Readout */}
          {hoverFreqHz && (
            <div
              style={{ left: `${hoverFreqHz.pct}%` }}
              className="absolute top-0 -translate-x-1/2 pointer-events-none z-30"
            >
              <div className="w-[1px] h-[16px] bg-sky-500/75 mx-auto" />
            </div>
          )}
        </div>

        {/* Major Frequency Labels */}
        <div className="relative w-full h-[14px]">
          {ticks
            .filter((t) => t.isMajor && t.pct > 4 && t.pct < 96)
            .map((t) => (
              <span
                key={`lbl-${t.hz}`}
                style={{ left: `${t.pct}%` }}
                className="absolute -translate-x-1/2 text-[10px] font-medium text-[#64748B] font-mono-tabular leading-none pointer-events-none"
              >
                {(t.hz / 1e6).toFixed(1)}
              </span>
            ))}

          {hoverFreqHz && (
            <span
              style={{
                left: `${Math.max(7, Math.min(93, hoverFreqHz.pct))}%`,
              }}
              className="absolute -translate-x-1/2 -top-[1px] px-1.5 py-[1px] rounded bg-slate-900/90 text-white text-[9.5px] font-semibold font-mono-tabular leading-none pointer-events-none z-30"
            >
              {(hoverFreqHz.hz / 1e6).toFixed(3)}
            </span>
          )}
        </div>
      </div>

      {/* Right Quick Step Right */}
      <button
        type="button"
        onClick={() => onChangeFreqHz(clampFreq(centerFreqHz + 100_000))}
        title="Step frequency +100 kHz (or scroll mouse wheel right/down)"
        className="w-[26px] h-[26px] rounded-[7px] border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-slate-100 flex items-center justify-center text-slate-600 shrink-0 cursor-pointer"
      >
        <ChevronRight size={14} />
      </button>
    </div>
  );
};
