import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { NODE_CATALOG_BY_KIND } from '../data/nodeCatalog';
import { getPortAcceptedTypes } from '../dsp/dagValidator';
import {
  DagAnalysisResult,
  DspNode,
  DspNodeParams,
  DspWire,
  GeoTrackerSnapshot,
  HardwareDiagnostics,
  RdsDecodedFrame,
  RtlDirectSamplingMode,
  ToneDecoderSnapshot,
} from '../types/dsp';

interface BlockPropertiesDrawerProps {
  node: DspNode | null;
  nodes: DspNode[];
  wires: DspWire[];
  dagAnalysis: DagAnalysisResult;
  centerFreqHz: number;
  sampleRateHz: number;
  rfGainDb: number | 'auto';
  ppmCorrection: number;
  directSamplingMode: RtlDirectSamplingMode;
  biasTeeEnabled: boolean;
  bandwidthHz: number;
  centerOffsetHz: number;
  hardwareDiagnostics: HardwareDiagnostics;
  rdsState: RdsDecodedFrame;
  trackerState: GeoTrackerSnapshot;
  toneSnapshot: ToneDecoderSnapshot;
  lastSnrDb: number;
  recordedBytes: number;
  wavBytes: number;
  aptImageLines: number;
  onClose: () => void;
  onSelectNode: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onUpdateNodeParams: (id: string, patch: Partial<DspNodeParams>) => void;
  onChangeFreqHz: (hz: number) => void;
  onChangeSampleRate: (hz: number) => void;
  onChangeGain: (gain: number | 'auto') => void;
  onChangePpm: (ppm: number) => void;
  onChangeDirectSampling: (mode: RtlDirectSamplingMode) => void;
  onChangeBiasTee: (enabled: boolean) => void;
  onDownloadWav: () => void;
  onClearWav: () => void;
  onDownloadAptPng: () => void;
  onSelectPfbChannel: (nodeId: string, chIndex: number, offsetHz: number) => void;
  onOpenHardwareModal: () => void;
}

function ParamSlider({
  label,
  valueLabel,
  min,
  max,
  step = 1,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (val: number) => void;
}) {
  const span = Math.max(1e-9, max - min);
  const clamped = Math.max(min, Math.min(max, value));
  const pct = Math.max(0, Math.min(100, ((clamped - min) / span) * 100));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11.5px]">
        <span className="text-slate-600">{label}</span>
        <span className="font-mono-tabular font-semibold text-slate-900">{valueLabel}</span>
      </div>
      <div className="relative h-5 flex items-center">
        <div className="w-full h-[5px] rounded-full bg-slate-200 border border-slate-300/60 overflow-hidden pointer-events-none">
          <div
            className="h-full bg-indigo-500 rounded-full"
            style={{ width: `${pct}%` }}
          />
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamped}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ background: 'transparent' }}
          className="absolute inset-0 w-full h-full dsp-slider-indigo dsp-slider-overlay bg-transparent!"
          aria-label={label}
        />
      </div>
    </div>
  );
}

