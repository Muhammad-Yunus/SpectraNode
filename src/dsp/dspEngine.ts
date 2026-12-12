import {
  GeoTrackerSnapshot,
  RdsDecodedFrame,
  ToneDecoderSnapshot,
  TrackerTarget,
} from '../types/dsp';

/**
 * Cooley-Tukey Radix-2 FFT (2048-point) with Hann Windowing & FFT-Shift
 */
export class Radix2FFT {
  readonly size: number;
  private readonly cosTable: Float32Array;
  private readonly sinTable: Float32Array;
  private readonly hannWindow: Float32Array;
  private readonly bitRev: Uint32Array;
  private readonly real: Float32Array;
  private readonly imag: Float32Array;

  constructor(size = 2048) {
    this.size = size;
    this.cosTable = new Float32Array(size / 2);
    this.sinTable = new Float32Array(size / 2);
    this.hannWindow = new Float32Array(size);
    this.bitRev = new Uint32Array(size);
    this.real = new Float32Array(size);
    this.imag = new Float32Array(size);

    const bits = Math.log2(size);
    for (let i = 0; i < size; i++) {
      let rev = 0;
      for (let j = 0; j < bits; j++) {
        if ((i >> j) & 1) rev |= 1 << (bits - 1 - j);
      }
      this.bitRev[i] = rev;
      this.hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
    }

    for (let i = 0; i < size / 2; i++) {
      const angle = (-2 * Math.PI * i) / size;
      this.cosTable[i] = Math.cos(angle);
      this.sinTable[i] = Math.sin(angle);
    }
  }

  computePowerSpectrumDbm(
    iqInterleaved: Float32Array,
    outDbm: Float32Array,
    sampleCount?: number
  ): void {
    const N = this.size;
    const real = this.real;
    const imag = this.imag;

    const maxAvail = sampleCount !== undefined ? sampleCount : iqInterleaved.length >>> 1;
    const available = Math.min(N, maxAvail, iqInterleaved.length >>> 1);
    for (let i = 0; i < N; i++) {
      const rev = this.bitRev[i];
      if (rev < available) {
        const w = this.hannWindow[rev];
        real[i] = iqInterleaved[rev * 2] * w;
        imag[i] = iqInterleaved[rev * 2 + 1] * w;
      } else {
        real[i] = 0;
        imag[i] = 0;
      }
    }

    for (let len = 2; len <= N; len <<= 1) {
      const half = len >>> 1;
      const step = N / len;
      for (let i = 0; i < N; i += len) {
        for (let j = 0; j < half; j++) {
          const k = j * step;
          const cos = this.cosTable[k];
          const sin = this.sinTable[k];
          const idx1 = i + j;
          const idx2 = idx1 + half;

          const tr = real[idx2] * cos - imag[idx2] * sin;
          const ti = real[idx2] * sin + imag[idx2] * cos;

          real[idx2] = real[idx1] - tr;
          imag[idx2] = imag[idx1] - ti;
          real[idx1] += tr;
          imag[idx1] += ti;
        }
      }
    }

    const halfN = N >>> 1;
    const norm = 1 / (N * 0.5);
    for (let i = 0; i < N; i++) {
      const shiftedIdx = (i + halfN) % N;
      const re = real[shiftedIdx] * norm;
      const im = imag[shiftedIdx] * norm;
      const magSq = re * re + im * im + 1e-12;
      const dbfs = 10 * Math.log10(magSq);
      outDbm[i] = Math.max(-110, Math.min(-10, dbfs - 10));
    }
  }

  /**
   * Single-sided real audio spectrum (0 Hz .. Fs/2) into outBins (length N/2)
   */
  computeRealAudioSpectrumDb(
    realRing: Float32Array,
    ringPtr: number,
    outBins: Float32Array
  ): void {
    const N = this.size;
    const real = this.real;
    const imag = this.imag;

    for (let i = 0; i < N; i++) {
      const rev = this.bitRev[i];
      const ringIdx = (ringPtr + rev) % N;
      real[i] = realRing[ringIdx] * this.hannWindow[rev];
      imag[i] = 0;
    }

    for (let len = 2; len <= N; len <<= 1) {
      const half = len >>> 1;
      const step = N / len;
      for (let i = 0; i < N; i += len) {
        for (let j = 0; j < half; j++) {
          const k = j * step;
          const cos = this.cosTable[k];
          const sin = this.sinTable[k];
          const idx1 = i + j;
          const idx2 = idx1 + half;

          const tr = real[idx2] * cos - imag[idx2] * sin;
          const ti = real[idx2] * sin + imag[idx2] * cos;

          real[idx2] = real[idx1] - tr;
          imag[idx2] = imag[idx1] - ti;
          real[idx1] += tr;
          imag[idx1] += ti;
        }
      }
    }

    const halfN = Math.min(outBins.length, N >>> 1);
    const norm = 2 / (N * 0.5);
    for (let i = 0; i < halfN; i++) {
      const re = real[i] * norm;
      const im = imag[i] * norm;
      const magSq = re * re + im * im + 1e-12;
      const dbfs = 10 * Math.log10(magSq);
      outBins[i] = Math.max(-95, Math.min(-5, dbfs));
    }
  }
}

/**
 * Genuine 57 kHz RDS (IEC 62106) BPSK Baseband Demodulator & CRC-10 Group Decoder
 * Processes real 240 kHz FM multiplex baseband samples:
 * - Complex NCO mix down by 57 kHz + 2nd-order low-pass filter (~2.4 kHz)
 * - Costas phase error loop + 1187.5 bps biphase symbol clock recovery
 * - Differential decoding + 26-bit shift register CRC-10 syndrome check
 * - Extracts real PI code, Program Service (PS Group 0A/0B), and RadioText (RT Group 2A/2B)
 */
export class RdsBasebandDecoder {
  private ncoPhase = 0;
  private lpI = 0;
  private lpQ = 0;
  private costPhase = 0;
  private costFreq = 0;
  private symbolPhase = 0;
  private prevHalfSample = 0;
  private halfBitFlag = false;
  private prevDiffBit = 0;

  private shiftReg = 0;
  private bitCounter = 0;
  private blockState: 0 | 1 | 2 | 3 = 0; // A, B, C, D
  private blocks = new Uint16Array(4);
  private preSyncA = false;
  private synced = false;
  private badCrcStreak = 0;
  private crcValidCount = 0;

  private psChars = new Array<string>(8).fill(' ');
  private rtChars = new Array<string>(64).fill(' ');
  private piCode = '----';
  private ptyCode = 0;

  // IEC 62106 Offset Word Syndromes
  private static readonly OFFSET_A = 0x3d8;
  private static readonly OFFSET_B = 0x3d4;
  private static readonly OFFSET_C = 0x25c;
  private static readonly OFFSET_CP = 0x3cc;
  private static readonly OFFSET_D = 0x258;
  private static readonly POLY = 0x5b9; // x^10 + x^8 + x^7 + x^5 + x^4 + x^3 + 1

  private static computeSyndrome(word26: number): number {
    let reg = 0;
    for (let i = 25; i >= 0; i--) {
      const bit = (word26 >>> i) & 1;
      const msb = (reg >>> 9) & 1;
      reg = ((reg << 1) | bit) & 0x3ff;
      if (msb) reg ^= RdsBasebandDecoder.POLY;
    }
    // Note: IEC 62106 syndrome calculation over 26 bits
    let syn = 0;
    const parityMatrix = [
      0x200, 0x100, 0x080, 0x040, 0x020, 0x010, 0x008, 0x004,
      0x002, 0x001, 0x2dc, 0x16e, 0x0b7, 0x287, 0x39f, 0x313,
      0x355, 0x376, 0x1bb, 0x201, 0x3dc, 0x1ee, 0x0f7, 0x2a7,
      0x38f, 0x31b,
    ];
    for (let k = 0; k < 26; k++) {
      if ((word26 >>> (25 - k)) & 1) {
        syn ^= parityMatrix[k];
      }
    }
    return syn;
  }

  reset(): void {
    this.preSyncA = false;
    this.synced = false;
    this.crcValidCount = 0;
    this.badCrcStreak = 0;
    this.piCode = '----';
    this.psChars.fill(' ');
    this.rtChars.fill(' ');
  }

  processMpxBlock(
    mpx: Float32Array,
    count: number,
    mpxSampleRate: number,
    outConstellation: Float32Array
  ): RdsDecodedFrame {
    const ncoStep = (-2 * Math.PI * 57000) / mpxSampleRate;
    const lpAlpha = Math.min(0.6, (2 * Math.PI * 2400) / mpxSampleRate);
    // 2375 Hz biphase half-symbol rate = 2 * 1187.5 bps
    const halfSymStep = 2375 / mpxSampleRate;
    let constPtr = 0;
    const maxConstPts = outConstellation.length >>> 1;

    for (let i = 0; i < count; i++) {
      const s = mpx[i];
      this.ncoPhase = (this.ncoPhase + ncoStep) % (2 * Math.PI);
      const mixI = s * Math.cos(this.ncoPhase);
      const mixQ = s * Math.sin(this.ncoPhase);

      this.lpI += lpAlpha * (mixI - this.lpI);
      this.lpQ += lpAlpha * (mixQ - this.lpQ);

      // Costas BPSK phase recovery
      const c = Math.cos(this.costPhase);
      const sn = Math.sin(this.costPhase);
      const rotI = this.lpI * c + this.lpQ * sn;
      const rotQ = -this.lpI * sn + this.lpQ * c;
      const phaseErr = rotI * rotQ;
      this.costFreq = Math.max(-0.02, Math.min(0.02, this.costFreq + 0.0005 * phaseErr));
      this.costPhase = (this.costPhase + this.costFreq + 0.02 * phaseErr) % (2 * Math.PI);

      // Symbol timing at 2375 Hz (half-symbols for Manchester biphase)
      this.symbolPhase += halfSymStep;
      if (this.symbolPhase >= 1.0) {
        this.symbolPhase -= 1.0;

        if (constPtr < maxConstPts) {
          // Record genuine BPSK baseband symbol point (clamped cleanly for scope)
          const gain = 6.5;
          outConstellation[constPtr * 2] = Math.max(-0.95, Math.min(0.95, rotI * gain));
          outConstellation[constPtr * 2 + 1] = Math.max(-0.95, Math.min(0.95, rotQ * gain));
          constPtr++;
        }

        if (!this.halfBitFlag) {
          this.prevHalfSample = rotI;
          this.halfBitFlag = true;
        } else {
          this.halfBitFlag = false;
          const biphaseVal = rotI - this.prevHalfSample;
          const rawBit = biphaseVal >= 0 ? 1 : 0;
          const diffBit = rawBit ^ this.prevDiffBit;
          this.prevDiffBit = rawBit;

          this.pushRdsBit(diffBit);
        }
      }
    }

    const psText = this.psChars.join('').trim();
    const rtText = this.rtChars.join('').trim();

    return {
      ps: this.synced && psText.length > 0 ? psText : '--------',
      pi: this.synced ? this.piCode : '----',
      rt: this.synced && rtText.length > 0 ? rtText : 'Awaiting 57 kHz RDS groups...',
      pty: `PTY ${this.ptyCode}`,
      locked: this.synced,
      stereoPilot: false,
      crcValidBlocks: this.crcValidCount,
    };
  }

  private pushRdsBit(bit: number): void {
    this.shiftReg = ((this.shiftReg << 1) | bit) & 0x03ffffff;
    this.bitCounter++;

    if (!this.synced) {
      if (!this.preSyncA) {
        const syn = RdsBasebandDecoder.computeSyndrome(this.shiftReg);
        if (syn === RdsBasebandDecoder.OFFSET_A) {
          this.blocks[0] = (this.shiftReg >>> 10) & 0xffff;
          this.preSyncA = true;
          this.bitCounter = 0;
        }
        return;
      }

      if (this.bitCounter < 26) return;
      this.bitCounter = 0;
      const synB = RdsBasebandDecoder.computeSyndrome(this.shiftReg);
      if (synB === RdsBasebandDecoder.OFFSET_B) {
        this.blocks[1] = (this.shiftReg >>> 10) & 0xffff;
        this.synced = true;
        this.preSyncA = false;
        this.blockState = 2;
        this.badCrcStreak = 0;
        this.crcValidCount += 2;
      } else {
        this.preSyncA = false;
      }
      return;
    }

    if (this.bitCounter < 26) return;
    this.bitCounter = 0;

    const syn = RdsBasebandDecoder.computeSyndrome(this.shiftReg);
    const data16 = (this.shiftReg >>> 10) & 0xffff;

    const expectedOk =
      (this.blockState === 0 && syn === RdsBasebandDecoder.OFFSET_A) ||
      (this.blockState === 1 && syn === RdsBasebandDecoder.OFFSET_B) ||
      (this.blockState === 2 &&
        (syn === RdsBasebandDecoder.OFFSET_C || syn === RdsBasebandDecoder.OFFSET_CP)) ||
      (this.blockState === 3 && syn === RdsBasebandDecoder.OFFSET_D);

    if (expectedOk) {
      this.badCrcStreak = 0;
      this.crcValidCount++;
      this.blocks[this.blockState] = data16;
      if (this.blockState === 3) {
        this.decodeRdsGroup();
      }
      this.blockState = ((this.blockState + 1) % 4) as 0 | 1 | 2 | 3;
    } else {
      this.badCrcStreak++;
      this.blockState = ((this.blockState + 1) % 4) as 0 | 1 | 2 | 3;
      if (this.badCrcStreak > 16) {
        this.synced = false;
      }
    }
  }

