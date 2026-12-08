import React, { useEffect, useRef, useState } from 'react';
import { AudioWaveform, BarChart2, ListFilter, RefreshCw, Usb, X } from 'lucide-react';
import { SignalOverviewRow } from '../../types/dsp';

interface BottomDockProps {
  centerFreqHz: number;
  sampleRateHz: number;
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
  isPlaying,
  hardwareConnected,
  fftSmoothing,
  waterfallPalette,
  telemetryRef,
  overviewRows,
  onRefreshOverview,
  onOpenHardwareModal,
}) => {
  const [showWaterfall, setShowWaterfall] = useState(true);
  const [showFftDbm, setShowFftDbm] = useState(true);
  const [dockVisible, setDockVisible] = useState(true);
  const [hoverInfo, setHoverInfo] = useState<{ freqMhz: string; dbm: string } | null>(null);

  const fftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waterfallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedFftRef = useRef<Float32Array>(new Float32Array(2048).fill(-105));

  useEffect(() => {
    if (!dockVisible) return;
    let rafId = 0;

    const spanRatio = Math.min(1, 500000 / sampleRateHz);
    const startBin = Math.floor(1024 - 1024 * spanRatio);
    const endBin = Math.ceil(1024 + 1024 * spanRatio);
    const binCount = Math.max(64, endBin - startBin);

    const drawFrame = () => {
      const raw = telemetryRef.current.fftDbm;
      const smooth = smoothedFftRef.current;
      const alpha = 1 - fftSmoothing;
      if (hardwareConnected && isPlaying) {
        for (let i = 0; i < 2048; i++) {
          smooth[i] = smooth[i] * fftSmoothing + raw[i] * alpha;
        }
      }

      const fftCanvas = fftCanvasRef.current;
      if (fftCanvas && showFftDbm) {
        const ctx = fftCanvas.getContext('2d');
        if (ctx) {
          const w = fftCanvas.width;
          const h = fftCanvas.height;
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, 0, w, h);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
          for (let gy = 1; gy <= 3; gy++) {
            const y = (h * gy) / 4;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }
          for (let gx = 1; gx <= 5; gx++) {
            const x = (w * gx) / 6;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }

          if (hardwareConnected) {
            ctx.beginPath();
            for (let px = 0; px < w; px++) {
              const bin = startBin + Math.floor((px / (w - 1)) * (binCount - 1));
              const db = smooth[bin];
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
          wctx.drawImage(wfCanvas, 0, 0, w, h - 1, 0, 1, w, h - 1);
          const rowImg = wctx.createImageData(w, 1);
          for (let px = 0; px < w; px++) {
            const bin = startBin + Math.floor((px / (w - 1)) * (binCount - 1));
            const norm = (smooth[bin] + 95) / 72;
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
  const spanMhz = Math.min(sampleRateHz, 500000) / 1e6;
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
    const spanRatio = Math.min(1, 500000 / sampleRateHz);
    const startBin = Math.floor(1024 - 1024 * spanRatio);
    const bin = Math.min(
      2047,
      Math.max(0, startBin + Math.floor(ratio * 2048 * spanRatio))
    );
    const dbm = smoothedFftRef.current[bin];
    setHoverInfo({ freqMhz: freq.toFixed(3), dbm: dbm.toFixed(1) });
  };

  return (
    <section className="h-[192px] w-full bg-[#F1F5F9] border-t border-[#E2E8F0] px-3 py-2 grid grid-cols-12 gap-3 shrink-0 z-30">
      {/* Left Dock Card: FFT Spectrum & Live Waterfall */}
      <div className="col-span-6 bg-[#FFFFFF] rounded-[12px] border border-[#E2E8F0] shadow-[0_2px_10px_rgba(15,23,42,0.03)] px-3 py-2 flex flex-col min-h-0">
        <div className="flex items-center justify-between pb-1.5 shrink-0">
          <div className="flex items-center gap-2">
            <AudioWaveform size={15} className="text-slate-600" />
            <h2 className="text-[12.5px] font-bold text-[#0F172A] tracking-[-0.01em]">
              FFT Spectrum & Live Waterfall
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowWaterfall((v) => !v)}
              className={`h-[22px] px-2 rounded-[6px] border text-[10.5px] font-medium flex items-center gap-1 transition-colors ${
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
              className={`h-[22px] px-2 rounded-[6px] border text-[10.5px] font-medium flex items-center gap-1 transition-colors ${
                showFftDbm
                  ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-white border-slate-200 text-slate-400'
              }`}
            >
              <AudioWaveform size={11} />
              <span>FFT dBm</span>
            </button>
            <button
              type="button"
              onClick={() => setDockVisible(false)}
              title="Minimize Dock"
              className="p-0.5 text-slate-400 hover:text-slate-700"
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
            <div className="relative flex-1 min-h-0 flex">
              <div className="w-[38px] flex flex-col justify-between py-0.5 pr-1 text-right text-[9px] font-mono-tabular text-slate-400 shrink-0 select-none">
                <span>-20</span>
                <span>-60</span>
                <span>-100</span>
              </div>
              <div className="relative flex-1 flex flex-col min-h-0">
                <canvas
                  ref={fftCanvasRef}
                  width={620}
                  height={66}
                  onMouseMove={handleSpectrumHover}
                  onMouseLeave={() => setHoverInfo(null)}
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
            <div className="flex h-[44px] shrink-0">
              <div className="w-[38px] shrink-0" />
              <canvas
                ref={waterfallCanvasRef}
                width={620}
                height={44}
                className="flex-1 h-full rounded-[4px] block"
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
              className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw size={12} />
            </button>
            <button
              type="button"
              onClick={() => setDockVisible(false)}
              title="Minimize Dock"
              className="p-0.5 text-slate-400 hover:text-slate-700"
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
