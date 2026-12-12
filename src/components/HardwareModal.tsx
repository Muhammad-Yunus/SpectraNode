import React, { useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileAudio,
  Radio,
  RotateCcw,
  Terminal,
  Usb,
  X,
  Zap,
} from 'lucide-react';
import { HardwareDiagnostics, RtlDirectSamplingMode } from '../types/dsp';

interface HardwareModalProps {
  open: boolean;
  diagnostics: HardwareDiagnostics;
  pairingBusy: boolean;
  ppmCorrection: number;
  directSamplingMode: RtlDirectSamplingMode;
  biasTeeEnabled: boolean;
  onClose: () => void;
  onPairWebUsb: () => void;
  onDisconnect: () => void;
  onReSync: () => void;
  onChangePpm: (ppm: number) => void;
  onChangeDirectSampling: (mode: RtlDirectSamplingMode) => void;
  onChangeBiasTee: (enabled: boolean) => void;
  onLoadCu8Capture: (file: File) => void;
}

export const HardwareModal: React.FC<HardwareModalProps> = ({
  open,
  diagnostics,
  pairingBusy,
  ppmCorrection,
  directSamplingMode,
  biasTeeEnabled,
  onClose,
  onPairWebUsb,
  onDisconnect,
  onReSync,
  onChangePpm,
  onChangeDirectSampling,
  onChangeBiasTee,
  onLoadCu8Capture,
}) => {
  const cu8InputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const statusLabel =
    diagnostics.state === 'connected'
      ? 'WebUSB Bulk IQ Streaming Active'
      : diagnostics.state === 'capture_file'
      ? `Streaming RTL-SDR Capture (${diagnostics.captureFileName || '.cu8'})`
      : diagnostics.state === 'connecting'
      ? 'Initializing RTL-SDR V3 (RTL2832U + R820T2)...'
      : 'Disconnected — No RTL2832U Device Paired';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[680px] max-h-[90vh] overflow-y-auto rounded-[16px] bg-white border border-[#E2E8F0] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between bg-[#F8FAFC]">
          <div className="flex items-center gap-2">
            <Usb size={17} className="text-[#2563EB] shrink-0" />
            <h2 className="text-[14px] font-bold text-[#0F172A]">
              RTL-SDR Blog V3 Hardware Interface (WebUSB RTL2832U)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-[12.5px]">
          {/* Hardware Diagnostics Card */}
          <div className="p-4 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 font-medium">Connection State</span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold text-right ${
                  diagnostics.connected ? 'text-[#15803D]' : 'text-amber-700'
                }`}
              >
                <CheckCircle2 size={14} className="shrink-0" />
                <span>{statusLabel}</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 font-medium">Hardware Device</span>
              <span className="font-semibold text-[#0F172A] font-mono-tabular">
                {diagnostics.deviceName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 font-medium">Tuner IC</span>
              <span className="font-semibold text-[#0F172A]">{diagnostics.tunerChip}</span>
            </div>
            {diagnostics.usbVendorId !== undefined && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 font-medium">USB VID : PID / Endpoint</span>
                <span className="font-mono-tabular text-[#0F172A]">
                  0x{diagnostics.usbVendorId.toString(16).padStart(4, '0')} : 0x
                  {(diagnostics.usbProductId || 0).toString(16).padStart(4, '0')} (EP{' '}
                  {diagnostics.endpointNumber ?? 1} IN)
                </span>
              </div>
            )}
            {diagnostics.state === 'connected' && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">Tuner PLL Lock</span>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      diagnostics.pllLocked ? 'text-[#15803D]' : 'text-amber-700'
                    }`}
                  >
                    {diagnostics.pllLocked ? 'Locked (VCO Synched)' : 'Unlocked / Checking'}
                  </span>
                </div>
                {diagnostics.adcSummary && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500 font-medium">Raw 8-bit IQ ADC</span>
                    <span className="font-mono-tabular text-[#0F172A]">
                      {diagnostics.adcSummary}
                    </span>
                  </div>
                )}
              </>
            )}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
              <span className="text-slate-500 font-medium">
                Crystal Frequency Correction (PPM)
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={-200}
                  max={200}
                  value={ppmCorrection}
                  onChange={(e) => onChangePpm(Number(e.target.value) || 0)}
                  className="w-16 px-2 py-1 rounded border border-slate-300 bg-white text-right font-mono-tabular text-[12px]"
                />
                <span className="text-[11px] text-slate-500 font-mono-tabular">ppm</span>
              </div>
            </div>

            {/* RTL-SDR Blog V3 Direct Sampling (HF < 24 MHz) */}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
              <div className="flex items-center gap-1.5">
                <Radio size={13.5} className="text-indigo-600 shrink-0" />
                <div>
                  <div className="text-slate-700 font-medium">Direct Sampling (HF 0.5–28 MHz)</div>
                  <div className="text-[10.5px] text-slate-500">
                    Use Q-Branch for RTL-SDR Blog V3 HF reception below 24 MHz
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 p-0.5 rounded-[8px] bg-slate-200/70 shrink-0">
                {(
                  [
                    { id: 'off', label: 'Disabled' },
                    { id: 'q_branch', label: 'Q-Branch (V3)' },
                    { id: 'i_branch', label: 'I-Branch' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeDirectSampling(opt.id)}
                    className={`px-2 py-1 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer ${
                      directSamplingMode === opt.id
                        ? 'bg-white text-indigo-700 font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* RTL-SDR Blog V3 4.5V Bias-T GPIO 0 */}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
              <div className="flex items-center gap-1.5">
                <Zap size={13.5} className={biasTeeEnabled ? 'text-amber-500 shrink-0' : 'text-slate-400 shrink-0'} />
                <div>
                  <div className="text-slate-700 font-medium">4.5V Bias-T Power (GPIO 0)</div>
                  <div className="text-[10.5px] text-slate-500">
                    Powers active LNAs / ADS-B / NOAA antennas over coax (enable only for active antennas)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onChangeBiasTee(!biasTeeEnabled)}
                className={`px-3 py-1 rounded-[8px] border text-[11.5px] font-semibold transition-colors cursor-pointer shrink-0 ${
                  biasTeeEnabled
                    ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {biasTeeEnabled ? 'Bias-T ON (4.5V)' : 'Bias-T OFF'}
              </button>
            </div>
          </div>

          {diagnostics.errorTitle && (
            <div className="p-3.5 rounded-[12px] bg-amber-50 border border-amber-200 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-amber-900">
                <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                <span>{diagnostics.errorTitle}</span>
              </div>
              <p className="text-[11.5px] text-amber-800">{diagnostics.errorDetail}</p>
              {diagnostics.errorTip && (
                <p className="text-[11px] text-amber-900/90 font-medium pt-0.5">
                  Tip: {diagnostics.errorTip}
                </p>
              )}
            </div>
          )}

          {/* OS Driver Instructions */}
          <div className="p-4 rounded-[12px] border border-slate-200 bg-white space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-[#0F172A] text-[12px]">
              <Terminal size={14} className="text-slate-500 shrink-0" />
              <span>OS USB Driver Configuration (Required for Direct WebUSB)</span>
            </div>
            <ul className="space-y-1.5 text-[11px] text-slate-600 list-disc pl-4 leading-relaxed">
              <li>
                <strong className="text-slate-800">Windows (Zadig):</strong> Open{' '}
                <span className="font-mono-tabular">Zadig</span>, enable{' '}
                <em>List All Devices</em>, select{' '}
                <span className="font-mono-tabular">Bulk-In, Interface (Interface 0)</span>{' '}
                (VID <span className="font-mono-tabular">0x0BDA</span> / PID{' '}
                <span className="font-mono-tabular">0x2838</span>), and replace the driver with{' '}
                <strong className="text-slate-800">WinUSB</strong>.
              </li>
              <li>
                <strong className="text-slate-800">Linux (DVB-T Unload):</strong> Detach the
                kernel DVB driver so Chromium can claim Interface 0:{' '}
                <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono-tabular">
                  sudo rmmod dvb_usb_rtl28xxu rtl2832
                </code>
              </li>
              <li>
                <strong className="text-slate-800">macOS:</strong> Close any running SDR tools (
                <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono-tabular">
                  rtl_tcp
                </code>
                , GQRX, CubicSDR) so the USB interface is free for Chromium WebUSB.
              </li>
            </ul>
          </div>

          <input
            ref={cu8InputRef}
            type="file"
            accept=".cu8,.iq,.bin,.raw"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onLoadCu8Capture(file);
                e.target.value = '';
              }
            }}
          />

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => cu8InputRef.current?.click()}
                title="Stream a genuine 8-bit unsigned IQ file captured by rtl_sdr (.cu8)"
                className="h-[34px] px-3 rounded-[9px] border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium text-[12px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileAudio size={13.5} className="text-slate-500 shrink-0" />
                <span>Load .cu8 Capture</span>
              </button>

              {diagnostics.connected && (
                <>
                  <button
                    type="button"
                    onClick={onReSync}
                    title="Reset DSP Buffers & Re-Sync RTL-SDR Tuner"
                    className="h-[34px] px-3 rounded-[9px] border border-[#C7D2FE] bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#3730A3] font-semibold text-[12px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw size={13} className="shrink-0" />
                    <span>Re-Sync V3</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDisconnect}
                    className="h-[34px] px-3 rounded-[9px] border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[12px] inline-flex items-center transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Disconnect
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onPairWebUsb}
              disabled={pairingBusy}
              className="h-[34px] px-3.5 rounded-[9px] bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-[12px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Usb size={13.5} className="shrink-0" />
              <span>{pairingBusy ? 'Opening USB Chooser...' : 'Pair RTL-SDR via WebUSB'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
