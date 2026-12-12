import React, { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { getBandLabel } from '../data/defaultGraph';

interface SdrSharpVfoProps {
  centerFreqHz: number;
  minFreqHz?: number;
  onChangeFreqHz: (hz: number) => void;
}

const DEFAULT_MIN_RTL_FREQ_HZ = 24_000_000;
const MAX_RTL_FREQ_HZ = 1_766_000_000;

// 7-segment bitmask: [a, b, c, d, e, f, g]
const SEG_MAP: Record<number, [boolean, boolean, boolean, boolean, boolean, boolean, boolean]> = {
  0: [true, true, true, true, true, true, false],
  1: [false, true, true, false, false, false, false],
  2: [true, true, false, true, true, false, true],
  3: [true, true, true, true, false, false, true],
  4: [false, true, true, false, false, true, true],
  5: [true, false, true, true, false, true, true],
  6: [true, false, true, true, true, true, true],
  7: [true, true, true, false, false, false, false],
  8: [true, true, true, true, true, true, true],
  9: [true, true, true, true, false, true, true],
};

const DIGIT_PLACE_HZ = [
  1_000_000_000,
  100_000_000,
  10_000_000,
  1_000_000,
  100_000,
  10_000,
  1_000,
  100,
  10,
  1,
];

const DIGIT_STEP_LABEL = [
  '1 GHz',
  '100 MHz',
  '10 MHz',
  '1 MHz',
  '100 kHz',
  '10 kHz',
  '1 kHz',
  '100 Hz',
  '10 Hz',
  '1 Hz',
];

function SevenSegDigit({
  digit,
  dimmed,
  hovered,
}: {
  digit: number;
  dimmed: boolean;
  hovered: boolean;
}) {
  const segs = SEG_MAP[digit] ?? SEG_MAP[0];
  const onFill = dimmed
    ? hovered
      ? '#4ADE80'
      : '#265840'
    : hovered
    ? '#86EFAC'
    : '#34D399';
  const offFill = '#12211B';

  return (
    <svg
      width="14"
      height="25"
      viewBox="0 0 18 32"
      className="block pointer-events-none"
      style={{
        filter: dimmed
          ? undefined
          : hovered
          ? 'drop-shadow(0 0 5px rgba(74, 222, 128, 0.7))'
          : 'drop-shadow(0 0 3px rgba(52, 211, 153, 0.45))',
      }}
    >
      {/* a: top */}
      <polygon points="3,2 15,2 13,4.6 5,4.6" fill={segs[0] ? onFill : offFill} />
      {/* b: top-right */}
      <polygon points="15.5,2.6 15.5,14.8 13,13.2 13,5" fill={segs[1] ? onFill : offFill} />
      {/* c: bottom-right */}
      <polygon points="15.5,17.2 15.5,29.4 13,27 13,18.8" fill={segs[2] ? onFill : offFill} />
      {/* d: bottom */}
      <polygon points="5,27.4 13,27.4 15,30 3,30" fill={segs[3] ? onFill : offFill} />
      {/* e: bottom-left */}
      <polygon points="2.5,17.2 5,18.8 5,27 2.5,29.4" fill={segs[4] ? onFill : offFill} />
      {/* f: top-left */}
      <polygon points="2.5,2.6 5,5 5,13.2 2.5,14.8" fill={segs[5] ? onFill : offFill} />
      {/* g: middle */}
      <polygon
        points="3.2,16 5.2,14.6 12.8,14.6 14.8,16 12.8,17.4 5.2,17.4"
        fill={segs[6] ? onFill : offFill}
      />
    </svg>
  );
}

export const SdrSharpVfo: React.FC<SdrSharpVfoProps> = ({
  centerFreqHz,
  minFreqHz = DEFAULT_MIN_RTL_FREQ_HZ,
  onChangeFreqHz,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [freqInput, setFreqInput] = useState((centerFreqHz / 1e6).toFixed(3));

  useEffect(() => {
    setFreqInput((centerFreqHz / 1e6).toFixed(3));
  }, [centerFreqHz]);

  const clampedHz = Math.max(minFreqHz, Math.min(MAX_RTL_FREQ_HZ, Math.round(centerFreqHz)));
  const padded = String(clampedHz).padStart(10, '0');
  const firstNonZeroIdx = Math.max(0, padded.search(/[1-9]/));
  const bandLabel = getBandLabel(clampedHz);

  const stepFreq = (deltaHz: number) => {
    const next = Math.max(minFreqHz, Math.min(MAX_RTL_FREQ_HZ, clampedHz + deltaHz));
    if (next !== clampedHz) {
      onChangeFreqHz(next);
    }
  };

  const commitDirectInput = () => {
    const cleaned = freqInput.replace(/[^0-9.]/g, '');
    const mhz = parseFloat(cleaned);
    const minMhz = minFreqHz / 1e6;
    if (!Number.isNaN(mhz) && mhz >= minMhz && mhz <= 1766) {
      onChangeFreqHz(Math.round(mhz * 1e6));
    } else {
      setFreqInput((clampedHz / 1e6).toFixed(3));
    }
    setEditing(false);
  };

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {editing ? (
        <div className="h-[38px] flex items-center gap-2 px-3 rounded-[9px] bg-[#0B1220] border border-emerald-400/70 shadow-inner">
          <input
            type="text"
            autoFocus
            value={freqInput}
            onChange={(e) => setFreqInput(e.target.value)}
            onBlur={commitDirectInput}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitDirectInput();
              if (e.key === 'Escape') {
                setFreqInput((clampedHz / 1e6).toFixed(3));
                setEditing(false);
              }
            }}
            className="w-[120px] bg-transparent text-[18px] font-bold text-emerald-400 font-mono-tabular outline-none tracking-wider"
            aria-label="Enter Center Frequency in MHz"
          />
          <span className="text-[11px] font-semibold text-emerald-300/80">MHz</span>
        </div>
      ) : (
        <div
          onDoubleClick={() => setEditing(true)}
          title="SDR# VFO: Scroll mouse wheel directly on any digit to tune (±Hz/kHz/MHz). Double-click to type."
          className="h-[38px] flex items-center gap-1.5 px-2.5 rounded-[9px] bg-[#0B1220] border border-slate-700/90 shadow-[inset_0_2px_6px_rgba(0,0,0,0.5)] select-none"
        >
          <div className="flex items-center">
            {Array.from({ length: 10 }, (_, idx) => {
              const digit = Number(padded[idx]);
              const isLeadingZero = idx < firstNonZeroIdx;
              const placeHz = DIGIT_PLACE_HZ[idx];
              const stepLbl = DIGIT_STEP_LABEL[idx];
              const showDotAfter = idx === 0 || idx === 3 || idx === 6;

              return (
                <React.Fragment key={idx}>
                  <div
                    role="spinbutton"
                    tabIndex={0}
                    aria-label={`Frequency ${stepLbl} digit`}
                    aria-valuenow={digit}
                    title={`Scroll or click top/bottom: ±${stepLbl}`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onWheel={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const dir = e.deltaY < 0 ? 1 : -1;
                      stepFreq(dir * placeHz);
                    }}
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      const isTopHalf = e.clientY - r.top < r.height / 2;
                      stepFreq(isTopHalf ? placeHz : -placeHz);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        stepFreq(placeHz);
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        stepFreq(-placeHz);
                      }
                    }}
                    className={`relative px-[1.5px] py-[2px] rounded-[4px] cursor-ns-resize transition-colors focus:outline-none focus:ring-1 focus:ring-emerald-400/70 ${
                      hoveredIdx === idx ? 'bg-emerald-500/18' : ''
                    }`}
                  >
                    <SevenSegDigit
                      digit={digit}
                      dimmed={isLeadingZero}
                      hovered={hoveredIdx === idx}
                    />
                  </div>

                  {showDotAfter && (
                    <span
                      className={`w-[5px] text-center font-mono-tabular text-[18px] leading-none self-end pb-[3px] pointer-events-none ${
                        idx < firstNonZeroIdx ? 'text-[#265840]' : 'text-emerald-400'
                      }`}
                    >
                      .
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <div className="flex flex-col items-end justify-center pl-1.5 ml-0.5 border-l border-slate-700/80 leading-tight">
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-emerald-400 tracking-wide">Hz</span>
              <button
                type="button"
                onClick={() => setEditing(true)}
                title="Type exact frequency in MHz"
                className="text-slate-400 hover:text-emerald-300 transition-colors cursor-pointer"
              >
                <Pencil size={10} />
              </button>
            </div>
            <span className="text-[9.5px] font-medium text-slate-400 whitespace-nowrap">
              {bandLabel}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
