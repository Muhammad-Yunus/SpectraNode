import { HardwareDiagnostics, RtlDirectSamplingMode } from '../types/dsp';

/**
 * Production-Grade Native Browser WebUSB Driver for Realtek RTL2832U + Rafael Micro R820T/R820T2/R828D
 * Faithful port of osmocom/rtl-sdr (librtlsdr.c + tuner_r82xx.c):
 * - Serialized USB control queue (prevents concurrent I2C repeater races)
 * - Auto-probing for R820T/R820T2 (0x34 @ 28.8 MHz) and R828D / RTL-SDR Blog V4 (0x74)
 * - Correct RTL2832U Low-IF single-ADC configuration (Zero-IF OFF 0xb1=0x1a, I-ADC only 0x08=0x4d, spectrum inversion 0x15=0x01)
 * - Direct Sampling (I-ADC / Q-ADC for 500 kHz - 28.8 MHz HF) & Bias-T GPIO 0 control
 * - Exact 20-byte RTL2832U 8-bit + 12-bit packed FIR channel coefficients
 * - Exact librtlsdr r82xx_set_tv_standard + r82xx_sysfreq_sel + r82xx_calibrate + r82xx_set_bandwidth
 * - Exact r82xx_set_mux (XTAL_HIGH_CAP_0P) + r82xx_set_pll (with vco_fine_tune & 8 kHz autotune)
 * - Exact librtlsdr LNA + Mixer + VGA gain table
 */

export const RTL_USB_FILTERS: Array<{ vendorId: number; productId: number }> = [
  { vendorId: 0x0bda, productId: 0x2838 }, // Realtek RTL2838UHIDIR / RTL-SDR Blog V3/V4
  { vendorId: 0x0bda, productId: 0x2832 }, // Generic RTL2832U
  { vendorId: 0x0ccd, productId: 0x00d7 }, // Terratec Cinergy T Stick Black
  { vendorId: 0x1f4d, productId: 0xc803 }, // Dexatek DK DVB-T Dongle
  { vendorId: 0x1d19, productId: 0x1101 }, // Dexatek DK mini
  { vendorId: 0x185b, productId: 0x0620 }, // Compro Videomate U620F
];

// USB Register Blocks (wIndex high byte)
const BLOCK_DEMOD = 0x0000;
const BLOCK_USB = 0x0100;
const BLOCK_SYS = 0x0200;
const BLOCK_I2C = 0x0600;

// USB Control registers
const USB_SYSCTL = 0x2000;
const USB_EPA_CTL = 0x2148;
const USB_EPA_MAXPKT = 0x2158;

// SYS registers
const SYS_DEMOD_CTL = 0x3000;
const SYS_GPO = 0x3001;
const SYS_GPOE = 0x3003;
const SYS_GPD = 0x3004;
const SYS_DEMOD_CTL_1 = 0x300b;

// R820T / R828D constants
const R820T_I2C_ADDR = 0x34;
const R828D_I2C_ADDR = 0x74;
const RTL_XTAL_FREQ = 28800000; // RTL2832U 28.8 MHz crystal
const R828D_XTAL_FREQ = 16000000; // Generic R828D 16 MHz reference
const R82XX_DEFAULT_IF_FREQ = 3570000; // 3.57 MHz default IF
const R82XX_VER_NUM = 49;

const BIT_REV_LUT = new Uint8Array([
  0x0, 0x8, 0x4, 0xc, 0x2, 0xa, 0x6, 0xe,
  0x1, 0x9, 0x5, 0xd, 0x3, 0xb, 0x7, 0xf,
]);

function bitRevByte(b: number): number {
  return (BIT_REV_LUT[b & 0x0f] << 4) | BIT_REV_LUT[(b >> 4) & 0x0f];
}

export const R820T_GAIN_STEPS_DB: number[] = [
  0.0, 0.9, 1.4, 2.7, 3.7, 7.7, 8.7, 12.5, 14.4, 15.7, 16.6, 19.7, 20.7,
  22.9, 25.4, 28.0, 29.7, 32.8, 33.8, 36.4, 37.2, 38.6, 40.2, 42.1, 43.4,
  43.9, 44.5, 48.0, 49.6,
];

const R820T_LNA_STEPS = [0, 9, 13, 40, 38, 13, 31, 22, 26, 31, 26, 14, 19, 5, 35, 13];
const R820T_MIX_STEPS = [0, 5, 10, 10, 19, 9, 10, 25, 17, 10, 8, 16, 13, 6, 3, -8];

const R820T_IF_LP_BW_TABLE = [
  1700000, 1600000, 1550000, 1450000, 1200000, 900000, 700000, 550000, 450000, 350000,
];
const FILT_HP_BW1 = 350000;
const FILT_HP_BW2 = 380000;

const R820T_FREQ_RANGES: Array<{
  freqMhz: number;
  openD: number;
  rfMuxPloy: number;
  tfC: number;
  xtalCap0p: number;
}> = [
  { freqMhz: 0, openD: 0x08, rfMuxPloy: 0x02, tfC: 0xdf, xtalCap0p: 0x00 },
  { freqMhz: 50, openD: 0x08, rfMuxPloy: 0x02, tfC: 0xbe, xtalCap0p: 0x00 },
  { freqMhz: 55, openD: 0x08, rfMuxPloy: 0x02, tfC: 0x8b, xtalCap0p: 0x00 },
  { freqMhz: 60, openD: 0x08, rfMuxPloy: 0x02, tfC: 0x7b, xtalCap0p: 0x00 },
  { freqMhz: 65, openD: 0x08, rfMuxPloy: 0x02, tfC: 0x69, xtalCap0p: 0x00 },
  { freqMhz: 70, openD: 0x08, rfMuxPloy: 0x02, tfC: 0x58, xtalCap0p: 0x00 },
  { freqMhz: 75, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x44, xtalCap0p: 0x00 },
  { freqMhz: 80, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x44, xtalCap0p: 0x00 },
  { freqMhz: 90, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x34, xtalCap0p: 0x00 },
  { freqMhz: 100, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x34, xtalCap0p: 0x00 },
  { freqMhz: 110, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x24, xtalCap0p: 0x00 },
  { freqMhz: 120, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x24, xtalCap0p: 0x00 },
  { freqMhz: 140, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x14, xtalCap0p: 0x00 },
  { freqMhz: 180, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x13, xtalCap0p: 0x00 },
  { freqMhz: 220, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x13, xtalCap0p: 0x00 },
  { freqMhz: 250, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x11, xtalCap0p: 0x00 },
  { freqMhz: 280, openD: 0x00, rfMuxPloy: 0x02, tfC: 0x00, xtalCap0p: 0x00 },
  { freqMhz: 310, openD: 0x00, rfMuxPloy: 0x41, tfC: 0x00, xtalCap0p: 0x00 },
  { freqMhz: 450, openD: 0x00, rfMuxPloy: 0x41, tfC: 0x00, xtalCap0p: 0x00 },
  { freqMhz: 588, openD: 0x00, rfMuxPloy: 0x40, tfC: 0x00, xtalCap0p: 0x00 },
  { freqMhz: 650, openD: 0x00, rfMuxPloy: 0x40, tfC: 0x00, xtalCap0p: 0x00 },
];

const R820T_INIT_REGS = new Uint8Array([
  0x83, 0x32, 0x75, // 0x05..0x07
  0xc0, 0x40, 0xd6, 0x6c, // 0x08..0x0b
  0xf5, 0x63, 0x75, 0x68, // 0x0c..0x0f
  0x6c, 0x83, 0x80, 0x00, // 0x10..0x13
  0x0f, 0x00, 0xc0, 0x30, // 0x14..0x17
  0x48, 0xcc, 0x60, 0x00, // 0x18..0x1b
  0x54, 0xae, 0x4a, 0xc0, // 0x1c..0x1f
]);

