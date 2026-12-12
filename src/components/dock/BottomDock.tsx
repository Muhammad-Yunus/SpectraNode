import React, { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  BarChart2,
  ChevronDown,
  ChevronUp,
  ListFilter,
  Maximize2,
  RefreshCw,
  SlidersHorizontal,
  Usb,
  X,
} from 'lucide-react';
import { SignalOverviewRow } from '../../types/dsp';

interface BottomDockProps {
  centerFreqHz: number;
  sampleRateHz: number;
  centerOffsetHz: number;
  bandwidthHz: number;
  isPlaying: boolean;
  hardwareConnected: boolean;
  fftSmoothing: number;
  waterfallPalette: 'viridis' | 'plasma';
  telemetryRef: React.MutableRefObject<{
    fftDbm: Float32Array;
  }>;
  overviewRows: SignalOverviewRow[];
  onRefreshOverview: () => void;
  onOpenHardwareModal: () => void;
  onTuneFreqHz: (hz: number) => void;
  onChangeFftSmoothing: (val: number) => void;
  onChangeWaterfallPalette: (pal: 'viridis' | 'plasma') => void;
}

function mapColor(t: number, palette: 'viridis' | 'plasma'): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  if (palette === 'plasma') {
    if (x < 0.33) {
      const k = x / 0.33;
      return [Math.round(13 + k * 110), Math.round(8 + k * 10), Math.round(135 + k * 45)];
    }
    if (x < 0.66) {
      const k = (x - 0.33) / 0.33;
      return [Math.round(123 + k * 105), Math.round(18 + k * 85), Math.round(180 - k * 90)];
    }
    const k = (x - 0.66) / 0.34;
    return [Math.round(228 + k * 24), Math.round(103 + k * 145), Math.round(90 - k * 55)];
  }
  if (x < 0.25) {
    const k = x / 0.25;
    return [Math.round(18 + k * 20), Math.round(32 + k * 52), Math.round(68 + k * 86)];
  }
  if (x < 0.52) {
    const k = (x - 0.25) / 0.27;
    return [Math.round(38 - k * 12), Math.round(84 + k * 82), Math.round(154 + k * 8)];
  }
  if (x < 0.78) {
    const k = (x - 0.52) / 0.26;
    return [Math.round(26 + k * 168), Math.round(166 + k * 54), Math.round(162 - k * 105)];
  }
  const k = (x - 0.78) / 0.22;
  return [Math.round(194 + k * 58), Math.round(220 + k * 25), Math.round(57 - k * 35)];
}

