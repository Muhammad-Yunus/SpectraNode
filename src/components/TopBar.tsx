import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  Search,
  Usb,
} from 'lucide-react';
import { getBandLabel, RF_PRESETS } from '../data/defaultGraph';
import { R820T_GAIN_STEPS_DB } from '../hardware/rtlsdrWebUsb';
import { HardwareDiagnostics, PresetConfig } from '../types/dsp';

interface TopBarProps {
  centerFreqHz: number;
  sampleRateHz: number;
  rfGainDb: number | 'auto';
  bandwidthHz: number;
  isPlaying: boolean;
  hardwareDiagnostics: HardwareDiagnostics;
  searchQuery: string;
  onChangeFreqHz: (hz: number) => void;
  onChangeSampleRate: (hz: number) => void;
  onChangeGain: (gain: number | 'auto') => void;
  onChangeBandwidth: (bwHz: number) => void;
  onSelectPreset: (preset: PresetConfig) => void;
  onPlay: () => void;
  onPause: () => void;
  onRunGraph: () => void;
  onSearchChange: (q: string) => void;
  onOpenHardwareModal: () => void;
  onSaveGraph: () => void;
  onLoadGraph: (file: File) => void;
}

const SAMPLE_RATES = [
  { label: '1.024 MSPS', value: 1024000 },
  { label: '1.8 MSPS', value: 1800000 },
  { label: '2.048 MSPS', value: 2048000 },
  { label: '2.4 MSPS', value: 2400000 },
];

const BANDWIDTH_OPTIONS = [
  { label: '12.5 kHz', value: 12500 },
  { label: '25 kHz', value: 25000 },
  { label: '50 kHz', value: 50000 },
  { label: '100 kHz', value: 100000 },
  { label: '150 kHz', value: 150000 },
  { label: '200 kHz', value: 200000 },
];