const RTL2832_FIR_COEFFS = [
  -54, -36, -41, -40, -32, -14, 14, 53,
  101, 156, 215, 273, 327, 372, 404, 421,
];

export type IqDataCallback = (iqInterleaved: Float32Array, sampleCount: number) => void;

export interface RtlResyncOptions {
  directSamplingMode?: RtlDirectSamplingMode;
  ppmCorrection?: number;
  biasTeeEnabled?: boolean;
  forceFullReconfig?: boolean;
}

export class RtlSdrWebUsbDriver {
  private device: USBDevice | null = null;
  private bulkInEndpoint = 1;
  private r820tRegs = new Uint8Array(R820T_INIT_REGS);
  private tunerI2cAddr = R820T_I2C_ADDR;
  private tunerXtalFreq = RTL_XTAL_FREQ;
  private isR828dOrBlogV4 = false;
  private detectedTuner = 'RTL-SDR Blog V3 (R820T2 @ 28.8 MHz)';
  private pllLocked = false;
  private adcSummary = 'Awaiting IQ packets';

  private desiredStreaming = false;
  private streaming = false;
  private loopLaunching = false;
  private streamToken = 0;
  private activeLoopToken = 0;
  private activeLoopPromise: Promise<void> | null = null;
  private latestResyncSeq = 0;
  private oddCarryByte: number | null = null;
  private onIqCallback: IqDataCallback | null = null;
  private onDisconnectCallback: ((diag: HardwareDiagnostics) => void) | null = null;
  private controlChain: Promise<unknown> = Promise.resolve();

  private currentSampleRate = 2400000;
  private currentCenterFreq = 104300000;
  private currentIfFreq = R82XX_DEFAULT_IF_FREQ;
  private currentGainDb: number | 'auto' = 'auto';
  private ppmCorrection = 0;
  private directSamplingMode: RtlDirectSamplingMode = 'off';
  private biasTeeEnabled = false;

  constructor() {
    if (
      RtlSdrWebUsbDriver.isWebUsbSupported() &&
      navigator.usb &&
      'addEventListener' in navigator.usb
    ) {
      const usbAny = navigator.usb as unknown as EventTarget;
      usbAny.addEventListener('disconnect', (ev: Event) => {
        const usbEv = ev as unknown as { device?: USBDevice };
        if (this.device && usbEv.device === this.device) {
          this.desiredStreaming = false;
          this.streaming = false;
          this.loopLaunching = false;
          this.streamToken++;
          this.activeLoopPromise = null;
          this.onIqCallback = null;
          this.oddCarryByte = null;
          this.device = null;
          this.pllLocked = false;
          this.onDisconnectCallback?.(this.getDiagnostics('disconnected'));
        }
      });
    }
  }

  static isWebUsbSupported(): boolean {
    return typeof navigator !== 'undefined' && 'usb' in navigator;
  }

  onDisconnect(cb: (diag: HardwareDiagnostics) => void): void {
    this.onDisconnectCallback = cb;
  }

  isStreaming(): boolean {
    return this.streaming && (this.activeLoopPromise !== null || this.loopLaunching);
  }