  private decodeRdsGroup(): void {
    const bA = this.blocks[0];
    const bB = this.blocks[1];
    const bC = this.blocks[2];
    const bD = this.blocks[3];

    this.piCode = bA.toString(16).toUpperCase().padStart(4, '0');
    const groupType = (bB >>> 12) & 0x0f;
    const versionB = ((bB >>> 11) & 1) === 1;
    this.ptyCode = (bB >>> 5) & 0x1f;

    // Group 0A / 0B: Program Service (PS) 8-character station name
    if (groupType === 0) {
      const seg = bB & 0x03;
      const c1 = String.fromCharCode((bD >>> 8) & 0x7f);
      const c2 = String.fromCharCode(bD & 0x7f);
      if (c1 >= ' ' && c1 <= '~') this.psChars[seg * 2] = c1;
      if (c2 >= ' ' && c2 <= '~') this.psChars[seg * 2 + 1] = c2;
    }

    // Group 2A / 2B: RadioText (RT)
    if (groupType === 2) {
      const seg = bB & 0x0f;
      if (!versionB) {
        const idx = seg * 4;
        const chars = [
          (bC >>> 8) & 0x7f,
          bC & 0x7f,
          (bD >>> 8) & 0x7f,
          bD & 0x7f,
        ];
        chars.forEach((code, k) => {
          if (idx + k < 64 && code >= 32 && code <= 126) {
            this.rtChars[idx + k] = String.fromCharCode(code);
          }
        });
      } else {
        const idx = seg * 2;
        const chars = [(bD >>> 8) & 0x7f, bD & 0x7f];
        chars.forEach((code, k) => {
          if (idx + k < 64 && code >= 32 && code <= 126) {
            this.rtChars[idx + k] = String.fromCharCode(code);
          }
        });
      }
    }
  }
}

/**
 * Web Audio API Stereo Ring-Buffered Sink (48 kHz L/R)
 */
export class WebAudioSink {
  private ctx: AudioContext | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private gainNode: GainNode | null = null;
  private ringL = new Float32Array(48000 * 2);
  private ringR = new Float32Array(48000 * 2);
  private writePtr = 0;
  private readPtr = 0;
  private volume = 0.65;
  private muted = true;
  private prebuffering = true;
  private lastOutL = 0;
  private lastOutR = 0;

  getActualSampleRate(): number {
    return this.ctx?.sampleRate || 48000;
  }