export const TopBar: React.FC<TopBarProps> = ({
  centerFreqHz,
  sampleRateHz,
  rfGainDb,
  bandwidthHz,
  isPlaying,
  hardwareDiagnostics,
  searchQuery,
  onChangeFreqHz,
  onChangeSampleRate,
  onChangeGain,
  onChangeBandwidth,
  onSelectPreset,
  onPlay,
  onPause,
  onRunGraph,
  onSearchChange,
  onOpenHardwareModal,
  onSaveGraph,
  onLoadGraph,
}) => {
  const [freqInput, setFreqInput] = useState((centerFreqHz / 1e6).toFixed(3));
  const [openMenu, setOpenMenu] = useState<'sr' | 'gain' | 'bw' | 'presets' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFreqInput((centerFreqHz / 1e6).toFixed(3));
  }, [centerFreqHz]);

  useEffect(() => {
    const close = () => setOpenMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const commitFreq = () => {
    const cleaned = freqInput.replace(/[^0-9.]/g, '');
    const mhz = parseFloat(cleaned);
    if (!Number.isNaN(mhz) && mhz >= 24 && mhz <= 1766) {
      onChangeFreqHz(Math.round(mhz * 1e6));
    } else {
      setFreqInput((centerFreqHz / 1e6).toFixed(3));
    }
  };

  const handleFreqWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const step = e.shiftKey ? 1000000 : 100000;
    const next = Math.max(
      24000000,
      Math.min(1766000000, centerFreqHz + (e.deltaY < 0 ? step : -step))
    );
    onChangeFreqHz(next);
  };

  const bandLabel = getBandLabel(centerFreqHz);
  const srLabel =
    SAMPLE_RATES.find((s) => s.value === sampleRateHz)?.label ||
    `${(sampleRateHz / 1e6).toFixed(2)} MSPS`;
  const gainLabel = rfGainDb === 'auto' ? 'Auto' : `${rfGainDb.toFixed(1)} dB`;
  const bwLabel = `${Math.round(bandwidthHz / 1000)} kHz`;

  // Honest real-time hardware status pill
  let statusBadgeClasses =
    'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100/70';
  let statusDotClass = 'bg-amber-500';
  let statusText = 'Disconnected • Pair RTL2832U (WebUSB)';

  if (hardwareDiagnostics.state === 'connected') {
    statusBadgeClasses =
      'bg-[#DCFCE7] border-[#BBF7D0] text-[#15803D] hover:bg-[#BBF7D0]/60';
    statusDotClass = 'bg-[#16A34A]';
    statusText = 'Connected (RTL2832U via WebUSB)';
  } else if (hardwareDiagnostics.state === 'connecting') {
    statusBadgeClasses = 'bg-blue-50 border-blue-200 text-blue-700';
    statusDotClass = 'bg-blue-500 animate-pulse';
    statusText = 'Connecting RTL2832U via WebUSB...';
  } else if (hardwareDiagnostics.state === 'capture_file') {
    statusBadgeClasses =
      'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100/70';
    statusDotClass = 'bg-indigo-600';
    statusText = `RTL-SDR Capture (${hardwareDiagnostics.captureFileName || 'IQ .cu8'})`;
  } else if (hardwareDiagnostics.state === 'error') {
    statusBadgeClasses = 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100/70';
    statusDotClass = 'bg-rose-600';
    statusText = 'WebUSB Setup Required (Click for Driver Info)';
  }

  return (
    <header className="h-[52px] w-full bg-[#FFFFFF] border-b border-[#E2E8F0] px-3 flex items-center justify-between gap-2 z-40 shrink-0">
      {/* Left Brand + Real Hardware Status Pill */}
      <div className="flex items-center gap-2.5 shrink-0">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          className="text-[#1E293B] shrink-0"
        >
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
          <circle cx="12" cy="4.5" r="1.4" fill="currentColor" />
          <circle cx="12" cy="19.5" r="1.4" fill="currentColor" />
          <circle cx="4.5" cy="12" r="1.4" fill="currentColor" />
          <circle cx="19.5" cy="12" r="1.4" fill="currentColor" />
          <circle cx="6.7" cy="6.7" r="1.25" fill="currentColor" />
          <circle cx="17.3" cy="6.7" r="1.25" fill="currentColor" />
          <circle cx="6.7" cy="17.3" r="1.25" fill="currentColor" />
          <circle cx="17.3" cy="17.3" r="1.25" fill="currentColor" />
          <circle cx="9.2" cy="8.5" r="0.9" fill="currentColor" opacity="0.65" />
          <circle cx="14.8" cy="8.5" r="0.9" fill="currentColor" opacity="0.65" />
          <circle cx="9.2" cy="15.5" r="0.9" fill="currentColor" opacity="0.65" />
          <circle cx="14.8" cy="15.5" r="0.9" fill="currentColor" opacity="0.65" />
        </svg>

        <div className="flex flex-col leading-none">
          <span className="text-[13.5px] font-bold tracking-[-0.015em] text-[#0F172A] whitespace-nowrap">
            SpectraNode • Web DSP Analyzer
          </span>
          <button
            type="button"
            onClick={onOpenHardwareModal}
            className={`mt-[3px] w-fit inline-flex items-center gap-1.5 px-2 py-[2px] rounded-full border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${statusBadgeClasses}`}
          >
            <span className={`w-[6px] h-[6px] rounded-full shrink-0 ${statusDotClass}`} />
            <span>{statusText}</span>
          </button>
        </div>
      </div>

      {/* Center RF & Transport Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Frequency Input + Band Tag */}
        <div
          onWheel={handleFreqWheel}
          title="Enter frequency in MHz (24–1766 MHz) or scroll wheel to tune"
          className="h-[32px] flex items-center gap-2 px-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] focus-within:border-blue-400 transition-colors"
        >
          <input
            type="text"
            value={freqInput}
            onChange={(e) => setFreqInput(e.target.value)}
            onBlur={commitFreq}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitFreq();
                (e.target as HTMLInputElement).blur();
              }
            }}
            className="w-[64px] bg-transparent text-[12px] font-semibold text-[#0F172A] font-mono-tabular outline-none"
            aria-label="Center Frequency MHz"
          />
          <span className="text-[11.5px] font-medium text-[#475569] -ml-1.5">MHz</span>
          <span className="text-[11px] font-medium text-[#64748B] pl-1 border-l border-slate-200 whitespace-nowrap">
            [{bandLabel}]
          </span>
        </div>

        {/* Sample Rate Dropdown */}
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'sr' ? null : 'sr')}
            className="h-[32px] px-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-slate-100 text-[12px] font-medium text-[#0F172A] flex items-center gap-1.5 whitespace-nowrap font-mono-tabular"
          >
            <span>{srLabel}</span>
            <ChevronDown size={13} className="text-slate-500" />
          </button>
          {openMenu === 'sr' && (
            <div className="absolute left-0 top-[36px] w-36 bg-white border border-[#E2E8F0] rounded-[10px] shadow-lg py-1 z-50">
              {SAMPLE_RATES.map((sr) => (
                <button
                  key={sr.value}
                  type="button"
                  onClick={() => {
                    onChangeSampleRate(sr.value);
                    setOpenMenu(null);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-[12px] font-mono-tabular hover:bg-slate-50 ${
                    sampleRateHz === sr.value
                      ? 'font-semibold text-blue-600 bg-blue-50/50'
                      : 'text-slate-700'
                  }`}
                >
                  {sr.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* RF Gain Dropdown */}
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'gain' ? null : 'gain')}
            className="h-[32px] px-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-slate-100 text-[12px] font-medium text-[#0F172A] flex items-center gap-1.5 whitespace-nowrap font-mono-tabular"
          >
            <span>{gainLabel}</span>
            <ChevronDown size={13} className="text-slate-500" />
          </button>
          {openMenu === 'gain' && (
            <div className="absolute left-0 top-[36px] w-32 max-h-60 overflow-y-auto dsp-scroll bg-white border border-[#E2E8F0] rounded-[10px] shadow-lg py-1 z-50">
              <button
                type="button"
                onClick={() => {
                  onChangeGain('auto');
                  setOpenMenu(null);
                }}
                className={`w-full text-left px-3 py-1.5 text-[12px] hover:bg-slate-50 ${
                  rfGainDb === 'auto'
                    ? 'font-semibold text-blue-600 bg-blue-50/50'
                    : 'text-slate-700'
                }`}
              >
                Auto (AGC)
              </button>
              {R820T_GAIN_STEPS_DB.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    onChangeGain(g);
                    setOpenMenu(null);
                  }}
                  className={`w-full text-left px-3 py-1 text-[12px] font-mono-tabular hover:bg-slate-50 ${
                    rfGainDb === g
                      ? 'font-semibold text-blue-600 bg-blue-50/50'
                      : 'text-slate-700'
                  }`}
                >
                  {g.toFixed(1)} dB
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Transport Play / Pause */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPlay}
            title="Start Hardware IQ Stream"
            className={`w-[30px] h-[30px] rounded-[8px] border flex items-center justify-center transition-colors ${
              isPlaying && hardwareDiagnostics.connected
                ? 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3]'
                : 'bg-[#F8FAFC] border-[#E2E8F0] text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Play size={13} className="fill-current" />
          </button>
          <button
            type="button"
            onClick={onPause}
            title="Pause IQ Processing"
            className={`w-[30px] h-[30px] rounded-[8px] border flex items-center justify-center transition-colors ${
              !isPlaying || !hardwareDiagnostics.connected
                ? 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3]'
                : 'bg-[#F8FAFC] border-[#E2E8F0] text-slate-500 hover:bg-slate-100'
            }`}
          >
            <Pause size={13} className="fill-current" />
          </button>
        </div>

        {/* Bandwidth Dropdown */}
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'bw' ? null : 'bw')}
            title="Channel FIR Filter Bandwidth"
            className="h-[32px] px-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-slate-100 text-[12px] font-medium text-[#334155] flex items-center gap-1.5 whitespace-nowrap font-mono-tabular"
          >
            <span>{bwLabel}</span>
            <ChevronDown size={13} className="text-slate-500" />
          </button>
          {openMenu === 'bw' && (
            <div className="absolute left-0 top-[36px] w-32 bg-white border border-[#E2E8F0] rounded-[10px] shadow-lg py-1 z-50">
              {BANDWIDTH_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChangeBandwidth(opt.value);
                    setOpenMenu(null);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-[12px] font-mono-tabular hover:bg-slate-50 ${
                    bandwidthHz === opt.value
                      ? 'font-semibold text-blue-600 bg-blue-50/50'
                      : 'text-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Presets Dropdown */}
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'presets' ? null : 'presets')}
            className="h-[32px] px-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-slate-100 text-[12px] font-medium text-[#334155] flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Presets</span>
            <ChevronDown size={13} className="text-slate-500" />
          </button>
          {openMenu === 'presets' && (
            <div className="absolute left-0 top-[36px] w-72 max-h-[380px] overflow-y-auto dsp-scroll bg-white border border-[#E2E8F0] rounded-[10px] shadow-lg py-1.5 z-50">
              {RF_PRESETS.map((p) => {
                const isActive = Math.abs(centerFreqHz - p.centerFreqHz) < 500;
                const modBadge =
                  p.modulation === 'WBFM'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : p.modulation === 'NFM'
                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200';
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectPreset(p);
                      setOpenMenu(null);
                    }}
                    className={`w-full text-left px-3 py-1.5 transition-colors ${
                      isActive ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[#0F172A] truncate">
                        {p.name}
                      </span>
                      <span
                        className={`px-1.5 py-[1px] rounded border text-[9.5px] font-semibold shrink-0 ${modBadge}`}
                      >
                        {p.modulation}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 leading-snug">
                      {p.description}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Search + Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="h-[32px] w-[142px] px-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] flex items-center gap-1.5 focus-within:border-blue-400">
          <Search size={13} className="text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Quick search"
            className="w-full bg-transparent text-[12px] text-[#0F172A] placeholder:text-[#94A3B8] outline-none"
          />
        </div>

        <button
          type="button"
          onClick={hardwareDiagnostics.connected ? onRunGraph : onOpenHardwareModal}
          title={
            hardwareDiagnostics.connected
              ? 'Reset DSP Buffers & Re-Sync RTL-SDR Tuner'
              : 'Pair RTL-SDR Blog V3 via WebUSB'
          }
          className="h-[32px] px-3 rounded-[8px] bg-[#EEF2FF] border border-[#C7D2FE] hover:bg-[#E0E7FF] text-[#3730A3] text-[12px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          {hardwareDiagnostics.connected ? (
            <>
              <RotateCcw size={12} />
              <span>Re-Sync V3</span>
            </>
          ) : (
            <>
              <Usb size={12} />
              <span>Pair RTL-SDR</span>
            </>
          )}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onLoadGraph(file);
              e.target.value = '';
            }
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="h-[32px] px-2.5 rounded-[8px] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-slate-50 text-[#334155] text-[12px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <FolderOpen size={13} className="text-slate-500" />
          <span>Load</span>
        </button>

        <button
          type="button"
          onClick={onSaveGraph}
          className="h-[32px] px-2.5 rounded-[8px] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-slate-50 text-[#334155] text-[12px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Download size={13} className="text-slate-500" />
          <span>Save</span>
        </button>
      </div>
    </header>
  );
};