export const BottomDock: React.FC<BottomDockProps> = ({
  centerFreqHz,
  sampleRateHz,
  centerOffsetHz,
  bandwidthHz,
  isPlaying,
  hardwareConnected,
  fftSmoothing,
  waterfallPalette,
  telemetryRef,
  overviewRows,
  onRefreshOverview,
  onOpenHardwareModal,
  onTuneFreqHz,
  onChangeFftSmoothing,
  onChangeWaterfallPalette,
}) => {
  const [showWaterfall, setShowWaterfall] = useState(true);
  const [showFftDbm, setShowFftDbm] = useState(true);
  const [spanMode, setSpanMode] = useState<'full' | '500k'>('full');
  const [dockVisible, setDockVisible] = useState(true);
  const [dockHeight, setDockHeight] = useState(196);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ freqMhz: string; dbm: string } | null>(null);

  const fftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waterfallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fftSizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 640, h: 120, dpr: 1 });
  const smoothedFftRef = useRef<Float32Array>(new Float32Array(2048).fill(-105));
  const dragResizeRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const activeSpanHz = spanMode === 'full' ? sampleRateHz : Math.min(sampleRateHz, 500000);
  const isExpanded = dockHeight > 260;

  useEffect(() => {
    const closeSettings = () => setSettingsOpen(false);
    window.addEventListener('click', closeSettings);
    return () => window.removeEventListener('click', closeSettings);
  }, []);

  useEffect(() => {
    const handleWindowMouseMove = (e: MouseEvent) => {
      if (!dragResizeRef.current) return;
      const dy = dragResizeRef.current.startY - e.clientY;
      const maxH = Math.max(280, Math.min(560, window.innerHeight - 160));
      const nextH = Math.max(156, Math.min(maxH, dragResizeRef.current.startHeight + dy));
      setDockHeight(Math.round(nextH));
    };
    const handleWindowMouseUp = () => {
      if (dragResizeRef.current) {
        dragResizeRef.current = null;
        document.body.style.cursor = '';
      }
    };
    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, []);

  const handleStartSlideResize = (e: React.MouseEvent) => {
    e.preventDefault();
    dragResizeRef.current = { startY: e.clientY, startHeight: dockHeight };
    document.body.style.cursor = 'ns-resize';
  };

  const handleToggleSlideUp = () => {
    const targetExpanded = Math.max(320, Math.min(440, Math.round(window.innerHeight * 0.48)));
    setDockHeight((h) => (h > 260 ? 196 : targetExpanded));
  };

  // Sync FFT & Waterfall canvas backing resolutions to exact layout pixel bounds (fixes stretch & blur)
  useEffect(() => {
    if (!dockVisible) return;

    const syncFftSize = () => {
      const canvas = fftCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.round(rect.width);
      const cssH = Math.round(rect.height);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      fftSizeRef.current = { w: cssW, h: cssH, dpr };
    };

    const syncWaterfallSize = () => {
      const wf = waterfallCanvasRef.current;
      if (!wf) return;
      const rect = wf.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const targetW = Math.max(120, Math.round(rect.width));
      const targetH = Math.max(40, Math.round(rect.height));
      if (wf.width === targetW && wf.height === targetH) return;

      let snapshot: HTMLCanvasElement | null = null;
      if (wf.width > 0 && wf.height > 0) {
        snapshot = document.createElement('canvas');
        snapshot.width = wf.width;
        snapshot.height = wf.height;
        const sctx = snapshot.getContext('2d');
        sctx?.drawImage(wf, 0, 0);
      }

      wf.width = targetW;
      wf.height = targetH;
      const wctx = wf.getContext('2d');
      if (wctx) {
        wctx.fillStyle = '#0F172A';
        wctx.fillRect(0, 0, targetW, targetH);
        if (snapshot) {
          const copyH = Math.min(snapshot.height, targetH);
          wctx.imageSmoothingEnabled = false;
          wctx.drawImage(snapshot, 0, 0, snapshot.width, copyH, 0, 0, targetW, copyH);
        }
      }
    };

    syncFftSize();
    syncWaterfallSize();

    const ro = new ResizeObserver(() => {
      syncFftSize();
      syncWaterfallSize();
    });
    if (fftCanvasRef.current) ro.observe(fftCanvasRef.current);
    if (waterfallCanvasRef.current) ro.observe(waterfallCanvasRef.current);

    return () => ro.disconnect();
  }, [dockVisible, showFftDbm, showWaterfall, dockHeight]);

  useEffect(() => {
    if (!dockVisible) return;
    let rafId = 0;

    const spanRatio = Math.min(1, activeSpanHz / sampleRateHz);
    const startBin = Math.floor(1024 - 1024 * spanRatio);
    const endBin = Math.ceil(1024 + 1024 * spanRatio);
    const binCount = Math.max(64, endBin - startBin);

    const drawFrame = () => {
      const raw = telemetryRef.current.fftDbm;
      const smooth = smoothedFftRef.current;
      const alpha = 1 - fftSmoothing;
      if (!hardwareConnected) {
        smooth.fill(-105);
      } else if (isPlaying) {
        for (let i = 0; i < 2048; i++) {
          const v = raw[i];
          const prev = Number.isFinite(smooth[i]) ? smooth[i] : -105;
          smooth[i] = Number.isFinite(v) ? prev * fftSmoothing + v * alpha : prev;
        }
      }

      const fftCanvas = fftCanvasRef.current;
      if (fftCanvas && showFftDbm) {
        // Guard against any sudden layout shift before ResizeObserver tick
        const rectW = Math.round(fftCanvas.clientWidth);
        const rectH = Math.round(fftCanvas.clientHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (
          rectW > 10 &&
          rectH > 10 &&
          (fftCanvas.width !== Math.round(rectW * dpr) ||
            fftCanvas.height !== Math.round(rectH * dpr))
        ) {
          fftCanvas.width = Math.round(rectW * dpr);
          fftCanvas.height = Math.round(rectH * dpr);
          fftSizeRef.current = { w: rectW, h: rectH, dpr };
        }

        const ctx = fftCanvas.getContext('2d');
        if (ctx) {
          const { w, h, dpr: activeDpr } = fftSizeRef.current;
          ctx.setTransform(activeDpr, 0, 0, activeDpr, 0, 0);
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, 0, w, h);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
          for (let gy = 1; gy <= 3; gy++) {
            const y = Math.round((h * gy) / 4) + 0.5;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }
          for (let gx = 1; gx <= 5; gx++) {
            const x = Math.round((w * gx) / 6) + 0.5;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }

          if (hardwareConnected) {
            const passCenterRatio = 0.5 + centerOffsetHz / activeSpanHz;
            const passWidthRatio = bandwidthHz / activeSpanHz;
            const passLeft = (passCenterRatio - passWidthRatio * 0.5) * w;
            const passWidth = Math.max(2, passWidthRatio * w);
            const passCenter = passCenterRatio * w;
            if (passLeft + passWidth >= 0 && passLeft <= w) {
              ctx.fillStyle = 'rgba(56, 189, 248, 0.11)';
              ctx.fillRect(passLeft, 0, passWidth, h);
              ctx.save();
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
              ctx.lineWidth = 1;
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.moveTo(passCenter, 0);
              ctx.lineTo(passCenter, h);
              ctx.stroke();
              ctx.restore();
            }

            ctx.beginPath();
            const sampleCols = Math.max(1, Math.round(w));
            for (let px = 0; px < sampleCols; px++) {
              const b0 = startBin + Math.floor((px / sampleCols) * binCount);
              const b1 = Math.min(
                endBin - 1,
                Math.max(b0, startBin + Math.floor(((px + 1) / sampleCols) * binCount) - 1)
              );
              let db = smooth[b0];
              for (let b = b0 + 1; b <= b1; b++) {
                if (smooth[b] > db) db = smooth[b];
              }
              const norm = Math.max(0, Math.min(1, (db + 100) / 80));
              const y = h - 4 - norm * (h - 10);
              if (px === 0) ctx.moveTo(px, y);
              else ctx.lineTo(px, y);
            }
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 1.4;
            ctx.stroke();

            ctx.lineTo(w, h);
            ctx.lineTo(0, h);
            ctx.closePath();
            const grad = ctx.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
            grad.addColorStop(1, 'rgba(56, 189, 248, 0.03)');
            ctx.fillStyle = grad;
            ctx.fill();
          }
        }
      }

      const wfCanvas = waterfallCanvasRef.current;
      if (wfCanvas && showWaterfall && hardwareConnected && isPlaying) {
        const wctx = wfCanvas.getContext('2d');
        if (wctx) {
          const w = wfCanvas.width;
          const h = wfCanvas.height;
          if (w > 0 && h > 1) {
            wctx.drawImage(wfCanvas, 0, 0, w, h - 1, 0, 1, w, h - 1);
            const rowImg = wctx.createImageData(w, 1);
            for (let px = 0; px < w; px++) {
              const b0 = startBin + Math.floor((px / w) * binCount);
              const b1 = Math.min(
                endBin - 1,
                Math.max(b0, startBin + Math.floor(((px + 1) / w) * binCount) - 1)
              );
              let db = smooth[b0];
              for (let b = b0 + 1; b <= b1; b++) {
                if (smooth[b] > db) db = smooth[b];
              }
              const norm = (db + 95) / 72;
              const [r, g, b] = mapColor(norm, waterfallPalette);
              const idx = px * 4;
              rowImg.data[idx] = r;
              rowImg.data[idx + 1] = g;
              rowImg.data[idx + 2] = b;
              rowImg.data[idx + 3] = 255;
            }
            wctx.putImageData(rowImg, 0, 0);
          }
        }
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    dockVisible,
    isPlaying,
    hardwareConnected,
    showWaterfall,
    showFftDbm,
    fftSmoothing,
    waterfallPalette,
    sampleRateHz,
    activeSpanHz,
    centerOffsetHz,
    bandwidthHz,
    telemetryRef,
  ]);

  if (!dockVisible) {
    return (
      <div className="h-[32px] bg-[#FFFFFF] border-t border-[#E2E8F0] px-4 flex items-center justify-between text-[11.5px] shrink-0">
        <span className="text-slate-500 font-medium">Telemetry Dock Minimized</span>
        <button
          type="button"
          onClick={() => setDockVisible(true)}
          className="text-blue-600 font-semibold hover:underline"
        >
          Restore FFT & Signal Overview
        </button>
      </div>
    );
  }

  const centerMhz = centerFreqHz / 1e6;
  const spanMhz = activeSpanHz / 1e6;
  const xLabels = [
    (centerMhz - spanMhz * 0.45).toFixed(2),
    (centerMhz - spanMhz * 0.22).toFixed(2),
    centerMhz.toFixed(2),
    (centerMhz + spanMhz * 0.22).toFixed(2),
    (centerMhz + spanMhz * 0.45).toFixed(2),
  ];

  const handleSpectrumHover = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!hardwareConnected) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const freq = centerMhz - spanMhz / 2 + ratio * spanMhz;
    const spanRatio = Math.min(1, activeSpanHz / sampleRateHz);
    const startBin = Math.floor(1024 - 1024 * spanRatio);
    const bin = Math.min(
      2047,
      Math.max(0, startBin + Math.floor(ratio * 2048 * spanRatio))
    );
    const dbm = smoothedFftRef.current[bin];
    setHoverInfo({ freqMhz: freq.toFixed(3), dbm: dbm.toFixed(1) });
  };

  const handleSpectrumClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!hardwareConnected) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const clickedHz = centerFreqHz - activeSpanHz / 2 + ratio * activeSpanHz;
    const roundedHz = Math.max(
      24000000,
      Math.min(1766000000, Math.round(clickedHz / 10000) * 10000)
    );
    onTuneFreqHz(roundedHz);
  };

  const smoothingPct = Math.round(fftSmoothing * 100);
  const smoothingFillPct = Math.round((smoothingPct / 85) * 100);

  return (
    <section
      style={{ height: dockHeight }}
      className="relative w-full bg-[#F1F5F9] border-t border-[#E2E8F0] px-3 pt-2.5 pb-2 grid grid-cols-12 gap-3 shrink-0 z-30 select-none"
    >
      {/* Top Vertical Slide-Up Drag Handle */}
      <div
        onMouseDown={handleStartSlideResize}
        onDoubleClick={handleToggleSlideUp}
        title="Drag up/down to resize FFT & Signal Overview panels (double-click to toggle expand)"
        className="group absolute left-0 right-0 -top-[4px] h-[10px] flex items-center justify-center cursor-ns-resize z-40"
      >
        <div className="w-12 h-[4px] rounded-full bg-slate-300 group-hover:bg-indigo-500 transition-colors shadow-xs" />
      </div>

      {/* Left Dock Card: FFT Spectrum & Live Waterfall */}
      <div className="relative col-span-6 bg-[#FFFFFF] rounded-[12px] border border-[#E2E8F0] shadow-[0_2px_10px_rgba(15,23,42,0.03)] px-3 py-2 flex flex-col min-h-0">
        <div className="flex items-center justify-between pb-1.5 shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AudioWaveform size={15} className="text-slate-600 shrink-0" />
            <h2 className="text-[12.5px] font-bold text-[#0F172A] tracking-[-0.01em] whitespace-nowrap">
              FFT Spectrum & Live Waterfall
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSpanMode((m) => (m === 'full' ? '500k' : 'full'))}
              title="Toggle Full Sample Rate Span vs 500 kHz Zoom"
              className="h-[22px] px-2 rounded-[6px] border bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A] text-[10.5px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap hover:bg-slate-100 cursor-pointer"
            >
              <Maximize2 size={10} />
              <span>
                {spanMode === 'full' ? `Span ${(sampleRateHz / 1e6).toFixed(1)} MHz` : 'Span 500 kHz'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowWaterfall((v) => !v)}
              className={`h-[22px] px-2 rounded-[6px] border text-[10.5px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                showWaterfall
                  ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-white border-slate-200 text-slate-400'
              }`}
            >
              <BarChart2 size={11} />
              <span>Live Waterfall</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFftDbm((v) => !v)}
              className={`h-[22px] px-2 rounded-[6px] border text-[10.5px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                showFftDbm
                  ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-white border-slate-200 text-slate-400'
              }`}
            >
              <AudioWaveform size={11} />
              <span>FFT dBm</span>
            </button>

            {/* FFT & Waterfall Settings Popover Trigger */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                title="FFT EMA Smoothing & Waterfall Colormap Settings"
                className={`h-[22px] px-2 rounded-[6px] border text-[10.5px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                  settingsOpen
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                    : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A] hover:bg-slate-100'
                }`}
              >
                <SlidersHorizontal size={11} />
                <span>Settings</span>
              </button>

              {settingsOpen && (
                <div className="absolute right-0 bottom-[28px] w-[248px] bg-white rounded-[12px] border border-[#E2E8F0] shadow-[0_12px_32px_rgba(15,23,42,0.14)] p-3.5 z-50 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-[12px] font-bold text-[#0F172A]">
                      Spectrum & Waterfall Settings
                    </span>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      className="p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1.5">
                      <span className="text-slate-600 font-medium">FFT EMA Smoothing</span>
                      <span className="font-mono-tabular font-semibold text-slate-900">
                        {smoothingPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      value={smoothingPct}
                      onChange={(e) => onChangeFftSmoothing(Number(e.target.value) / 100)}
                      style={{
                        background: `linear-gradient(to right, #6366F1 0%, #6366F1 ${smoothingFillPct}%, #E2E8F0 ${smoothingFillPct}%, #E2E8F0 100%)`,
                      }}
                      className="w-full dsp-slider-indigo"
                    />
                  </div>

                  <div>
                    <div className="text-[11px] text-slate-600 font-medium mb-1.5">
                      Waterfall Colormap
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['viridis', 'plasma'] as const).map((pal) => (
                        <button
                          key={pal}
                          type="button"
                          onClick={() => onChangeWaterfallPalette(pal)}
                          className={`py-1.5 rounded-[7px] border text-[11.5px] font-medium capitalize transition-colors cursor-pointer ${
                            waterfallPalette === pal
                              ? 'bg-indigo-50 border-indigo-300 text-indigo-700 font-semibold'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {pal}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleSlideUp}
              title={isExpanded ? 'Slide Down Bottom Panels' : 'Slide Up to Expand Vertical View'}
              className="p-0.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 cursor-pointer"
            >
              {isExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
            <button
              type="button"
              onClick={() => setDockVisible(false)}
              title="Minimize Dock"
              className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        <div className="relative flex-1 bg-[#0F172A] rounded-[8px] border border-slate-800 overflow-hidden flex flex-col p-1 gap-1 min-h-0">
          {hoverInfo && (
            <div className="absolute right-2 top-1.5 z-10 px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-[10px] font-mono-tabular text-sky-300 pointer-events-none">
              {hoverInfo.freqMhz} MHz • {hoverInfo.dbm} dBm
            </div>
          )}

          {!hardwareConnected && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0F172A]/85 backdrop-blur-[1px] gap-1.5 px-4 text-center">
              <span className="text-[11px] font-mono-tabular text-slate-300">
                Awaiting live RTL2832U IQ stream via WebUSB
              </span>
              <button
                type="button"
                onClick={onOpenHardwareModal}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[10.5px] font-semibold transition-colors cursor-pointer"
              >
                <Usb size={11} />
                <span>Connect RTL-SDR Hardware</span>
              </button>
            </div>
          )}

          {showFftDbm && (
            <div className="relative flex-[3] min-h-0 flex">
              <div className="w-[38px] flex flex-col justify-between py-0.5 pr-1 text-right text-[9px] font-mono-tabular text-slate-400 shrink-0 select-none">
                <span>-20</span>
                <span>-60</span>
                <span>-100</span>
              </div>
              <div className="relative flex-1 flex flex-col min-h-0 min-w-0">
                <canvas
                  ref={fftCanvasRef}
                  onMouseMove={handleSpectrumHover}
                  onMouseLeave={() => setHoverInfo(null)}
                  onClick={handleSpectrumClick}
                  title="Click any RF peak to tune center frequency"
                  className="w-full flex-1 min-h-0 cursor-crosshair block"
                />
                <div className="flex items-center justify-between px-4 pt-0.5 text-[9.5px] font-mono-tabular text-slate-300 shrink-0">
                  {xLabels.map((lbl, idx) => (
                    <span key={idx}>{lbl}</span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {showWaterfall && (
            <div className="flex flex-[2] min-h-[44px] min-w-0">
              <div className="w-[38px] shrink-0" />
              <canvas
                ref={waterfallCanvasRef}
                className="flex-1 h-full w-full min-w-0 rounded-[4px] block"
              />
            </div>
          )}
        </div>
      </div>

      {/* Right Dock Card: Signal Overview & Packet Decoder */}
      <div className="col-span-6 bg-[#FFFFFF] rounded-[12px] border border-[#E2E8F0] shadow-[0_2px_10px_rgba(15,23,42,0.03)] px-3.5 py-2 flex flex-col min-h-0">
        <div className="flex items-center justify-between pb-1.5 shrink-0">
          <div className="flex items-center gap-2">
            <ListFilter size={15} className="text-slate-600" />
            <h2 className="text-[12.5px] font-bold text-[#0F172A] tracking-[-0.01em]">
              Signal Overview & Packet Decoder
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefreshOverview}
              title="Refresh Live Metrics"
              className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <RefreshCw size={12} />
            </button>
            <button
              type="button"
              onClick={handleToggleSlideUp}
              title={isExpanded ? 'Slide Down Bottom Panels' : 'Slide Up to Expand Vertical View'}
              className="p-0.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 cursor-pointer"
            >
              {isExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
            <button
              type="button"
              onClick={() => setDockVisible(false)}
              title="Minimize Dock"
              className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto dsp-scroll min-h-0">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#334155]">
                <th className="py-1.5 pr-2">Node / Service</th>
                <th className="py-1.5 px-2">Frequency</th>
                <th className="py-1.5 px-2">Modulation</th>
                <th className="py-1.5 px-2">SNR (dB)</th>
                <th className="py-1.5 px-2">Status</th>
                <th className="py-1.5 pl-2">Demodulated Data / Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11.5px]">
              {overviewRows.map((row) => {
                const pillStyle =
                  row.status === 'Locked'
                    ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                    : row.status === 'Demodulating'
                    ? 'bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]'
                    : row.status === 'Weak'
                    ? 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
                    : 'bg-slate-100 text-slate-600 border-slate-200';
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2 pr-2 font-medium text-[#0F172A] whitespace-nowrap">
                      {row.nodeService}
                    </td>
                    <td className="py-2 px-2 font-mono-tabular text-[#334155] whitespace-nowrap">
                      {row.frequencyMhz}
                    </td>
                    <td className="py-2 px-2 text-[#475569] whitespace-nowrap">
                      {row.modulation}
                    </td>
                    <td className="py-2 px-2 font-mono-tabular text-[#0F172A] whitespace-nowrap">
                      {row.snrDb.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-[1px] rounded-full text-[10.5px] font-semibold border ${pillStyle}`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2 pl-2 font-mono-tabular text-[11px] text-[#334155] truncate max-w-[230px]">
                      {row.metadata}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