  getContextState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  async ensureStarted(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx({ sampleRate: 48000 });
        this.gainNode = this.ctx.createGain();
        this.gainNode.gain.value = this.muted ? 0 : this.volume;

        this.scriptNode = this.ctx.createScriptProcessor(1024, 0, 2);
        this.scriptNode.onaudioprocess = (ev) => {
          const outL = ev.outputBuffer.getChannelData(0);
          const outR = ev.outputBuffer.getChannelData(1);
          const len = this.ringL.length;
          const avail = (this.writePtr - this.readPtr + len) % len;

          if (this.muted) {
            outL.fill(0);
            outR.fill(0);
            this.lastOutL = 0;
            this.lastOutR = 0;
            return;
          }

          if (this.prebuffering) {
            if (avail >= 2048) {
              this.prebuffering = false;
            } else {
              for (let i = 0; i < outL.length; i++) {
                this.lastOutL *= 0.9;
                this.lastOutR *= 0.9;
                outL[i] = this.lastOutL;
                outR[i] = this.lastOutR;
              }
              return;
            }
          }

          let underrun = false;
          for (let i = 0; i < outL.length; i++) {
            if (this.readPtr !== this.writePtr) {
              const sl = this.ringL[this.readPtr];
              const sr = this.ringR[this.readPtr];
              this.readPtr = (this.readPtr + 1) % len;
              this.lastOutL = sl;
              this.lastOutR = sr;
              outL[i] = sl;
              outR[i] = sr;
            } else {
              underrun = true;
              this.lastOutL *= 0.92;
              this.lastOutR *= 0.92;
              outL[i] = this.lastOutL;
              outR[i] = this.lastOutR;
            }
          }
          if (underrun) {
            this.prebuffering = true;
          }
        };

        this.scriptNode.connect(this.gainNode);
        this.gainNode.connect(this.ctx.destination);
      }

      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
    } catch {
      // Ignore autoplay/browser gesture blocks cleanly
    }
  }

  setVolume(vol01: number): void {
    const nextVol = Math.max(0, Math.min(1, vol01));
    if (Math.abs(nextVol - this.volume) < 0.002) return;
    this.volume = nextVol;
    if (this.gainNode && this.ctx && this.ctx.state !== 'closed') {
      this.gainNode.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  setEnabled(enabled: boolean): void {
    const nextMuted = !enabled;
    const changed = this.muted !== nextMuted;
    this.muted = nextMuted;

    if (changed) {
      this.readPtr = this.writePtr;
      this.prebuffering = true;
      this.lastOutL = 0;
      this.lastOutR = 0;
      if (this.gainNode && this.ctx && this.ctx.state !== 'closed') {
        this.gainNode.gain.setTargetAtTime(
          this.muted ? 0 : this.volume,
          this.ctx.currentTime,
          0.02
        );
      }
    }

    if (enabled && this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  pushStereoAudioSamples(left: Float32Array, right: Float32Array, count: number): void {
    if (this.muted) return;
    const len = this.ringL.length;
    for (let i = 0; i < count; i++) {
      const sl = left[i];
      const sr = right[i];
      this.ringL[this.writePtr] = Number.isFinite(sl) ? Math.max(-1, Math.min(1, sl)) : 0;
      this.ringR[this.writePtr] = Number.isFinite(sr) ? Math.max(-1, Math.min(1, sr)) : 0;
      this.writePtr = (this.writePtr + 1) % len;
      if (this.writePtr === this.readPtr) {
        this.readPtr = (this.readPtr + 1) % len;
      }
    }
    const avail = (this.writePtr - this.readPtr + len) % len;
    if (avail > 16384) {
      this.readPtr = (this.writePtr - 4096 + len) % len;
    }
  }

  pushAudioSamples(samples: Float32Array, count: number): void {
    this.pushStereoAudioSamples(samples, samples, count);
  }

  dispose(): void {
    if (this.scriptNode) {
      this.scriptNode.disconnect();
      this.scriptNode = null;
    }
    if (this.gainNode) {
      this.gainNode.disconnect();
      this.gainNode = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export interface DspTelemetrySnapshot {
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
  audioLeft?: Float32Array;
  audioRight?: Float32Array;
  audioCount: number;
  audioActive: boolean;
  cu8Bytes: number;
  wavBytes: number;
  aptImageLines: number;
}

export interface DspRunParams {
  dagCanRun: boolean;
  centerFreqHz: number;
  sampleRateHz: number;
  targetAudioRate?: number;
  agcLevel: number;
  agcConnected: boolean;
  dcBlockerOnly: boolean;
  iqBalancerConnected: boolean;
  iqGainImbalance: number;
  iqPhaseSkewDeg: number;
  noiseBlankerConnected: boolean;
  nbThreshold: number;
  firConnected: boolean;
  firTaps: 31 | 63 | 127;
  windowType: 'hann' | 'hamming' | 'blackman' | 'kaiser';
  bandwidthHz: number;
  centerOffsetHz: number;
  bfoOffsetHz: number;
  squelchEnabled: boolean;
  squelchThresholdDb: number;
  demodMode: 'wbfm' | 'nfm' | 'am' | 'sam' | 'ssb' | 'none';
  ssbSideband: 'USB' | 'LSB';
  samPllBwHz: number;
  rdsConnected: boolean;
  adsbEnabled: boolean;
  adsbMinSnrDb: number;
  aisEnabled: boolean;
  aisChannel: 'A_161.975' | 'B_162.025';
  noaaAptEnabled: boolean;
  aptChannelMode: 'APT_AB' | 'CH_A' | 'CH_B';
  geoTrackerConnected: boolean;
  trackerMode: 'auto' | 'adsb' | 'ais' | 'noaa';
  stationLat: number;
  stationLon: number;
  mapRangeKm: number;
  notchConnected: boolean;
  notchFreqHz: number;
  notchQ: number;
  audioFilterConnected: boolean;
  audioSinkConnected: boolean;
  deEmphasisUs: 75 | 50 | 0;
  stereoMode: boolean;
  nfmDeviationHz: 2500 | 5000 | 12500;
  amAgcEnabled: boolean;
  audioHpfHz: 0 | 100 | 300;
  audioLpfHz: 3400 | 8000 | 15000;
  audioGainDb: number;
  nrStrength: number; // 0..100
  cwPeakConnected: boolean;
  cwPeakFreqHz: number;
  cwPeakQ: number;
  vadConnected: boolean;
  vadThresholdDb: number;
  limiterConnected: boolean;
  limiterCeilingDb: number;
  demodEnabled: boolean;
  volume: number;
  iqRecorderConnected: boolean;
  iqRecorderActive: boolean;
  iqRecorderSource: 'raw' | 'agc' | 'fir';
  wavRecordingEnabled?: boolean;
  ctcssEnabled?: boolean;
  dtmfEnabled?: boolean;
  sMeterConnected?: boolean;
  pfbConnected?: boolean;
  pfbChannels?: 4 | 8 | 16;
}

const CTCSS_TONES_HZ = [
  67.0, 69.3, 71.9, 74.4, 77.0, 79.7, 82.5, 85.4, 88.5, 91.5, 94.8, 97.4,
  100.0, 103.5, 107.2, 110.9, 114.8, 118.8, 123.0, 127.3, 131.8, 136.5, 141.3,
  146.2, 151.4, 156.7, 162.2, 167.9, 173.8, 179.9, 186.2, 192.8, 203.5, 210.7,
  218.1, 225.7, 233.6, 241.8, 250.3,
];

const DTMF_LOW_HZ = [697, 770, 852, 941];
const DTMF_HIGH_HZ = [1209, 1336, 1477, 1633];
const DTMF_KEYS = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

const ADSB_CALLSIGN_CHARSET =
  '#ABCDEFGHIJKLMNOPQRSTUVWXYZ#####_###############0123456789######';
const AIS_SIXBIT_CHARSET =
  '@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_ !"#$%&\'()*+,-./0123456789:;<=>?';

interface AdsbCprCacheEntry {
  evenLat?: number;
  evenLon?: number;
  evenTs?: number;
  oddLat?: number;
  oddLon?: number;
  oddTs?: number;
  callsign?: string;
  altitudeFt?: number;
  headingDeg?: number;
  speedKnots?: number;
}

function cprNl(lat: number): number {
  if (Math.abs(lat) >= 87.0) return 1;
  if (lat === 0) return 59;
  const nz = 15;
  const denom = Math.cos((Math.PI * Math.abs(lat)) / 180);
  const cosTerm = 1 - Math.cos(Math.PI / (2 * nz));
  const inner = 1 - cosTerm / Math.max(1e-9, denom * denom);
  if (inner <= -1 || inner >= 1) return 1;
  return Math.max(1, Math.floor((2 * Math.PI) / Math.acos(inner)));
}

function cprMod(x: number, y: number): number {
  return x - y * Math.floor(x / y);
}

/**
 * Production Complex IQ DSP Pipeline (100% Real RTL-SDR IQ Execution)
 */
export class DspProcessor {
  readonly fft = new Radix2FFT(2048);
  readonly channelFft = new Radix2FFT(512);
  readonly audioFft = new Radix2FFT(1024);
  readonly rdsDecoder = new RdsBasebandDecoder();
  readonly audioSink = new WebAudioSink();

  // DC blocker & IQ conditioning state
  private dcPrevInI = 0;
  private dcPrevInQ = 0;
  private dcPrevOutI = 0;
  private dcPrevOutQ = 0;
  private agcGain = 1.0;
  private nbMovingRms = 0.05;

  // NCO & FIR state
  private ncoPhase = 0;
  private decimCounter = 0;
  private firNumTaps = 63;
  private readonly maxFirTaps = 127;
  private readonly firCoeffs = new Float32Array(127);
  private readonly firHistI = new Float32Array(127);
  private readonly firHistQ = new Float32Array(127);
  private firHistPtr = 0;
  private lastFirBw = -1;
  private lastFirRate = -1;
  private lastFirTaps = -1;
  private lastFirWindow = '';

  // Discriminator, SAM PLL, SSB Weaver, Audio Filters, Notch, CW Peak, Limiter state
  private prevDiscI = 1;
  private prevDiscQ = 0;
  private samPllPhase = 0;
  private samPllFreq = 0;
  private ssbPhase = 0;
  private deEmphPrev = 0;
  private fmAudioDcIn = 0;
  private fmAudioDcOut = 0;
  private amDcPrevIn = 0;
  private amDcPrevOut = 0;
  private amAudioGain = 1.0;
  private basebandAudioLpf = 0;
  private prevBbAudio = 0;
  private audioSamplePhase = 0;
  private audioHpfPrevIn = 0;
  private audioHpfPrevOut = 0;
  private audioLpfPrevOut = 0;
  private notchX1 = 0;
  private notchX2 = 0;
  private notchY1 = 0;
  private notchY2 = 0;
  private cwX1 = 0;
  private cwX2 = 0;
  private cwY1 = 0;
  private cwY2 = 0;
  private nrNoiseFloor = 0.01;
  private limiterEnv = 1.0;
  private pilotPhase = 0;
  private pilotPllFreq = 0;
  private pilotPowerAcc = 0;
  private basebandStereoDiffLpf = 0;
  private prevBbStereoDiff = 0;
  private deEmphPrevR = 0;
  private fmAudioDcInR = 0;
  private fmAudioDcOutR = 0;

  // Real .cu8 Capture Recorder (max 64 MB in-browser)
  private cu8Chunks: Uint8Array[] = [];
  private cu8ByteCount = 0;
  private static readonly MAX_CU8_BYTES = 64 * 1024 * 1024;

  // Real 16-bit Stereo PCM .wav Audio Recorder (max 64 MB in-browser)
  private wavChunks: Uint8Array[] = [];
  private wavByteCount = 0;
  private wavSampleRate = 48000;

  // Working buffers (sized for 64KB pipelined WebUSB chunks)
  private readonly preAgcIq = new Float32Array(65536 * 2);
  private readonly workIq = new Float32Array(65536 * 2);
  private readonly decimatedIq = new Float32Array(16384 * 2);
  private readonly mpxBuf = new Float32Array(16384);
  private readonly audioBuf = new Float32Array(8192);
  private readonly audioBufR = new Float32Array(8192);
  private readonly audioFftRing = new Float32Array(1024);
  private audioFftRingPtr = 0;

  // Goertzel CTCSS & DTMF 8 kHz tone buffer
  private toneDecimAcc = 0;
  private toneDecimCount = 0;
  private readonly toneBuf8k = new Float32Array(1600);
  private toneBufPtr = 0;
  private lastCtcssHz: number | null = null;
  private dtmfDigits = '';
  private dtmfActiveDigit: string | null = null;
  private lastDtmfCandidate: string | null = null;
  private sMeterDbmSmooth = -105;

  // Shared 60 FPS Telemetry Arrays
  readonly fftDbm = new Float32Array(2048).fill(-105);
  readonly filteredFftDbm = new Float32Array(512).fill(-105);
  readonly audioFftDbm = new Float32Array(512).fill(-95);
  readonly iqConstellation = new Float32Array(128 * 2);
  readonly rdsConstellation = new Float32Array(96 * 2);
  readonly audioWaveform = new Float32Array(256);
  readonly filterResponseDb = new Float32Array(96);
  readonly aptScanline = new Uint8Array(256);

  // Rolling 256x480 NOAA APT image raster buffer for PNG export
  private static readonly APT_IMAGE_HEIGHT = 480;
  private readonly aptImageHistory = new Uint8Array(256 * DspProcessor.APT_IMAGE_HEIGHT);
  private aptTotalLinesWritten = 0;

  // ADS-B, AIS & NOAA APT real-signal telemetry state
  private adsbPreambleHits = 0;
  private adsbValidFrames = 0;
  private adsbCprCache = new Map<string, AdsbCprCacheEntry>();
  private aisFlagHits = 0;
  private aisValidFrames = 0;
  private aisSymPhase = 0;
  private aisPrevBit = 0;
  private aisShiftByte = 0;
  private aisOnesRun = 0;
  private aisInFrame = false;
  private aisByteBuf = new Uint8Array(64);
  private aisBitInByte = 0;
  private aisByteCount = 0;
  private aisVesselNames = new Map<string, string>();
  private aptCarrierPhase = 0;
  private aptLpI = 0;
  private aptLpQ = 0;
  private aptPixelIdx = 0;
  private aptSamplePhase = 0;
  private aptLineCount = 0;
  private aptSyncLocked = false;
  private trackerTargets = new Map<string, TrackerTarget>();

  constructor() {
    this.computeFirCoefficients(150000, 2400000, 63, 'hamming');
  }

  getRecordedByteCount(): number {
    return this.cu8ByteCount;
  }

  clearRecordedCu8(): void {
    this.cu8Chunks = [];
    this.cu8ByteCount = 0;
  }

  buildRecordedCu8Bytes(): Uint8Array | null {
    if (this.cu8ByteCount === 0 || this.cu8Chunks.length === 0) return null;
    const out = new Uint8Array(this.cu8ByteCount);
    let offset = 0;
    for (const c of this.cu8Chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }

  buildRecordedCu8Blob(): Blob | null {
    if (this.cu8ByteCount === 0 || this.cu8Chunks.length === 0) return null;
    const parts: BlobPart[] = this.cu8Chunks.map((c) => {
      const ab = new ArrayBuffer(c.byteLength);
      new Uint8Array(ab).set(c);
      return ab;
    });
    return new Blob(parts, { type: 'application/octet-stream' });
  }

  getRecordedWavByteCount(): number {
    return this.wavByteCount;
  }

  clearRecordedWav(): void {
    this.wavChunks = [];
    this.wavByteCount = 0;
  }

  buildRecordedWavBytes(): Uint8Array | null {
    if (this.wavByteCount === 0 || this.wavChunks.length === 0) return null;
    const out = new Uint8Array(44 + this.wavByteCount);
    const view = new DataView(out.buffer);
    const sr = this.wavSampleRate || 48000;
    const numChannels = 2;
    const bitsPerSample = 16;
    const byteRate = sr * numChannels * (bitsPerSample / 8);
    const blockAlign = numChannels * (bitsPerSample / 8);

    // RIFF header
    out.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
    view.setUint32(4, 36 + this.wavByteCount, true);
    out.set([0x57, 0x41, 0x56, 0x45], 8); // "WAVE"
    // fmt chunk
    out.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    // data chunk
    out.set([0x64, 0x61, 0x74, 0x61], 36); // "data"
    view.setUint32(40, this.wavByteCount, true);

    let offset = 44;
    for (const c of this.wavChunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }

  buildRecordedWavBlob(): Blob | null {
    const bytes = this.buildRecordedWavBytes();
    if (!bytes) return null;
    const copy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copy).set(bytes);
    return new Blob([copy], { type: 'audio/wav' });
  }

  exportAptImageData(): { width: number; height: number; pixels: Uint8Array } | null {
    const lines = Math.min(this.aptTotalLinesWritten, DspProcessor.APT_IMAGE_HEIGHT);
    if (lines <= 0) return null;
    const out = new Uint8Array(256 * lines);
    const startLine =
      this.aptTotalLinesWritten <= DspProcessor.APT_IMAGE_HEIGHT
        ? 0
        : this.aptTotalLinesWritten % DspProcessor.APT_IMAGE_HEIGHT;
    for (let r = 0; r < lines; r++) {
      const srcRow = (startLine + r) % DspProcessor.APT_IMAGE_HEIGHT;
      out.set(
        this.aptImageHistory.subarray(srcRow * 256, srcRow * 256 + 256),
        r * 256
      );
    }
    return { width: 256, height: lines, pixels: out };
  }

  resetTransientState(): void {
    this.dcPrevInI = 0;
    this.dcPrevInQ = 0;
    this.dcPrevOutI = 0;
    this.dcPrevOutQ = 0;
    this.agcGain = 1.0;
    this.nbMovingRms = 0.05;
    this.ncoPhase = 0;
    this.decimCounter = 0;
    this.firHistI.fill(0);
    this.firHistQ.fill(0);
    this.firHistPtr = 0;
    this.prevDiscI = 1;
    this.prevDiscQ = 0;
    this.samPllPhase = 0;
    this.samPllFreq = 0;
    this.ssbPhase = 0;
    this.deEmphPrev = 0;
    this.fmAudioDcIn = 0;
    this.fmAudioDcOut = 0;
    this.amDcPrevIn = 0;
    this.amDcPrevOut = 0;
    this.amAudioGain = 1.0;
    this.basebandAudioLpf = 0;
    this.prevBbAudio = 0;
    this.audioSamplePhase = 0;
    this.audioHpfPrevIn = 0;
    this.audioHpfPrevOut = 0;
    this.audioLpfPrevOut = 0;
    this.notchX1 = 0;
    this.notchX2 = 0;
    this.notchY1 = 0;
    this.notchY2 = 0;
    this.cwX1 = 0;
    this.cwX2 = 0;
    this.cwY1 = 0;
    this.cwY2 = 0;
    this.nrNoiseFloor = 0.01;
    this.limiterEnv = 1.0;
    this.pilotPhase = 0;
    this.pilotPllFreq = 0;
    this.pilotPowerAcc = 0;
    this.basebandStereoDiffLpf = 0;
    this.prevBbStereoDiff = 0;
    this.deEmphPrevR = 0;
    this.fmAudioDcInR = 0;
    this.fmAudioDcOutR = 0;
    this.toneDecimAcc = 0;
    this.toneDecimCount = 0;
    this.toneBufPtr = 0;
    this.lastCtcssHz = null;
    this.dtmfActiveDigit = null;
    this.audioFftRing.fill(0);
    this.audioFftRingPtr = 0;
    this.aisSymPhase = 0;
    this.aisInFrame = false;
    this.aisByteCount = 0;
    this.aptCarrierPhase = 0;
    this.aptLpI = 0;
    this.aptLpQ = 0;
    this.aptSamplePhase = 0;
  }

  clearTelemetry(): void {
    this.fftDbm.fill(-105);
    this.filteredFftDbm.fill(-105);
    this.audioFftDbm.fill(-95);
    this.iqConstellation.fill(0);
    this.rdsConstellation.fill(0);
    this.audioWaveform.fill(0);
    this.aptScanline.fill(0);
    this.aptImageHistory.fill(0);
    this.aptTotalLinesWritten = 0;
    this.adsbPreambleHits = 0;
    this.adsbValidFrames = 0;
    this.adsbCprCache.clear();
    this.aisFlagHits = 0;
    this.aisValidFrames = 0;
    this.aisVesselNames.clear();
    this.aptLineCount = 0;
    this.aptSyncLocked = false;
    this.dtmfDigits = '';
    this.lastDtmfCandidate = null;
    this.sMeterDbmSmooth = -105;
    this.trackerTargets.clear();
    this.resetTransientState();
    this.rdsDecoder.reset();
    this.audioSink.setEnabled(false);
  }

  computeFirCoefficients(
    bandwidthHz: number,
    sampleRateHz: number,
    taps: 31 | 63 | 127 = 63,
    windowType: 'hann' | 'hamming' | 'blackman' | 'kaiser' = 'hamming'
  ): void {
    if (
      bandwidthHz === this.lastFirBw &&
      sampleRateHz === this.lastFirRate &&
      taps === this.lastFirTaps &&
      windowType === this.lastFirWindow
    ) {
      return;
    }
    this.lastFirBw = bandwidthHz;
    this.lastFirRate = sampleRateHz;
    this.lastFirTaps = taps;
    this.lastFirWindow = windowType;
    this.firNumTaps = Math.min(this.maxFirTaps, taps);

    const M = this.firNumTaps - 1;
    const fc = Math.min(0.45, Math.max(0.012, (bandwidthHz * 0.5) / sampleRateHz));
    let sum = 0;

    for (let n = 0; n < this.firNumTaps; n++) {
      const k = n - M / 2;
      const sinc = k === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * k) / (Math.PI * k);
      const r = n / M;
      let win = 1;
      if (windowType === 'hann') {
        win = 0.5 * (1 - Math.cos(2 * Math.PI * r));
      } else if (windowType === 'blackman') {
        win = 0.42 - 0.5 * Math.cos(2 * Math.PI * r) + 0.08 * Math.cos(4 * Math.PI * r);
      } else if (windowType === 'kaiser') {
        const t = 2 * r - 1;
        const beta = 4.5;
        const arg = Math.sqrt(Math.max(0, 1 - t * t));
        win = Math.cosh(beta * arg) / Math.cosh(beta);
      } else {
        win = 0.54 - 0.46 * Math.cos(2 * Math.PI * r);
      }
      const val = sinc * win;
      this.firCoeffs[n] = val;
      sum += val;
    }

    if (sum !== 0) {
      for (let n = 0; n < this.firNumTaps; n++) {
        this.firCoeffs[n] /= sum;
      }
    }

    const bins = this.filterResponseDb.length;
    const halfSpanHz = 250000;
    const halfBw = bandwidthHz * 0.5;
    const orderExp = this.firNumTaps >= 127 ? 5.6 : this.firNumTaps <= 31 ? 3.1 : 4.2;
    for (let i = 0; i < bins; i++) {
      const f = ((i / (bins - 1)) * 2 - 1) * halfSpanHz;
      const ratio = Math.abs(f) / Math.max(1000, halfBw);
      const rolloff = -24 * Math.pow(ratio, orderExp);
      this.filterResponseDb[i] = Math.max(-72, Math.min(0, rolloff));
    }
  }

  processIqBlock(
    rawIq: Float32Array,
    numSamples: number,
    params: DspRunParams
  ): DspTelemetrySnapshot {
    const count = Math.min(numSamples, 65536);
    this.computeFirCoefficients(
      params.bandwidthHz,
      params.sampleRateHz,
      params.firTaps,
      params.windowType
    );

    // 1. Conditioning: DC Blocker -> preAgcIq + IQ Balancer + Noise Blanker + RMS AGC -> workIq
    if (!Number.isFinite(this.dcPrevOutI) || !Number.isFinite(this.dcPrevOutQ)) {
      this.dcPrevInI = 0;
      this.dcPrevInQ = 0;
      this.dcPrevOutI = 0;
      this.dcPrevOutQ = 0;
    }
    if (!Number.isFinite(this.agcGain)) {
      this.agcGain = 1.0;
    }

    const useDc = params.agcConnected || params.dcBlockerOnly;
    const useAgc = params.agcConnected && !params.dcBlockerOnly;
    const iBalGain = params.iqBalancerConnected ? Math.pow(10, params.iqGainImbalance / 20) : 1.0;
    const phaseRad = params.iqBalancerConnected ? (params.iqPhaseSkewDeg * Math.PI) / 180 : 0;
    const tanPhase = Math.tan(phaseRad);
    const cosPhaseInv = 1 / Math.max(0.25, Math.cos(phaseRad));
    const nbThreshSq = params.nbThreshold * params.nbThreshold;

    if (useDc || params.iqBalancerConnected || params.noiseBlankerConnected) {
      const targetRms = 0.18 + (params.agcLevel / 100) * 0.65;
      let powerAcc = 0;
      const dcAlpha = 0.999;

      for (let i = 0; i < count; i++) {
        let inI = rawIq[i * 2];
        let inQ = rawIq[i * 2 + 1];

        if (params.iqBalancerConnected) {
          const balI = inI * iBalGain;
          const balQ = (inQ - balI * Math.sin(phaseRad)) * cosPhaseInv + balI * 0 * tanPhase;
          inI = balI;
          inQ = balQ;
        }

        if (params.noiseBlankerConnected) {
          const magSq = inI * inI + inQ * inQ;
          const rmsSq = this.nbMovingRms * this.nbMovingRms;
          if (magSq > rmsSq * nbThreshSq && rmsSq > 1e-6) {
            inI = 0;
            inQ = 0;
          } else {
            this.nbMovingRms = this.nbMovingRms * 0.995 + Math.sqrt(magSq) * 0.005;
          }
        }

        let dcI = inI;
        let dcQ = inQ;
        if (useDc) {
          dcI = inI - this.dcPrevInI + dcAlpha * this.dcPrevOutI;
          dcQ = inQ - this.dcPrevInQ + dcAlpha * this.dcPrevOutQ;
          this.dcPrevInI = inI;
          this.dcPrevInQ = inQ;
          this.dcPrevOutI = dcI;
          this.dcPrevOutQ = dcQ;
        }

        this.preAgcIq[i * 2] = dcI;
        this.preAgcIq[i * 2 + 1] = dcQ;

        const g = useAgc ? this.agcGain : 1.0;
        const scaledI = dcI * g;
        const scaledQ = dcQ * g;
        this.workIq[i * 2] = scaledI;
        this.workIq[i * 2 + 1] = scaledQ;
        powerAcc += scaledI * scaledI + scaledQ * scaledQ;
      }

      if (useAgc) {
        const rms = Math.sqrt(powerAcc / Math.max(1, count) + 1e-9);
        const desiredGain = Math.min(20, Math.max(0.08, targetRms / rms));
        this.agcGain = this.agcGain * 0.88 + desiredGain * 0.12;
      }
    } else {
      for (let i = 0; i < count * 2; i++) {
        this.preAgcIq[i] = rawIq[i];
        this.workIq[i] = rawIq[i];
      }
    }

    // 2. 2048-pt Hann-windowed FFT on pre-AGC IQ
    this.fft.computePowerSpectrumDbm(this.preAgcIq, this.fftDbm, count);

    const totalOffsetHz = params.centerOffsetHz + params.bfoOffsetHz;
    let peakDbm = -110;
    let floorSum = 0;
    let floorCount = 0;
    const centerIdx = 1024 + Math.round((totalOffsetHz / params.sampleRateHz) * 2048);
    const halfPassBins = Math.max(
      4,
      Math.round((params.bandwidthHz / 2 / params.sampleRateHz) * 2048)
    );

    for (let b = 2; b < 2046; b++) {
      if (Math.abs(b - 1024) <= 4) continue;
      if (Math.abs(b - centerIdx) <= halfPassBins) {
        const avg5 =
          (this.fftDbm[b - 2] +
            this.fftDbm[b - 1] +
            this.fftDbm[b] +
            this.fftDbm[b + 1] +
            this.fftDbm[b + 2]) *
          0.2;
        if (avg5 > peakDbm) peakDbm = avg5;
      } else {
        floorSum += this.fftDbm[b];
        floorCount++;
      }
    }
    const noiseFloorDbm = floorSum / Math.max(1, floorCount);
    const snrDb = Math.max(0, peakDbm - noiseFloorDbm - 2.0);

    // Sample 128 real IQ constellation points
    const stepConst = Math.max(1, Math.floor(count / 128));
    for (let i = 0; i < 128; i++) {
      const idx = Math.min(count - 1, i * stepConst);
      this.iqConstellation[i * 2] = this.workIq[idx * 2];
      this.iqConstellation[i * 2 + 1] = this.workIq[idx * 2 + 1];
    }

    // 3. Frequency Translating FIR Low-Pass & Decimation -> ~240 kHz
    const decimFactor = Math.max(1, Math.round(params.sampleRateHz / 240000));
    const interRate = params.sampleRateHz / decimFactor;
    let decimCount = 0;

    const maxDecim = 16384;
    if (!params.dagCanRun) {
      this.audioWaveform.fill(0);
      this.audioFftDbm.fill(-95);
      this.filteredFftDbm.fill(-105);
      if (typeof window !== 'undefined' && params.targetAudioRate === undefined) {
        this.audioSink.setEnabled(false);
      }
      this.rdsConstellation.fill(0);
      return {
        fftDbm: this.fftDbm,
        filteredFftDbm: this.filteredFftDbm,
        audioFftDbm: this.audioFftDbm,
        iqConstellation: this.iqConstellation,
        rdsConstellation: this.rdsConstellation,
        audioWaveform: this.audioWaveform,
        filterResponseDb: this.filterResponseDb,
        aptScanline: this.aptScanline,
        signalPowerDbm: peakDbm,
        noiseFloorDbm,
        snrDb,
        rds: {
          ps: '--------',
          pi: '----',
          rt: 'DAG error — fix invalid node wiring to resume demodulation',
          pty: 'PTY 0',
          locked: false,
          stereoPilot: false,
          crcValidBlocks: 0,
        },
        tracker: {
          mode: 'standby',
          preambleHits: this.adsbPreambleHits + this.aisFlagHits,
          validFrames: this.adsbValidFrames + this.aisValidFrames,
          carrierSnrDb: snrDb,
          statusText: 'DAG blocked — resolve node wiring error',
          aptLineCount: this.aptLineCount,
          aptSyncLocked: this.aptSyncLocked,
          targets: [],
        },
        toneSnapshot: {
          ctcssHz: null,
          dtmfDigits: this.dtmfDigits,
          dtmfActiveDigit: null,
          sMeterDbm: peakDbm,
          sMeterLabel: DspProcessor.formatSMeter(peakDbm),
          stereoPilotLocked: false,
          pfbChannelDbm: [],
        },
        audioCount: 0,
        audioActive: false,
        cu8Bytes: this.cu8ByteCount,
        wavBytes: this.wavByteCount,
        aptImageLines: Math.min(this.aptTotalLinesWritten, DspProcessor.APT_IMAGE_HEIGHT),
      };
    }

    if (params.firConnected) {
      const ncoStep = (-2 * Math.PI * totalOffsetHz) / params.sampleRateHz;
      const TAPS = this.firNumTaps;

      for (let i = 0; i < count; i++) {
        const c = Math.cos(this.ncoPhase);
        const s = Math.sin(this.ncoPhase);
        this.ncoPhase = (this.ncoPhase + ncoStep) % (2 * Math.PI);

        const xI = this.workIq[i * 2];
        const xQ = this.workIq[i * 2 + 1];

        const mI = xI * c - xQ * s;
        const mQ = xI * s + xQ * c;

        this.firHistI[this.firHistPtr] = mI;
        this.firHistQ[this.firHistPtr] = mQ;
        this.firHistPtr = (this.firHistPtr + 1) % TAPS;

        if (this.decimCounter === 0 && decimCount < maxDecim) {
          let accI = 0;
          let accQ = 0;
          let p = this.firHistPtr;
          for (let t = 0; t < TAPS; t++) {
            const coeff = this.firCoeffs[t];
            accI += this.firHistI[p] * coeff;
            accQ += this.firHistQ[p] * coeff;
            p = (p + 1) % TAPS;
          }
          this.decimatedIq[decimCount * 2] = accI;
          this.decimatedIq[decimCount * 2 + 1] = accQ;
          decimCount++;
        }
        this.decimCounter = (this.decimCounter + 1) % decimFactor;
      }
    } else if (params.demodMode !== 'none' || params.rdsConnected || params.aisEnabled) {
      for (let i = 0; i < count; i++) {
        if (this.decimCounter === 0 && decimCount < maxDecim) {
          this.decimatedIq[decimCount * 2] = this.workIq[i * 2];
          this.decimatedIq[decimCount * 2 + 1] = this.workIq[i * 2 + 1];
          decimCount++;
        }
        this.decimCounter = (this.decimCounter + 1) % decimFactor;
      }
    }

    if (decimCount >= 64) {
      this.channelFft.computePowerSpectrumDbm(this.decimatedIq, this.filteredFftDbm, decimCount);
    } else {
      this.filteredFftDbm.fill(-105);
    }

    // Optional .cu8 IQ Capture Recorder
    if (
      params.iqRecorderConnected &&
      params.iqRecorderActive &&
      this.cu8ByteCount < DspProcessor.MAX_CU8_BYTES
    ) {
      const srcBuf =
        params.iqRecorderSource === 'raw'
          ? rawIq
          : params.iqRecorderSource === 'fir' && params.firConnected
          ? this.decimatedIq
          : this.workIq;
      const srcPairs =
        params.iqRecorderSource === 'fir' && params.firConnected ? decimCount : count;
      if (srcPairs > 0) {
        const bytesToWrite = Math.min(
          srcPairs * 2,
          DspProcessor.MAX_CU8_BYTES - this.cu8ByteCount
        );
        const chunk = new Uint8Array(bytesToWrite);
        for (let i = 0; i < bytesToWrite; i++) {
          const v = srcBuf[i] * 127.5 + 127.5;
          chunk[i] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
        }
        this.cu8Chunks.push(chunk);
        this.cu8ByteCount += bytesToWrite;
      }
    }

    const squelched = params.squelchEnabled && peakDbm < params.squelchThresholdDb;

    // 4. Demodulator Stage (WBFM Stereo 19kHz PLL + 38kHz L-R / NFM / AM / SAM / SSB)
    let mpxCount = 0;
    let audioCount = 0;
    const targetAudioRate = params.targetAudioRate ?? this.audioSink.getActualSampleRate();
    const phaseStep = targetAudioRate / interRate;
    const hasDeEmph = params.deEmphasisUs > 0;
    const tau = Math.max(1e-6, params.deEmphasisUs * 1e-6);
    const deEmphAlpha = hasDeEmph ? Math.exp(-1 / (targetAudioRate * tau)) : 0;
    const pilotStep = (2 * Math.PI * 19000) / interRate;
    const nfmGain = params.nfmDeviationHz === 2500 ? 4.2 : params.nfmDeviationHz === 12500 ? 1.4 : 2.4;

    const bbCutoffHz = params.demodMode === 'wbfm' ? 15000 : params.demodMode === 'ssb' ? 3200 : 4800;
    const bbRc = 1 / (2 * Math.PI * bbCutoffHz);
    const bbAlpha = (1 / interRate) / (bbRc + 1 / interRate);
    const amDcAlpha = Math.max(0.95, 1 - (2 * Math.PI * 60) / interRate);
    const fmDcAlpha = Math.max(0.98, 1 - (2 * Math.PI * 25) / targetAudioRate);
    const samLoopGain = Math.min(0.12, (2 * Math.PI * params.samPllBwHz) / interRate);
    const ssbWeaverStep = ((params.ssbSideband === 'USB' ? 1 : -1) * 2 * Math.PI * 1500) / interRate;

    const trackPilot =
      (params.demodMode === 'wbfm' && params.stereoMode) || params.rdsConnected;
    const useStereoDecode =
      params.demodMode === 'wbfm' && params.stereoMode && this.pilotPowerAcc > 0.014;

    if ((params.demodMode !== 'none' || params.rdsConnected) && decimCount > 0 && !squelched) {
      let pilotI = 0;
      let pilotQ = 0;
      let amSqAcc = 0;

      for (let i = 0; i < decimCount; i++) {
        const curI = this.decimatedIq[i * 2];
        const curQ = this.decimatedIq[i * 2 + 1];

        let dPhi = 0;
        if (params.demodMode === 'wbfm' || params.demodMode === 'nfm' || params.rdsConnected) {
          const cross = curQ * this.prevDiscI - curI * this.prevDiscQ;
          const dot = curI * this.prevDiscI + curQ * this.prevDiscQ;
          dPhi = Math.atan2(cross, dot + 1e-12);
          this.prevDiscI = curI;
          this.prevDiscQ = curQ;
        }

        if (trackPilot) {
          const c19 = Math.cos(this.pilotPhase);
          const s19 = Math.sin(this.pilotPhase);
          pilotI += dPhi * c19;
          pilotQ += dPhi * s19;
          const pErr = Math.max(-0.5, Math.min(0.5, -dPhi * s19));
          this.pilotPllFreq = Math.max(
            -0.004,
            Math.min(0.004, this.pilotPllFreq + pErr * 0.000012)
          );
          this.pilotPhase =
            (this.pilotPhase + pilotStep + this.pilotPllFreq + pErr * 0.0035) % (2 * Math.PI);
        }

        if (params.rdsConnected) {
          this.mpxBuf[mpxCount++] = dPhi;
        }

        if (params.demodMode !== 'none') {
          let bbRaw = 0;
          let bbStereoDiffRaw = 0;
          if (params.demodMode === 'wbfm') {
            bbRaw = Math.max(-1, Math.min(1, dPhi * 0.58));
            if (useStereoDecode) {
              const c38 = Math.cos(2 * this.pilotPhase);
              bbStereoDiffRaw = Math.max(-1, Math.min(1, dPhi * c38 * 2.0 * 0.58));
            }
          } else if (params.demodMode === 'nfm') {
            bbRaw = Math.max(-1, Math.min(1, dPhi * nfmGain));
          } else if (params.demodMode === 'am') {
            const mag = Math.sqrt(curI * curI + curQ * curQ);
            const ac = mag - this.amDcPrevIn + amDcAlpha * this.amDcPrevOut;
            this.amDcPrevIn = mag;
            this.amDcPrevOut = Number.isFinite(ac) ? ac : 0;
            bbRaw = this.amDcPrevOut;
          } else if (params.demodMode === 'sam') {
            const c = Math.cos(this.samPllPhase);
            const s = Math.sin(this.samPllPhase);
            const rotI = curI * c + curQ * s;
            const rotQ = -curI * s + curQ * c;
            const err = Math.atan2(rotQ, Math.abs(rotI) + 1e-6);
            this.samPllFreq = Math.max(
              -0.08,
              Math.min(0.08, this.samPllFreq + samLoopGain * 0.05 * err)
            );
            this.samPllPhase =
              (this.samPllPhase + this.samPllFreq + samLoopGain * err) % (2 * Math.PI);
            const ac = rotI - this.amDcPrevIn + amDcAlpha * this.amDcPrevOut;
            this.amDcPrevIn = rotI;
            this.amDcPrevOut = Number.isFinite(ac) ? ac : 0;
            bbRaw = this.amDcPrevOut;
          } else if (params.demodMode === 'ssb') {
            this.ssbPhase = (this.ssbPhase + ssbWeaverStep) % (2 * Math.PI);
            const c = Math.cos(this.ssbPhase);
            const s = Math.sin(this.ssbPhase);
            bbRaw = curI * c - curQ * s;
          }

          this.basebandAudioLpf += bbAlpha * (bbRaw - this.basebandAudioLpf);
          if (!Number.isFinite(this.basebandAudioLpf)) this.basebandAudioLpf = 0;

          if (useStereoDecode) {
            this.basebandStereoDiffLpf += bbAlpha * (bbStereoDiffRaw - this.basebandStereoDiffLpf);
            if (!Number.isFinite(this.basebandStereoDiffLpf)) this.basebandStereoDiffLpf = 0;
          } else {
            this.basebandStereoDiffLpf = 0;
          }

          this.audioSamplePhase += phaseStep;
          if (this.audioSamplePhase >= 1) {
            this.audioSamplePhase -= 1;
            const t = Math.max(
              0,
              Math.min(1, 1 - this.audioSamplePhase / Math.max(1e-6, phaseStep))
            );
            const interp = this.prevBbAudio + t * (this.basebandAudioLpf - this.prevBbAudio);

            if (audioCount < this.audioBuf.length) {
              if (params.demodMode === 'wbfm' || params.demodMode === 'nfm') {
                if (hasDeEmph) {
                  this.deEmphPrev = interp * (1 - deEmphAlpha) + this.deEmphPrev * deEmphAlpha;
                } else {
                  this.deEmphPrev = interp;
                }
                const dcRemoved =
                  this.deEmphPrev - this.fmAudioDcIn + fmDcAlpha * this.fmAudioDcOut;
                this.fmAudioDcIn = this.deEmphPrev;
                this.fmAudioDcOut = Number.isFinite(dcRemoved) ? dcRemoved : 0;

                if (useStereoDecode) {
                  const interpDiff =
                    this.prevBbStereoDiff +
                    t * (this.basebandStereoDiffLpf - this.prevBbStereoDiff);
                  if (hasDeEmph) {
                    this.deEmphPrevR =
                      interpDiff * (1 - deEmphAlpha) + this.deEmphPrevR * deEmphAlpha;
                  } else {
                    this.deEmphPrevR = interpDiff;
                  }
                  const dcDiff =
                    this.deEmphPrevR - this.fmAudioDcInR + fmDcAlpha * this.fmAudioDcOutR;
                  this.fmAudioDcInR = this.deEmphPrevR;
                  this.fmAudioDcOutR = Number.isFinite(dcDiff) ? dcDiff : 0;

                  const left = this.fmAudioDcOut + this.fmAudioDcOutR;
                  const right = this.fmAudioDcOut - this.fmAudioDcOutR;
                  this.audioBuf[audioCount] = Math.max(-1, Math.min(1, left));
                  this.audioBufR[audioCount] = Math.max(-1, Math.min(1, right));
                  audioCount++;
                } else {
                  const monoScale =
                    params.demodMode === 'wbfm' && !params.stereoMode ? 0.9 : 1.0;
                  const mono = Math.max(-1, Math.min(1, this.fmAudioDcOut * monoScale));
                  this.audioBuf[audioCount] = mono;
                  this.audioBufR[audioCount] = mono;
                  audioCount++;
                }
              } else {
                const gained = interp * (params.amAgcEnabled ? this.amAudioGain : 1.8);
                amSqAcc += interp * interp;
                const val = Math.max(-1, Math.min(1, gained));
                this.audioBuf[audioCount] = val;
                this.audioBufR[audioCount] = val;
                audioCount++;
              }
            }
          }
          this.prevBbAudio = this.basebandAudioLpf;
          this.prevBbStereoDiff = this.basebandStereoDiffLpf;
        }
      }

      if (
        (params.demodMode === 'am' || params.demodMode === 'sam' || params.demodMode === 'ssb') &&
        params.amAgcEnabled &&
        audioCount > 0
      ) {
        const amRms = Math.sqrt(amSqAcc / audioCount + 1e-9);
        const target = Math.min(12, Math.max(0.4, 0.24 / amRms));
        this.amAudioGain = this.amAudioGain * 0.9 + target * 0.1;
      }

      if (trackPilot) {
        const pilotMag = Math.sqrt(pilotI * pilotI + pilotQ * pilotQ) / Math.max(1, decimCount);
        this.pilotPowerAcc = this.pilotPowerAcc * 0.85 + pilotMag * 0.15;
      } else {
        this.pilotPowerAcc = 0;
      }
    }

    const stereoPilotDetected = params.demodMode === 'wbfm' && this.pilotPowerAcc > 0.014;

    // 4b. Audio Conditioning Stages (preserves stereo side diff for WBFM Stereo)
    if (audioCount > 0) {
      const fs = targetAudioRate;
      const preserveStereo = useStereoDecode;

      if (params.audioFilterConnected) {
        const useHpf = params.audioHpfHz > 0;
        const rcHpf = useHpf ? 1 / (2 * Math.PI * params.audioHpfHz) : 0;
        const hpfAlpha = useHpf ? rcHpf / (rcHpf + 1 / fs) : 1;
        const rcLpf = 1 / (2 * Math.PI * params.audioLpfHz);
        const lpfAlpha = (1 / fs) / (rcLpf + 1 / fs);
        const linearGain = Math.pow(10, params.audioGainDb / 20);

        for (let i = 0; i < audioCount; i++) {
          const midIn = preserveStereo
            ? 0.5 * (this.audioBuf[i] + this.audioBufR[i])
            : this.audioBuf[i];
          const sideIn = preserveStereo ? 0.5 * (this.audioBuf[i] - this.audioBufR[i]) : 0;
          let s = midIn;
          if (useHpf) {
            const hp = hpfAlpha * (this.audioHpfPrevOut + s - this.audioHpfPrevIn);
            this.audioHpfPrevIn = s;
            this.audioHpfPrevOut = Number.isFinite(hp) ? hp : 0;
            s = this.audioHpfPrevOut;
          }
          this.audioLpfPrevOut = this.audioLpfPrevOut + lpfAlpha * (s - this.audioLpfPrevOut);
          if (!Number.isFinite(this.audioLpfPrevOut)) this.audioLpfPrevOut = 0;
          const midOut = this.audioLpfPrevOut * linearGain;
          const sideOut = sideIn * linearGain;
          this.audioBuf[i] = Math.max(-1, Math.min(1, midOut + sideOut));
          this.audioBufR[i] = Math.max(-1, Math.min(1, midOut - sideOut));
        }
      }

      if (params.notchConnected) {
        const w0 = (2 * Math.PI * Math.min(fs * 0.45, Math.max(50, params.notchFreqHz))) / fs;
        const q = Math.max(1, params.notchQ);
        const alpha = Math.sin(w0) / (2 * q);
        const b0 = 1 / (1 + alpha);
        const b1 = (-2 * Math.cos(w0)) * b0;
        const b2 = b0;
        const a1 = b1;
        const a2 = (1 - alpha) * b0;
        for (let i = 0; i < audioCount; i++) {
          const x = preserveStereo
            ? 0.5 * (this.audioBuf[i] + this.audioBufR[i])
            : this.audioBuf[i];
          const side = preserveStereo ? 0.5 * (this.audioBuf[i] - this.audioBufR[i]) : 0;
          const y =
            b0 * x + b1 * this.notchX1 + b2 * this.notchX2 - a1 * this.notchY1 - a2 * this.notchY2;
          this.notchX2 = this.notchX1;
          this.notchX1 = x;
          this.notchY2 = this.notchY1;
          this.notchY1 = Number.isFinite(y) ? y : 0;
          this.audioBuf[i] = Math.max(-1, Math.min(1, this.notchY1 + side));
          this.audioBufR[i] = Math.max(-1, Math.min(1, this.notchY1 - side));
        }
      }

      if (params.cwPeakConnected) {
        const w0 = (2 * Math.PI * Math.min(2400, Math.max(300, params.cwPeakFreqHz))) / fs;
        const q = Math.max(2, params.cwPeakQ);
        const alpha = Math.sin(w0) / (2 * q);
        const a0 = 1 + alpha;
        const b0 = alpha / a0;
        const b2 = -alpha / a0;
        const a1 = (-2 * Math.cos(w0)) / a0;
        const a2 = (1 - alpha) / a0;
        for (let i = 0; i < audioCount; i++) {
          const x = this.audioBuf[i];
          const y = b0 * x + b2 * this.cwX2 - a1 * this.cwY1 - a2 * this.cwY2;
          this.cwX2 = this.cwX1;
          this.cwX1 = x;
          this.cwY2 = this.cwY1;
          this.cwY1 = Number.isFinite(y) ? y : 0;
          const val = Math.max(-1, Math.min(1, this.cwY1 * 1.4));
          this.audioBuf[i] = val;
          this.audioBufR[i] = val;
        }
      }

      if (params.nrStrength > 0) {
        let rmsAcc = 0;
        for (let i = 0; i < audioCount; i++) {
          rmsAcc += this.audioBuf[i] * this.audioBuf[i];
        }
        const rms = Math.sqrt(rmsAcc / audioCount + 1e-9);
        this.nrNoiseFloor = Math.min(rms, this.nrNoiseFloor * 0.99 + rms * 0.01);
        const thresh = this.nrNoiseFloor * (1 + (params.nrStrength / 100) * 2.5);
        const atten = 1 - (params.nrStrength / 100) * 0.72;
        for (let i = 0; i < audioCount; i++) {
          if (Math.abs(this.audioBuf[i]) < thresh && Math.abs(this.audioBufR[i]) < thresh) {
            this.audioBuf[i] *= atten;
            this.audioBufR[i] *= atten;
          }
        }
      }

      if (params.vadConnected) {
        let sq = 0;
        for (let i = 0; i < audioCount; i++) sq += this.audioBuf[i] * this.audioBuf[i];
        const db = 10 * Math.log10(sq / audioCount + 1e-9);
        if (db < params.vadThresholdDb) {
          for (let i = 0; i < audioCount; i++) {
            this.audioBuf[i] *= 0.08;
            this.audioBufR[i] *= 0.08;
          }
        }
      }

      if (params.limiterConnected) {
        const ceilLin = Math.pow(10, Math.min(0, params.limiterCeilingDb) / 20);
        for (let i = 0; i < audioCount; i++) {
          const sl = this.audioBuf[i];
          const sr = this.audioBufR[i];
          const abs = Math.max(Math.abs(sl), Math.abs(sr));
          const desired = abs > ceilLin ? ceilLin / abs : 1.0;
          this.limiterEnv =
            desired < this.limiterEnv
              ? this.limiterEnv * 0.8 + desired * 0.2
              : this.limiterEnv * 0.995 + desired * 0.005;
          this.audioBuf[i] = Math.max(-1, Math.min(1, sl * this.limiterEnv));
          this.audioBufR[i] = Math.max(-1, Math.min(1, sr * this.limiterEnv));
        }
      }
    }

    // 5. Audio Sink, WAV Recorder, Oscilloscope & Real Audio Spectrum (0-24 kHz)
    const audioActive =
      params.demodMode !== 'none' &&
      params.audioSinkConnected &&
      params.demodEnabled &&
      !squelched;

    if (params.demodMode !== 'none' && params.demodEnabled && !squelched && audioCount > 0) {
      for (let i = 0; i < audioCount; i++) {
        this.audioFftRing[this.audioFftRingPtr] = 0.5 * (this.audioBuf[i] + this.audioBufR[i]);
        this.audioFftRingPtr = (this.audioFftRingPtr + 1) & 1023;
      }
      this.audioFft.computeRealAudioSpectrumDb(
        this.audioFftRing,
        this.audioFftRingPtr,
        this.audioFftDbm
      );
    } else {
      this.audioFftDbm.fill(-95);
    }

    if (audioActive && audioCount > 0) {
      for (let i = 0; i < 256; i++) {
        const srcIdx = Math.min(audioCount - 1, Math.floor((i * audioCount) / 256));
        this.audioWaveform[i] = this.audioBuf[srcIdx];
      }
      if (params.wavRecordingEnabled && this.wavByteCount < DspProcessor.MAX_CU8_BYTES) {
        this.wavSampleRate = targetAudioRate;
        const maxPairs = Math.floor((DspProcessor.MAX_CU8_BYTES - this.wavByteCount) / 4);
        const writePairs = Math.min(audioCount, maxPairs);
        if (writePairs > 0) {
          const chunk = new Uint8Array(writePairs * 4);
          const dv = new DataView(chunk.buffer);
          for (let i = 0; i < writePairs; i++) {
            const l = Math.max(-32768, Math.min(32767, Math.round(this.audioBuf[i] * 32767)));
            const r = Math.max(-32768, Math.min(32767, Math.round(this.audioBufR[i] * 32767)));
            dv.setInt16(i * 4, l, true);
            dv.setInt16(i * 4 + 2, r, true);
          }
          this.wavChunks.push(chunk);
          this.wavByteCount += writePairs * 4;
        }
      }
      if (typeof window !== 'undefined' && params.targetAudioRate === undefined) {
        this.audioSink.setVolume(params.volume / 100);
        this.audioSink.setEnabled(true);
        this.audioSink.pushStereoAudioSamples(this.audioBuf, this.audioBufR, audioCount);
      }
    } else {
      this.audioWaveform.fill(0);
      if (typeof window !== 'undefined' && params.targetAudioRate === undefined) {
        this.audioSink.setEnabled(false);
      }
    }

    // 5b. Real Goertzel CTCSS / DTMF Tone Decoders, S-Meter & PFB Sub-Channel Power
    if ((params.ctcssEnabled || params.dtmfEnabled) && audioCount > 0 && !squelched) {
      const decimN = Math.max(1, Math.round(targetAudioRate / 8000));
      const actualToneFs = targetAudioRate / decimN;
      for (let i = 0; i < audioCount; i++) {
        this.toneDecimAcc += 0.5 * (this.audioBuf[i] + this.audioBufR[i]);
        this.toneDecimCount++;
        if (this.toneDecimCount >= decimN) {
          this.toneBuf8k[this.toneBufPtr++] = this.toneDecimAcc / this.toneDecimCount;
          this.toneDecimAcc = 0;
          this.toneDecimCount = 0;
          if (this.toneBufPtr >= 800) {
            if (params.ctcssEnabled) {
              this.detectCtcssTone(800, actualToneFs);
            }
            if (params.dtmfEnabled) {
              this.detectDtmfTone(800, actualToneFs);
            }
            this.toneBufPtr = 0;
          }
        }
      }
    } else if (squelched || params.demodMode === 'none') {
      this.lastCtcssHz = null;
      this.dtmfActiveDigit = null;
      this.lastDtmfCandidate = null;
    }

    this.sMeterDbmSmooth = this.sMeterDbmSmooth * 0.72 + peakDbm * 0.28;
    const pfbChannelDbm: number[] = [];
    if (params.pfbConnected) {
      const m = params.pfbChannels ?? 8;
      const binsPerCh = Math.floor(2048 / m);
      for (let ch = 0; ch < m; ch++) {
        const start = ch * binsPerCh;
        const end = Math.min(2048, start + binsPerCh);
        let maxDb = -105;
        for (let b = start; b < end; b++) {
          if (Math.abs(b - 1024) <= 3) continue;
          if (this.fftDbm[b] > maxDb) maxDb = this.fftDbm[b];
        }
        pfbChannelDbm.push(Number(maxDb.toFixed(1)));
      }
    }

    const toneSnapshot: ToneDecoderSnapshot = {
      ctcssHz: params.ctcssEnabled ? this.lastCtcssHz : null,
      dtmfDigits: this.dtmfDigits,
      dtmfActiveDigit: params.dtmfEnabled ? this.dtmfActiveDigit : null,
      sMeterDbm: Number(this.sMeterDbmSmooth.toFixed(1)),
      sMeterLabel: DspProcessor.formatSMeter(this.sMeterDbmSmooth),
      stereoPilotLocked: stereoPilotDetected,
      pfbChannelDbm,
    };

    // 6. Real 57 kHz RDS BPSK Decoder on MPX Baseband
    let rds: RdsDecodedFrame;
    if (params.rdsConnected && mpxCount > 0 && !squelched) {
      rds = this.rdsDecoder.processMpxBlock(
        this.mpxBuf,
        mpxCount,
        interRate,
        this.rdsConstellation
      );
      rds.stereoPilot = stereoPilotDetected;
    } else {
      this.rdsConstellation.fill(0);
      rds = {
        ps: '--------',
        pi: '----',
        rt: squelched ? 'Squelched (below threshold)' : 'Awaiting 57 kHz RDS baseband...',
        pty: 'PTY 0',
        locked: false,
        stereoPilot: false,
        crcValidBlocks: 0,
      };
    }

    // 7. Real Mode-S 1090 MHz ADS-B, AIS 9600 GMSK & NOAA APT 2400 Hz Telemetry Decoders
    const tracker = this.runTelemetryDecoders(
      params,
      count,
      decimCount,
      interRate,
      audioCount,
      targetAudioRate,
      snrDb,
      squelched
    );

    return {
      fftDbm: this.fftDbm,
      filteredFftDbm: this.filteredFftDbm,
      audioFftDbm: this.audioFftDbm,
      iqConstellation: this.iqConstellation,
      rdsConstellation: this.rdsConstellation,
      audioWaveform: this.audioWaveform,
      filterResponseDb: this.filterResponseDb,
      aptScanline: this.aptScanline,
      signalPowerDbm: peakDbm,
      noiseFloorDbm,
      snrDb,
      rds,
      tracker,
      toneSnapshot,
      audioLeft: this.audioBuf,
      audioRight: this.audioBufR,
      audioCount,
      audioActive,
      cu8Bytes: this.cu8ByteCount,
      wavBytes: this.wavByteCount,
      aptImageLines: Math.min(this.aptTotalLinesWritten, DspProcessor.APT_IMAGE_HEIGHT),
    };
  }

  private static formatSMeter(dbm: number): string {
    if (dbm <= -121) return 'S1';
    if (dbm >= -73) {
      const over = Math.round(dbm + 73);
      return over > 0 ? `S9+${over}dB` : 'S9';
    }
    const sUnit = Math.max(1, Math.min(9, Math.round(9 - (-73 - dbm) / 6)));
    return `S${sUnit}`;
  }

  private goertzelEnergy(len: number, targetHz: number, fs: number): number {
    const omega = (2 * Math.PI * targetHz) / fs;
    const coeff = 2 * Math.cos(omega);
    let q0 = 0;
    let q1 = 0;
    let q2 = 0;
    for (let i = 0; i < len; i++) {
      q0 = coeff * q1 - q2 + this.toneBuf8k[i];
      q2 = q1;
      q1 = q0;
    }
    return q1 * q1 + q2 * q2 - q1 * q2 * coeff;
  }

  private detectCtcssTone(len: number, fs: number): void {
    let totalSq = 0;
    for (let i = 0; i < len; i++) {
      totalSq += this.toneBuf8k[i] * this.toneBuf8k[i];
    }
    if (totalSq < 1e-4) {
      this.lastCtcssHz = null;
      return;
    }
    let bestHz = CTCSS_TONES_HZ[0];
    let bestPow = 0;
    let secondPow = 0;
    for (let k = 0; k < CTCSS_TONES_HZ.length; k++) {
      const p = this.goertzelEnergy(len, CTCSS_TONES_HZ[k], fs);
      if (p > bestPow) {
        secondPow = bestPow;
        bestPow = p;
        bestHz = CTCSS_TONES_HZ[k];
      } else if (p > secondPow) {
        secondPow = p;
      }
    }
    const ratio = bestPow / Math.max(1e-9, secondPow);
    const normEnergy = bestPow / (len * totalSq);
    if (ratio > 2.2 && normEnergy > 0.012) {
      this.lastCtcssHz = bestHz;
    } else {
      this.lastCtcssHz = null;
    }
  }

  private detectDtmfTone(len: number, fs: number): void {
    let totalSq = 0;
    for (let i = 0; i < len; i++) {
      totalSq += this.toneBuf8k[i] * this.toneBuf8k[i];
    }
    if (totalSq < 2e-4) {
      this.dtmfActiveDigit = null;
      this.lastDtmfCandidate = null;
      return;
    }
    let bestLowIdx = 0;
    let bestLowPow = 0;
    let secondLowPow = 0;
    for (let r = 0; r < 4; r++) {
      const p = this.goertzelEnergy(len, DTMF_LOW_HZ[r], fs);
      if (p > bestLowPow) {
        secondLowPow = bestLowPow;
        bestLowPow = p;
        bestLowIdx = r;
      } else if (p > secondLowPow) {
        secondLowPow = p;
      }
    }
    let bestHighIdx = 0;
    let bestHighPow = 0;
    let secondHighPow = 0;
    for (let c = 0; c < 4; c++) {
      const p = this.goertzelEnergy(len, DTMF_HIGH_HZ[c], fs);
      if (p > bestHighPow) {
        secondHighPow = bestHighPow;
        bestHighPow = p;
        bestHighIdx = c;
      } else if (p > secondHighPow) {
        secondHighPow = p;
      }
    }
    const twistOk =
      bestLowPow > 0 &&
      bestHighPow > 0 &&
      bestLowPow / Math.max(1e-9, secondLowPow) > 3.2 &&
      bestHighPow / Math.max(1e-9, secondHighPow) > 3.2 &&
      (bestLowPow + bestHighPow) / (len * totalSq) > 0.14;

    if (twistOk) {
      const digit = DTMF_KEYS[bestLowIdx][bestHighIdx];
      this.dtmfActiveDigit = digit;
      if (digit !== this.lastDtmfCandidate) {
        this.lastDtmfCandidate = digit;
        this.dtmfDigits = (this.dtmfDigits + digit).slice(-24);
      }
    } else {
      this.dtmfActiveDigit = null;
      this.lastDtmfCandidate = null;
    }
  }

  private static computeCrc24ModeS(bytes: Uint8Array, lenBytes: number): number {
    let crc = 0;
    const poly = 0xfff409;
    for (let i = 0; i < lenBytes - 3; i++) {
      crc ^= bytes[i] << 16;
      for (let b = 0; b < 8; b++) {
        crc = crc & 0x800000 ? ((crc << 1) ^ poly) & 0xffffff : (crc << 1) & 0xffffff;
      }
    }
    const msgCrc =
      (bytes[lenBytes - 3] << 16) | (bytes[lenBytes - 2] << 8) | bytes[lenBytes - 1];
    return (crc ^ msgCrc) & 0xffffff;
  }

  private static checkHdlcCrcCcitt(bytes: Uint8Array, lenBytes: number): boolean {
    if (lenBytes < 4) return false;
    let crc = 0xffff;
    for (let i = 0; i < lenBytes; i++) {
      let data = bytes[i];
      for (let b = 0; b < 8; b++) {
        const mix = (crc ^ data) & 0x01;
        crc >>>= 1;
        if (mix) crc ^= 0x8408;
        data >>>= 1;
      }
    }
    return (crc & 0xffff) === 0xf0b8;
  }

  private static getBitsMsb(bytes: Uint8Array, bitStart: number, bitLen: number): number {
    let val = 0;
    for (let i = 0; i < bitLen; i++) {
      const bPos = bitStart + i;
      const byteIdx = bPos >>> 3;
      const bitInByte = 7 - (bPos & 7);
      const bit = byteIdx < bytes.length ? (bytes[byteIdx] >>> bitInByte) & 1 : 0;
      val = val * 2 + bit;
    }
    return val;
  }

  private static getSignedBitsMsb(bytes: Uint8Array, bitStart: number, bitLen: number): number {
    const unsigned = DspProcessor.getBitsMsb(bytes, bitStart, bitLen);
    const signBit = Math.pow(2, bitLen - 1);
    return unsigned >= signBit ? unsigned - Math.pow(2, bitLen) : unsigned;
  }

  private static solveAdsbLocalCpr(
    latCpr: number,
    lonCpr: number,
    fOdd: number,
    refLat: number,
    refLon: number
  ): [number, number] | null {
    const dLat = 360 / (60 - fOdd);
    const yz = latCpr / 131072;
    const j = Math.floor(refLat / dLat) + Math.floor(0.5 + cprMod(refLat, dLat) / dLat - yz);
    const lat = dLat * (j + yz);
    if (lat < -85 || lat > 85) return null;

    const nl = cprNl(lat);
    const ni = Math.max(1, nl - fOdd);
    const dLon = 360 / ni;
    const xz = lonCpr / 131072;
    const m = Math.floor(refLon / dLon) + Math.floor(0.5 + cprMod(refLon, dLon) / dLon - xz);
    let lon = dLon * (m + xz);
    if (lon > 180) lon -= 360;
    if (lon < -180) lon += 360;
    return [lat, lon];
  }

  private static solveAdsbGlobalCpr(
    evenLatCpr: number,
    evenLonCpr: number,
    oddLatCpr: number,
    oddLonCpr: number,
    latestOdd: boolean
  ): [number, number] | null {
    const yz0 = evenLatCpr / 131072;
    const yz1 = oddLatCpr / 131072;
    const xz0 = evenLonCpr / 131072;
    const xz1 = oddLonCpr / 131072;
    const dLat0 = 360 / 60;
    const dLat1 = 360 / 59;
    const j = Math.floor(59 * yz0 - 60 * yz1 + 0.5);
    let rlat0 = dLat0 * (cprMod(j, 60) + yz0);
    let rlat1 = dLat1 * (cprMod(j, 59) + yz1);
    if (rlat0 >= 270) rlat0 -= 360;
    if (rlat1 >= 270) rlat1 -= 360;
    if (cprNl(rlat0) !== cprNl(rlat1)) return null;

    const lat = latestOdd ? rlat1 : rlat0;
    if (lat < -85 || lat > 85) return null;
    const nl = cprNl(lat);
    const ni = Math.max(1, nl - (latestOdd ? 1 : 0));
    const dLon = 360 / ni;
    const m = Math.floor(xz0 * (nl - 1) - xz1 * nl + 0.5);
    let lon = dLon * (cprMod(m, ni) + (latestOdd ? xz1 : xz0));
    if (lon > 180) lon -= 360;
    if (lon < -180) lon += 360;
    return [lat, lon];
  }

  private runTelemetryDecoders(
    params: DspRunParams,
    rawCount: number,
    decimCount: number,
    interRate: number,
    audioCount: number,
    audioRate: number,
    snrDb: number,
    squelched: boolean
  ): GeoTrackerSnapshot {
    const nowMs = Date.now();
    // Prune stale targets older than 90s
    for (const [id, tgt] of this.trackerTargets.entries()) {
      if (nowMs - tgt.lastSeenMs > 90000) {
        this.trackerTargets.delete(id);
      }
    }

    const activeMode: GeoTrackerSnapshot['mode'] =
      params.trackerMode && params.trackerMode !== 'auto'
        ? params.trackerMode
        : params.adsbEnabled
        ? 'adsb'
        : params.aisEnabled
        ? 'ais'
        : params.noaaAptEnabled
        ? 'noaa'
        : params.geoTrackerConnected
        ? 'adsb'
        : 'standby';

    // A. Real Mode-S 1090 MHz PPM Preamble, CRC-24, Callsign, Altitude, Velocity & CPR Position Decoder
    if (params.adsbEnabled && rawCount > 260 && !squelched) {
      const mag = new Float32Array(rawCount);
      let sumMag = 0;
      for (let i = 0; i < rawCount; i++) {
        const re = this.preAgcIq[i * 2];
        const im = this.preAgcIq[i * 2 + 1];
        const m = Math.sqrt(re * re + im * im);
        mag[i] = m;
        sumMag += m;
      }
      const noiseFloor = Math.max(1e-5, sumMag / rawCount);
      const snrMult = Math.pow(10, (params.adsbMinSnrDb || 6) / 20);
      const spUs = params.sampleRateHz / 1e6; // samples per microsecond
      const msgSamples = Math.round(120 * spUs);
      const limit = rawCount - msgSamples - 2;
      const frameBytes = new Uint8Array(14);

      for (let idx = 0; idx < limit; ) {
        const p0 = mag[idx];
        const l0 = mag[idx + Math.round(0.5 * spUs)];
        const p1 = mag[idx + Math.round(1.0 * spUs)];
        const l1 = mag[idx + Math.round(2.0 * spUs)];
        const p2 = mag[idx + Math.round(3.5 * spUs)];
        const p3 = mag[idx + Math.round(4.5 * spUs)];
        const l2 = mag[idx + Math.round(6.0 * spUs)];

        const high = (p0 + p1 + p2 + p3) * 0.25;
        const low = (l0 + l1 + l2) / 3;
        if (
          high > noiseFloor * snrMult &&
          high > low * 2.1 &&
          Math.min(p0, p1, p2, p3) > low * 1.45
        ) {
          this.adsbPreambleHits++;
          const dataStart = idx + Math.round(8.0 * spUs);
          frameBytes.fill(0);
          for (let b = 0; b < 112; b++) {
            const s0 = mag[dataStart + Math.round(b * spUs)];
            const s1 = mag[dataStart + Math.round((b + 0.5) * spUs)];
            if (s0 > s1) {
              frameBytes[b >>> 3] |= 1 << (7 - (b & 7));
            }
          }
          const df = (frameBytes[0] >>> 3) & 0x1f;
          const isLong = df === 17 || df === 18 || df === 20 || df === 21;
          const syn = isLong
            ? DspProcessor.computeCrc24ModeS(frameBytes, 14)
            : df === 4 || df === 5 || df === 11
            ? DspProcessor.computeCrc24ModeS(frameBytes, 7)
            : 1;
          if (syn === 0) {
            this.adsbValidFrames++;
            const icaoHex =
              frameBytes[1].toString(16).padStart(2, '0').toUpperCase() +
              frameBytes[2].toString(16).padStart(2, '0').toUpperCase() +
              frameBytes[3].toString(16).padStart(2, '0').toUpperCase();
            const key = `icao-${icaoHex}`;
            const existing = this.trackerTargets.get(key);
            const cprEntry = this.adsbCprCache.get(icaoHex) ?? {};

            let nextLat = existing?.lat ?? params.stationLat;
            let nextLon = existing?.lon ?? params.stationLon;
            let nextAlt = cprEntry.altitudeFt ?? existing?.altitudeFt;
            let nextSpeed = cprEntry.speedKnots ?? existing?.speedKnots;
            let nextHeading = cprEntry.headingDeg ?? existing?.headingDeg ?? 0;

            if (df === 17 || df === 18) {
              const tc = (frameBytes[4] >>> 3) & 0x1f;
              // TC 1..4: Aircraft Identification (Callsign)
              if (tc >= 1 && tc <= 4) {
                let cs = '';
                for (let ci = 0; ci < 8; ci++) {
                  const code = DspProcessor.getBitsMsb(frameBytes, 40 + ci * 6, 6);
                  const ch = ADSB_CALLSIGN_CHARSET[code] ?? '_';
                  if (ch !== '_' && ch !== '#') cs += ch;
                }
                if (cs.trim().length > 0) {
                  cprEntry.callsign = cs.trim();
                }
              }
              // TC 9..18: Airborne Position (Baro Altitude + CPR Lat/Lon)
              if (tc >= 9 && tc <= 18) {
                const altCode = ((frameBytes[5] << 4) | (frameBytes[6] >>> 4)) & 0xfff;
                const qBit = (altCode >>> 4) & 1;
                if (altCode !== 0 && qBit === 1) {
                  const n = ((altCode & 0xfe0) >>> 1) | (altCode & 0x0f);
                  nextAlt = n * 25 - 1000;
                  cprEntry.altitudeFt = nextAlt;
                }
                const fOdd = (frameBytes[6] >>> 2) & 1;
                const latCpr =
                  ((frameBytes[6] & 0x03) << 15) |
                  (frameBytes[7] << 7) |
                  (frameBytes[8] >>> 1);
                const lonCpr =
                  ((frameBytes[8] & 0x01) << 16) | (frameBytes[9] << 8) | frameBytes[10];

                if (fOdd === 0) {
                  cprEntry.evenLat = latCpr;
                  cprEntry.evenLon = lonCpr;
                  cprEntry.evenTs = nowMs;
                } else {
                  cprEntry.oddLat = latCpr;
                  cprEntry.oddLon = lonCpr;
                  cprEntry.oddTs = nowMs;
                }

                let decodedPos: [number, number] | null = null;
                if (
                  cprEntry.evenLat !== undefined &&
                  cprEntry.evenLon !== undefined &&
                  cprEntry.oddLat !== undefined &&
                  cprEntry.oddLon !== undefined &&
                  Math.abs((cprEntry.evenTs ?? 0) - (cprEntry.oddTs ?? 0)) < 15000
                ) {
                  decodedPos = DspProcessor.solveAdsbGlobalCpr(
                    cprEntry.evenLat,
                    cprEntry.evenLon,
                    cprEntry.oddLat,
                    cprEntry.oddLon,
                    fOdd === 1
                  );
                }
                if (!decodedPos) {
                  decodedPos = DspProcessor.solveAdsbLocalCpr(
                    latCpr,
                    lonCpr,
                    fOdd,
                    params.stationLat,
                    params.stationLon
                  );
                }
                if (decodedPos) {
                  const dLatKm = (decodedPos[0] - params.stationLat) * 111;
                  const dLonKm =
                    (decodedPos[1] - params.stationLon) *
                    111 *
                    Math.max(0.2, Math.cos((params.stationLat * Math.PI) / 180));
                  if (Math.hypot(dLatKm, dLonKm) < 750) {
                    nextLat = decodedPos[0];
                    nextLon = decodedPos[1];
                  }
                }
              }
              // TC 19: Airborne Velocity (Ground Speed & Track Angle)
              if (tc === 19) {
                const subtype = frameBytes[4] & 0x07;
                if (subtype === 1 || subtype === 2) {
                  const ewDir = (frameBytes[5] >>> 2) & 1;
                  const ewVel = (((frameBytes[5] & 0x03) << 8) | frameBytes[6]) - 1;
                  const nsDir = (frameBytes[7] >>> 7) & 1;
                  const nsVel =
                    (((frameBytes[7] & 0x7f) << 3) | (frameBytes[8] >>> 5)) - 1;
                  if (ewVel >= 0 && nsVel >= 0) {
                    const mult = subtype === 2 ? 4 : 1;
                    const vx = (ewDir ? -ewVel : ewVel) * mult;
                    const vy = (nsDir ? -nsVel : nsVel) * mult;
                    nextSpeed = Math.round(Math.hypot(vx, vy));
                    nextHeading = Math.round(
                      ((Math.atan2(vx, vy) * 180) / Math.PI + 360) % 360
                    );
                    cprEntry.speedKnots = nextSpeed;
                    cprEntry.headingDeg = nextHeading;
                  }
                }
              }
            }

            this.adsbCprCache.set(icaoHex, cprEntry);
            this.trackerTargets.set(key, {
              id: key,
              label: cprEntry.callsign ? `${cprEntry.callsign} (${icaoHex})` : `ICAO ${icaoHex}`,
              kind: 'aircraft',
              lat: nextLat,
              lon: nextLon,
              headingDeg: nextHeading,
              speedKnots: nextSpeed,
              altitudeFt: nextAlt,
              rssiDb: Number((20 * Math.log10(high + 1e-6)).toFixed(1)),
              lastSeenMs: nowMs,
            });
          }
          idx += msgSamples;
        } else {
          idx += Math.max(1, Math.round(0.5 * spUs));
        }
      }
    }

    // B. Real AIS 9600 bps GMSK NRZI + HDLC 0x7E + CRC-CCITT + ITU-R M.1371 Payload Decoder
    if (params.aisEnabled && decimCount > 16 && !squelched) {
      const symStep = 9600 / Math.max(48000, interRate);
      let prevI = this.decimatedIq[0];
      let prevQ = this.decimatedIq[1];
      for (let i = 1; i < decimCount; i++) {
        const curI = this.decimatedIq[i * 2];
        const curQ = this.decimatedIq[i * 2 + 1];
        const cross = curQ * prevI - curI * prevQ;
        const dot = curI * prevI + curQ * prevQ;
        const dPhi = Math.atan2(cross, dot + 1e-12);
        prevI = curI;
        prevQ = curQ;

        this.aisSymPhase += symStep;
        if (this.aisSymPhase >= 1.0) {
          this.aisSymPhase -= 1.0;
          const levelBit = dPhi >= 0 ? 1 : 0;
          const nrziBit = levelBit === this.aisPrevBit ? 1 : 0;
          this.aisPrevBit = levelBit;

          this.aisShiftByte = ((this.aisShiftByte >>> 1) | (nrziBit << 7)) & 0xff;
          if (this.aisShiftByte === 0x7e) {
            if (
              this.aisInFrame &&
              this.aisByteCount >= 18 &&
              DspProcessor.checkHdlcCrcCcitt(this.aisByteBuf, this.aisByteCount)
            ) {
              this.aisValidFrames++;
              const msgType = DspProcessor.getBitsMsb(this.aisByteBuf, 0, 6);
              const mmsi = DspProcessor.getBitsMsb(this.aisByteBuf, 8, 30);
              if (mmsi > 0) {
                const mmsiStr = mmsi.toString().padStart(9, '0');
                if ((msgType === 1 || msgType === 2 || msgType === 3) && this.aisByteCount >= 21) {
                  const sogRaw = DspProcessor.getBitsMsb(this.aisByteBuf, 50, 10);
                  const lonRaw = DspProcessor.getSignedBitsMsb(this.aisByteBuf, 61, 28);
                  const latRaw = DspProcessor.getSignedBitsMsb(this.aisByteBuf, 89, 27);
                  const cogRaw = DspProcessor.getBitsMsb(this.aisByteBuf, 116, 12);
                  const lat = latRaw / 600000;
                  const lon = lonRaw / 600000;
                  if (lat >= -85 && lat <= 85 && lon >= -180 && lon <= 180 && (lat !== 0 || lon !== 0)) {
                    const vesselName = this.aisVesselNames.get(mmsiStr);
                    this.trackerTargets.set(`ais-${mmsiStr}`, {
                      id: `ais-${mmsiStr}`,
                      label: vesselName ? `${vesselName} (${mmsiStr})` : `MMSI ${mmsiStr}`,
                      kind: 'vessel',
                      lat,
                      lon,
                      headingDeg: cogRaw < 3600 ? Math.round(cogRaw / 10) : 0,
                      speedKnots: sogRaw < 1023 ? Number((sogRaw / 10).toFixed(1)) : undefined,
                      rssiDb: Number(this.sMeterDbmSmooth.toFixed(1)),
                      lastSeenMs: nowMs,
                    });
                  }
                } else if (msgType === 5 && this.aisByteCount >= 30) {
                  let name = '';
                  for (let c = 0; c < 20; c++) {
                    const code = DspProcessor.getBitsMsb(this.aisByteBuf, 112 + c * 6, 6);
                    const ch = AIS_SIXBIT_CHARSET[code] ?? '@';
                    if (ch !== '@') name += ch;
                  }
                  const clean = name.trim();
                  if (clean) {
                    this.aisVesselNames.set(mmsiStr, clean);
                    const ex = this.trackerTargets.get(`ais-${mmsiStr}`);
                    if (ex) {
                      ex.label = `${clean} (${mmsiStr})`;
                    }
                  }
                } else if (msgType === 24 && this.aisByteCount >= 22) {
                  const partNo = DspProcessor.getBitsMsb(this.aisByteBuf, 38, 2);
                  if (partNo === 0) {
                    let name = '';
                    for (let c = 0; c < 20; c++) {
                      const code = DspProcessor.getBitsMsb(this.aisByteBuf, 40 + c * 6, 6);
                      const ch = AIS_SIXBIT_CHARSET[code] ?? '@';
                      if (ch !== '@') name += ch;
                    }
                    const clean = name.trim();
                    if (clean) {
                      this.aisVesselNames.set(mmsiStr, clean);
                      const ex = this.trackerTargets.get(`ais-${mmsiStr}`);
                      if (ex) {
                        ex.label = `${clean} (${mmsiStr})`;
                      }
                    }
                  }
                }
              }
            }
            this.aisFlagHits++;
            this.aisInFrame = true;
            this.aisByteCount = 0;
            this.aisBitInByte = 0;
            this.aisOnesRun = 0;
          } else if (this.aisInFrame) {
            if (nrziBit === 1) {
              this.aisOnesRun++;
              if (this.aisOnesRun >= 7) {
                this.aisInFrame = false;
              }
            } else {
              if (this.aisOnesRun === 5) {
                this.aisOnesRun = 0;
                continue; // HDLC bit destuffing
              }
              this.aisOnesRun = 0;
            }
            this.aisBitInByte++;
            if (this.aisBitInByte === 8) {
              this.aisBitInByte = 0;
              if (this.aisByteCount < this.aisByteBuf.length) {
                this.aisByteBuf[this.aisByteCount++] = this.aisShiftByte;
              } else {
                this.aisInFrame = false;
              }
            }
          }
        }
      }
    }

    // C. Real NOAA APT 2400 Hz AM Subcarrier Demodulator + Full 256x480 Raster Capture
    if (params.noaaAptEnabled && audioCount > 0 && !squelched) {
      const ncoStep = (-2 * Math.PI * 2400) / Math.max(8000, audioRate);
      const lpAlpha = Math.min(0.55, (2 * Math.PI * 1600) / Math.max(8000, audioRate));
      const pxStep = 512 / Math.max(8000, audioRate);
      let envAccum = 0;
      let envSamples = 0;

      for (let i = 0; i < audioCount; i++) {
        const s = 0.5 * (this.audioBuf[i] + this.audioBufR[i]);
        this.aptCarrierPhase = (this.aptCarrierPhase + ncoStep) % (2 * Math.PI);
        const mI = s * Math.cos(this.aptCarrierPhase);
        const mQ = s * Math.sin(this.aptCarrierPhase);
        this.aptLpI += lpAlpha * (mI - this.aptLpI);
        this.aptLpQ += lpAlpha * (mQ - this.aptLpQ);
        const env = Math.min(
          1,
          Math.sqrt(this.aptLpI * this.aptLpI + this.aptLpQ * this.aptLpQ) * 4.5
        );
        envAccum += env;
        envSamples++;

        this.aptSamplePhase += pxStep;
        if (this.aptSamplePhase >= 1.0) {
          this.aptSamplePhase -= 1.0;
          const pxVal = Math.round((envAccum / Math.max(1, envSamples)) * 255);
          envAccum = 0;
          envSamples = 0;
          this.aptScanline[this.aptPixelIdx] = Math.max(0, Math.min(255, pxVal));
          this.aptPixelIdx = (this.aptPixelIdx + 1) & 255;
          if (this.aptPixelIdx === 0) {
            const rowOffset =
              (this.aptTotalLinesWritten % DspProcessor.APT_IMAGE_HEIGHT) * 256;
            this.aptImageHistory.set(this.aptScanline, rowOffset);
            this.aptTotalLinesWritten++;
            this.aptLineCount++;
            this.aptSyncLocked = snrDb >= 5;
          }
        }
      }
    }

    const targets = Array.from(this.trackerTargets.values()).filter((tgt) => {
      if (activeMode === 'adsb') return tgt.kind === 'aircraft';
      if (activeMode === 'ais') return tgt.kind === 'vessel';
      if (activeMode === 'noaa') return tgt.kind === 'satellite';
      return false;
    });
    let statusText = 'Standby — connect decoder block';
    if (squelched) {
      statusText = 'Squelched (below threshold)';
    } else if (activeMode === 'adsb') {
      statusText =
        targets.length > 0
          ? `${targets.length} aircraft tracked (${this.adsbValidFrames} CRC-24)`
          : `Scanning 1090 MHz Mode-S (${this.adsbPreambleHits} preambles)`;
    } else if (activeMode === 'ais') {
      statusText =
        targets.length > 0
          ? `${targets.length} vessels tracked (${this.aisValidFrames} AIS)`
          : `Scanning 9600 GMSK AIS (${this.aisFlagHits} HDLC flags)`;
    } else if (activeMode === 'noaa') {
      statusText = this.aptSyncLocked
        ? `NOAA APT Sync Locked · Line ${this.aptLineCount}`
        : `Listening 137 MHz 2400 Hz APT (${this.aptLineCount} lines)`;
    }

    return {
      mode: activeMode,
      preambleHits:
        activeMode === 'ais' ? this.aisFlagHits : this.adsbPreambleHits,
      validFrames:
        activeMode === 'ais' ? this.aisValidFrames : this.adsbValidFrames,
      carrierSnrDb: snrDb,
      statusText,
      aptLineCount: this.aptLineCount,
      aptSyncLocked: this.aptSyncLocked,
      targets,
    };
  }
}
