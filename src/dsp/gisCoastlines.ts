import type { GeoTrackerSnapshot } from '../types/dsp';

export const STATION_CITY_PRESETS = [
  { label: 'Jakarta', lat: -6.2088, lon: 106.8456 },
  { label: 'Singapore', lat: 1.3521, lon: 103.8198 },
  { label: 'Tokyo', lat: 35.6762, lon: 139.6503 },
  { label: 'London', lat: 51.5074, lon: -0.1278 },
  { label: 'New York', lat: 40.7128, lon: -74.006 },
] as const;

export const GIS_COASTLINE_POLYGONS: Array<Array<[number, number]>> = [
  // Sumatra (separate from Java across Sunda Strait)
  [
    [5.55, 95.32], [4.2, 98.2], [2.9, 99.9], [1.67, 101.45], [-0.4, 103.6],
    [-2.2, 104.9], [-4.3, 105.85], [-5.88, 105.76], [-5.5, 104.5],
    [-3.79, 102.26], [-0.95, 100.35], [1.74, 98.78], [4.1, 96.1], [5.55, 95.32],
  ],
  // Java & Madura (accurate Jakarta Bay & Sunda Strait separation)
  [
    [-5.93, 106.0], [-6.02, 106.55], [-6.11, 106.86], [-6.25, 107.8],
    [-6.71, 108.56], [-6.94, 110.42], [-6.7, 111.5], [-7.2, 112.74],
    [-7.75, 114.0], [-8.22, 114.38], [-8.72, 114.58], [-8.42, 112.6],
    [-8.1, 110.6], [-7.73, 109.01], [-7.42, 107.1], [-7.0, 106.54],
    [-6.76, 105.22], [-6.08, 105.88], [-5.93, 106.0],
  ],
  // Bali & Lombok
  [
    [-8.12, 114.45], [-8.28, 115.45], [-8.48, 115.65], [-8.84, 115.16], [-8.38, 114.48], [-8.12, 114.45],
  ],
  [
    [-8.34, 116.05], [-8.47, 116.69], [-8.91, 116.36], [-8.72, 115.92], [-8.34, 116.05],
  ],
  // Borneo / Kalimantan
  [
    [1.85, 109.25], [2.95, 112.3], [5.2, 115.2], [6.95, 116.82],
    [5.35, 119.22], [2.1, 117.9], [1.0, 118.95], [-1.2, 116.85],
    [-3.7, 115.95], [-3.4, 112.9], [-3.2, 111.75], [-1.3, 109.45], [1.85, 109.25],
  ],
  // Sulawesi
  [
    [1.62, 125.12], [0.55, 123.1], [-1.4, 122.8], [-3.98, 122.65],
    [-5.58, 120.4], [-5.14, 119.38], [-2.65, 118.82], [0.75, 120.25],
    [1.35, 122.4], [1.62, 125.12],
  ],
  // Malay Peninsula & Singapore + Indochina coast
  [
    [1.29, 103.85], [1.45, 104.26], [3.81, 103.33], [6.13, 102.24],
    [10.2, 99.2], [13.7, 100.55], [10.6, 103.5], [8.7, 105.0],
    [10.8, 106.7], [16.0, 108.2], [21.0, 107.4], [14.0, 109.2],
    [12.4, 98.6], [7.89, 98.39], [5.41, 100.33], [3.0, 101.39],
    [2.19, 102.25], [1.29, 103.85],
  ],
  // Philippines (Luzon + Mindanao)
  [
    [18.5, 120.8], [18.3, 122.3], [14.6, 121.0], [13.1, 123.8], [13.7, 120.6], [16.5, 120.3], [18.5, 120.8],
  ],
  [
    [9.8, 125.5], [7.1, 125.6], [5.6, 125.4], [6.9, 122.1], [8.6, 123.4], [9.8, 125.5],
  ],
  // Japan (Honshu / Kyushu / Hokkaido outline)
  [
    [31.5, 130.6], [33.9, 130.9], [35.4, 136.9], [35.68, 139.75],
    [38.3, 141.0], [41.5, 141.3], [43.2, 145.5], [45.4, 141.9],
    [41.4, 140.1], [37.9, 139.0], [34.4, 133.2], [31.5, 130.6],
  ],
  // Australia
  [
    [-12.46, 130.84], [-11.0, 142.5], [-16.9, 145.8], [-27.47, 153.03],
    [-33.87, 151.21], [-37.81, 144.96], [-34.93, 138.6], [-33.8, 121.9],
    [-31.95, 115.86], [-21.9, 114.1], [-17.96, 122.23], [-12.46, 130.84],
  ],
  // Great Britain & Ireland
  [
    [50.1, -5.5], [51.5, -0.1], [52.9, 1.7], [55.9, -3.2], [58.6, -3.1], [57.2, -5.9], [53.4, -3.0], [51.4, -3.2], [50.1, -5.5],
  ],
  // Continental Europe
  [
    [36.1, -5.4], [43.5, -8.3], [48.4, -4.5], [51.9, 4.4], [54.3, 10.1],
    [57.7, 11.9], [60.0, 19.0], [54.5, 18.6], [45.4, 12.3], [40.8, 14.2],
    [43.3, 5.4], [38.9, -0.1], [36.1, -5.4],
  ],
  // North America
  [
    [25.8, -80.2], [32.1, -81.1], [35.2, -75.5], [40.71, -74.01], [44.6, -63.6],
    [49.0, -61.0], [58.0, -78.0], [64.0, -94.0], [70.2, -148.0], [61.2, -149.9],
    [55.3, -131.6], [47.6, -122.3], [37.77, -122.42], [32.72, -117.16],
    [23.0, -109.7], [16.0, -95.0], [21.5, -97.4], [29.7, -95.0], [30.0, -89.0], [25.8, -80.2],
  ],
  // South America
  [
    [10.9, -74.8], [10.5, -66.9], [-1.4, -48.5], [-8.1, -34.9], [-22.9, -43.2],
    [-34.6, -58.4], [-54.8, -68.3], [-41.5, -73.0], [-33.0, -71.6], [-12.0, -77.1], [-2.2, -79.9], [10.9, -74.8],
  ],
  // Africa
  [
    [35.8, -5.8], [36.8, 10.2], [31.2, 29.9], [11.6, 43.1], [11.8, 51.3],
    [-4.0, 39.7], [-25.9, 32.6], [-33.9, 18.4], [-22.9, 14.5], [-8.8, 13.2],
    [6.4, 3.4], [14.7, -17.4], [35.8, -5.8],
  ],
];

