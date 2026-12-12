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

// Precomputed zero-allocation color LUTs for high-FPS 3D rendering
const SKIRT_LUTS: Record<'viridis' | 'plasma', string[]> = {
  viridis: [],
  plasma: [],
};

const BAND_COLORS: Record<'viridis' | 'plasma', string[][]> = {
  viridis: [],
  plasma: [],
};

const BASE_RIDGE_COLORS: Record<'viridis' | 'plasma', string[]> = {
  viridis: [],
  plasma: [],
};

function initColorLuts() {
  for (const pal of ['viridis', 'plasma'] as const) {
    for (let i = 0; i < 32; i++) {
      const [r, g, b] = mapSpectrumColor((i / 31) * 0.85, pal);
      const tint = 0.16;
      SKIRT_LUTS[pal].push(
        `rgb(${Math.round(11 + r * tint)},${Math.round(18 + g * tint)},${Math.round(34 + b * tint)})`
      );
    }

    // 4 recency tiers (0 = oldest back, 3 = newest historical)
    for (let tier = 0; tier < 4; tier++) {
      const recency = tier / 3;
      const dim = 0.45 + 0.52 * recency;
      const [br, bg, bb] = mapSpectrumColor(0.14, pal);
      BASE_RIDGE_COLORS[pal].push(
        `rgb(${Math.round(br * dim)},${Math.round(bg * dim)},${Math.round(bb * dim)})`
      );
      // 3 hot energy threshold bands: mid (0.42), high (0.68), peak (0.92)
      BAND_COLORS[pal].push(
        [0.42, 0.68, 0.92].map((lvl) => {
          const [r, g, b] = mapSpectrumColor(lvl, pal);
          return `rgb(${Math.round(r * dim)},${Math.round(g * dim)},${Math.round(b * dim)})`;
        })
      );
    }
  }
}

initColorLuts();

// Reusable module-level scratch arrays (avoid GC pressure during 3D drag/streaming)
let scratchLiveNorm = new Float32Array(128);
let scratchXs = new Float32Array(128);
let scratchYs = new Float32Array(128);

function ensureScratchCapacity(cols: number) {
  if (scratchLiveNorm.length < cols) {
    scratchLiveNorm = new Float32Array(cols);
    scratchXs = new Float32Array(cols);
    scratchYs = new Float32Array(cols);
  }
}

export class SpectrumHistoryRing {
  readonly maxSlices: number;
  readonly cols: number;
  private readonly slices: Float32Array[];
  private count = 0;
  private head = 0;

  constructor(maxSlices = 28, cols = 72) {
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
    const invSpan = 1 / dbSpan;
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
      const norm = (maxDb - dbMin) * invSpan;
      target[c] = norm < 0 ? 0 : norm > 1 ? 1 : norm;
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

  ctx.fillStyle = '#0B1222';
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
  const halfW = w * 0.5;

  const projectX = (x: number, y: number, z: number): number => {
    const x1 = x * cosY - z * sinY;
    const zAway = -x * sinY - z * cosY;
    const z2 = zAway * cosP - y * sinP;
    const persp = camDist / Math.max(0.7, camDist + z2);
    return halfW + x1 * scale * persp;
  };

  const projectY = (x: number, y: number, z: number): number => {
    const zAway = -x * sinY - z * cosY;
    const y2 = y * cosP + zAway * sinP;
    const z2 = zAway * cosP - y * sinP;
    const persp = camDist / Math.max(0.7, camDist + z2);
    return originY - y2 * scale * persp;
  };

  const projectDepth = (x: number, y: number, z: number): number => {
    const zAway = -x * sinY - z * cosY;
    return zAway * cosP - y * sinP;
  };

  // Batched 3D floor grid (1 beginPath + 1 stroke)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const gridCols = compact ? 4 : 6;
  for (let gx = 0; gx <= gridCols; gx++) {
    const x = -halfX + (gx / gridCols) * (halfX * 2);
    ctx.moveTo(projectX(x, floorY, -halfZ), projectY(x, floorY, -halfZ));
    ctx.lineTo(projectX(x, floorY, halfZ), projectY(x, floorY, halfZ));
  }
  const gridRows = compact ? 4 : 6;
  for (let gz = 0; gz <= gridRows; gz++) {
    const z = -halfZ + (gz / gridRows) * (halfZ * 2);
    ctx.moveTo(projectX(-halfX, floorY, z), projectY(-halfX, floorY, z));
    ctx.lineTo(projectX(halfX, floorY, z), projectY(halfX, floorY, z));
  }
  ctx.stroke();

  // Passband highlight corridor along 3D floor
  if (
    liveActive &&
    passbandCenterRatio !== undefined &&
    passbandWidthRatio !== undefined &&
    passbandWidthRatio > 0
  ) {
    const x0 = Math.max(
      -halfX,
      Math.min(halfX, (passbandCenterRatio - passbandWidthRatio * 0.5 - 0.5) * (halfX * 2))
    );
    const x1 = Math.max(
      -halfX,
      Math.min(halfX, (passbandCenterRatio + passbandWidthRatio * 0.5 - 0.5) * (halfX * 2))
    );
    if (x1 > x0) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.moveTo(projectX(x0, floorY, -halfZ), projectY(x0, floorY, -halfZ));
      ctx.lineTo(projectX(x1, floorY, -halfZ), projectY(x1, floorY, -halfZ));
      ctx.lineTo(projectX(x1, floorY, halfZ), projectY(x1, floorY, halfZ));
      ctx.lineTo(projectX(x0, floorY, halfZ), projectY(x0, floorY, halfZ));
      ctx.closePath();
      ctx.fill();
    }
  }

