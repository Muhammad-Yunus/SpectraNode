import { HardwareDiagnostics } from '../types/dsp';

/**
 * Production-Grade Native Browser WebUSB Driver for Realtek RTL2832U + Rafael Micro R820T/R820T2
 * Implements USB vendor control transfers (0x40/0xC0), I2C repeater gate, R820T2 chip probing,
 * fractional-N PLL synthesizer with PPM correction, IF bandwidth calibration, gain staging,
 * dynamic bulk endpoint discovery, hot-plug disconnect detection, and async bulk IQ streaming.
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
const SYS_DEMOD_CTL_1 = 0x300b;

// R820T / R820T2 I2C constants
const R820T_I2C_ADDR = 0x34; // 7-bit 0x1A shifted
const R820T_XTAL_FREQ = 28800000; // 28.8 MHz crystal

// R820T2 valid total gain steps (dB)
export const R820T_GAIN_STEPS_DB: number[] = [
  0.0, 0.9, 1.4, 2.7, 3.7, 7.7, 8.7, 12.5, 14.4, 15.7, 16.6, 19.7, 20.7,
  22.9, 25.4, 28.0, 29.7, 32.8, 33.8, 36.4, 37.2, 38.6, 40.2, 42.1, 43.4,
  43.9, 44.5, 48.0, 49.6,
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

export class RtlSdrWebUsbDriver {
  private device: USBDevice | null = null;
  private bulkInEndpoint = 1;
  private r820tRegs = new Uint8Array(R820T_INIT_REGS);
  private detectedTuner = 'Rafael Micro R820T2';
  private streaming = false;
  private readLoopActive = false;
  private onIqCallback: IqDataCallback | null = null;
  private onDisconnectCallback: ((diag: HardwareDiagnostics) => void) | null = null;

  private currentSampleRate = 2400000;
  private currentCenterFreq = 104300000;
  private currentGainDb: number | 'auto' = 32.8;
  private ppmCorrection = 0;

  constructor() {
    if (RtlSdrWebUsbDriver.isWebUsbSupported() && navigator.usb && 'addEventListener' in navigator.usb) {
      const usbAny = navigator.usb as unknown as EventTarget;
      usbAny.addEventListener('disconnect', (ev: Event) => {
        const usbEv = ev as unknown as { device?: USBDevice };
        if (this.device && usbEv.device === this.device) {
          this.streaming = false;
          this.device = null;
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
      };
    }

    return {
      supported,
      state: error ? 'error' : overrideState ?? 'disconnected',
      connected: false,
      deviceName: 'No RTL-SDR Dongle Connected',
      tunerChip: 'Awaiting WebUSB Pair (RTL2832U + R820T2)',
      ppmCorrection: this.ppmCorrection,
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
    try {
      this.device = usbDevice;
      await this.device.open();

      if (this.device.configuration === null) {
        await this.device.selectConfiguration(1);
      }

      await this.device.claimInterface(0);
      this.discoverBulkEndpoint();

      await this.initBaseband();
      await this.initR820T();
      await this.setSampleRate(sampleRateHz);
      await this.setCenterFreq(centerFreqHz);
      await this.setGain(gainDb);
      await this.resetBuffer();

      return this.getDiagnostics('connected');
    } catch (err: unknown) {
      this.device = null;
      return this.classifyUsbError(err);
    }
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
    let tip = 'Verify the RTL-SDR dongle is plugged into a direct USB port and not held by another SDR application.';

    if (e?.name === 'NotFoundError') {
      title = 'No RTL-SDR Device Selected';
      detail = 'USB device chooser was dismissed or no matching RTL2832U (0x0bda:0x2838) was detected.';
      tip = 'Connect your RTL2832U SDR dongle and select it in the browser WebUSB prompt.';
    } else if (e?.name === 'SecurityError') {
      title = 'WebUSB Blocked by OS Driver or Permissions';
      detail = 'The operating system kernel DVB driver holds exclusive access to USB Interface 0.';
      tip =
        'Windows: Use Zadig to replace the Bulk-In Interface (Interface 0) driver with WinUSB. Linux: Run `sudo rmmod dvb_usb_rtl28xxu rtl2832`.';
    } else if (e?.name === 'NetworkError') {
      title = 'USB Interface Busy (Cannot Claim Interface 0)';
      detail = 'Another SDR program or OS kernel driver has already claimed the RTL2832U bulk interface.';
      tip =
        'Close SDR#, GQRX, CubicSDR, or rtl_tcp, and ensure WinUSB (Windows) or unloaded dvb_usb_rtl28xxu (Linux).';
    }

    return this.getDiagnostics('error', { title, detail, tip });
  }

  async close(): Promise<void> {
    this.stopStreaming();
    if (this.device) {
      try {
        if (this.device.opened) {
          await this.device.releaseInterface(0);
          await this.device.close();
        }
      } catch {
        // Ignore teardown errors if physically unplugged
      }
      this.device = null;
    }
  }

  isOpen(): boolean {
    return Boolean(this.device && this.device.opened);
  }

  // --- Low-level USB Vendor Control Transfers ---

  private async controlOut(value: number, index: number, data: Uint8Array): Promise<void> {
    if (!this.device) throw new Error('USB device not connected');
    const copy = new Uint8Array(data.length);
    copy.set(data);
    const res = await this.device.controlTransferOut(
      {
        requestType: 'vendor',
        recipient: 'device',
        request: 0x00,
        value,
        index,
      },
      copy.buffer
    );
    if (res.status !== 'ok') {
      throw new Error(`USB controlTransferOut failed with status ${res.status}`);
    }
  }

  private async controlIn(value: number, index: number, length: number): Promise<Uint8Array> {
    if (!this.device) throw new Error('USB device not connected');
    const res = await this.device.controlTransferIn(
      {
        requestType: 'vendor',
        recipient: 'device',
        request: 0x00,
        value,
        index,
      },
      length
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

  private async i2cRead(i2cAddr: number, len: number): Promise<Uint8Array> {
    return this.controlIn(i2cAddr, BLOCK_I2C, len);
  }

  private async writeR820TReg(reg: number, val: number): Promise<void> {
    const idx = reg - 5;
    if (idx >= 0 && idx < this.r820tRegs.length) {
      this.r820tRegs[idx] = val & 0xff;
    }
    await this.i2cWrite(R820T_I2C_ADDR, reg, val & 0xff);
  }

  private async writeR820TMasked(reg: number, val: number, mask: number): Promise<void> {
    const idx = reg - 5;
    const cur = idx >= 0 && idx < this.r820tRegs.length ? this.r820tRegs[idx] : 0;
    const next = (cur & ~mask) | (val & mask);
    await this.writeR820TReg(reg, next);
  }

  private async initBaseband(): Promise<void> {
    await this.writeReg(BLOCK_USB, USB_SYSCTL, 0x09, 1);
    await this.writeReg(BLOCK_USB, USB_EPA_MAXPKT, 0x0002, 2);
    await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x1002, 2);

    await this.writeReg(BLOCK_SYS, SYS_DEMOD_CTL_1, 0x22, 1);
    await this.writeReg(BLOCK_SYS, SYS_DEMOD_CTL, 0xe8, 1);

    await this.demodWriteReg(1, 0x01, 0x14, 1);
    await this.demodWriteReg(1, 0x01, 0x10, 1);

    await this.demodWriteReg(1, 0x15, 0x00, 1);
    await this.demodWriteReg(1, 0x16, 0x0000, 2);

    await this.demodWriteReg(1, 0x19, 0x05, 1);
    await this.demodWriteReg(1, 0x1a, 0x00, 1);
    await this.demodWriteReg(1, 0x1b, 0x00, 1);

    for (let i = 0; i < RTL2832_FIR_COEFFS.length; i++) {
      await this.demodWriteReg(1, 0x1c + i, RTL2832_FIR_COEFFS[i] & 0xff, 1);
    }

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

  private async initR820T(): Promise<void> {
    await this.setI2cRepeater(true);
    try {
      const chipProbe = await this.i2cRead(R820T_I2C_ADDR, 1);
      if (chipProbe.length > 0) {
        if (chipProbe[0] === 0x69) this.detectedTuner = 'Rafael Micro R820T / R820T2';
        else if (chipProbe[0] === 0x96) this.detectedTuner = 'Rafael Micro R828D';
        else this.detectedTuner = `R820T Compatible (0x${chipProbe[0].toString(16)})`;
      }

      for (let i = 0; i < R820T_INIT_REGS.length; i++) {
        await this.writeR820TReg(0x05 + i, R820T_INIT_REGS[i]);
      }

      // Standard 3.57 MHz IF offset for R820T2
      await this.demodWriteReg(1, 0x19, 0xfe, 1);
      await this.demodWriteReg(1, 0x1a, 0x70, 1);
      await this.demodWriteReg(1, 0x1b, 0x00, 1);

      await this.writeR820TMasked(0x0a, 0x10, 0x10);
      await this.writeR820TMasked(0x0b, 0x6b, 0xef);
      await this.writeR820TMasked(0x0f, 0x00, 0x80);
    } finally {
      await this.setI2cRepeater(false);
    }
  }

  async setSampleRate(rateHz: number): Promise<void> {
    this.currentSampleRate = rateHz;
    if (!this.isOpen()) return;
    const xtalCorrected = R820T_XTAL_FREQ * (1 + this.ppmCorrection / 1e6);
    const rsampRatio = Math.floor((xtalCorrected * Math.pow(2, 22)) / rateHz) & 0x0ffffffc;
    await this.demodWriteReg(1, 0x9f, (rsampRatio >> 16) & 0xffff, 2);
    await this.demodWriteReg(1, 0xa1, rsampRatio & 0xffff, 2);
    await this.resetBuffer();
  }

  async setFreqCorrectionPpm(ppm: number): Promise<void> {
    this.ppmCorrection = Math.max(-200, Math.min(200, ppm));
    if (this.isOpen()) {
      await this.setSampleRate(this.currentSampleRate);
      await this.setCenterFreq(this.currentCenterFreq);
    }
  }

  async setCenterFreq(freqHz: number): Promise<void> {
    this.currentCenterFreq = freqHz;
    if (!this.isOpen()) return;

    const xtalCorrected = R820T_XTAL_FREQ * (1 + this.ppmCorrection / 1e6);
    const loFreq = freqHz + 3570000;
    await this.setI2cRepeater(true);
    try {
      let mixDiv = 2;
      let divNum = 0;
      const vcoMin = 1770000000;
      while (mixDiv <= 64) {
        if (loFreq * mixDiv >= vcoMin) break;
        mixDiv <<= 1;
        divNum++;
      }

      const vcoFreq = loFreq * mixDiv;
      const nint = Math.floor(vcoFreq / (2 * xtalCorrected));
      const vcoFra = vcoFreq - 2 * xtalCorrected * nint;
      const sdm = Math.floor((65536 * vcoFra) / (2 * xtalCorrected)) & 0xffff;

      const ni = Math.floor((nint - 13) / 4);
      const si = (nint - 13) % 4;

      await this.writeR820TMasked(0x10, divNum << 5, 0xe0);
      await this.writeR820TReg(0x14, (ni & 0x3f) | ((si & 0x03) << 6));
      await this.writeR820TReg(0x15, sdm & 0xff);
      await this.writeR820TReg(0x16, (sdm >> 8) & 0xff);
      await this.writeR820TMasked(0x12, sdm === 0 ? 0x08 : 0x00, 0x08);
    } finally {
      await this.setI2cRepeater(false);
    }
  }

  async setTunerBandwidth(bwHz: number): Promise<void> {
    if (!this.isOpen()) return;
    await this.setI2cRepeater(true);
    try {
      // Map baseband filter width into R820T2 IF HPF/LPF register 0x0a & 0x0b
      const reg0b = bwHz >= 200000 ? 0x6b : bwHz >= 100000 ? 0x69 : 0x63;
      await this.writeR820TMasked(0x0b, reg0b, 0xef);
    } finally {
      await this.setI2cRepeater(false);
    }
  }

  async setGain(gainDb: number | 'auto'): Promise<void> {
    this.currentGainDb = gainDb;
    if (!this.isOpen()) return;

    await this.setI2cRepeater(true);
    try {
      if (gainDb === 'auto') {
        await this.writeR820TMasked(0x05, 0x00, 0x10);
        await this.writeR820TMasked(0x07, 0x10, 0x10);
        await this.writeR820TMasked(0x0c, 0x08, 0x9f);
      } else {
        let closestIdx = 0;
        let minDiff = Infinity;
        for (let i = 0; i < R820T_GAIN_STEPS_DB.length; i++) {
          const d = Math.abs(R820T_GAIN_STEPS_DB[i] - gainDb);
          if (d < minDiff) {
            minDiff = d;
            closestIdx = i;
          }
        }
        const lnaGain = Math.min(15, Math.floor(closestIdx / 2));
        const mixerGain = Math.min(15, Math.floor((closestIdx + 1) / 2));
        const vgaGain = Math.min(15, Math.floor(closestIdx / 2));

        await this.writeR820TMasked(0x05, 0x10 | lnaGain, 0x1f);
        await this.writeR820TMasked(0x07, mixerGain, 0x1f);
        await this.writeR820TMasked(0x0c, vgaGain, 0x9f);
      }
    } finally {
      await this.setI2cRepeater(false);
    }
  }

  private async resetBuffer(): Promise<void> {
    if (!this.isOpen()) return;
    await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x1002, 2);
    await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x0000, 2);
  }

  startStreaming(callback: IqDataCallback): void {
    this.onIqCallback = callback;
    if (this.streaming || !this.isOpen()) return;
    this.streaming = true;
    void this.bulkReadLoop();
  }

  stopStreaming(): void {
    this.streaming = false;
    this.onIqCallback = null;
  }

  private async bulkReadLoop(): Promise<void> {
    if (this.readLoopActive) return;
    this.readLoopActive = true;
    const transferSize = 16384 * 2;
    const iqOut = new Float32Array(transferSize);

    try {
      while (this.streaming && this.device && this.device.opened) {
        const result = await this.device.transferIn(this.bulkInEndpoint, transferSize);
        if (result.status === 'ok' && result.data) {
          const bytes = new Uint8Array(
            result.data.buffer,
            result.data.byteOffset,
            result.data.byteLength
          );
          const len = Math.min(bytes.length, iqOut.length);
          for (let i = 0; i < len; i++) {
            iqOut[i] = (bytes[i] - 127.5) / 127.5;
          }
          if (this.onIqCallback && this.streaming) {
            this.onIqCallback(iqOut, len >>> 1);
          }
        }
      }
    } catch {
      this.streaming = false;
      if (this.device && !this.device.opened) {
        this.device = null;
        this.onDisconnectCallback?.(this.getDiagnostics('disconnected'));
      }
    } finally {
      this.readLoopActive = false;
    }
  }
}
