import { DspRunParams, DspTelemetrySnapshot, WebAudioSink } from './dspEngine';
import type { WorkerInboundMessage, WorkerOutboundMessage } from './dspWorker';
import { GeoTrackerSnapshot, RdsDecodedFrame, ToneDecoderSnapshot } from '../types/dsp';

export interface TelemetryBufferTarget {
  iqConstellation: Float32Array;
  rdsConstellation: Float32Array;
  audioWaveform: Float32Array;
  filterResponseDb: Float32Array;
  fftDbm: Float32Array;
  filteredFftDbm: Float32Array;
  audioFftDbm: Float32Array;
  aptScanline: Uint8Array;
  rds: RdsDecodedFrame;
}

export type TelemetrySummaryCallback = (summary: {
  signalPowerDbm: number;
  noiseFloorDbm: number;
  snrDb: number;
  rds: RdsDecodedFrame;
  tracker: GeoTrackerSnapshot;
  toneSnapshot: ToneDecoderSnapshot;
  cu8Bytes: number;
  wavBytes: number;
  aptImageLines: number;
}) => void;

export class DspWorkerBridge {
  readonly audioSink = new WebAudioSink();
  readonly telemetryBuffers: TelemetryBufferTarget = {
    iqConstellation: new Float32Array(128 * 2),
    rdsConstellation: new Float32Array(96 * 2),
    audioWaveform: new Float32Array(256),
    filterResponseDb: new Float32Array(96),
    fftDbm: new Float32Array(2048).fill(-105),
    filteredFftDbm: new Float32Array(512).fill(-105),
    audioFftDbm: new Float32Array(512).fill(-95),
    aptScanline: new Uint8Array(256),
    rds: {
      ps: '--------',
      pi: '----',
      rt: 'Awaiting RTL2832U IQ stream...',
      pty: 'PTY 0',
      locked: false,
      stereoPilot: false,
      crcValidBlocks: 0,
    },
  };

  private worker: Worker | null = null;
  private onSummaryCb: TelemetrySummaryCallback | null = null;
  private nextReqId = 1;
  private pendingExports = new Map<
    number,
    (res: { bytes: Uint8Array | null; width?: number; height?: number }) => void
  >();
  private inFlight = 0;