  if (!compact) {
    const p0x = projectX(-halfX, floorY, -halfZ);
    const p0y = projectY(-halfX, floorY, -halfZ);
    const p1x = projectX(-halfX, floorY + heightGain, -halfZ);
    const p1y = projectY(-halfX, floorY + heightGain, -halfZ);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.lineTo(p1x, p1y);
    ctx.stroke();

    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(dbMin + dbSpan)} dB`, p1x - 4, p1y + 3);
    ctx.fillText(`${Math.round(dbMin)} dB`, p0x - 4, p0y + 3);
  }

  if (!liveActive && history.getLength() === 0) {
    if (standbyText) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
      ctx.font = compact
        ? '500 9px "JetBrains Mono", monospace'
        : '500 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(standbyText, w * 0.5, h * 0.5 + 3);
    }
    return;
  }

  const cols = history.cols;
  ensureScratchCapacity(cols);
  const liveNorm = scratchLiveNorm;
  const xsTop = scratchXs;
  const ysTop = scratchYs;

  const spanBins = Math.max(1, endBin - startBin);
  const invDbSpan = 1 / dbSpan;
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
    const norm = (maxDb - dbMin) * invDbSpan;
    liveNorm[c] = norm < 0 ? 0 : norm > 1 ? 1 : norm;
  }

  const histLen = history.getLength();
  const totalSlices = histLen + 1;

  // Painter's depth sorting along Z so rotating 360 deg never breaks occlusion
  const backDepth = projectDepth(0, floorY, -halfZ);
  const frontDepth = projectDepth(0, floorY, halfZ);
  const drawFrontFirst = frontDepth > backDepth;

  const skirtPalette = SKIRT_LUTS[palette];
  const baseRidgePalette = BASE_RIDGE_COLORS[palette];
  const hotBands = BAND_COLORS[palette];
  const invColsMinus1 = 1 / Math.max(1, cols - 1);
  const spanX = halfX * 2;
  const spanZ = halfZ * 2;

  const drawSlice = (sIdx: number) => {
    const isLiveFront = sIdx === totalSlices - 1;
    const slice = isLiveFront ? liveNorm : history.getOrderedSlice(sIdx);
    const tRecency = totalSlices <= 1 ? 1 : sIdx / (totalSlices - 1);
    const zPos = -halfZ + tRecency * spanZ;

    let peakVal = 0;
    for (let c = 0; c < cols; c++) {
      const val = slice[c];
      if (val > peakVal) peakVal = val;
      const xWorld = -halfX + c * invColsMinus1 * spanX;
      const yWorld = floorY + val * heightGain;
      const x1 = xWorld * cosY - zPos * sinY;
      const zAway = -xWorld * sinY - zPos * cosY;
      const y2 = yWorld * cosP + zAway * sinP;
      const z2 = zAway * cosP - yWorld * sinP;
      const persp = camDist / Math.max(0.7, camDist + z2);
      xsTop[c] = halfW + x1 * scale * persp;
      ysTop[c] = originY - y2 * scale * persp;
    }

    const baseLx = projectX(-halfX, floorY, zPos);
    const baseLy = projectY(-halfX, floorY, zPos);
    const baseRx = projectX(halfX, floorY, zPos);
    const baseRy = projectY(halfX, floorY, zPos);

    // 1. Opaque occluding skirt polygon (zero alpha overdraw, instant fill)
    ctx.beginPath();
    ctx.moveTo(baseLx, baseLy);
    for (let c = 0; c < cols; c++) {
      ctx.lineTo(xsTop[c], ysTop[c]);
    }
    ctx.lineTo(baseRx, baseRy);
    ctx.closePath();

    if (isLiveFront) {
      ctx.fillStyle = palette === 'plasma' ? '#261438' : '#10243E';
    } else {
      ctx.fillStyle = skirtPalette[Math.min(31, Math.floor(peakVal * 31))];
    }
    ctx.fill();

    // 2. Ridge line
    if (isLiveFront) {
      const gStartX = xsTop[0];
      const gEndX = xsTop[cols - 1];
      ctx.beginPath();
      ctx.moveTo(xsTop[0], ysTop[0]);
      for (let c = 1; c < cols; c++) {
        ctx.lineTo(xsTop[c], ysTop[c]);
      }
      if (!compact && Math.abs(gEndX - gStartX) > 6) {
        const lineGrad = ctx.createLinearGradient(gStartX, 0, gEndX, 0);
        const stops = 6;
        for (let st = 0; st <= stops; st++) {
          const ratio = st / stops;
          const idx = Math.min(cols - 1, Math.round(ratio * (cols - 1)));
          const [r, g, b] = mapSpectrumColor(slice[idx], palette);
          lineGrad.addColorStop(ratio, `rgb(${r},${g},${b})`);
        }
        ctx.strokeStyle = lineGrad;
      } else {
        ctx.strokeStyle = accentHex;
      }
      ctx.lineWidth = compact ? 1.5 : 2.2;
      ctx.stroke();
      return;
    }

    // Historical slice: single base ridge stroke + up to 3 thresholded peak band overlays (zero gradient cost)
    const tier = Math.min(3, Math.floor(tRecency * 3.99));
    ctx.beginPath();
    ctx.moveTo(xsTop[0], ysTop[0]);
    for (let c = 1; c < cols; c++) {
      ctx.lineTo(xsTop[c], ysTop[c]);
    }
    ctx.strokeStyle = baseRidgePalette[tier];
    ctx.lineWidth = compact ? 0.85 : 1.05;
    ctx.stroke();

    if (peakVal > 0.28) {
      const bandSet = hotBands[tier];
      const thresholds = [0.28, 0.52, 0.76];
      ctx.lineWidth = compact ? 0.95 : 1.25;
      for (let bIdx = 0; bIdx < 3; bIdx++) {
        const th = thresholds[bIdx];
        if (peakVal <= th) break;
        ctx.beginPath();
        let activeSeg = false;
        for (let c = 1; c < cols; c++) {
          const v = slice[c] > slice[c - 1] ? slice[c] : slice[c - 1];
          if (v > th) {
            if (!activeSeg) {
              ctx.moveTo(xsTop[c - 1], ysTop[c - 1]);
              activeSeg = true;
            }
            ctx.lineTo(xsTop[c], ysTop[c]);
          } else {
            activeSeg = false;
          }
        }
        ctx.strokeStyle = bandSet[bIdx];
        ctx.stroke();
      }
    }
  };

  if (drawFrontFirst) {
    for (let s = totalSlices - 1; s >= 0; s--) {
      drawSlice(s);
    }
  } else {
    for (let s = 0; s < totalSlices; s++) {
      drawSlice(s);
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
      const xWorld = -halfX + frac * spanX;
      const sx = projectX(xWorld, floorY - 0.04, halfZ + 0.14);
      const sy = projectY(xWorld, floorY - 0.04, halfZ + 0.14);
      if (sx > 18 && sx < w - 18 && sy > 10 && sy < h - 4) {
        ctx.fillText(xLabels[i], sx, sy + 4);
      }
    }
  }
}
