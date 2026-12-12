/// <reference lib="webworker" />
import { DspProcessor, DspRunParams } from './dspEngine';
import { GeoTrackerSnapshot, RdsDecodedFrame, ToneDecoderSnapshot } from '../types/dsp';

export type WorkerInboundMessage =
  | { type: 'params'; params: DspRunParams }
  | { type: 'process'; rawIq: Float32Array; numSamples: number; params?: DspRunParams }
  | { type: 'reset' }
  | { type: 'clear' }
  | { type: 'resetRds' }
  | { type: 'clearCu8' }
  | { type: 'clearWav' }
  | { type: 'exportCu8'; requestId: number }
  | { type: 'exportWav'; requestId: number }
  | { type: 'exportApt'; requestId: number };

export type WorkerOutboundMessage =
  | {
      type: 'audio';
      left?: Float32Array;
      right?: Float32Array;
      count: number;
      active: boolean;
      volume: number;
    }
  | {
      type: 'telemetry';
      fftDbm: Float32Array;
      filteredFftDbm: Float32Array;
      audioFftDbm: Float32Array;
      iqConstellation: Float32Array;
      rdsConstellation: Float32Array;
      audioWaveform: Float32Array;
      filterResponseDb: Float32Array;
      aptScanline: Uint8Array;
      signalPowerDbm: number;
      noiseFloorDbm: number;
      snrDb: number;
      rds: RdsDecodedFrame;
      tracker: GeoTrackerSnapshot;
      toneSnapshot: ToneDecoderSnapshot;
      cu8Bytes: number;
      wavBytes: number;
      aptImageLines: number;
    }
  | {
      type: 'exportResult';
      requestId: number;
      kind: 'cu8' | 'wav' | 'apt';
      bytes: Uint8Array | null;
      width?: number;
      height?: number;
    };

const dsp = new DspProcessor();
let latestParams: DspRunParams | null = null;
let lastTelemetryAt = 0;

self.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;

  switch (msg.type) {
    case 'params': {
      latestParams = msg.params;
      break;
    }
    case 'reset': {
      dsp.resetTransientState();
      break;
    }
    case 'clear': {
      dsp.clearTelemetry();
      break;
    }
    case 'resetRds': {
      dsp.rdsDecoder.reset();
      break;
    }
    case 'clearCu8': {
      dsp.clearRecordedCu8();
      break;
    }
    case 'clearWav': {
      dsp.clearRecordedWav();
      break;
    }
    case 'exportCu8': {
      const bytes = dsp.buildRecordedCu8Bytes();
      const out: WorkerOutboundMessage = {
        type: 'exportResult',
        requestId: msg.requestId,
        kind: 'cu8',
        bytes,
      };
      if (bytes) {
        self.postMessage(out, [bytes.buffer]);
      } else {
        self.postMessage(out);
      }
      break;
    }
    case 'exportWav': {
      const bytes = dsp.buildRecordedWavBytes();
      const out: WorkerOutboundMessage = {
        type: 'exportResult',
        requestId: msg.requestId,
        kind: 'wav',
        bytes,
      };
      if (bytes) {
        self.postMessage(out, [bytes.buffer]);
      } else {
        self.postMessage(out);
      }
      break;
    }
    case 'exportApt': {
      const img = dsp.exportAptImageData();
      const out: WorkerOutboundMessage = {
        type: 'exportResult',
        requestId: msg.requestId,
        kind: 'apt',
        bytes: img ? img.pixels : null,
        width: img?.width,
        height: img?.height,
      };
      if (img) {
        self.postMessage(out, [img.pixels.buffer]);
      } else {
        self.postMessage(out);
      }
      break;
    }
    case 'process': {
      if (msg.params) latestParams = msg.params;
      if (!latestParams) {
        self.postMessage({
          type: 'audio',
          count: 0,
          active: false,
          volume: 0,
        } satisfies WorkerOutboundMessage);
        return;
      }

      let snap;
      try {
        snap = dsp.processIqBlock(msg.rawIq, msg.numSamples, latestParams);
      } catch {
        self.postMessage({
          type: 'audio',
          count: 0,
          active: false,
          volume: latestParams.volume,
        } satisfies WorkerOutboundMessage);
        return;
      }

      if (snap.audioActive && snap.audioCount > 0 && snap.audioLeft && snap.audioRight) {
        const left = snap.audioLeft.slice(0, snap.audioCount);
        const right = snap.audioRight.slice(0, snap.audioCount);
        const audioMsg: WorkerOutboundMessage = {
          type: 'audio',
          left,
          right,
          count: snap.audioCount,
          active: true,
          volume: latestParams.volume,
        };
        self.postMessage(audioMsg, [left.buffer, right.buffer]);
      } else {
        const audioMsg: WorkerOutboundMessage = {
          type: 'audio',
          count: 0,
          active: false,
          volume: latestParams.volume,
        };
        self.postMessage(audioMsg);
      }

      const now = performance.now();
      if (now - lastTelemetryAt >= 26) {
        lastTelemetryAt = now;
        const fftDbm = snap.fftDbm.slice();
        const filteredFftDbm = snap.filteredFftDbm.slice();
        const audioFftDbm = snap.audioFftDbm.slice();
        const iqConstellation = snap.iqConstellation.slice();
        const rdsConstellation = snap.rdsConstellation.slice();
        const audioWaveform = snap.audioWaveform.slice();
        const filterResponseDb = snap.filterResponseDb.slice();
        const aptScanline = snap.aptScanline.slice();

        const telemetryMsg: WorkerOutboundMessage = {
          type: 'telemetry',
          fftDbm,
          filteredFftDbm,
          audioFftDbm,
          iqConstellation,
          rdsConstellation,
          audioWaveform,
          filterResponseDb,
          aptScanline,
          signalPowerDbm: snap.signalPowerDbm,
          noiseFloorDbm: snap.noiseFloorDbm,
          snrDb: snap.snrDb,
          rds: snap.rds,
          tracker: snap.tracker,
          toneSnapshot: snap.toneSnapshot,
          cu8Bytes: snap.cu8Bytes,
          wavBytes: snap.wavBytes,
          aptImageLines: snap.aptImageLines,
        };
        self.postMessage(telemetryMsg, [
          fftDbm.buffer,
          filteredFftDbm.buffer,
          audioFftDbm.buffer,
          iqConstellation.buffer,
          rdsConstellation.buffer,
          audioWaveform.buffer,
          filterResponseDb.buffer,
          aptScanline.buffer,
        ]);
      }
      break;
    }
  }
};