  constructor() {
    if (typeof Worker !== 'undefined') {
      this.worker = new Worker(new URL('./dspWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
        const msg = event.data;
        if (msg.type === 'audio') {
          this.inFlight = Math.max(0, this.inFlight - 1);
          if (msg.active && msg.count > 0 && msg.left && msg.right) {
            this.audioSink.setVolume(msg.volume / 100);
            this.audioSink.setEnabled(true);
            this.audioSink.pushStereoAudioSamples(msg.left, msg.right, msg.count);
          } else {
            this.audioSink.setEnabled(false);
          }
        } else if (msg.type === 'telemetry') {
          this.telemetryBuffers.fftDbm.set(msg.fftDbm);
          this.telemetryBuffers.filteredFftDbm.set(msg.filteredFftDbm);
          this.telemetryBuffers.audioFftDbm.set(msg.audioFftDbm);
          this.telemetryBuffers.iqConstellation.set(msg.iqConstellation);
          this.telemetryBuffers.rdsConstellation.set(msg.rdsConstellation);
          this.telemetryBuffers.audioWaveform.set(msg.audioWaveform);
          this.telemetryBuffers.filterResponseDb.set(msg.filterResponseDb);
          this.telemetryBuffers.aptScanline.set(msg.aptScanline);
          this.telemetryBuffers.rds = msg.rds;

          this.onSummaryCb?.({
            signalPowerDbm: msg.signalPowerDbm,
            noiseFloorDbm: msg.noiseFloorDbm,
            snrDb: msg.snrDb,
            rds: msg.rds,
            tracker: msg.tracker,
            toneSnapshot: msg.toneSnapshot,
            cu8Bytes: msg.cu8Bytes,
            wavBytes: msg.wavBytes,
            aptImageLines: msg.aptImageLines,
          });
        } else if (msg.type === 'exportResult') {
          const resolve = this.pendingExports.get(msg.requestId);
          if (resolve) {
            this.pendingExports.delete(msg.requestId);
            resolve({ bytes: msg.bytes, width: msg.width, height: msg.height });
          }
        }
      };
    }
  }

  setTelemetryCallback(cb: TelemetrySummaryCallback | null): void {
    this.onSummaryCb = cb;
  }

  postParams(params: DspRunParams): void {
    const withAudioRate: DspRunParams = {
      ...params,
      targetAudioRate: this.audioSink.getActualSampleRate(),
    };
    const msg: WorkerInboundMessage = { type: 'params', params: withAudioRate };
    this.worker?.postMessage(msg);
  }

  processIqBlock(rawIq: Float32Array, numSamples: number, params: DspRunParams): void {
    if (!this.worker) return;
    if (this.inFlight >= 4) {
      // Drop excess intermediate burst chunks so worker never lags UI/audio
      return;
    }
    this.inFlight++;
    const copyLen = Math.min(rawIq.length, numSamples * 2);
    const iqCopy = rawIq.slice(0, copyLen);
    const withAudioRate: DspRunParams = {
      ...params,
      targetAudioRate: this.audioSink.getActualSampleRate(),
    };
    const msg: WorkerInboundMessage = {
      type: 'process',
      rawIq: iqCopy,
      numSamples,
      params: withAudioRate,
    };
    this.worker.postMessage(msg, [iqCopy.buffer]);
  }

  resetTransientState(): void {
    this.inFlight = 0;
    this.worker?.postMessage({ type: 'reset' } satisfies WorkerInboundMessage);
  }

  clearTelemetry(): void {
    this.inFlight = 0;
    this.telemetryBuffers.fftDbm.fill(-105);
    this.telemetryBuffers.filteredFftDbm.fill(-105);
    this.telemetryBuffers.audioFftDbm.fill(-95);
    this.telemetryBuffers.iqConstellation.fill(0);
    this.telemetryBuffers.rdsConstellation.fill(0);
    this.telemetryBuffers.audioWaveform.fill(0);
    this.telemetryBuffers.aptScanline.fill(0);
    this.audioSink.setEnabled(false);
    this.worker?.postMessage({ type: 'clear' } satisfies WorkerInboundMessage);
  }

  resetRds(): void {
    this.worker?.postMessage({ type: 'resetRds' } satisfies WorkerInboundMessage);
  }

  clearRecordedCu8(): void {
    this.worker?.postMessage({ type: 'clearCu8' } satisfies WorkerInboundMessage);
  }

  clearRecordedWav(): void {
    this.worker?.postMessage({ type: 'clearWav' } satisfies WorkerInboundMessage);
  }

  async exportCu8Blob(): Promise<Blob | null> {
    if (!this.worker) return null;
    const requestId = this.nextReqId++;
    const res = await new Promise<{ bytes: Uint8Array | null }>((resolve) => {
      this.pendingExports.set(requestId, resolve);
      this.worker!.postMessage({ type: 'exportCu8', requestId } satisfies WorkerInboundMessage);
    });
    if (!res.bytes) return null;
    const ab = new ArrayBuffer(res.bytes.byteLength);
    new Uint8Array(ab).set(res.bytes);
    return new Blob([ab], { type: 'application/octet-stream' });
  }

  async exportWavBlob(): Promise<Blob | null> {
    if (!this.worker) return null;
    const requestId = this.nextReqId++;
    const res = await new Promise<{ bytes: Uint8Array | null }>((resolve) => {
      this.pendingExports.set(requestId, resolve);
      this.worker!.postMessage({ type: 'exportWav', requestId } satisfies WorkerInboundMessage);
    });
    if (!res.bytes) return null;
    const ab = new ArrayBuffer(res.bytes.byteLength);
    new Uint8Array(ab).set(res.bytes);
    return new Blob([ab], { type: 'audio/wav' });
  }

  async exportAptPngBlob(): Promise<Blob | null> {
    if (!this.worker || typeof document === 'undefined') return null;
    const requestId = this.nextReqId++;
    const res = await new Promise<{
      bytes: Uint8Array | null;
      width?: number;
      height?: number;
    }>((resolve) => {
      this.pendingExports.set(requestId, resolve);
      this.worker!.postMessage({ type: 'exportApt', requestId } satisfies WorkerInboundMessage);
    });
    if (!res.bytes || !res.width || !res.height) return null;
    const canvas = document.createElement('canvas');
    canvas.width = res.width;
    canvas.height = res.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const imgData = ctx.createImageData(res.width, res.height);
    for (let i = 0; i < res.bytes.length; i++) {
      const v = res.bytes[i];
      const o = i * 4;
      imgData.data[o] = v;
      imgData.data[o + 1] = v;
      imgData.data[o + 2] = Math.min(255, Math.round(v * 1.03));
      imgData.data[o + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    );
  }

  dispose(): void {
    this.audioSink.dispose();
    this.worker?.terminate();
    this.worker = null;
    this.pendingExports.clear();
  }
}

export type { DspTelemetrySnapshot };