  private withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`${label} timed out after ${ms}ms`));
      }, ms);
      promise.then(
        (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        }
      );
    });
  }

  private enqueueControl<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.controlChain.then(fn, fn);
    this.controlChain = next.catch(() => undefined);
    return next;
  }

  getDiagnostics(
    overrideState?: HardwareDiagnostics['state'],
    error?: { title: string; detail: string; tip?: string }
  ): HardwareDiagnostics {
    const supported = RtlSdrWebUsbDriver.isWebUsbSupported();
    if (this.device && this.device.opened) {
      return {
        supported,
        state: overrideState ?? 'connected',
        connected: true,
        deviceName: this.device.productName || 'RTL2832U DVB-T/SDR',
        tunerChip: this.detectedTuner,
        usbVendorId: this.device.vendorId,
        usbProductId: this.device.productId,
        endpointNumber: this.bulkInEndpoint,
        ppmCorrection: this.ppmCorrection,
        directSamplingMode: this.directSamplingMode,
        biasTeeEnabled: this.biasTeeEnabled,
        pllLocked: this.pllLocked,
        adcSummary: this.adcSummary,
      };
    }

    return {
      supported,
      state: error ? 'error' : overrideState ?? 'disconnected',
      connected: false,
      deviceName: 'No RTL-SDR Dongle Connected',
      tunerChip: 'Default: RTL-SDR Blog V3 (RTL2832U + R820T2)',
      ppmCorrection: this.ppmCorrection,
      directSamplingMode: this.directSamplingMode,
      biasTeeEnabled: this.biasTeeEnabled,
      errorTitle: error?.title,
      errorDetail: error?.detail,
      errorTip: error?.tip,
    };
  }

  async tryAutoReconnect(
    centerFreqHz: number,
    sampleRateHz: number,
    gainDb: number | 'auto'
  ): Promise<HardwareDiagnostics | null> {
    if (!RtlSdrWebUsbDriver.isWebUsbSupported() || !navigator.usb) return null;
    try {
      const devices = await navigator.usb.getDevices();
      const match = devices.find((d) =>
        RTL_USB_FILTERS.some((f) => f.vendorId === d.vendorId && f.productId === d.productId)
      );
      if (!match) return null;
      return await this.openDevice(match, centerFreqHz, sampleRateHz, gainDb);
    } catch {
      return null;
    }
  }

  async pairAndOpen(
    centerFreqHz: number,
    sampleRateHz: number,
    gainDb: number | 'auto'
  ): Promise<HardwareDiagnostics> {
    if (!RtlSdrWebUsbDriver.isWebUsbSupported() || !navigator.usb) {
      return this.getDiagnostics('error', {
        title: 'WebUSB Not Supported in This Browser',
        detail: 'navigator.usb is unavailable in this browser context or non-HTTPS origin.',
        tip: 'Use Google Chrome, Chromium, or Microsoft Edge over HTTPS or localhost.',
      });
    }

    try {
      const usbDevice = await navigator.usb.requestDevice({ filters: RTL_USB_FILTERS });
      return await this.openDevice(usbDevice, centerFreqHz, sampleRateHz, gainDb);
    } catch (err: unknown) {
      return this.classifyUsbError(err);
    }
  }

  private async openDevice(
    usbDevice: USBDevice,
    centerFreqHz: number,
    sampleRateHz: number,
    gainDb: number | 'auto'
  ): Promise<HardwareDiagnostics> {
    if (this.device) {
      await this.close();
    }

    return this.enqueueControl(async () => {
      try {
        this.device = usbDevice;
        this.pllLocked = false;
        this.currentIfFreq = R82XX_DEFAULT_IF_FREQ;
        this.oddCarryByte = null;
        this.adcSummary = 'Initializing RTL2832U...';

        if (!this.device.opened) {
          await this.withTimeout(this.device.open(), 3000, 'USB device.open');
        }

        if (this.device.configuration === null) {
          await this.withTimeout(this.device.selectConfiguration(1), 2000, 'USB selectConfiguration');
        }

        await this.withTimeout(this.device.claimInterface(0), 2000, 'USB claimInterface');
        this.discoverBulkEndpoint();
        try {
          await this.withTimeout(
            this.device.clearHalt('in', this.bulkInEndpoint),
            500,
            'USB clearHalt'
          );
        } catch {
          // Endpoint wasn't halted or clearHalt not needed
        }

        await this.initBaseband();
        await this.probeAndInitTuner();
        await this.applyDirectSamplingInternal(this.directSamplingMode);
        await this.applyBiasTeeInternal(this.biasTeeEnabled);
        await this.setSampleRateInternal(sampleRateHz);
        await this.setCenterFreqInternal(centerFreqHz);
        await this.setGainInternal(gainDb);
        await this.resetBuffer();

        return this.getDiagnostics('connected');
      } catch (err: unknown) {
        try {
          if (usbDevice.opened) {
            await this.withTimeout(usbDevice.releaseInterface(0), 800, 'USB releaseInterface');
          }
        } catch {
          // Ignore cleanup errors
        }
        try {
          if (usbDevice.opened) {
            await this.withTimeout(usbDevice.close(), 800, 'USB close');
          }
        } catch {
          // Ignore cleanup errors
        }
        this.device = null;
        this.pllLocked = false;
        return this.classifyUsbError(err);
      }
    });
  }

  private discoverBulkEndpoint(): void {
    const dev = this.device as unknown as {
      configuration?: {
        interfaces?: Array<{
          interfaceNumber: number;
          alternate?: {
            endpoints?: Array<{ endpointNumber: number; direction: string; type: string }>;
          };
        }>;
      };
    };
    const iface = dev?.configuration?.interfaces?.find((i) => i.interfaceNumber === 0);
    const ep = iface?.alternate?.endpoints?.find(
      (e) => e.direction === 'in' && e.type === 'bulk'
    );
    this.bulkInEndpoint = ep?.endpointNumber ?? 1;
  }

  private classifyUsbError(err: unknown): HardwareDiagnostics {
    const e = err as { name?: string; message?: string };
    let title = 'WebUSB Hardware Connection Failed';
    let detail = e?.message || String(err);
    let tip =
      'Verify the RTL-SDR dongle is plugged into a direct USB port and not held by another SDR application.';

    if (e?.name === 'NotFoundError') {
      title = 'No RTL-SDR Device Selected';
      detail =
        'USB device chooser was dismissed or no matching RTL2832U (0x0bda:0x2838) was detected.';
      tip = 'Connect your RTL2832U SDR dongle and select it in the browser WebUSB prompt.';
    } else if (e?.name === 'SecurityError') {
      title = 'WebUSB Blocked by OS Driver or Permissions';
      detail =
        'The operating system kernel DVB driver holds exclusive access to USB Interface 0.';
      tip =
        'Windows: Use Zadig to replace the Bulk-In Interface (Interface 0) driver with WinUSB. Linux: Run `sudo rmmod dvb_usb_rtl28xxu rtl2832`.';
    } else if (e?.name === 'NetworkError') {
      title = 'USB Interface Busy (Cannot Claim Interface 0)';
      detail =
        'Another SDR program or OS kernel driver has already claimed the RTL2832U bulk interface.';
      tip =
        'Close SDR#, GQRX, CubicSDR, or rtl_tcp, and ensure WinUSB (Windows) or unloaded dvb_usb_rtl28xxu (Linux).';
    }

    return this.getDiagnostics('error', { title, detail, tip });
  }

  async close(): Promise<void> {
    this.desiredStreaming = false;
    this.onIqCallback = null;
    await this.stopStreamingAndWait();
    await this.enqueueControl(async () => {
      const dev = this.device;
      this.device = null;
      this.pllLocked = false;
      this.desiredStreaming = false;
      this.streaming = false;
      this.loopLaunching = false;
      this.activeLoopPromise = null;
      this.oddCarryByte = null;

      if (dev && dev.opened) {
        try {
          await this.withTimeout(dev.releaseInterface(0), 1000, 'USB releaseInterface');
        } catch {
          // Ignore releaseInterface errors if pending transfer or unplugged; dev.close() still aborts & cleans up
        }
        try {
          await this.withTimeout(dev.close(), 1000, 'USB close');
        } catch {
          // Ignore teardown errors if physically unplugged
        }
      }
    });
  }

  isOpen(): boolean {
    return Boolean(this.device && this.device.opened);
  }

  // --- Low-level USB Vendor Control Transfers ---

  private async controlOut(value: number, index: number, data: Uint8Array): Promise<void> {
    if (!this.device) throw new Error('USB device not connected');
    const copy = new Uint8Array(data.length);
    copy.set(data);
    const res = await this.withTimeout(
      this.device.controlTransferOut(
        {
          requestType: 'vendor',
          recipient: 'device',
          request: 0x00,
          value,
          index,
        },
        copy.buffer
      ),
      1500,
      'USB controlTransferOut'
    );
    if (res.status !== 'ok') {
      throw new Error(`USB controlTransferOut failed with status ${res.status}`);
    }
  }

  private async controlIn(value: number, index: number, length: number): Promise<Uint8Array> {
    if (!this.device) throw new Error('USB device not connected');
    const res = await this.withTimeout(
      this.device.controlTransferIn(
        {
          requestType: 'vendor',
          recipient: 'device',
          request: 0x00,
          value,
          index,
        },
        length
      ),
      1500,
      'USB controlTransferIn'
    );
    if (res.status !== 'ok' || !res.data) return new Uint8Array(0);
    return new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength);
  }

  private async writeReg(block: number, addr: number, val: number, len: number): Promise<void> {
    const data = new Uint8Array(len);
    if (len === 1) {
      data[0] = val & 0xff;
    } else {
      data[0] = (val >> 8) & 0xff;
      data[1] = val & 0xff;
    }
    await this.controlOut(addr, block | 0x10, data);
  }

  private async readReg(block: number, addr: number, len: number): Promise<number> {
    const data = await this.controlIn(addr, block, len);
    if (data.length === 0) return 0;
    if (len === 1 || data.length === 1) return data[0];
    return (data[0] << 8) | data[1];
  }

  private async applyDirectSamplingInternal(mode: RtlDirectSamplingMode): Promise<void> {
    this.directSamplingMode = mode;
    if (!this.isOpen()) return;

    if (mode === 'off') {
      // Restore R820T/R820T2 Low-IF single-ADC quadrature pipeline
      await this.demodWriteReg(1, 0xb1, 0x1a, 1);
      await this.demodWriteReg(0, 0x08, 0x4d, 1);
      await this.setIfFreq(R82XX_DEFAULT_IF_FREQ);
      await this.demodWriteReg(1, 0x15, 0x01, 1);
      await this.applyTunerBandwidthInternal(this.currentSampleRate);
      return;
    }

    // Direct Sampling I-Branch or Q-Branch (RTL-SDR Blog V3 HF 0.5-28.8 MHz)
    await this.demodWriteReg(1, 0xb1, 0x1a, 1);
    await this.demodWriteReg(0, 0x08, mode === 'q_branch' ? 0xcd : 0x4d, 1);
    await this.demodWriteReg(1, 0x15, 0x00, 1);
  }

  private async applyBiasTeeInternal(enabled: boolean): Promise<void> {
    this.biasTeeEnabled = enabled;
    if (!this.isOpen()) return;
    const gpioMask = 0x01; // GPIO 0 controls RTL-SDR Blog V3 4.5V Bias-T
    const curGpd = await this.readReg(BLOCK_SYS, SYS_GPD, 1);
    await this.writeReg(BLOCK_SYS, SYS_GPD, curGpd & ~gpioMask, 1);
    const curGpoe = await this.readReg(BLOCK_SYS, SYS_GPOE, 1);
    await this.writeReg(BLOCK_SYS, SYS_GPOE, curGpoe | gpioMask, 1);
    const curGpo = await this.readReg(BLOCK_SYS, SYS_GPO, 1);
    await this.writeReg(BLOCK_SYS, SYS_GPO, enabled ? curGpo | gpioMask : curGpo & ~gpioMask, 1);
  }

  async setDirectSampling(mode: RtlDirectSamplingMode): Promise<void> {
    return this.enqueueControl(async () => {
      if (!this.isOpen()) {
        this.directSamplingMode = mode;
        return;
      }
      if (this.directSamplingMode === mode) return;
      const wasStreaming =
        this.desiredStreaming ||
        this.streaming ||
        this.loopLaunching ||
        Boolean(this.activeLoopPromise);
      if (this.streaming || this.loopLaunching || this.activeLoopPromise) {
        await this.stopStreamingAndWait();
      }
      await this.applyDirectSamplingInternal(mode);
      if (mode === 'off') {
        await this.setSampleRateInternal(this.currentSampleRate);
      }
      await this.setCenterFreqInternal(this.currentCenterFreq);
      await this.resetBuffer();
      if (wasStreaming && this.onIqCallback) {
        this.startStreaming(this.onIqCallback, { skipReset: true });
      }
    });
  }

  async setBiasTee(enabled: boolean): Promise<void> {
    this.biasTeeEnabled = enabled;
    return this.enqueueControl(async () => {
      if (!this.isOpen()) return;
      await this.applyBiasTeeInternal(enabled);
    });
  }

  private async demodWriteReg(page: number, addr: number, val: number, len: number): Promise<void> {
    const index = BLOCK_DEMOD | 0x10 | page;
    const data = new Uint8Array(len);
    if (len === 1) {
      data[0] = val & 0xff;
    } else {
      data[0] = (val >> 8) & 0xff;
      data[1] = val & 0xff;
    }
    await this.controlOut((addr << 8) | 0x20, index, data);
    await this.controlIn(0x0120, 0x000a, 1);
  }

  private async setI2cRepeater(enabled: boolean): Promise<void> {
    await this.demodWriteReg(1, 0x01, enabled ? 0x18 : 0x10, 1);
  }

  private async i2cWrite(i2cAddr: number, reg: number, val: number): Promise<void> {
    await this.controlOut(i2cAddr, BLOCK_I2C | 0x10, new Uint8Array([reg & 0xff, val & 0xff]));
  }

  private async i2cReadRaw(i2cAddr: number, reg: number, len: number): Promise<Uint8Array> {
    await this.controlOut(i2cAddr, BLOCK_I2C | 0x10, new Uint8Array([reg & 0xff]));
    return this.controlIn(i2cAddr, BLOCK_I2C, len);
  }

  private async i2cReadR82xx(len: number): Promise<Uint8Array> {
    const raw = await this.i2cReadRaw(this.tunerI2cAddr, 0x00, len);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      out[i] = bitRevByte(raw[i]);
    }
    return out;
  }

  private async writeR820TReg(reg: number, val: number): Promise<void> {
    const byte = val & 0xff;
    const idx = reg - 5;
    if (idx >= 0 && idx < this.r820tRegs.length) {
      this.r820tRegs[idx] = byte;
    }
    await this.i2cWrite(this.tunerI2cAddr, reg, byte);
  }

  private async writeR820TMasked(reg: number, val: number, mask: number): Promise<void> {
    const idx = reg - 5;
    const cur = idx >= 0 && idx < this.r820tRegs.length ? this.r820tRegs[idx] : 0;
    const next = (cur & ~mask) | (val & mask);
    await this.writeR820TReg(reg, next);
  }

  private async setFirCoeffs(): Promise<void> {
    const fir = new Uint8Array(20);
    for (let i = 0; i < 8; i++) {
      fir[i] = RTL2832_FIR_COEFFS[i] & 0xff;
    }
    for (let i = 0; i < 8; i += 2) {
      const val0 = RTL2832_FIR_COEFFS[8 + i];
      const val1 = RTL2832_FIR_COEFFS[8 + i + 1];
      const base = 8 + (i * 3) / 2;
      fir[base] = (val0 >> 4) & 0xff;
      fir[base + 1] = ((val0 << 4) & 0xf0) | ((val1 >> 8) & 0x0f);
      fir[base + 2] = val1 & 0xff;
    }
    for (let i = 0; i < 20; i++) {
      await this.demodWriteReg(1, 0x1c + i, fir[i], 1);
    }
  }

  private async setIfFreq(ifFreqHz: number): Promise<void> {
    this.currentIfFreq = ifFreqHz;
    const xtal = RTL_XTAL_FREQ * (1 + this.ppmCorrection / 1e6);
    const tmp = -Math.round((ifFreqHz * Math.pow(2, 22)) / xtal);
    await this.demodWriteReg(1, 0x19, (tmp >> 16) & 0x3f, 1);
    await this.demodWriteReg(1, 0x1a, (tmp >> 8) & 0xff, 1);
    await this.demodWriteReg(1, 0x1b, tmp & 0xff, 1);
  }

  private async setSampleFreqCorrection(ppm: number): Promise<void> {
    const offs = Math.round((ppm * -1 * Math.pow(2, 24)) / 1e6);
    await this.demodWriteReg(1, 0x3f, offs & 0xff, 1);
    await this.demodWriteReg(1, 0x3e, (offs >> 8) & 0x3f, 1);
  }

  private async initBaseband(): Promise<void> {
    // Initialize USB controller
    await this.writeReg(BLOCK_USB, USB_SYSCTL, 0x09, 1);
    await this.writeReg(BLOCK_USB, USB_EPA_MAXPKT, 0x0002, 2);
    await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x1002, 2);

    // Power on demodulator
    await this.writeReg(BLOCK_SYS, SYS_DEMOD_CTL_1, 0x22, 1);
    await this.writeReg(BLOCK_SYS, SYS_DEMOD_CTL, 0xe8, 1);

    // Reset demod (bit 3 soft_rst)
    await this.demodWriteReg(1, 0x01, 0x14, 1);
    await this.demodWriteReg(1, 0x01, 0x10, 1);

    // Disable spectrum inversion and adjacent channel rejection
    await this.demodWriteReg(1, 0x15, 0x00, 1);
    await this.demodWriteReg(1, 0x16, 0x0000, 2);

    // Clear both DDC shift and IF frequency registers (0x16..0x1b)
    for (let i = 0; i < 6; i++) {
      await this.demodWriteReg(1, 0x16 + i, 0x00, 1);
    }

    await this.setFirCoeffs();

    // Enable SDR mode, disable DAGC, init FSM
    await this.demodWriteReg(0, 0x19, 0x05, 1);
    await this.demodWriteReg(1, 0x93, 0xf0, 1);
    await this.demodWriteReg(1, 0x94, 0x0f, 1);
    await this.demodWriteReg(1, 0x11, 0x00, 1);
    await this.demodWriteReg(1, 0x04, 0x00, 1);
    await this.demodWriteReg(0, 0x61, 0x60, 1);
    await this.demodWriteReg(0, 0x06, 0x80, 1);
    await this.demodWriteReg(1, 0xb1, 0x1b, 1);
    await this.demodWriteReg(0, 0x0d, 0x83, 1);
  }

  private async tryProbeI2c(addr: number, reg: number): Promise<number | null> {
    try {
      const res = await this.i2cReadRaw(addr, reg, 1);
      return res.length > 0 ? res[0] : null;
    } catch {
      return null;
    }
  }

  private async probeAndInitTuner(): Promise<void> {
    const productStr = `${this.device?.manufacturerName ?? ''} ${this.device?.productName ?? ''}`.toLowerCase();
    const isBlogV4 = productStr.includes('v4') && !productStr.includes('v4l');
    const isBlogV4L = productStr.includes('v4l');

    await this.setI2cRepeater(true);
    try {
      const r820Probe = await this.tryProbeI2c(R820T_I2C_ADDR, 0x00);
      if (r820Probe === 0x69 || r820Probe === 0x96) {
        this.tunerI2cAddr = R820T_I2C_ADDR;
        this.tunerXtalFreq = RTL_XTAL_FREQ;
        this.isR828dOrBlogV4 = isBlogV4L;
        this.detectedTuner = isBlogV4L
          ? `RTL-SDR Blog V4L (R820T2 @ 0x34)`
          : `RTL-SDR V3 / R820T2 @ 0x34 (ID 0x${r820Probe.toString(16)})`;
      } else {
        const r828Probe = await this.tryProbeI2c(R828D_I2C_ADDR, 0x00);
        if (r828Probe === 0x69 || r828Probe === 0x96) {
          this.tunerI2cAddr = R828D_I2C_ADDR;
          this.tunerXtalFreq = isBlogV4 ? RTL_XTAL_FREQ : R828D_XTAL_FREQ;
          this.isR828dOrBlogV4 = true;
          this.detectedTuner = isBlogV4
            ? `RTL-SDR Blog V4 (R828D @ 0x74)`
            : `Rafael R828D @ 0x74 (ID 0x${r828Probe.toString(16)})`;
        } else {
          this.tunerI2cAddr = R820T_I2C_ADDR;
          this.tunerXtalFreq = RTL_XTAL_FREQ;
          this.isR828dOrBlogV4 = false;
          this.detectedTuner =
            r820Probe !== null
              ? `RTL-SDR V3 / R820T2 @ 0x34 (ID 0x${r820Probe.toString(16)})`
              : 'RTL-SDR V3 Default (R820T2 @ 0x34)';
        }
      }
    } finally {
      await this.setI2cRepeater(false);
    }

    // CRITICAL RTL2832U Low-IF single-ADC configuration for R820T/R820T2/R828D (librtlsdr.c lines 1620-1632):
    // 1. Disable Zero-IF mode (R820T outputs 3.57 MHz Low-IF, NOT quadrature baseband)
    await this.demodWriteReg(1, 0xb1, 0x1a, 1);
    // 2. Enable only In-phase ADC input
    await this.demodWriteReg(0, 0x08, 0x4d, 1);
    // 3. Program -3.57 MHz DDC IF offset
    await this.setIfFreq(R82XX_DEFAULT_IF_FREQ);
    // 4. Enable spectrum inversion (high-side R820T LO injection)
    await this.demodWriteReg(1, 0x15, 0x01, 1);

    // Initialize R82xx tuner via I2C repeater (tuner_r82xx.c: r82xx_init)
    await this.setI2cRepeater(true);
    try {
      // Write full R82xx init shadow table (0x05..0x1f)
      this.r820tRegs = new Uint8Array(R820T_INIT_REGS);
      for (let i = 0; i < R820T_INIT_REGS.length; i++) {
        await this.writeR820TReg(0x05 + i, R820T_INIT_REGS[i]);
      }

      // r82xx_set_tv_standard(priv, 3, TUNER_DIGITAL_TV, 0)
      await this.writeR820TMasked(0x0c, 0x00, 0x0f);
      await this.writeR820TMasked(0x13, R82XX_VER_NUM, 0x3f);
      await this.writeR820TMasked(0x1d, 0x00, 0x38);

      let filCalCode = 0;
      for (let attempt = 0; attempt < 2; attempt++) {
        await this.writeR820TMasked(0x0b, 0x6b, 0x60); // set filt_cap
        await this.writeR820TMasked(0x0f, 0x04, 0x04); // cali clk ON
        await this.writeR820TMasked(0x10, 0x00, 0x03); // xtal cap 0pF for PLL
        await this.programPllRegisters(56000000);
        await this.writeR820TMasked(0x0b, 0x10, 0x10); // start trigger
        await new Promise((resolve) => setTimeout(resolve, 4));
        await this.writeR820TMasked(0x0b, 0x00, 0x10); // stop trigger
        await this.writeR820TMasked(0x0f, 0x00, 0x04); // cali clk OFF

        const calRegs = await this.i2cReadR82xx(5);
        filCalCode = calRegs.length >= 5 ? calRegs[4] & 0x0f : 0;
        if (filCalCode !== 0 && filCalCode !== 0x0f) break;
      }
      if (filCalCode === 0x0f) filCalCode = 0;

      await this.writeR820TMasked(0x0a, 0x10 | filCalCode, 0x1f); // filt_q | fil_cal_code
      await this.writeR820TMasked(0x0b, 0x6b, 0xef); // BW, Filter_gain, HP corner
      await this.writeR820TMasked(0x07, 0x00, 0x80); // img_r
      await this.writeR820TMasked(0x06, 0x10, 0x30); // filt_3dB, V6MHz (+3dB, 6MHz on)
      await this.writeR820TMasked(0x1e, 0x60, 0x60); // channel filter extension
      await this.writeR820TMasked(0x05, 0x01, 0x80); // loop_through off
      await this.writeR820TMasked(0x1f, 0x00, 0x80); // lt_att
      await this.writeR820TMasked(0x0f, 0x00, 0x80); // flt_ext_widest
      await this.writeR820TMasked(0x19, 0x60, 0x60); // polyfil_cur

      // r82xx_sysfreq_sel(priv, 0, TUNER_DIGITAL_TV, SYS_DVBT)
      await this.writeR820TMasked(0x1d, 0xe5, 0xc7); // lna_top
      await this.writeR820TMasked(0x1c, 0x24, 0xf8); // mixer_top
      await this.writeR820TReg(0x0d, 0x53); // lna_vth_l
      await this.writeR820TReg(0x0e, 0x75); // mixer_vth_l
      await this.writeR820TMasked(0x05, 0x00, 0x60); // air_cable1_in
      await this.writeR820TMasked(0x06, 0x00, 0x08); // cable2_in
      await this.writeR820TMasked(0x11, 0x38, 0x38); // cp_cur
      await this.writeR820TMasked(0x17, 0x30, 0x30); // div_buf_cur
      await this.writeR820TMasked(0x0a, 0x40, 0x60); // filter_cur

      // Set LNA (TUNER_DIGITAL_TV)
      await this.writeR820TMasked(0x1d, 0x00, 0x38); // LNA TOP lowest
      await this.writeR820TMasked(0x1c, 0x00, 0x04); // normal mode
      await this.writeR820TMasked(0x06, 0x00, 0x40); // PRE_DECT off
      await this.writeR820TMasked(0x1a, 0x30, 0x30); // agc clk 250Hz
      await this.writeR820TMasked(0x1d, 0x18, 0x38); // LNA TOP = 3
      await this.writeR820TMasked(0x1c, 0x24, 0x04); // discharge mode
      await this.writeR820TMasked(0x1e, 14, 0x1f); // LNA discharge current
      await this.writeR820TMasked(0x1a, 0x20, 0x30); // agc clk 60Hz
    } finally {
      await this.setI2cRepeater(false);
    }
  }

  private async applyTunerBandwidthInternal(bwHz: number): Promise<number> {
    let bw = bwHz > 0 ? bwHz : this.currentSampleRate;
    let reg0a = 0;
    let reg0b = 0;
    let intFreq = R82XX_DEFAULT_IF_FREQ;

    if (bw > 7000000) {
      reg0a = 0x10;
      reg0b = 0x0b;
      intFreq = 4570000;
    } else if (bw > 6000000) {
      reg0a = 0x10;
      reg0b = 0x2a;
      intFreq = 4570000;
    } else if (bw > R820T_IF_LP_BW_TABLE[0] + FILT_HP_BW1 + FILT_HP_BW2) {
      reg0a = 0x10;
      reg0b = 0x6b;
      intFreq = 3570000;
    } else {
      reg0a = 0x00;
      reg0b = 0x80;
      intFreq = 2300000;
      let realBw = 0;

      if (bw > R820T_IF_LP_BW_TABLE[0] + FILT_HP_BW1) {
        bw -= FILT_HP_BW2;
        intFreq += FILT_HP_BW2;
        realBw += FILT_HP_BW2;
      } else {
        reg0b |= 0x20;
      }

      if (bw > R820T_IF_LP_BW_TABLE[0]) {
        bw -= FILT_HP_BW1;
        intFreq += FILT_HP_BW1;
        realBw += FILT_HP_BW1;
      } else {
        reg0b |= 0x40;
      }

      let idx = 0;
      for (; idx < R820T_IF_LP_BW_TABLE.length; idx++) {
        if (bw > R820T_IF_LP_BW_TABLE[idx]) break;
      }
      idx = Math.max(0, idx - 1);
      reg0b |= 15 - idx;
      realBw += R820T_IF_LP_BW_TABLE[idx];
      intFreq -= Math.floor(realBw / 2);
    }

    await this.setI2cRepeater(true);
    try {
      await this.writeR820TMasked(0x0a, reg0a, 0x10);
      await this.writeR820TMasked(0x0b, reg0b, 0xef);
    } finally {
      await this.setI2cRepeater(false);
    }

    await this.setIfFreq(intFreq);
    return intFreq;
  }

  private async setSampleRateInternal(rateHz: number): Promise<void> {
    this.currentSampleRate = rateHz;
    if (!this.isOpen()) return;

    await this.applyTunerBandwidthInternal(rateHz);

    const xtalCorrected = RTL_XTAL_FREQ * (1 + this.ppmCorrection / 1e6);
    const rsampRatio = Math.floor((xtalCorrected * Math.pow(2, 22)) / rateHz) & 0x0ffffffc;
    await this.demodWriteReg(1, 0x9f, (rsampRatio >> 16) & 0xffff, 2);
    await this.demodWriteReg(1, 0xa1, rsampRatio & 0xffff, 2);
    await this.setSampleFreqCorrection(this.ppmCorrection);

    // Reset demod (bit 3 soft_rst)
    await this.demodWriteReg(1, 0x01, 0x14, 1);
    await this.demodWriteReg(1, 0x01, 0x10, 1);
    await this.resetBuffer();
  }

  async setSampleRate(rateHz: number): Promise<void> {
    return this.enqueueControl(async () => {
      if (!this.isOpen()) {
        this.currentSampleRate = rateHz;
        return;
      }
      const wasStreaming =
        this.desiredStreaming ||
        this.streaming ||
        this.loopLaunching ||
        Boolean(this.activeLoopPromise);
      if (this.streaming || this.loopLaunching || this.activeLoopPromise) {
        await this.stopStreamingAndWait();
      }
      await this.setSampleRateInternal(rateHz);
      await this.setCenterFreqInternal(this.currentCenterFreq);
      await this.resetBuffer();
      if (wasStreaming && this.onIqCallback) {
        this.startStreaming(this.onIqCallback, { skipReset: true });
      }
    });
  }

  async resync(
    freqHz: number,
    sampleRateHz: number,
    gainDb: number | 'auto',
    forceResume = false,
    options?: RtlResyncOptions
  ): Promise<void> {
    const reqSeq = ++this.latestResyncSeq;
    if (forceResume) {
      this.desiredStreaming = true;
    }
    return this.enqueueControl(async () => {
      if (!this.isOpen()) {
        if (options?.directSamplingMode !== undefined) {
          this.directSamplingMode = options.directSamplingMode;
        }
        if (options?.ppmCorrection !== undefined) {
          this.ppmCorrection = Math.max(-200, Math.min(200, options.ppmCorrection));
        }
        if (options?.biasTeeEnabled !== undefined) {
          this.biasTeeEnabled = options.biasTeeEnabled;
        }
        this.currentCenterFreq = freqHz;
        this.currentSampleRate = sampleRateHz;
        this.currentGainDb = gainDb;
        return;
      }

      if (reqSeq !== this.latestResyncSeq) {
        return;
      }

      const wasStreaming =
        this.desiredStreaming ||
        this.streaming ||
        this.loopLaunching ||
        Boolean(this.activeLoopPromise);
      if (this.streaming || this.loopLaunching || this.activeLoopPromise) {
        await this.stopStreamingAndWait();
      }

      if (reqSeq !== this.latestResyncSeq || !this.isOpen()) {
        return;
      }

      let directSamplingChanged = false;
      if (
        options?.directSamplingMode !== undefined &&
        options.directSamplingMode !== this.directSamplingMode
      ) {
        await this.applyDirectSamplingInternal(options.directSamplingMode);
        directSamplingChanged = true;
      }

      let ppmChanged = false;
      if (options?.ppmCorrection !== undefined) {
        const clampedPpm = Math.max(-200, Math.min(200, options.ppmCorrection));
        if (clampedPpm !== this.ppmCorrection) {
          this.ppmCorrection = clampedPpm;
          await this.setSampleFreqCorrection(clampedPpm);
          await this.setIfFreq(this.currentIfFreq);
          ppmChanged = true;
        }
      }

      if (
        options?.biasTeeEnabled !== undefined &&
        options.biasTeeEnabled !== this.biasTeeEnabled
      ) {
        await this.applyBiasTeeInternal(options.biasTeeEnabled);
      }

      const needSampleRateUpdate =
        Boolean(options?.forceFullReconfig) ||
        directSamplingChanged ||
        ppmChanged ||
        sampleRateHz !== this.currentSampleRate ||
        !this.pllLocked;

      if (needSampleRateUpdate) {
        await this.setSampleRateInternal(sampleRateHz);
      }

      await this.setCenterFreqInternal(freqHz);
      await this.setGainInternal(gainDb);
      await this.resetBuffer();

      if (reqSeq === this.latestResyncSeq && (wasStreaming || forceResume) && this.onIqCallback) {
        this.startStreaming(this.onIqCallback, { skipReset: true });
      }
    });
  }

  async setFreqCorrectionPpm(ppm: number): Promise<void> {
    const clampedPpm = Math.max(-200, Math.min(200, ppm));
    return this.enqueueControl(async () => {
      this.ppmCorrection = clampedPpm;
      if (!this.isOpen()) return;
      const wasStreaming =
        this.desiredStreaming ||
        this.streaming ||
        this.loopLaunching ||
        Boolean(this.activeLoopPromise);
      if (this.streaming || this.loopLaunching || this.activeLoopPromise) {
        await this.stopStreamingAndWait();
      }
      await this.setSampleFreqCorrection(this.ppmCorrection);
      await this.setIfFreq(this.currentIfFreq);
      await this.setSampleRateInternal(this.currentSampleRate);
      await this.setCenterFreqInternal(this.currentCenterFreq);
      await this.resetBuffer();
      if (wasStreaming && this.onIqCallback) {
        this.startStreaming(this.onIqCallback, { skipReset: true });
      }
    });
  }

  private async setMux(loFreqHz: number): Promise<void> {
    const freqMhz = Math.floor(loFreqHz / 1e6);
    let range = R820T_FREQ_RANGES[R820T_FREQ_RANGES.length - 1];
    for (let i = 0; i < R820T_FREQ_RANGES.length - 1; i++) {
      if (freqMhz < R820T_FREQ_RANGES[i + 1].freqMhz) {
        range = R820T_FREQ_RANGES[i];
        break;
      }
    }

    await this.writeR820TMasked(0x17, range.openD, 0x08);
    await this.writeR820TMasked(0x1a, range.rfMuxPloy, 0xc3);
    await this.writeR820TReg(0x1b, range.tfC);
    // XTAL_HIGH_CAP_0P: xtal_cap0p | 0x00 (matches r82xx_init default)
    await this.writeR820TMasked(0x10, range.xtalCap0p, 0x0b);
    await this.writeR820TMasked(0x08, 0x00, 0x3f);
    await this.writeR820TMasked(0x09, 0x00, 0x3f);
  }

  private async programPllRegisters(loFreqHz: number): Promise<void> {
    const freqKhz = Math.floor((loFreqHz + 500) / 1000);
    const pllRef = this.tunerXtalFreq * (1 + this.ppmCorrection / 1e6);
    const vcoMinKhz = 1770000;
    const vcoMaxKhz = vcoMinKhz * 2;

    // Set PLL autotune = 128 kHz
    await this.writeR820TMasked(0x1a, 0x00, 0x0c);
    // refdiv2 = 0, VCO current = 100
    await this.writeR820TMasked(0x10, 0x00, 0x10);
    await this.writeR820TMasked(0x12, 0x80, 0xe0);

    let mixDiv = 2;
    let divNum = 0;
    while (mixDiv <= 64) {
      const prod = freqKhz * mixDiv;
      if (prod >= vcoMinKhz && prod < vcoMaxKhz) {
        let divBuf = mixDiv;
        while (divBuf > 2) {
          divBuf >>= 1;
          divNum++;
        }
        break;
      }
      mixDiv <<= 1;
    }

    const fineRegs = await this.i2cReadR82xx(5);
    const vcoPowerRef = this.isR828dOrBlogV4 ? 1 : 2;
    const vcoFineTune = fineRegs.length >= 5 ? (fineRegs[4] & 0x30) >> 4 : vcoPowerRef;
    if (vcoFineTune > vcoPowerRef) {
      divNum = Math.max(0, divNum - 1);
    } else if (vcoFineTune < vcoPowerRef) {
      divNum = Math.min(7, divNum + 1);
    }

    const vcoFreq = loFreqHz * mixDiv;
    const vcoDiv = Math.floor((pllRef + 65536 * vcoFreq) / (2 * pllRef));
    const nint = Math.floor(vcoDiv / 65536);
    const sdm = vcoDiv % 65536;

    const ni = Math.floor((nint - 13) / 4);
    const si = nint - 4 * ni - 13;

    await this.writeR820TMasked(0x10, divNum << 5, 0xe0);
    await this.writeR820TReg(0x14, (ni & 0x3f) | ((si & 0x03) << 6));
    await this.writeR820TMasked(0x12, sdm === 0 ? 0x08 : 0x00, 0x08);
    await this.writeR820TReg(0x15, sdm & 0xff);
    await this.writeR820TReg(0x16, (sdm >> 8) & 0xff);

    await new Promise((resolve) => setTimeout(resolve, 6));
    let regs = await this.i2cReadR82xx(3);
    this.pllLocked = regs.length >= 3 && (regs[2] & 0x40) !== 0;
    if (!this.pllLocked) {
      // Increase VCO current and re-check lock
      await this.writeR820TMasked(0x12, 0x60, 0xe0);
      await new Promise((resolve) => setTimeout(resolve, 6));
      regs = await this.i2cReadR82xx(3);
      this.pllLocked = regs.length >= 3 && (regs[2] & 0x40) !== 0;
    }

    if (this.pllLocked) {
      // Set PLL autotune = 8 kHz
      await this.writeR820TMasked(0x1a, 0x08, 0x08);
    }
  }

  private async setCenterFreqInternal(freqHz: number): Promise<void> {
    this.currentCenterFreq = freqHz;
    if (!this.isOpen()) return;

    if (this.directSamplingMode !== 'off') {
      // Program RTL2832U internal DDC for Direct Sampling HF (500 kHz .. 28.8 MHz)
      const wrapped = ((freqHz % RTL_XTAL_FREQ) + RTL_XTAL_FREQ) % RTL_XTAL_FREQ;
      const ddcFreq = wrapped > RTL_XTAL_FREQ / 2 ? RTL_XTAL_FREQ - wrapped : wrapped;
      await this.setIfFreq(-ddcFreq);
      this.pllLocked = true;
      return;
    }

    const loFreq = freqHz + this.currentIfFreq;
    await this.setI2cRepeater(true);
    try {
      await this.setMux(loFreq);
      await this.programPllRegisters(loFreq);
    } finally {
      await this.setI2cRepeater(false);
    }
  }

  async setCenterFreq(freqHz: number): Promise<void> {
    return this.enqueueControl(() => this.setCenterFreqInternal(freqHz));
  }

  async setTunerBandwidth(bwHz: number): Promise<void> {
    return this.enqueueControl(async () => {
      if (!this.isOpen()) return;
      await this.applyTunerBandwidthInternal(bwHz);
      await this.setCenterFreqInternal(this.currentCenterFreq);
    });
  }

  private async setGainInternal(gainDb: number | 'auto'): Promise<void> {
    this.currentGainDb = gainDb;
    if (!this.isOpen()) return;

    // Enable RTL2832U digital AGC in Auto mode so weak VHF/FM signals aren't starved;
    // keep DAGC off in manual gain mode for calibrated dBm floor readings.
    await this.demodWriteReg(0, 0x19, gainDb === 'auto' ? 0x25 : 0x05, 1);

    await this.setI2cRepeater(true);
    try {
      if (gainDb === 'auto') {
        await this.writeR820TMasked(0x05, 0x00, 0x10);
        await this.writeR820TMasked(0x07, 0x10, 0x10);
        await this.writeR820TMasked(0x0c, 0x0b, 0x9f);
      } else {
        const targetTenths = Math.round(gainDb * 10);
        await this.writeR820TMasked(0x05, 0x10, 0x10); // LNA auto off
        await this.writeR820TMasked(0x07, 0x00, 0x10); // Mixer auto off
        await this.i2cReadR82xx(4);
        await this.writeR820TMasked(0x0c, 0x08, 0x9f); // Fixed VGA gain

        let totalGain = 0;
        let lnaIndex = 0;
        let mixIndex = 0;
        for (let i = 0; i < 15; i++) {
          if (totalGain >= targetTenths) break;
          totalGain += R820T_LNA_STEPS[++lnaIndex];
          if (totalGain >= targetTenths) break;
          totalGain += R820T_MIX_STEPS[++mixIndex];
        }

        await this.writeR820TMasked(0x05, lnaIndex, 0x0f);
        await this.writeR820TMasked(0x07, mixIndex, 0x0f);
      }
    } finally {
      await this.setI2cRepeater(false);
    }
  }

  async setGain(gainDb: number | 'auto'): Promise<void> {
    return this.enqueueControl(() => this.setGainInternal(gainDb));
  }

  private async resetBuffer(): Promise<void> {
    if (!this.isOpen()) return;
    await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x1002, 2);
    await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x0000, 2);
  }

  startStreaming(callback: IqDataCallback, options?: { skipReset?: boolean }): void {
    this.onIqCallback = callback;
    this.desiredStreaming = true;
    if (!this.isOpen()) return;
    if (this.streaming && (this.activeLoopPromise || this.loopLaunching)) {
      return;
    }

    this.streaming = true;
    this.loopLaunching = true;
    const token = ++this.streamToken;
    const prevLoop = this.activeLoopPromise;

    const launch = async () => {
      try {
        if (prevLoop) {
          await Promise.race([
            prevLoop.catch(() => undefined),
            new Promise((r) => setTimeout(r, 1500)),
          ]);
        }
        if (!this.streaming || this.streamToken !== token || !this.isOpen()) return;

        if (!options?.skipReset) {
          try {
            await this.enqueueControl(() => this.resetBuffer());
          } catch {
            // Best-effort FIFO reset before restarting bulk transfers
          }
        }

        if (!this.streaming || this.streamToken !== token || !this.isOpen()) return;

        this.oddCarryByte = null;
        this.activeLoopToken = token;
        const loop = this.bulkReadLoop(token);
        this.activeLoopPromise = loop;
        this.loopLaunching = false;
        await loop;
      } finally {
        if (this.streamToken === token) {
          this.loopLaunching = false;
        }
      }
    };

    void launch();
  }

  stopStreaming(): void {
    this.desiredStreaming = false;
    this.streaming = false;
    this.loopLaunching = false;
    this.streamToken++;
    this.onIqCallback = null;
  }

  private async stopStreamingAndWait(): Promise<void> {
    this.streaming = false;
    this.loopLaunching = false;
    this.streamToken++;
    const active = this.activeLoopPromise;
    if (active) {
      let settled = await Promise.race([
        active.then(() => true, () => true),
        new Promise<boolean>((r) => setTimeout(() => r(false), 1500)),
      ]);
      if (!settled && this.isOpen() && this.device) {
        try {
          await this.withTimeout(
            this.device.clearHalt('in', this.bulkInEndpoint),
            600,
            'USB clearHalt'
          );
        } catch {
          // Ignore if device already disconnected or closed
        }
        settled = await Promise.race([
          active.then(() => true, () => true),
          new Promise<boolean>((r) => setTimeout(() => r(false), 500)),
        ]);
      }
      if (settled && this.activeLoopPromise === active) {
        this.activeLoopPromise = null;
      }
    }
    this.oddCarryByte = null;
  }

  private async bulkReadLoop(token: number): Promise<void> {
    const QUEUE_DEPTH = 3;
    const transferSize = 65536; // 32768 IQ samples (~13.6 ms at 2.4 MSPS)
    const iqOut = new Float32Array(transferSize + 4);
    const inflight: Array<Promise<USBInTransferResult>> = [];
    let statCounter = 0;
    let consecutiveErrors = 0;

    try {
      while (
        this.streaming &&
        this.streamToken === token &&
        this.device &&
        this.device.opened
      ) {
        while (
          inflight.length < QUEUE_DEPTH &&
          this.streaming &&
          this.streamToken === token &&
          this.device &&
          this.device.opened
        ) {
          const pending = this.device.transferIn(this.bulkInEndpoint, transferSize);
          pending.catch(() => {});
          inflight.push(pending);
        }

        const nextTransfer = inflight.shift();
        if (!nextTransfer) break;

        let result: USBInTransferResult;
        try {
          result = await this.withTimeout(nextTransfer, 1200, 'USB bulk transferIn');
        } catch {
          inflight.length = 0;
          if (!this.streaming || this.streamToken !== token) break;
          if (!this.device || !this.device.opened) {
            throw new Error('USB device closed during transfer');
          }
          consecutiveErrors++;
          if (consecutiveErrors >= 4) {
            throw new Error('USB bulk IQ endpoint stalled after multiple recovery attempts');
          }
          try {
            await this.withTimeout(
              this.device.clearHalt('in', this.bulkInEndpoint),
              800,
              'USB clearHalt'
            );
            await this.enqueueControl(() => this.resetBuffer());
          } catch {
            // Continue retry up to threshold
          }
          continue;
        }

        if (!this.streaming || this.streamToken !== token) break;

        if (result.status === 'stall') {
          inflight.length = 0;
          consecutiveErrors++;
          if (!this.streaming || this.streamToken !== token) break;
          try {
            await this.withTimeout(
              this.device.clearHalt('in', this.bulkInEndpoint),
              800,
              'USB clearHalt'
            );
          } catch {
            if (consecutiveErrors >= 3) break;
          }
          continue;
        }

        if (result.status === 'ok' && result.data) {
          consecutiveErrors = 0;
          const bytes = new Uint8Array(
            result.data.buffer,
            result.data.byteOffset,
            result.data.byteLength
          );
          if (bytes.length === 0) continue;

          let outIdx = 0;
          let srcStart = 0;
          let minB = 255;
          let maxB = 0;
          let sqAcc = 0;

          if (this.oddCarryByte !== null) {
            const b0 = this.oddCarryByte;
            const b1 = bytes[0];
            this.oddCarryByte = null;
            srcStart = 1;
            const c0 = b0 - 127.5;
            const c1 = b1 - 127.5;
            minB = Math.min(b0, b1);
            maxB = Math.max(b0, b1);
            sqAcc += c0 * c0 + c1 * c1;
            iqOut[outIdx++] = c0 / 127.5;
            iqOut[outIdx++] = c1 / 127.5;
          }

          const remaining = bytes.length - srcStart;
          const evenLen = remaining & ~1;
          const usableLen = Math.min(evenLen, iqOut.length - outIdx);
          const endIdx = srcStart + usableLen;

          for (let i = srcStart; i < endIdx; i++) {
            const b = bytes[i];
            if (b < minB) minB = b;
            if (b > maxB) maxB = b;
            const centered = b - 127.5;
            sqAcc += centered * centered;
            iqOut[outIdx++] = centered / 127.5;
          }

          if ((remaining & 1) === 1 && endIdx < bytes.length) {
            this.oddCarryByte = bytes[bytes.length - 1];
          }

          const sampleCount = outIdx >>> 1;
          if (sampleCount > 0) {
            if (++statCounter >= 4) {
              statCounter = 0;
              const rmsLsb = Math.sqrt(sqAcc / outIdx);
              this.adcSummary = `ADC ${minB}..${maxB} (RMS ${rmsLsb.toFixed(1)} LSB)`;
            }

            if (this.onIqCallback && this.streaming && this.streamToken === token) {
              this.onIqCallback(iqOut, sampleCount);
            }
          }
        }
      }
    } catch (err: unknown) {
      if (this.streamToken === token) {
        this.streaming = false;
        this.loopLaunching = false;
        const msg = err instanceof Error ? err.message : String(err);
        if (this.device && !this.device.opened) {
          this.device = null;
          this.pllLocked = false;
          this.onDisconnectCallback?.(this.getDiagnostics('disconnected'));
        } else {
          this.onDisconnectCallback?.(
            this.getDiagnostics('error', {
              title: 'WebUSB IQ Stream Interrupted',
              detail: msg,
              tip: 'Click Re-Sync V3 or reconnect the RTL-SDR dongle if USB power/bandwidth dropped.',
            })
          );
        }
      }
    } finally {
      if (this.activeLoopToken === token) {
        this.activeLoopPromise = null;
        this.loopLaunching = false;
      }
    }
  }
}
