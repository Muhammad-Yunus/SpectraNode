export interface Spectrum3dCamera {
  yaw: number;
  pitch: number;
  zoom: number;
}

export const DEFAULT_3D_CAMERA: Spectrum3dCamera = {
  yaw: 0.46,
  pitch: 0.56,
  zoom: 1.0,
};

export function mapSpectrumColor(
  t: number,
  palette: 'viridis' | 'plasma'
): [number, number, number] {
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

export class SpectrumHistoryRing {
  readonly maxSlices: number;
  readonly cols: number;
  private readonly slices: Float32Array[];
  private count = 0;
  private head = 0;

  constructor(maxSlices = 40, cols = 128) {
    this.maxSlices = maxSlices;
    this.cols = cols;
    this.slices = Array.from({ length: maxSlices }, () => new Float32Array(cols));
  }

  clear(): void {
    this.count = 0;
    this.head = 0;
  }

  getLength(): number {
    return this.count;
  }

  /**
   * Sample bins[startBin..endBin) into normalized [0..1] slice and push to ring buffer
   */
  pushFromDbm(
    bins: Float32Array,
    startBin: number,
    endBin: number,
    dbMin: number,
    dbSpan: number
  ): void {
    const target = this.slices[this.head];
    const spanBins = Math.max(1, endBin - startBin);
    for (let c = 0; c < this.cols; c++) {
      const b0 = startBin + Math.floor((c / this.cols) * spanBins);
      const b1 = Math.min(
        endBin - 1,
        Math.max(b0, startBin + Math.floor(((c + 1) / this.cols) * spanBins) - 1)
      );
      let maxDb = bins[b0] ?? dbMin;
      for (let b = b0 + 1; b <= b1; b++) {
        const v = bins[b];
        if (v > maxDb) maxDb = v;
      }
      target[c] = Math.max(0, Math.min(1, (maxDb - dbMin) / dbSpan));
    }
    this.head = (this.head + 1) % this.maxSlices;
    if (this.count < this.maxSlices) {
      this.count++;
    }
  }

  /**
   * Get slice ordered from oldest (idx = 0) to newest (idx = count - 1)
   */
  getOrderedSlice(idx: number): Float32Array {
    const startIdx = (this.head - this.count + this.maxSlices) % this.maxSlices;
    return this.slices[(startIdx + idx) % this.maxSlices];
  }
}

export interface Render3dOptions {
  palette: 'viridis' | 'plasma';
  camera: Spectrum3dCamera;
  liveBins: Float32Array;
  startBin: number;
  endBin: number;
  dbMin: number;
  dbSpan: number;
  liveActive: boolean;
  standbyText?: string;
  compact?: boolean;
  accentHex?: string;
  passbandCenterRatio?: number;
  passbandWidthRatio?: number;
  xLabels?: string[];
}

export function renderBlended3dSpectrum(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  history: SpectrumHistoryRing,
  opts: Render3dOptions
): void {
  const {
    palette,
    camera,
    liveBins,
    startBin,
    endBin,
    dbMin,
    dbSpan,
    liveActive,
    standbyText,
    compact = false,
    accentHex = '#38BDF8',
    passbandCenterRatio,
    passbandWidthRatio,
    xLabels,
  } = opts;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#091122');
  bgGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const cosY = Math.cos(camera.yaw);
  const sinY = Math.sin(camera.yaw);
  const cosP = Math.cos(camera.pitch);
  const sinP = Math.sin(camera.pitch);

  const halfX = 1.15;
  const halfZ = 0.92;
  const floorY = -0.42;
  const heightGain = 0.96;
  const camDist = 4.1;
  const scale = Math.min(w * (compact ? 0.30 : 0.29), h * (compact ? 0.37 : 0.36)) * camera.zoom;
  const originY = h * (compact ? 0.44 : 0.42);

  // Right-handed elevated orbit camera:
  // yaw > 0 places camera toward +X (top-right corner looking down-left across live front into history)
  // pitch > 0 elevates camera above the ground plane looking downward
  const project = (x: number, y: number, z: number): { sx: number; sy: number; depth: number } => {
    const x1 = x * cosY - z * sinY;
    const zAway = -x * sinY - z * cosY;
    const y2 = y * cosP + zAway * sinP;
    const z2 = zAway * cosP - y * sinP;
    const persp = camDist / Math.max(0.7, camDist + z2);
    return {
      sx: w * 0.5 + x1 * scale * persp,
      sy: originY - y2 * scale * persp,
      depth: z2,
    };
  };

  // Base 3D floor grid (Frequency x Time)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  const gridCols = compact ? 4 : 6;
  for (let gx = 0; gx <= gridCols; gx++) {
    const x = -halfX + (gx / gridCols) * (halfX * 2);
    const p0 = project(x, floorY, -halfZ);
    const p1 = project(x, floorY, halfZ);
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.stroke();
  }
  const gridRows = compact ? 4 : 6;
  for (let gz = 0; gz <= gridRows; gz++) {
    const z = -halfZ + (gz / gridRows) * (halfZ * 2);
    const p0 = project(-halfX, floorY, z);
    const p1 = project(halfX, floorY, z);
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.stroke();
  }

  // Passband highlight corridor along 3D floor
  if (
    liveActive &&
    passbandCenterRatio !== undefined &&
    passbandWidthRatio !== undefined &&
    passbandWidthRatio > 0
  ) {
    const x0 = Math.max(-halfX, Math.min(halfX, (passbandCenterRatio - passbandWidthRatio * 0.5 - 0.5) * (halfX * 2)));
    const x1 = Math.max(-halfX, Math.min(halfX, (passbandCenterRatio + passbandWidthRatio * 0.5 - 0.5) * (halfX * 2)));
    if (x1 > x0) {
      const a = project(x0, floorY, -halfZ);
      const b = project(x1, floorY, -halfZ);
      const c = project(x1, floorY, halfZ);
      const d = project(x0, floorY, halfZ);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.lineTo(c.sx, c.sy);
      ctx.lineTo(d.sx, d.sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Vertical dB reference posts at left back/front corners
  if (!compact) {
    const postLeftBack0 = project(-halfX, floorY, -halfZ);
    const postLeftBack1 = project(-halfX, floorY + heightGain, -halfZ);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(postLeftBack0.sx, postLeftBack0.sy);
    ctx.lineTo(postLeftBack1.sx, postLeftBack1.sy);
    ctx.stroke();

    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(dbMin + dbSpan)} dB`, postLeftBack1.sx - 4, postLeftBack1.sy + 3);
    ctx.fillText(`${Math.round(dbMin)} dB`, postLeftBack0.sx - 4, postLeftBack0.sy + 3);
  }

  if (!liveActive && history.getLength() === 0) {
    if (standbyText) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
      ctx.font = compact ? '500 9px "JetBrains Mono", monospace' : '500 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(standbyText, w * 0.5, h * 0.5 + 3);
    }
    return;
  }

  const cols = history.cols;
  const spanBins = Math.max(1, endBin - startBin);
  const liveNorm = new Float32Array(cols);
  for (let c = 0; c < cols; c++) {
    const b0 = startBin + Math.floor((c / cols) * spanBins);
    const b1 = Math.min(
      endBin - 1,
      Math.max(b0, startBin + Math.floor(((c + 1) / cols) * spanBins) - 1)
    );
    let maxDb = liveBins[b0] ?? dbMin;
    for (let b = b0 + 1; b <= b1; b++) {
      const v = liveBins[b];
      if (v > maxDb) maxDb = v;
    }
    liveNorm[c] = Math.max(0, Math.min(1, (maxDb - dbMin) / dbSpan));
  }

  const histLen = history.getLength();
  const totalSlices = histLen + 1;

  // Painter's depth sorting along Z so rotating 360 deg never breaks occlusion
  const backDepth = project(0, floorY, -halfZ).depth;
  const frontDepth = project(0, floorY, halfZ).depth;
  const drawFrontFirst = frontDepth > backDepth;

  const xsTop = new Float32Array(cols);
  const ysTop = new Float32Array(cols);

  const sliceStride = compact && totalSlices > 22 ? 2 : 1;
  const indices: number[] = [];
  if (drawFrontFirst) {
    for (let s = totalSlices - 1; s >= 0; s -= sliceStride) indices.push(s);
    if (indices[indices.length - 1] !== 0) indices.push(0);
  } else {
    for (let s = 0; s < totalSlices; s += sliceStride) {
      if (s !== totalSlices - 1) indices.push(s);
    }
    indices.push(totalSlices - 1);
  }

  for (const sIdx of indices) {
    const isLiveFront = sIdx === totalSlices - 1;
    const slice = isLiveFront ? liveNorm : history.getOrderedSlice(sIdx);
    const tRecency = totalSlices <= 1 ? 1 : sIdx / (totalSlices - 1);
    const zPos = -halfZ + tRecency * (halfZ * 2);

    let peakVal = 0;
    for (let c = 0; c < cols; c++) {
      const val = slice[c];
      if (val > peakVal) peakVal = val;
      const xWorld = -halfX + (c / (cols - 1)) * (halfX * 2);
      const yWorld = floorY + val * heightGain;
      const pt = project(xWorld, yWorld, zPos);
      xsTop[c] = pt.sx;
      ysTop[c] = pt.sy;
    }

    const baseL = project(-halfX, floorY, zPos);
    const baseR = project(halfX, floorY, zPos);

    // Occluding dark skirt fill blended with subtle peak heat
    ctx.beginPath();
    ctx.moveTo(baseL.sx, baseL.sy);
    for (let c = 0; c < cols; c++) {
      ctx.lineTo(xsTop[c], ysTop[c]);
    }
    ctx.lineTo(baseR.sx, baseR.sy);
    ctx.closePath();

    if (isLiveFront) {
      let minTopY = baseL.sy;
      for (let c = 0; c < cols; c++) {
        if (ysTop[c] < minTopY) minTopY = ysTop[c];
      }
      const gradTop = Math.min(minTopY, baseL.sy - scale * 0.45);
      const fillGrad = ctx.createLinearGradient(0, gradTop, 0, Math.max(baseL.sy, baseR.sy));
      fillGrad.addColorStop(0, palette === 'plasma' ? 'rgba(244, 114, 182, 0.44)' : 'rgba(56, 189, 248, 0.44)');
      fillGrad.addColorStop(1, 'rgba(11, 18, 34, 0.88)');
      ctx.fillStyle = fillGrad;
    } else {
      const [pr, pg, pb] = mapSpectrumColor(peakVal * 0.85, palette);
      const tintAlpha = 0.08 + tRecency * 0.12;
      ctx.fillStyle = `rgba(${Math.round(11 + pr * tintAlpha)}, ${Math.round(
        18 + pg * tintAlpha
      )}, ${Math.round(34 + pb * tintAlpha)}, ${0.84})`;
    }
    ctx.fill();

    // Multi-stop horizontal colormap gradient along the 3D ridge line
    const gStartX = xsTop[0];
    const gEndX = xsTop[cols - 1];
    ctx.beginPath();
    for (let c = 0; c < cols; c++) {
      if (c === 0) ctx.moveTo(xsTop[c], ysTop[c]);
      else ctx.lineTo(xsTop[c], ysTop[c]);
    }

    if (Math.abs(gEndX - gStartX) > 4) {
      const lineGrad = ctx.createLinearGradient(gStartX, 0, gEndX, 0);
      const stops = 16;
      const dim = isLiveFront ? 1.0 : 0.42 + 0.54 * tRecency;
      for (let st = 0; st <= stops; st++) {
        const ratio = st / stops;
        const binCenter = Math.min(cols - 1, Math.round(ratio * (cols - 1)));
        const winStart = Math.max(0, binCenter - 2);
        const winEnd = Math.min(cols - 1, binCenter + 2);
        let localPeak = slice[binCenter];
        for (let b = winStart; b <= winEnd; b++) {
          if (slice[b] > localPeak) localPeak = slice[b];
        }
        const [r, g, b] = mapSpectrumColor(localPeak, palette);
        lineGrad.addColorStop(
          ratio,
          `rgba(${Math.round(r * dim)}, ${Math.round(g * dim)}, ${Math.round(b * dim)}, ${
            isLiveFront ? 1 : 0.65 + tRecency * 0.35
          })`
        );
      }
      ctx.strokeStyle = isLiveFront && palette === 'viridis' ? lineGrad : lineGrad;
    } else {
      ctx.strokeStyle = accentHex;
    }

    ctx.lineWidth = isLiveFront ? (compact ? 1.45 : 2.1) : compact ? 0.85 : 1.1;
    ctx.stroke();

    // Subtle crisp accent crest glow on the live front spectrum
    if (isLiveFront && !compact) {
      ctx.strokeStyle = accentHex;
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // Projected frequency labels along front edge
  if (!compact && xLabels && xLabels.length >= 3) {
    ctx.fillStyle = 'rgba(203, 213, 225, 0.82)';
    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const labelCount = xLabels.length;
    for (let i = 0; i < labelCount; i++) {
      const frac = labelCount === 1 ? 0.5 : i / (labelCount - 1);
      const xWorld = -halfX + frac * (halfX * 2);
      const pt = project(xWorld, floorY - 0.04, halfZ + 0.14);
      if (pt.sx > 18 && pt.sx < w - 18 && pt.sy > 10 && pt.sy < h - 4) {
        ctx.fillText(xLabels[i], pt.sx, pt.sy + 4);
      }
    }
  }
}