function SegmentedChoices<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ label: string; value: T }>;
  value: T;
  onChange: (val: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11.5px] text-slate-600">{label}</div>
      <div className="flex items-center gap-1 p-1 rounded-[8px] bg-slate-100">
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`flex-1 py-1 px-1.5 rounded-[6px] text-[11px] font-mono-tabular transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white text-slate-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const BlockPropertiesDrawer: React.FC<BlockPropertiesDrawerProps> = ({
  node,
  nodes,
  wires,
  dagAnalysis,
  centerFreqHz,
  sampleRateHz,
  rfGainDb,
  ppmCorrection,
  directSamplingMode,
  biasTeeEnabled,
  bandwidthHz,
  centerOffsetHz,
  hardwareDiagnostics,
  rdsState,
  trackerState,
  toneSnapshot,
  lastSnrDb,
  recordedBytes,
  wavBytes,
  aptImageLines,
  onClose,
  onSelectNode,
  onDeleteNode,
  onUpdateNodeParams,
  onChangeFreqHz,
  onChangeSampleRate,
  onChangeGain,
  onChangePpm,
  onChangeDirectSampling,
  onChangeBiasTee,
  onDownloadWav,
  onClearWav,
  onDownloadAptPng,
  onSelectPfbChannel,
  onOpenHardwareModal,
}) => {
  if (!node) return null;

  const catalogMeta = NODE_CATALOG_BY_KIND.get(node.kind);
  const nodeIssues = dagAnalysis.nodeIssues[node.id] ?? [];
  const incomingWires = wires.filter((w) => w.targetNodeId === node.id);
  const outgoingWires = wires.filter((w) => w.sourceNodeId === node.id);
  const p = node.params;
  const update = (patch: Partial<DspNodeParams>) => onUpdateNodeParams(node.id, patch);

  const supportsBypass =
    node.kind !== 'rtl_source' &&
    node.kind !== 'audio_sink' &&
    node.kind !== 'fft_waterfall' &&
    node.kind !== 'iq_recorder' &&
    node.kind !== 'rds_decoder' &&
    node.kind !== 's_meter' &&
    node.kind !== 'geo_map_tracker';

  // Detect FFT source mode when inspecting fft_waterfall or spectrum_averaging
  let detectedFftMode: 'audio' | 'channel_iq' | 'rf_iq' = 'rf_iq';
  if (node.kind === 'fft_waterfall' || node.kind === 'spectrum_averaging') {
    const inc = incomingWires.find((w) => !dagAnalysis.invalidWireIds.has(w.id));
    const drv = inc ? nodes.find((n) => n.id === inc.sourceNodeId) : null;
    const drvPort = drv?.outputs.find((o) => !inc || o.id === inc.sourcePortId);
    if (drvPort?.signalType === 'audio') detectedFftMode = 'audio';
    else if (
      drv?.kind === 'freq_xlating_fir' ||
      drv?.kind === 'squelch' ||
      drv?.kind === 'ddc_mixer' ||
      drv?.kind === 'cic_filter' ||
      drv?.kind === 'pfb_channelizer'
    ) {
      detectedFftMode = 'channel_iq';
    }
  }

  return (
    <aside
      onMouseDown={(e) => e.stopPropagation()}
      className="w-[330px] h-full shrink-0 bg-white border-l border-[#E2E8F0] flex flex-col z-30 select-text"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-start justify-between gap-2 bg-[#F8FAFC]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <SlidersHorizontal size={12} className="text-indigo-600 shrink-0" />
            <span className="capitalize">{node.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular truncate">{node.kind}</span>
          </div>
          <h2 className="text-[14px] font-bold text-[#0F172A] truncate mt-0.5">{node.title}</h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {node.kind !== 'rtl_source' && (
            <button
              type="button"
              onClick={() => onDeleteNode(node.id)}
              title="Remove block from graph"
              className="p-1.5 rounded-[7px] text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Block Properties"
            className="p-1.5 rounded-[7px] text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto dsp-scroll divide-y divide-slate-100">
        {/* Section 1: Summary & Bypass */}
        <div className="p-4 space-y-3">
          <p className="text-[11.5px] text-slate-600 leading-relaxed">
            {catalogMeta?.engineeringSummary ??
              'Hardware-driven WebUSB RTL2832U / R820T2 complex IQ source block.'}
          </p>

          {supportsBypass && (
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[11.5px] font-medium text-slate-700">Processing State</span>
              <button
                type="button"
                onClick={() => update({ bypassed: !p.bypassed })}
                className={`px-3 py-1 rounded-[7px] text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  p.bypassed
                    ? 'bg-slate-100 border-slate-300 text-slate-600'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                {p.bypassed ? 'Bypassed' : 'Active'}
              </button>
            </div>
          )}

          {nodeIssues.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              {nodeIssues.map((issue) => (
                <div
                  key={issue.id}
                  className={`p-2 rounded-[8px] border text-[11px] flex items-start gap-1.5 ${
                    issue.severity === 'error'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {issue.severity === 'error' ? (
                    <AlertCircle size={13} className="shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                  )}
                  <span className="leading-snug">{issue.message}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-700">
              <CheckCircle2 size={13} />
              <span>Block valid in active DAG pipeline</span>
            </div>
          )}
        </div>

        {/* Section 2: Detailed Parameters (Beyond Canvas Card) */}
        <div className="p-4 space-y-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Detailed Parameters
          </div>

          {node.kind === 'rtl_source' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-slate-600">Center Frequency</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {(centerFreqHz / 1e6).toFixed(6)} MHz
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-[11.5px] text-slate-600">Tune Frequency (Hz)</span>
                <input
                  type="number"
                  min={directSamplingMode !== 'off' ? 500000 : 24000000}
                  max={1766000000}
                  step={1000}
                  value={centerFreqHz}
                  onChange={(e) => onChangeFreqHz(Number(e.target.value) || centerFreqHz)}
                  className="w-full h-8 px-2.5 rounded-[7px] border border-slate-200 font-mono-tabular text-[12px] text-slate-900"
                />
              </div>
              <SegmentedChoices
                label="ADC Sample Rate"
                value={sampleRateHz}
                onChange={(v) => onChangeSampleRate(v)}
                options={[
                  { label: '1.024M', value: 1024000 },
                  { label: '1.8M', value: 1800000 },
                  { label: '2.048M', value: 2048000 },
                  { label: '2.4M', value: 2400000 },
                ]}
              />
              <SegmentedChoices
                label="Direct Sampling (HF 0.5–28 MHz)"
                value={directSamplingMode}
                onChange={(v) => onChangeDirectSampling(v)}
                options={[
                  { label: 'Disabled', value: 'off' },
                  { label: 'Q-Branch V3', value: 'q_branch' },
                  { label: 'I-Branch', value: 'i_branch' },
                ]}
              />
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-slate-600">4.5V Bias-T (GPIO 0)</span>
                <button
                  type="button"
                  onClick={() => onChangeBiasTee(!biasTeeEnabled)}
                  className={`px-2.5 py-1 rounded-[7px] border text-[11px] font-semibold cursor-pointer ${
                    biasTeeEnabled
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-slate-100 border-slate-200 text-slate-600'
                  }`}
                >
                  {biasTeeEnabled ? 'ON (4.5V)' : 'OFF'}
                </button>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-slate-600">Tuner RF Gain</span>
                  <button
                    type="button"
                    onClick={() => onChangeGain(rfGainDb === 'auto' ? 28 : 'auto')}
                    className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    {rfGainDb === 'auto' ? 'Auto AGC (Switch Manual)' : 'Manual (Switch Auto)'}
                  </button>
                </div>
                {rfGainDb !== 'auto' && (
                  <ParamSlider
                    label="Manual Gain"
                    valueLabel={`${rfGainDb.toFixed(1)} dB`}
                    min={0}
                    max={49.6}
                    step={0.8}
                    value={rfGainDb}
                    onChange={(v) => onChangeGain(v)}
                  />
                )}
              </div>
              <ParamSlider
                label="Crystal Offset (PPM)"
                valueLabel={`${ppmCorrection} ppm`}
                min={-120}
                max={120}
                value={ppmCorrection}
                onChange={(v) => onChangePpm(v)}
              />
              <button
                type="button"
                onClick={onOpenHardwareModal}
                className="w-full py-2 px-3 rounded-[8px] border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11.5px] font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                Open WebUSB Hardware Diagnostics
              </button>
            </div>
          )}

          {node.kind === 'dc_agc' && (
            <div className="space-y-3">
              <ParamSlider
                label="Target AGC RMS Level"
                valueLabel={`${p.agcLevel ?? 54}%`}
                min={10}
                max={100}
                value={p.agcLevel ?? 54}
                onChange={(v) => update({ agcLevel: v })}
              />
              <SegmentedChoices
                label="AGC Attack / Decay Speed"
                value={p.agcMode ?? 'medium'}
                onChange={(v) => update({ agcMode: v })}
                options={[
                  { label: 'Fast', value: 'fast' },
                  { label: 'Medium', value: 'medium' },
                  { label: 'Slow', value: 'slow' },
                ]}
              />
              <ParamSlider
                label="DC Blocker IIR Pole (alpha)"
                valueLabel={(p.dcAlpha ?? 0.999).toFixed(4)}
                min={0.99}
                max={0.9995}
                step={0.0005}
                value={p.dcAlpha ?? 0.999}
                onChange={(v) => update({ dcAlpha: v })}
              />
            </div>
          )}

          {node.kind === 'dc_blocker' && (
            <ParamSlider
              label="IIR High-Pass Alpha"
              valueLabel={(p.dcAlpha ?? 0.999).toFixed(4)}
              min={0.99}
              max={0.9995}
              step={0.0005}
              value={p.dcAlpha ?? 0.999}
              onChange={(v) => update({ dcAlpha: v })}
            />
          )}

          {node.kind === 'iq_balancer' && (
            <div className="space-y-3">
              <ParamSlider
                label="I/Q Gain Imbalance"
                valueLabel={`${(p.iqGainImbalance ?? 0).toFixed(2)} dB`}
                min={-1.5}
                max={1.5}
                step={0.05}
                value={p.iqGainImbalance ?? 0}
                onChange={(v) => update({ iqGainImbalance: v })}
              />
              <ParamSlider
                label="Quadrature Phase Skew"
                valueLabel={`${(p.iqPhaseSkewDeg ?? 0).toFixed(1)} deg`}
                min={-15}
                max={15}
                step={0.5}
                value={p.iqPhaseSkewDeg ?? 0}
                onChange={(v) => update({ iqPhaseSkewDeg: v })}
              />
            </div>
          )}

          {node.kind === 'noise_blanker' && (
            <ParamSlider
              label="Impulse Gate Threshold"
              valueLabel={`${(p.nbThreshold ?? 4.5).toFixed(1)}x RMS`}
              min={2}
              max={12}
              step={0.5}
              value={p.nbThreshold ?? 4.5}
              onChange={(v) => update({ nbThreshold: v })}
            />
          )}

          {node.kind === 'freq_xlating_fir' && (
            <div className="space-y-3">
              <ParamSlider
                label="Passband Bandwidth"
                valueLabel={`${((p.bandwidthHz ?? bandwidthHz) / 1000).toFixed(1)} kHz`}
                min={12500}
                max={240000}
                step={2500}
                value={p.bandwidthHz ?? bandwidthHz}
                onChange={(v) => update({ bandwidthHz: v })}
              />
              <ParamSlider
                label="NCO Center Offset"
                valueLabel={`${((p.centerOffsetHz ?? centerOffsetHz) / 1000).toFixed(1)} kHz`}
                min={-240000}
                max={240000}
                step={2500}
                value={p.centerOffsetHz ?? centerOffsetHz}
                onChange={(v) => update({ centerOffsetHz: v })}
              />
              <SegmentedChoices
                label="FIR Kernel Tap Length"
                value={p.firTaps ?? 63}
                onChange={(v) => update({ firTaps: v })}
                options={[
                  { label: '31 Taps', value: 31 },
                  { label: '63 Taps', value: 63 },
                  { label: '127 Taps', value: 127 },
                ]}
              />
              <SegmentedChoices
                label="FIR Window Function"
                value={p.windowType ?? 'hamming'}
                onChange={(v) => update({ windowType: v })}
                options={[
                  { label: 'Hann', value: 'hann' },
                  { label: 'Hamming', value: 'hamming' },
                  { label: 'Blackman', value: 'blackman' },
                  { label: 'Kaiser', value: 'kaiser' },
                ]}
              />
            </div>
          )}

          {(node.kind === 'ddc_mixer' ||
            node.kind === 'duc_upconverter' ||
            node.kind === 'nco_oscillator' ||
            node.kind === 'cordic_rotator' ||
            node.kind === 'zoom_fft') && (
            <div className="space-y-3">
              <ParamSlider
                label="NCO Mixing Frequency"
                valueLabel={`${((p.ncoFreqHz ?? 0) / 1000).toFixed(1)} kHz`}
                min={-500000}
                max={500000}
                step={1000}
                value={p.ncoFreqHz ?? 0}
                onChange={(v) => update({ ncoFreqHz: v })}
              />
              {node.kind === 'ddc_mixer' && (
                <SegmentedChoices
                  label="Decimation Ratio"
                  value={p.decimationFactor ?? 8}
                  onChange={(v) => update({ decimationFactor: v })}
                  options={[
                    { label: '÷2', value: 2 },
                    { label: '÷4', value: 4 },
                    { label: '÷8', value: 8 },
                    { label: '÷16', value: 16 },
                  ]}
                />
              )}
              {node.kind === 'duc_upconverter' && (
                <SegmentedChoices
                  label="Interpolation Factor"
                  value={p.interpolationFactor ?? 4}
                  onChange={(v) => update({ interpolationFactor: v })}
                  options={[
                    { label: '×2', value: 2 },
                    { label: '×4', value: 4 },
                    { label: '×8', value: 8 },
                  ]}
                />
              )}
              {node.kind === 'zoom_fft' && (
                <ParamSlider
                  label="Zoom Span"
                  valueLabel={`${p.zoomSpanKhz ?? 50} kHz`}
                  min={5}
                  max={250}
                  step={5}
                  value={p.zoomSpanKhz ?? 50}
                  onChange={(v) => update({ zoomSpanKhz: v })}
                />
              )}
            </div>
          )}

          {node.kind === 'cic_filter' && (
            <div className="space-y-3">
              <SegmentedChoices
                label="Cascaded Stages (N)"
                value={p.cicStages ?? 3}
                onChange={(v) => update({ cicStages: v })}
                options={[
                  { label: '1', value: 1 },
                  { label: '2', value: 2 },
                  { label: '3', value: 3 },
                  { label: '4', value: 4 },
                  { label: '5', value: 5 },
                ]}
              />
              <SegmentedChoices
                label="Decimation Rate (R)"
                value={p.decimationFactor ?? 8}
                onChange={(v) => update({ decimationFactor: v })}
                options={[
                  { label: '÷2', value: 2 },
                  { label: '÷4', value: 4 },
                  { label: '÷8', value: 8 },
                  { label: '÷16', value: 16 },
                ]}
              />
            </div>
          )}

          {node.kind === 'decimation' && (
            <SegmentedChoices
              label="Downsample Factor (M)"
              value={p.decimationFactor ?? 4}
              onChange={(v) => update({ decimationFactor: v })}
              options={[
                { label: '÷2', value: 2 },
                { label: '÷4', value: 4 },
                { label: '÷8', value: 8 },
                { label: '÷16', value: 16 },
              ]}
            />
          )}

          {node.kind === 'interpolation' && (
            <SegmentedChoices
              label="Upsample Factor (L)"
              value={p.interpolationFactor ?? 4}
              onChange={(v) => update({ interpolationFactor: v })}
              options={[
                { label: '×2', value: 2 },
                { label: '×4', value: 4 },
                { label: '×8', value: 8 },
              ]}
            />
          )}

          {node.kind === 'resampler_farrow' && (
            <ParamSlider
              label="Fractional Ratio"
              valueLabel={`${(p.resampleRatio ?? 1.0).toFixed(3)}x`}
              min={0.25}
              max={4.0}
              step={0.025}
              value={p.resampleRatio ?? 1.0}
              onChange={(v) => update({ resampleRatio: v })}
            />
          )}

          {node.kind === 'pfb_channelizer' && (() => {
            const m = p.pfbChannels ?? 8;
            const selectedCh = p.pfbSelectedChannel ?? Math.floor(m / 2);
            const stepHz = sampleRateHz / m;
            return (
              <div className="space-y-3">
                <SegmentedChoices
                  label="Polyphase Channels (M)"
                  value={m}
                  onChange={(v) => update({ pfbChannels: v })}
                  options={[
                    { label: '4 ch', value: 4 },
                    { label: '8 ch', value: 8 },
                    { label: '16 ch', value: 16 },
                  ]}
                />
                <ParamSlider
                  label="Sub-Channel Width"
                  valueLabel={`${((p.bandwidthHz ?? 25000) / 1000).toFixed(1)} kHz`}
                  min={6250}
                  max={100000}
                  step={6250}
                  value={p.bandwidthHz ?? 25000}
                  onChange={(v) => update({ bandwidthHz: v })}
                />
                <div className="space-y-1.5">
                  <div className="text-[11px] text-slate-500">
                    Click Sub-Channel to Monitor Offset
                  </div>
                  <div className="space-y-1 max-h-[160px] overflow-y-auto dsp-scroll">
                    {Array.from({ length: m }, (_, idx) => {
                      const offsetHz = Math.round((idx - (m - 1) / 2) * stepHz);
                      const dbm = toneSnapshot.pfbChannelDbm[idx] ?? -105;
                      const pct = Math.max(4, Math.min(100, ((dbm + 105) / 80) * 100));
                      const active = selectedCh === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onSelectPfbChannel(node.id, idx, offsetHz)}
                          className={`w-full px-2 py-1 rounded-[6px] border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-indigo-50 border-indigo-300'
                              : 'bg-slate-50 border-slate-200 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] font-mono-tabular mb-0.5">
                            <span className="font-semibold text-slate-800">
                              Ch {idx} ({offsetHz >= 0 ? '+' : ''}
                              {(offsetHz / 1000).toFixed(0)} kHz)
                            </span>
                            <span className="text-slate-600">{dbm.toFixed(1)} dBm</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                active ? 'bg-indigo-600' : 'bg-sky-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {(node.kind === 'windowing' || node.kind === 'fft_ifft') && (
            <div className="space-y-3">
              <SegmentedChoices
                label="Taper Window"
                value={p.windowType ?? 'hann'}
                onChange={(v) => update({ windowType: v })}
                options={[
                  { label: 'Hann', value: 'hann' },
                  { label: 'Hamming', value: 'hamming' },
                  { label: 'Blackman', value: 'blackman' },
                  { label: 'Kaiser', value: 'kaiser' },
                ]}
              />
              {node.kind === 'fft_ifft' && (
                <SegmentedChoices
                  label="Transform Size (N)"
                  value={p.fftSize ?? 2048}
                  onChange={(v) => update({ fftSize: v })}
                  options={[
                    { label: '512', value: 512 },
                    { label: '1024', value: 1024 },
                    { label: '2048', value: 2048 },
                    { label: '4096', value: 4096 },
                  ]}
                />
              )}
            </div>
          )}

          {node.kind === 'notch_filter' && (
            <div className="space-y-3">
              <ParamSlider
                label="Notch Center Frequency"
                valueLabel={`${p.notchFreqHz ?? 1000} Hz`}
                min={100}
                max={18000}
                step={50}
                value={p.notchFreqHz ?? 1000}
                onChange={(v) => update({ notchFreqHz: v })}
              />
              <ParamSlider
                label="Notch Q-Factor"
                valueLabel={`Q ${(p.notchQ ?? 18).toFixed(0)}`}
                min={2}
                max={50}
                value={p.notchQ ?? 18}
                onChange={(v) => update({ notchQ: v })}
              />
            </div>
          )}

          {node.kind === 'squelch' && (
            <div className="space-y-3">
              <ParamSlider
                label="Gate Threshold"
                valueLabel={`${p.thresholdDb ?? -48} dBm`}
                min={-95}
                max={-15}
                value={p.thresholdDb ?? -48}
                onChange={(v) => update({ thresholdDb: v })}
              />
              <ParamSlider
                label="Squelch Hysteresis"
                valueLabel={`${p.squelchHysteresisDb ?? 3} dB`}
                min={1}
                max={8}
                value={p.squelchHysteresisDb ?? 3}
                onChange={(v) => update({ squelchHysteresisDb: v })}
              />
            </div>
          )}

          {node.kind === 'bfo_oscillator' && (
            <ParamSlider
              label="BFO Pitch Offset"
              valueLabel={`${(p.bfoOffsetHz ?? 700) >= 0 ? '+' : ''}${p.bfoOffsetHz ?? 700} Hz`}
              min={-3000}
              max={3000}
              step={50}
              value={p.bfoOffsetHz ?? 700}
              onChange={(v) => update({ bfoOffsetHz: v })}
            />
          )}

          {(node.kind === 'wbfm_demod' ||
            node.kind === 'nfm_demod' ||
            node.kind === 'quadrature_demod' ||
            node.kind === 'fm_deemphasis' ||
            node.kind === 'stereo_decoder') && (
            <div className="space-y-3">
              {node.kind !== 'fm_deemphasis' && node.kind !== 'stereo_decoder' && (
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-slate-600">Demodulator Audio</span>
                  <button
                    type="button"
                    onClick={() => update({ demodEnabled: !(p.demodEnabled ?? true) })}
                    className={`px-2.5 py-1 rounded-[7px] border text-[11px] font-semibold cursor-pointer ${
                      p.demodEnabled
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    {p.demodEnabled ? 'Enabled' : 'Muted'}
                  </button>
                </div>
              )}
              <SegmentedChoices
                label="FM De-Emphasis Time Constant"
                value={p.deEmphasisUs ?? 75}
                onChange={(v) => update({ deEmphasisUs: v })}
                options={[
                  { label: 'Flat (0µs)', value: 0 },
                  { label: '50µs EU/ID', value: 50 },
                  { label: '75µs US', value: 75 },
                ]}
              />
              {(node.kind === 'wbfm_demod' || node.kind === 'stereo_decoder') && (
                <SegmentedChoices
                  label="Multiplex Output"
                  value={p.stereoMode ?? true ? 'stereo' : 'mono'}
                  onChange={(v) => update({ stereoMode: v === 'stereo' })}
                  options={[
                    { label: 'Mono L+R', value: 'mono' },
                    { label: 'Stereo MPX', value: 'stereo' },
                  ]}
                />
              )}
              {(node.kind === 'nfm_demod' || node.kind === 'quadrature_demod') && (
                <SegmentedChoices
                  label="Peak FM Deviation"
                  value={p.nfmDeviationHz ?? 5000}
                  onChange={(v) => update({ nfmDeviationHz: v })}
                  options={[
                    { label: '±2.5 kHz', value: 2500 },
                    { label: '±5.0 kHz', value: 5000 },
                    { label: '±12.5 kHz', value: 12500 },
                  ]}
                />
              )}
            </div>
          )}

          {(node.kind === 'am_demod' ||
            node.kind === 'sam_demod' ||
            node.kind === 'envelope_detector' ||
            node.kind === 'ssb_weaver_demod') && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-slate-600">Demodulator Audio</span>
                <button
                  type="button"
                  onClick={() => update({ demodEnabled: !(p.demodEnabled ?? true) })}
                  className={`px-2.5 py-1 rounded-[7px] border text-[11px] font-semibold cursor-pointer ${
                    p.demodEnabled
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-slate-100 border-slate-200 text-slate-600'
                  }`}
                >
                  {p.demodEnabled ? 'Enabled' : 'Muted'}
                </button>
              </div>
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-slate-600">Audio AGC</span>
                <button
                  type="button"
                  onClick={() => update({ amAgcEnabled: !(p.amAgcEnabled ?? true) })}
                  className={`px-2.5 py-1 rounded-[7px] border text-[11px] font-semibold cursor-pointer ${
                    p.amAgcEnabled ?? true
                      ? 'bg-violet-50 border-violet-200 text-violet-700'
                      : 'bg-slate-100 border-slate-200 text-slate-600'
                  }`}
                >
                  {p.amAgcEnabled ?? true ? 'On' : 'Off'}
                </button>
              </div>
              {node.kind === 'sam_demod' && (
                <ParamSlider
                  label="Carrier PLL Loop BW"
                  valueLabel={`${p.samPllBwHz ?? 120} Hz`}
                  min={20}
                  max={400}
                  step={10}
                  value={p.samPllBwHz ?? 120}
                  onChange={(v) => update({ samPllBwHz: v })}
                />
              )}
              {node.kind === 'ssb_weaver_demod' && (
                <SegmentedChoices
                  label="Single Sideband"
                  value={p.ssbSideband ?? 'USB'}
                  onChange={(v) => update({ ssbSideband: v })}
                  options={[
                    { label: 'USB (Upper)', value: 'USB' },
                    { label: 'LSB (Lower)', value: 'LSB' },
                  ]}
                />
              )}
            </div>
          )}

          {node.kind === 'audio_filter' && (
            <div className="space-y-3">
              <SegmentedChoices
                label="High-Pass Cutoff"
                value={p.audioHpfHz ?? 300}
                onChange={(v) => update({ audioHpfHz: v })}
                options={[
                  { label: 'Bypass', value: 0 },
                  { label: '100 Hz', value: 100 },
                  { label: '300 Hz', value: 300 },
                ]}
              />
              <SegmentedChoices
                label="Low-Pass Cutoff"
                value={p.audioLpfHz ?? 3400}
                onChange={(v) => update({ audioLpfHz: v })}
                options={[
                  { label: '3.4 kHz', value: 3400 },
                  { label: '8.0 kHz', value: 8000 },
                  { label: '15 kHz', value: 15000 },
                ]}
              />
              <ParamSlider
                label="Output Gain Trim"
                valueLabel={`${(p.audioGainDb ?? 0) > 0 ? '+' : ''}${p.audioGainDb ?? 0} dB`}
                min={-12}
                max={12}
                value={p.audioGainDb ?? 0}
                onChange={(v) => update({ audioGainDb: v })}
              />
            </div>
          )}

          {(node.kind === 'digital_nr' || node.kind === 'wiener_nr') && (
            <ParamSlider
              label="Noise Suppression Strength"
              valueLabel={`${p.nrStrength ?? 50}%`}
              min={0}
              max={100}
              step={5}
              value={p.nrStrength ?? 50}
              onChange={(v) => update({ nrStrength: v })}
            />
          )}

          {node.kind === 'cw_peak_filter' && (
            <div className="space-y-3">
              <ParamSlider
                label="CW Resonant Pitch"
                valueLabel={`${p.cwPeakFreqHz ?? 700} Hz`}
                min={400}
                max={1200}
                step={25}
                value={p.cwPeakFreqHz ?? 700}
                onChange={(v) => update({ cwPeakFreqHz: v })}
              />
              <ParamSlider
                label="Filter Selectivity (Q)"
                valueLabel={`Q ${p.cwPeakQ ?? 10}`}
                min={2}
                max={20}
                value={p.cwPeakQ ?? 10}
                onChange={(v) => update({ cwPeakQ: v })}
              />
            </div>
          )}

          {node.kind === 'vad_detector' && (
            <ParamSlider
              label="Speech Gate Threshold"
              valueLabel={`${p.vadThresholdDb ?? -42} dBFS`}
              min={-70}
              max={-20}
              value={p.vadThresholdDb ?? -42}
              onChange={(v) => update({ vadThresholdDb: v })}
            />
          )}

          {node.kind === 'audio_limiter' && (
            <ParamSlider
              label="Peak Output Ceiling"
              valueLabel={`${p.limiterCeilingDb ?? -2} dBFS`}
              min={-12}
              max={0}
              value={p.limiterCeilingDb ?? -2}
              onChange={(v) => update({ limiterCeilingDb: v })}
            />
          )}

          {(node.kind === 'matched_filter' ||
            node.kind === 'adaptive_equalizer' ||
            node.kind === 'pll_costas' ||
            node.kind === 'afc_control' ||
            node.kind === 'timing_recovery' ||
            node.kind === 'fsk_msk_demod' ||
            node.kind === 'psk_qam_demod' ||
            node.kind === 'viterbi_fec' ||
            node.kind === 'descrambler_lfsr') && (
            <div className="space-y-3">
              {(node.kind === 'matched_filter' ||
                node.kind === 'timing_recovery' ||
                node.kind === 'fsk_msk_demod' ||
                node.kind === 'psk_qam_demod') && (
                <ParamSlider
                  label="Symbol Rate"
                  valueLabel={`${p.symbolRateBaud ?? 9600} baud`}
                  min={1200}
                  max={38400}
                  step={1200}
                  value={p.symbolRateBaud ?? 9600}
                  onChange={(v) => update({ symbolRateBaud: v })}
                />
              )}
              {node.kind === 'matched_filter' && (
                <ParamSlider
                  label="RRC Roll-off Factor (beta)"
                  valueLabel={(p.rrcRollOff ?? 0.35).toFixed(2)}
                  min={0.15}
                  max={0.5}
                  step={0.05}
                  value={p.rrcRollOff ?? 0.35}
                  onChange={(v) => update({ rrcRollOff: v })}
                />
              )}
              {node.kind === 'adaptive_equalizer' && (
                <ParamSlider
                  label="LMS Step Size (mu)"
                  valueLabel={(p.eqStepMu ?? 0.02).toFixed(3)}
                  min={0.005}
                  max={0.1}
                  step={0.005}
                  value={p.eqStepMu ?? 0.02}
                  onChange={(v) => update({ eqStepMu: v })}
                />
              )}
              {node.kind === 'pll_costas' && (
                <ParamSlider
                  label="Loop Bandwidth"
                  valueLabel={`${p.pllLoopBwHz ?? 150} Hz`}
                  min={20}
                  max={500}
                  step={10}
                  value={p.pllLoopBwHz ?? 150}
                  onChange={(v) => update({ pllLoopBwHz: v })}
                />
              )}
              {node.kind === 'afc_control' && (
                <ParamSlider
                  label="Tracking Pull-In Range"
                  valueLabel={`±${p.afcTrackRangeKhz ?? 10} kHz`}
                  min={2}
                  max={50}
                  value={p.afcTrackRangeKhz ?? 10}
                  onChange={(v) => update({ afcTrackRangeKhz: v })}
                />
              )}
              {node.kind === 'timing_recovery' && (
                <SegmentedChoices
                  label="Timing Error Detector (TED)"
                  value={p.tedAlgorithm ?? 'gardner'}
                  onChange={(v) => update({ tedAlgorithm: v })}
                  options={[
                    { label: 'Gardner', value: 'gardner' },
                    { label: 'Mueller & Muller', value: 'mueller_muller' },
                  ]}
                />
              )}
              {(node.kind === 'psk_qam_demod' || node.kind === 'pll_costas') && (
                <SegmentedChoices
                  label="Constellation Order"
                  value={p.pskOrder ?? 'QPSK'}
                  onChange={(v) => update({ pskOrder: v })}
                  options={[
                    { label: 'BPSK', value: 'BPSK' },
                    { label: 'QPSK', value: 'QPSK' },
                    { label: '8PSK', value: '8PSK' },
                    { label: '16QAM', value: '16QAM' },
                  ]}
                />
              )}
              {node.kind === 'viterbi_fec' && (
                <SegmentedChoices
                  label="Puncturing Code Rate"
                  value={p.fecRate ?? '1/2'}
                  onChange={(v) => update({ fecRate: v })}
                  options={[
                    { label: '1/2', value: '1/2' },
                    { label: '2/3', value: '2/3' },
                    { label: '3/4', value: '3/4' },
                    { label: '7/8', value: '7/8' },
                  ]}
                />
              )}
              {node.kind === 'descrambler_lfsr' && (
                <SegmentedChoices
                  label="LFSR Polynomial"
                  value={p.lfsrPoly ?? 'G3RUH'}
                  onChange={(v) => update({ lfsrPoly: v })}
                  options={[
                    { label: 'G3RUH', value: 'G3RUH' },
                    { label: 'V.35', value: 'CCITT_V35' },
                    { label: 'DVB', value: 'DVB' },
                  ]}
                />
              )}
            </div>
          )}

          {node.kind === 'audio_sink' && (
            <div className="space-y-3">
              <ParamSlider
                label="Speaker Output Volume"
                valueLabel={`${p.volume ?? 65}%`}
                min={0}
                max={100}
                value={p.volume ?? 65}
                onChange={(v) => update({ volume: v })}
              />
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-slate-600">Web Audio Sample Rate</span>
                <span className="font-mono-tabular font-semibold text-slate-900">48,000 Hz Stereo</span>
              </div>
              <div className="p-2.5 rounded-[9px] bg-slate-50 border border-slate-200 space-y-2 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">16-bit PCM .WAV Recorder</span>
                  <span className="font-mono-tabular text-slate-600">
                    {(wavBytes / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => update({ wavRecordingEnabled: !(p.wavRecordingEnabled ?? false) })}
                    className={`flex-1 py-1.5 px-2.5 rounded-[7px] border font-semibold cursor-pointer ${
                      p.wavRecordingEnabled
                        ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                        : 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3] hover:bg-[#E0E7FF]'
                    }`}
                  >
                    {p.wavRecordingEnabled ? '■ Stop WAV Rec' : '● Record WAV'}
                  </button>
                  <button
                    type="button"
                    disabled={wavBytes === 0}
                    onClick={onDownloadWav}
                    title="Download 16-bit Stereo .wav"
                    className="p-1.5 rounded-[7px] border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 cursor-pointer"
                  >
                    <Download size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={wavBytes === 0}
                    onClick={onClearWav}
                    title="Clear WAV buffer"
                    className="p-1.5 rounded-[7px] border border-slate-200 bg-white hover:bg-rose-50 disabled:opacity-40 text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {node.kind === 's_meter' && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-[9px] bg-slate-900 text-white space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] text-slate-400">Calibrated IARU Meter</span>
                  <span className="font-mono-tabular text-[15px] font-bold text-emerald-400">
                    {hardwareDiagnostics.connected ? toneSnapshot.sMeterLabel : 'S0'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 transition-all duration-150"
                    style={{
                      width: `${Math.max(
                        4,
                        Math.min(100, ((toneSnapshot.sMeterDbm + 125) / 85) * 100)
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-right font-mono-tabular text-[11px] text-sky-300">
                  {hardwareDiagnostics.connected
                    ? `${toneSnapshot.sMeterDbm.toFixed(1)} dBm`
                    : 'Standby'}
                </div>
              </div>
              <ParamSlider
                label="Peak Hold Integration"
                valueLabel={`${p.sMeterHoldMs ?? 250} ms`}
                min={50}
                max={1000}
                step={50}
                value={p.sMeterHoldMs ?? 250}
                onChange={(v) => update({ sMeterHoldMs: v })}
              />
            </div>
          )}

          {node.kind === 'ctcss_dcs_decoder' && (
            <div className="space-y-2 text-[11.5px]">
              <div className="p-2.5 rounded-[9px] bg-slate-900 text-white flex items-center justify-between">
                <span className="text-slate-400 text-[11px]">Detected PL / CTCSS</span>
                <span className="font-mono-tabular text-[14px] font-bold text-emerald-400">
                  {toneSnapshot.ctcssHz ? `${toneSnapshot.ctcssHz.toFixed(1)} Hz` : 'Scanning...'}
                </span>
              </div>
              <div className="text-[10.5px] text-slate-500">
                Real-time 39-tone Goertzel sub-audible detector (67.0 – 250.3 Hz) on audio output.
              </div>
            </div>
          )}

          {node.kind === 'dtmf_decoder' && (
            <div className="space-y-2 text-[11.5px]">
              <div className="p-2.5 rounded-[9px] bg-slate-900 text-white space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 text-[11px]">Active Key</span>
                  <span className="font-mono-tabular text-[15px] font-bold text-amber-300">
                    {toneSnapshot.dtmfActiveDigit ?? '—'}
                  </span>
                </div>
                <div className="font-mono-tabular text-[12px] text-sky-300 break-all">
                  History: {toneSnapshot.dtmfDigits || '(none decoded)'}
                </div>
              </div>
              <div className="text-[10.5px] text-slate-500">
                4×4 Dual-Tone Multi-Frequency Goertzel matrix detector (697–1633 Hz).
              </div>
            </div>
          )}

          {node.kind === 'spectrum_averaging' && (
            <ParamSlider
              label="Averaging Frames"
              valueLabel={`${p.avgFrames ?? 8} frames`}
              min={2}
              max={32}
              value={p.avgFrames ?? 8}
              onChange={(v) => update({ avgFrames: v })}
            />
          )}

          {node.kind === 'fft_waterfall' && (
            <div className="space-y-3 text-[11.5px]">
              <SegmentedChoices
                label="Display Perspective"
                value={p.fftViewMode ?? '2d'}
                onChange={(v) => update({ fftViewMode: v })}
                options={[
                  { label: '2D Split', value: '2d' },
                  { label: '3D Blended', value: '3d' },
                ]}
              />
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Auto-Detected Signal</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {detectedFftMode === 'audio'
                    ? 'Audio Baseband'
                    : detectedFftMode === 'channel_iq'
                    ? 'Channel IQ'
                    : 'RF Wideband IQ'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Plotted Frequency Axis</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {detectedFftMode === 'audio'
                    ? '0 Hz – 24 kHz'
                    : detectedFftMode === 'channel_iq'
                    ? '±120 kHz'
                    : `${(sampleRateHz / 1e6).toFixed(2)} MHz Span`}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">FFT Size / Window</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {detectedFftMode === 'audio'
                    ? '1024-pt Real · Hann'
                    : detectedFftMode === 'channel_iq'
                    ? '512-pt Complex · Hann'
                    : '2048-pt Complex · Hann'}
                </span>
              </div>
            </div>
          )}

          {node.kind === 'rds_decoder' && (
            <div className="space-y-2 text-[11.5px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Subcarrier Tracker</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  57 kHz BPSK (1187.5 bps)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Program Service (PS)</span>
                <span className="font-mono-tabular font-semibold text-slate-900">{rdsState.ps}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Program ID (PI) / PTY</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {rdsState.pi} · {rdsState.pty}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">CRC-10 Valid Blocks</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {rdsState.crcValidBlocks}
                </span>
              </div>
              <div className="pt-1">
                <div className="text-slate-500 text-[11px] mb-1">RadioText (RT)</div>
                <div className="p-2 rounded-[7px] bg-slate-900 text-sky-300 font-mono-tabular text-[11px] break-words">
                  {rdsState.rt}
                </div>
              </div>
            </div>
          )}

          {node.kind === 'iq_recorder' && (
            <div className="space-y-2 text-[11.5px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Format</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  8-bit Unsigned IQ (.cu8)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Buffered Size</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {(recordedBytes / (1024 * 1024)).toFixed(2)} MB / 64 MB
                </span>
              </div>
            </div>
          )}

          {node.kind === 'adsb_decoder' && (
            <div className="space-y-3 text-[11.5px]">
              <ParamSlider
                label="Mode-S Preamble SNR Gate"
                valueLabel={`${p.adsbMinSnrDb ?? 6} dB`}
                min={3}
                max={18}
                step={1}
                value={p.adsbMinSnrDb ?? 6}
                onChange={(v) => update({ adsbMinSnrDb: v })}
              />
              <div className="flex items-center justify-between">
                <span className="text-slate-600">8 µs Preamble Hits</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {trackerState.preambleHits}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">CRC-24 Valid Frames</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {trackerState.validFrames}
                </span>
              </div>
              <div className="p-2 rounded-[7px] bg-slate-900 text-sky-300 font-mono-tabular text-[11px]">
                {trackerState.statusText}
              </div>
            </div>
          )}

          {node.kind === 'ais_decoder' && (
            <div className="space-y-3 text-[11.5px]">
              <SegmentedChoices
                label="AIS Maritime Channel"
                value={p.aisChannel ?? 'A_161.975'}
                onChange={(v) => update({ aisChannel: v })}
                options={[
                  { label: 'Ch A (161.975)', value: 'A_161.975' },
                  { label: 'Ch B (162.025)', value: 'B_162.025' },
                ]}
              />
              <div className="flex items-center justify-between">
                <span className="text-slate-600">9600 GMSK Flags (0x7E)</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {trackerState.preambleHits}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">CRC-16 Vessel Frames</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {trackerState.validFrames}
                </span>
              </div>
              <div className="p-2 rounded-[7px] bg-slate-900 text-emerald-300 font-mono-tabular text-[11px]">
                {trackerState.statusText}
              </div>
            </div>
          )}

          {node.kind === 'noaa_apt_decoder' && (
            <div className="space-y-3 text-[11.5px]">
              <SegmentedChoices
                label="APT Image Channel"
                value={p.aptChannelMode ?? 'APT_AB'}
                onChange={(v) => update({ aptChannelMode: v })}
                options={[
                  { label: 'Dual A+B', value: 'APT_AB' },
                  { label: 'Vis Ch A', value: 'CH_A' },
                  { label: 'IR Ch B', value: 'CH_B' },
                ]}
              />
              <div className="flex items-center justify-between">
                <span className="text-slate-600">2400 Hz Subcarrier Sync</span>
                <span
                  className={`font-mono-tabular font-semibold ${
                    trackerState.aptSyncLocked ? 'text-emerald-700' : 'text-slate-700'
                  }`}
                >
                  {trackerState.aptSyncLocked ? '1040 Hz Locked' : 'Scanning'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Decoded Scanlines</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {trackerState.aptLineCount} lines
                </span>
              </div>
              <button
                type="button"
                disabled={aptImageLines === 0}
                onClick={onDownloadAptPng}
                className="w-full py-1.5 px-3 rounded-[8px] border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-45 text-indigo-700 font-semibold text-[11.5px] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download size={13} />
                <span>Export Weather Image PNG ({aptImageLines} lines)</span>
              </button>
            </div>
          )}

          {node.kind === 'geo_map_tracker' && (
            <div className="space-y-3 text-[11.5px]">
              <SegmentedChoices
                label="Tracking Overlay Mode"
                value={p.trackerMode ?? 'auto'}
                onChange={(v) => update({ trackerMode: v })}
                options={[
                  { label: 'Auto', value: 'auto' },
                  { label: 'ADS-B', value: 'adsb' },
                  { label: 'AIS', value: 'ais' },
                  { label: 'NOAA', value: 'noaa' },
                ]}
              />
              <ParamSlider
                label="Radar Map Range"
                valueLabel={`${p.mapRangeKm ?? 250} km`}
                min={50}
                max={1500}
                step={50}
                value={p.mapRangeKm ?? 250}
                onChange={(v) => update({ mapRangeKm: v })}
              />
              <div className="space-y-1.5">
                <span className="text-[11px] text-slate-500">Station Preset</span>
                <div className="flex flex-wrap gap-1">
                  {[
                    { label: 'Jakarta', lat: -6.2088, lon: 106.8456 },
                    { label: 'Singapore', lat: 1.3521, lon: 103.8198 },
                    { label: 'Tokyo', lat: 35.6762, lon: 139.6503 },
                    { label: 'London', lat: 51.5074, lon: -0.1278 },
                    { label: 'New York', lat: 40.7128, lon: -74.006 },
                  ].map((city) => {
                    const active =
                      Math.abs((p.stationLat ?? -6.2088) - city.lat) < 0.05 &&
                      Math.abs((p.stationLon ?? 106.8456) - city.lon) < 0.05;
                    return (
                      <button
                        key={city.label}
                        type="button"
                        onClick={() => update({ stationLat: city.lat, stationLon: city.lon })}
                        className={`px-2 py-0.5 rounded-[5px] text-[10px] font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-cyan-50 text-cyan-800 border-cyan-300'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {city.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-500">Station Lat (°)</span>
                  <input
                    type="number"
                    step={0.01}
                    min={-85}
                    max={85}
                    value={p.stationLat ?? -6.2088}
                    onChange={(e) =>
                      update({ stationLat: Number(e.target.value) || -6.2088 })
                    }
                    className="w-full h-7 px-2 rounded-[6px] border border-slate-200 font-mono-tabular text-[11.5px] text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-500">Station Lon (°)</span>
                  <input
                    type="number"
                    step={0.01}
                    min={-180}
                    max={180}
                    value={p.stationLon ?? 106.8456}
                    onChange={(e) =>
                      update({ stationLon: Number(e.target.value) || 106.8456 })
                    }
                    className="w-full h-7 px-2 rounded-[6px] border border-slate-200 font-mono-tabular text-[11.5px] text-slate-900"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Active Tracked Objects</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {trackerState.targets.length}
                </span>
              </div>
              {trackerState.targets.length > 0 ? (
                <div className="space-y-1 max-h-[150px] overflow-y-auto dsp-scroll">
                  {trackerState.targets.map((t) => (
                    <div
                      key={t.id}
                      className="px-2 py-1.5 rounded bg-slate-50 border border-slate-200 font-mono-tabular text-[10.5px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 truncate">{t.label}</span>
                        <span className="text-slate-500 shrink-0">
                          {t.lat.toFixed(3)}, {t.lon.toFixed(3)}
                        </span>
                      </div>
                      {(t.altitudeFt !== undefined || t.speedKnots !== undefined) && (
                        <div className="flex items-center justify-between text-[9.5px] text-slate-500">
                          <span>
                            {t.altitudeFt !== undefined ? `ALT ${t.altitudeFt.toLocaleString()} ft` : ''}
                          </span>
                          <span>
                            {t.speedKnots !== undefined ? `${t.speedKnots} kt · HDG ${t.headingDeg}°` : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-2 rounded-[7px] bg-slate-900 text-cyan-300 font-mono-tabular text-[10.5px]">
                  {trackerState.statusText}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Section 3: Live Telemetry & Port Connections */}
        <div className="p-4 space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Signal Ports & Connections
          </div>

          <div className="space-y-1.5 text-[11.5px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Inputs</span>
              <span className="font-mono-tabular text-slate-800">
                {node.inputs.length === 0
                  ? 'None (Hardware Source)'
                  : node.inputs
                      .map((pt) =>
                        getPortAcceptedTypes(pt)
                          .map((t) => t.toUpperCase())
                          .join(' | ')
                      )
                      .join(', ')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Outputs</span>
              <span className="font-mono-tabular text-slate-800">
                {node.outputs.length === 0
                  ? 'None (Sink / Decoder)'
                  : node.outputs.map((pt) => pt.signalType.toUpperCase()).join(', ')}
              </span>
            </div>
          </div>

          {incomingWires.length > 0 && (
            <div className="space-y-1 pt-1">
              <div className="text-[11px] text-slate-500">Fed By</div>
              {incomingWires.map((w) => {
                const src = nodes.find((n) => n.id === w.sourceNodeId);
                if (!src) return null;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onSelectNode(src.id)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[7px] bg-slate-50 hover:bg-indigo-50 text-left text-[11.5px] text-slate-700 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <ArrowLeft size={12} className="text-slate-400 shrink-0" />
                      <span className="truncate font-medium">{src.title}</span>
                    </span>
                    <span className="font-mono-tabular text-[10.5px] text-slate-500 shrink-0">
                      {w.badgeText}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {outgoingWires.length > 0 && (
            <div className="space-y-1 pt-1">
              <div className="text-[11px] text-slate-500">Feeds Downstream</div>
              {outgoingWires.map((w) => {
                const dst = nodes.find((n) => n.id === w.targetNodeId);
                if (!dst) return null;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onSelectNode(dst.id)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[7px] bg-slate-50 hover:bg-indigo-50 text-left text-[11.5px] text-slate-700 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <ArrowRight size={12} className="text-slate-400 shrink-0" />
                      <span className="truncate font-medium">{dst.title}</span>
                    </span>
                    <span className="font-mono-tabular text-[10.5px] text-slate-500 shrink-0">
                      {w.badgeText}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Live Link Metrics */}
          <div className="pt-2 border-t border-slate-100 space-y-1 text-[11px] text-slate-500">
            <div className="flex items-center justify-between">
              <span>Live Link SNR</span>
              <span className="font-mono-tabular font-semibold text-slate-800">
                {hardwareDiagnostics.connected ? `${lastSnrDb.toFixed(1)} dB` : 'Standby'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Canvas Position</span>
              <span className="font-mono-tabular text-slate-700">
                X {node.x} · Y {node.y}
              </span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