export interface GeoRadarRenderOptions {
  stationLat: number;
  stationLon: number;
  mapRangeKm: number;
  trackerMode: 'auto' | 'adsb' | 'ais' | 'noaa';
  trackerState: GeoTrackerSnapshot;
  hardwareConnected: boolean;
  isPlaying: boolean;
  sweepAngle: number;
  detailed?: boolean;
}

export function renderGeoRadarCanvas(
  ctx: CanvasRenderingContext2D,
  lw: number,
  lh: number,
  opts: GeoRadarRenderOptions
): void {
  const {
    stationLat: stLat,
    stationLon: stLon,
    mapRangeKm,
    trackerMode,
    trackerState,
    hardwareConnected,
    isPlaying,
    sweepAngle,
    detailed = false,
  } = opts;

  ctx.fillStyle = '#0B1324';
  ctx.fillRect(0, 0, lw, lh);

  const rangeKm = Math.max(50, mapRangeKm);
  const radiusPx = Math.min(lw, lh) * (detailed ? 0.44 : 0.43);
  const cx = lw * 0.5;
  const cy = lh * 0.5;
  const cosLat = Math.max(0.2, Math.cos((stLat * Math.PI) / 180));

  const project = (lat: number, lon: number): [number, number] => {
    const dKmY = (lat - stLat) * 111.132;
    const dKmX = (lon - stLon) * 111.32 * cosLat;
    return [
      cx + (dKmX / rangeKm) * radiusPx,
      cy - (dKmY / rangeKm) * radiusPx,
    ];
  };

  // True projected lat/lon graticule meridians & parallels
  const stepDeg =
    rangeKm <= 160 ? 0.5 : rangeKm <= 420 ? 1 : rangeKm <= 950 ? 2 : 5;
  const halfLatSpan = (rangeKm / 111.132) * (lh / Math.min(lw, lh)) * 1.45;
  const halfLonSpan = (rangeKm / (111.32 * cosLat)) * (lw / Math.min(lw, lh)) * 1.45;
  const minLatLine = Math.floor((stLat - halfLatSpan) / stepDeg) * stepDeg;
  const maxLatLine = Math.ceil((stLat + halfLatSpan) / stepDeg) * stepDeg;
  const minLonLine = Math.floor((stLon - halfLonSpan) / stepDeg) * stepDeg;
  const maxLonLine = Math.ceil((stLon + halfLonSpan) / stepDeg) * stepDeg;

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
  ctx.lineWidth = 0.75;
  for (let lon = minLonLine; lon <= maxLonLine + 1e-6; lon += stepDeg) {
    const [gx] = project(stLat, lon);
    if (gx < 0 || gx > lw) continue;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, lh);
    ctx.stroke();

    if (detailed && gx > 26 && gx < lw - 28) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.font = '500 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const hemi = lon >= 0 ? 'E' : 'W';
      ctx.fillText(`${Math.abs(lon).toFixed(stepDeg < 1 ? 1 : 0)}°${hemi}`, gx, lh - 4);
    }
  }
  for (let lat = minLatLine; lat <= maxLatLine + 1e-6; lat += stepDeg) {
    const [, gy] = project(lat, stLon);
    if (gy < 0 || gy > lh) continue;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(lw, gy);
    ctx.stroke();

    if (detailed && gy > 18 && gy < lh - 14) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.font = '500 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      const hemi = lat >= 0 ? 'N' : 'S';
      ctx.fillText(`${Math.abs(lat).toFixed(stepDeg < 1 ? 1 : 0)}°${hemi}`, 5, gy - 3);
    }
  }

  if (!detailed) {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.font = '500 6.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    const nearestLat = Math.round(stLat / stepDeg) * stepDeg;
    const [, latLabelY] = project(nearestLat, stLon);
    if (latLabelY > 14 && latLabelY < lh - 10) {
      const hemi = nearestLat >= 0 ? 'N' : 'S';
      ctx.fillText(`${Math.abs(nearestLat).toFixed(stepDeg < 1 ? 1 : 0)}°${hemi}`, 3, latLabelY - 2);
    }
    const nearestLon = Math.round(stLon / stepDeg) * stepDeg;
    const [lonLabelX] = project(stLat, nearestLon);
    if (lonLabelX > 18 && lonLabelX < lw - 24) {
      const hemi = nearestLon >= 0 ? 'E' : 'W';
      ctx.fillText(`${Math.abs(nearestLon).toFixed(stepDeg < 1 ? 1 : 0)}°${hemi}`, lonLabelX + 2, lh - 3);
    }
  }

  // Accurate geographic coastline polygons
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
  ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
  ctx.lineWidth = detailed ? 1.15 : 0.9;
  for (const poly of GIS_COASTLINE_POLYGONS) {
    ctx.beginPath();
    poly.forEach(([lat, lon], idx) => {
      const [px, py] = project(lat, lon);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.fill();
    ctx.stroke();
  }

  // NOAA Polar Acquisition horizon & orbit axis when in NOAA mode
  const isNoaaMode = trackerMode === 'noaa' || trackerState.mode === 'noaa';
  if (isNoaaMode) {
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.38)';
    ctx.lineWidth = detailed ? 1.25 : 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(cx - radiusPx * 0.25, cy + radiusPx);
    ctx.lineTo(cx + radiusPx * 0.25, cy - radiusPx);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.78)';
    ctx.font = detailed ? '600 8.5px "JetBrains Mono", monospace' : '600 6.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('AOS HORIZON', lw - 6, lh - 5);
    ctx.restore();
  }

  // Radar range rings (1/3, 2/3, 3/3) + range labels
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = detailed ? 1 : 0.85;
  for (const frac of [0.33, 0.66, 1.0]) {
    ctx.beginPath();
    ctx.arc(cx, cy, radiusPx * frac, 0, Math.PI * 2);
    ctx.stroke();
    if (detailed) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.font = '500 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      const ringR = radiusPx * frac;
      ctx.fillText(`${Math.round(rangeKm * frac)} km`, cx + ringR * 0.707 + 3, cy - ringR * 0.707);
    }
  }
  ctx.setLineDash([]);

  if (!detailed) {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.font = '500 6.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      `${Math.round(rangeKm * 0.66)}km`,
      cx + radiusPx * 0.46 + 2,
      cy - radiusPx * 0.46
    );
  }

  // Compass ticks
  ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
  ctx.font = detailed ? '600 9px "JetBrains Mono", monospace' : '600 7.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - radiusPx - 4);
  ctx.fillText('S', cx, cy + radiusPx + (detailed ? 10 : 8));
  ctx.fillText('E', cx + radiusPx + (detailed ? 9 : 7), cy + 3);
  ctx.fillText('W', cx - radiusPx - (detailed ? 9 : 7), cy + 3);

  // Live radar sweep beam
  if (hardwareConnected && isPlaying) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(
      cx + Math.cos(sweepAngle) * radiusPx,
      cy + Math.sin(sweepAngle) * radiusPx
    );
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.58)';
    ctx.lineWidth = detailed ? 1.5 : 1.2;
    ctx.stroke();
  }

  // Station RX center beacon
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.arc(cx, cy, detailed ? 3.5 : 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, detailed ? 7.5 : 6.2, 0, Math.PI * 2);
  ctx.stroke();

  // Plot real decoded targets with directional heading icons
  for (const tgt of trackerState.targets) {
    const [tx, ty] = project(tgt.lat, tgt.lon);
    const clampedX = Math.max(10, Math.min(lw - 10, tx));
    const clampedY = Math.max(10, Math.min(lh - 10, ty));
    const hdgRad = ((tgt.headingDeg ?? 0) * Math.PI) / 180;
    const color =
      tgt.kind === 'aircraft'
        ? '#FBBF24'
        : tgt.kind === 'vessel'
        ? '#34D399'
        : '#F472B6';
    const scale = detailed ? 1.25 : 1.0;

    ctx.save();
    ctx.translate(clampedX, clampedY);
    ctx.rotate(hdgRad);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    ctx.beginPath();
    if (tgt.kind === 'aircraft') {
      ctx.moveTo(0, -4.5);
      ctx.lineTo(3.2, 3.5);
      ctx.lineTo(0, 1.5);
      ctx.lineTo(-3.2, 3.5);
    } else if (tgt.kind === 'vessel') {
      ctx.moveTo(0, -4.2);
      ctx.lineTo(2.4, 0.5);
      ctx.lineTo(1.8, 3.5);
      ctx.lineTo(-1.8, 3.5);
      ctx.lineTo(-2.4, 0.5);
    } else {
      ctx.moveTo(0, -4);
      ctx.lineTo(3.5, 0);
      ctx.lineTo(0, 4);
      ctx.lineTo(-3.5, 0);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = color;
    ctx.font = detailed ? '600 9px "JetBrains Mono", monospace' : '600 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    const labelX = clampedX > lw - 68 ? clampedX - 52 : clampedX + 7;
    ctx.fillText(tgt.label, labelX, clampedY + 3);
    if (detailed && tgt.altitudeFt !== undefined) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.font = '500 7.5px "JetBrains Mono", monospace';
      ctx.fillText(
        `FL${Math.round(tgt.altitudeFt / 100)} · ${tgt.speedKnots ?? 0}kt`,
        labelX,
        clampedY + 12
      );
    }
  }
}
