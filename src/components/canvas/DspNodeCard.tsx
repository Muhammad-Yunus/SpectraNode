import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Download,
  Trash2,
  Usb,
  Volume2,
  X,
} from 'lucide-react';
import {
  DagIssue,
  DspNode,
  DspNodeParams,
  GeoTrackerSnapshot,
  HardwareDiagnostics,
  RdsDecodedFrame,
  ToneDecoderSnapshot,
} from '../../types/dsp';
import {
  DEFAULT_3D_CAMERA,
  mapSpectrumColor,
  renderBlended3dSpectrum,
  Spectrum3dCamera,
  SpectrumHistoryRing,
} from '../../dsp/spectrum3dRenderer';
import { renderDspNodeIcon } from '../nodeVisuals';

interface DspNodeCardProps {
  node: DspNode;
  selected: boolean;
  highlighted: boolean;
  centerFreqHz: number;
  sampleRateHz?: number;
  bandwidthHz: number;
  centerOffsetHz: number;
  fftSourceMode?: 'audio' | 'channel_iq' | 'rf_iq';
  waterfallPalette?: 'viridis' | 'plasma';
  isPlaying: boolean;
  hardwareConnected: boolean;
  hardwareDiagnostics: HardwareDiagnostics;
  telemetryRef: React.MutableRefObject<{
    iqConstellation: Float32Array;
    rdsConstellation: Float32Array;
    audioWaveform: Float32Array;
    filterResponseDb: Float32Array;
    fftDbm: Float32Array;
    filteredFftDbm: Float32Array;
    audioFftDbm: Float32Array;
    aptScanline: Uint8Array;
    rds: RdsDecodedFrame;
  }>;
  rdsState: RdsDecodedFrame;
  trackerState: GeoTrackerSnapshot;
  toneSnapshot: ToneDecoderSnapshot;
  dagIssues?: DagIssue[];
  inputWireCompatibility?: { active: boolean; valid: boolean; reason?: string };
  recordedBytes?: number;
  wavBytes?: number;
  aptImageLines?: number;
  onDownloadCu8?: () => void;
  onClearCu8?: () => void;
  onDownloadWav?: () => void;
  onClearWav?: () => void;
  onDownloadAptPng?: () => void;
  onSelect: (id: string) => void;
  onDragStart: (e: React.MouseEvent, nodeId: string) => void;
  onUpdateParams: (nodeId: string, patch: Partial<DspNodeParams>) => void;
  onStartWire: (e: React.MouseEvent, nodeId: string, portId: string) => void;
  onCompleteWire: (nodeId: string, portId: string) => void;
  onDeleteNode: (nodeId: string) => void;
}

const CATEGORY_STYLES: Record<
  DspNode['category'],
  { border: string; headerBg: string; iconColor: string; portColor: string }
> = {
  source: {
    border: '#93C5FD',
    headerBg: '#DBEAFE',
    iconColor: '#2563EB',
    portColor: '#60A5FA',
  },
  filter: {
    border: '#6EE7B7',
    headerBg: '#D1FAE5',
    iconColor: '#059669',
    portColor: '#34D399',
  },
  dsp: {
    border: '#C4B5FD',
    headerBg: '#EDE9FE',
    iconColor: '#7C3AED',
    portColor: '#A78BFA',
  },
  decoder: {
    border: '#FBCFE8',
    headerBg: '#FCE7F3',
    iconColor: '#DB2777',
    portColor: '#F472B6',
  },
  sink: {
    border: '#A5B4FC',
    headerBg: '#E0E7FF',
    iconColor: '#4F46E5',
    portColor: '#818CF8',
  },
};

const GIS_COASTLINE_POLYGONS: Array<Array<[number, number]>> = [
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

export const DspNodeCard: React.FC<DspNodeCardProps> = ({
  node,
  selected,
  highlighted,
  centerFreqHz,
  sampleRateHz = 2400000,
  bandwidthHz,
  centerOffsetHz,
  fftSourceMode = 'rf_iq',
  waterfallPalette = 'viridis',
  isPlaying,
  hardwareConnected,
  hardwareDiagnostics,
  telemetryRef,
  rdsState,
  trackerState,
  toneSnapshot,
  dagIssues = [],
  inputWireCompatibility,
  recordedBytes = 0,
  wavBytes = 0,
  aptImageLines = 0,
  onDownloadCu8,
  onClearCu8,
  onDownloadWav,
  onClearWav,
  onDownloadAptPng,
  onSelect,
  onDragStart,
  onUpdateParams,
  onStartWire,
  onCompleteWire,
  onDeleteNode,
}) => {
  const theme = CATEGORY_STYLES[node.category];
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scope3dCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waterfallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const aptCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackerStateRef = useRef<GeoTrackerSnapshot>(trackerState);
  const nodeParamsRef = useRef<DspNodeParams>(node.params);
  const sweepAngleRef = useRef(0);
  const history3dRef = useRef<SpectrumHistoryRing>(new SpectrumHistoryRing(18, 48));
  const lastHistoryPushRef = useRef<number>(0);
  const last3dDrawTimeRef = useRef<number>(0);
  const needs3dRedrawRef = useRef<boolean>(true);
  const [camera3d, setCamera3d] = useState<Spectrum3dCamera>(DEFAULT_3D_CAMERA);
  const camera3dRef = useRef<Spectrum3dCamera>(DEFAULT_3D_CAMERA);
  const orbitDragRef = useRef<{
    startX: number;
    startY: number;
    startYaw: number;
    startPitch: number;
  } | null>(null);
  const rfVisualRef = useRef({
    centerFreqHz,
    sampleRateHz,
    bandwidthHz,
    centerOffsetHz,
    waterfallPalette,
  });

  useEffect(() => {
    camera3dRef.current = camera3d;
    needs3dRedrawRef.current = true;
  }, [camera3d]);

  useEffect(() => {
    rfVisualRef.current = {
      centerFreqHz,
      sampleRateHz,
      bandwidthHz,
      centerOffsetHz,
      waterfallPalette,
    };
    needs3dRedrawRef.current = true;
  }, [centerFreqHz, sampleRateHz, bandwidthHz, centerOffsetHz, waterfallPalette]);

  useEffect(() => {
    trackerStateRef.current = trackerState;
  }, [trackerState]);

  useEffect(() => {
    nodeParamsRef.current = node.params;
    needs3dRedrawRef.current = true;
  }, [node.params]);

  useEffect(() => {
    if (node.kind !== 'fft_waterfall') return;
    const handleWindowMove = (e: MouseEvent) => {
      const drag = orbitDragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      camera3dRef.current = {
        ...camera3dRef.current,
        yaw: drag.startYaw + dx * 0.011,
        pitch: Math.max(0.14, Math.min(1.22, drag.startPitch + dy * 0.009)),
      };
      needs3dRedrawRef.current = true;
    };
    const handleWindowUp = () => {
      if (orbitDragRef.current) {
        orbitDragRef.current = null;
        setCamera3d({ ...camera3dRef.current });
      }
    };
    window.addEventListener('mousemove', handleWindowMove);
    window.addEventListener('mouseup', handleWindowUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMove);
      window.removeEventListener('mouseup', handleWindowUp);
    };
  }, [node.kind]);

  useEffect(() => {
    if (node.kind === 'fft_waterfall' && waterfallCanvasRef.current) {
      const wctx = waterfallCanvasRef.current.getContext('2d');
      if (wctx) {
        wctx.fillStyle = '#0F172A';
        wctx.fillRect(0, 0, waterfallCanvasRef.current.width, waterfallCanvasRef.current.height);
      }
    }
    if (node.kind === 'fft_waterfall') {
      history3dRef.current.clear();
    }
    if (node.kind === 'noaa_apt_decoder' && aptCanvasRef.current) {
      const actx = aptCanvasRef.current.getContext('2d');
      if (actx) {
        actx.fillStyle = '#0F172A';
        actx.fillRect(0, 0, aptCanvasRef.current.width, aptCanvasRef.current.height);
      }
    }
  }, [node.kind, fftSourceMode]);

  useEffect(() => {
    if (
      node.kind !== 'noaa_apt_decoder' ||
      !aptCanvasRef.current ||
      !hardwareConnected ||
      !isPlaying
    ) {
      return;
    }
    const canvas = aptCanvasRef.current;
    const actx = canvas.getContext('2d');
    if (!actx) return;
    const w = canvas.width;
    const h = canvas.height;
    actx.drawImage(canvas, 0, 0, w, h - 2, 0, 2, w, h - 2);
    const line = telemetryRef.current.aptScanline;
    const rowImg = actx.createImageData(w, 2);
    for (let x = 0; x < w; x++) {
      const srcIdx = Math.min(line.length - 1, Math.floor((x / w) * line.length));
      const v = line[srcIdx];
      for (let row = 0; row < 2; row++) {
        const idx = (row * w + x) * 4;
        rowImg.data[idx] = v;
        rowImg.data[idx + 1] = v;
        rowImg.data[idx + 2] = Math.min(255, Math.round(v * 1.04));
        rowImg.data[idx + 3] = 255;
      }
    }
    actx.putImageData(rowImg, 0, 0);
  }, [node.kind, trackerState.aptLineCount, hardwareConnected, isPlaying, telemetryRef]);

  useEffect(() => {
    let rafId = 0;

    const renderScope = () => {
      const canvas = scopeCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, 0, w, h);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(w / 2, 0);
          ctx.lineTo(w / 2, h);
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          if (node.kind === 'geo_map_tracker') {
            ctx.save();
            ctx.scale(2, 2);
            const lw = w * 0.5;
            const lh = h * 0.5;

            ctx.fillStyle = '#0B1324';
            ctx.fillRect(0, 0, lw, lh);

            const p = nodeParamsRef.current;
            const stLat = p.stationLat ?? -6.2088;
            const stLon = p.stationLon ?? 106.8456;
            const rangeKm = Math.max(50, p.mapRangeKm ?? 250);
            const radiusPx = Math.min(lw, lh) * 0.43;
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
            const halfLatSpan = (rangeKm / 111.132) * 1.45;
            const halfLonSpan = (rangeKm / (111.32 * cosLat)) * 1.65;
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
            }
            for (let lat = minLatLine; lat <= maxLatLine + 1e-6; lat += stepDeg) {
              const [, gy] = project(lat, stLon);
              if (gy < 0 || gy > lh) continue;
              ctx.beginPath();
              ctx.moveTo(0, gy);
              ctx.lineTo(lw, gy);
              ctx.stroke();
            }

            // Degree labels along left/bottom edge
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

            // Accurate geographic coastline polygons
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.42)';
            ctx.fillStyle = 'rgba(16, 185, 129, 0.11)';
            ctx.lineWidth = 0.9;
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
            const snap = trackerStateRef.current;
            const isNoaaMode = p.trackerMode === 'noaa' || snap.mode === 'noaa';
            if (isNoaaMode) {
              ctx.save();
              ctx.strokeStyle = 'rgba(244, 114, 182, 0.35)';
              ctx.lineWidth = 1;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(cx - radiusPx * 0.25, cy + radiusPx);
              ctx.lineTo(cx + radiusPx * 0.25, cy - radiusPx);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.fillStyle = 'rgba(244, 114, 182, 0.72)';
              ctx.font = '600 6.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'right';
              ctx.fillText('AOS HORIZON', lw - 4, lh - 4);
              ctx.restore();
            }

            // Radar range rings (1/3, 2/3, 3/3) + range labels
            ctx.setLineDash([2, 3]);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
            ctx.lineWidth = 0.85;
            for (const frac of [0.33, 0.66, 1.0]) {
              ctx.beginPath();
              ctx.arc(cx, cy, radiusPx * frac, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.setLineDash([]);

            // Mid-ring distance marker
            ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
            ctx.font = '500 6.5px "JetBrains Mono", monospace';
            ctx.textAlign = 'left';
            ctx.fillText(
              `${Math.round(rangeKm * 0.66)}km`,
              cx + radiusPx * 0.46 + 2,
              cy - radiusPx * 0.46
            );

            // Compass ticks
            ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
            ctx.font = '600 7.5px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText('N', cx, cy - radiusPx - 3);
            ctx.fillText('S', cx, cy + radiusPx + 8);
            ctx.fillText('E', cx + radiusPx + 7, cy + 3);
            ctx.fillText('W', cx - radiusPx - 7, cy + 3);

            // Live radar sweep beam
            if (hardwareConnected && isPlaying) {
              sweepAngleRef.current = (sweepAngleRef.current + 0.035) % (Math.PI * 2);
              const ang = sweepAngleRef.current;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(
                cx + Math.cos(ang) * radiusPx,
                cy + Math.sin(ang) * radiusPx
              );
              ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
              ctx.lineWidth = 1.2;
              ctx.stroke();
            }

            // Station RX center beacon
            ctx.fillStyle = '#38BDF8';
            ctx.beginPath();
            ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
            ctx.stroke();

            // Plot real decoded targets with directional heading icons
            for (const tgt of snap.targets) {
              const [tx, ty] = project(tgt.lat, tgt.lon);
              const clampedX = Math.max(8, Math.min(lw - 8, tx));
              const clampedY = Math.max(8, Math.min(lh - 8, ty));
              const hdgRad = ((tgt.headingDeg ?? 0) * Math.PI) / 180;
              const color =
                tgt.kind === 'aircraft'
                  ? '#FBBF24'
                  : tgt.kind === 'vessel'
                  ? '#34D399'
                  : '#F472B6';

              ctx.save();
              ctx.translate(clampedX, clampedY);
              ctx.rotate(hdgRad);
              ctx.fillStyle = color;
              ctx.beginPath();
              if (tgt.kind === 'aircraft') {
                // Sharp heading chevron pointing North (0 deg)
                ctx.moveTo(0, -4.5);
                ctx.lineTo(3.2, 3.5);
                ctx.lineTo(0, 1.5);
                ctx.lineTo(-3.2, 3.5);
              } else if (tgt.kind === 'vessel') {
                // Vessel hull diamond pointing along COG
                ctx.moveTo(0, -4.2);
                ctx.lineTo(2.4, 0.5);
                ctx.lineTo(1.8, 3.5);
                ctx.lineTo(-1.8, 3.5);
                ctx.lineTo(-2.4, 0.5);
              } else {
                // Satellite diamond
                ctx.moveTo(0, -4);
                ctx.lineTo(3.5, 0);
                ctx.lineTo(0, 4);
                ctx.lineTo(-3.5, 0);
              }
              ctx.closePath();
              ctx.fill();
              ctx.restore();

              ctx.fillStyle = color;
              ctx.font = '600 7.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'left';
              const labelX = clampedX > lw - 54 ? clampedX - 42 : clampedX + 5;
              ctx.fillText(tgt.label, labelX, clampedY + 2.5);
            }
            ctx.restore();
          } else if (node.kind === 'freq_xlating_fir') {
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
            for (let gx = 1; gx < 4; gx++) {
              ctx.beginPath();
              ctx.moveTo((w * gx) / 4, 0);
              ctx.lineTo((w * gx) / 4, h);
              ctx.stroke();
            }
            const resp = telemetryRef.current.filterResponseDb;
            const shiftPx = (centerOffsetHz / 250000) * (w * 0.4);
            ctx.beginPath();
            for (let i = 0; i < resp.length; i++) {
              const x = (i / (resp.length - 1)) * w + shiftPx;
              const normY = Math.max(0, Math.min(1, -resp[i] / 72));
              const y = 8 + normY * (h - 14);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = '#A78BFA';
            ctx.lineWidth = 1.75;
            ctx.stroke();

            ctx.lineTo(w + Math.max(0, shiftPx), h);
            ctx.lineTo(Math.min(0, shiftPx), h);
            ctx.closePath();
            const grad = ctx.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, 'rgba(139, 92, 246, 0.34)');
            grad.addColorStop(1, 'rgba(139, 92, 246, 0.04)');
            ctx.fillStyle = grad;
            ctx.fill();
          } else if (!hardwareConnected || !isPlaying) {
            // Honest standby state when hardware is not streaming
            ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
            ctx.font = '500 9px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText(
              hardwareConnected ? 'PAUSED' : 'NO IQ',
              w / 2,
              h / 2 + 3
            );
          } else if (node.kind === 'rtl_source') {
            const pts = telemetryRef.current.iqConstellation;
            for (let i = 0; i < pts.length; i += 2) {
              const px = w * 0.5 + pts[i] * (w * 0.42);
              const py = h * 0.5 - pts[i + 1] * (h * 0.42);
              ctx.fillStyle =
                i % 4 === 0 ? 'rgba(56, 189, 248, 0.85)' : 'rgba(96, 165, 250, 0.55)';
              ctx.fillRect(px - 1, py - 1, 2.2, 2.2);
            }
          } else if (node.kind === 'rds_decoder') {
            const pts = telemetryRef.current.rdsConstellation;
            for (let i = 0; i < pts.length; i += 2) {
              const px = w * 0.5 + pts[i] * (w * 0.45);
              const py = h * 0.5 - pts[i + 1] * (h * 0.45);
              ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
              ctx.fillRect(px - 1, py - 1, 2, 2);
            }
          } else if (node.kind === 'audio_sink') {
            const wave = telemetryRef.current.audioWaveform;
            ctx.beginPath();
            for (let i = 0; i < wave.length; i++) {
              const x = (i / (wave.length - 1)) * w;
              const y = h * 0.5 - wave[i] * (h * 0.38);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = '#60A5FA';
            ctx.lineWidth = 1.25;
            ctx.stroke();
          } else if (node.kind === 'fft_waterfall') {
            const fft =
              fftSourceMode === 'audio'
                ? telemetryRef.current.audioFftDbm
                : fftSourceMode === 'channel_iq'
                ? telemetryRef.current.filteredFftDbm
                : telemetryRef.current.fftDbm;
            const dbMin = fftSourceMode === 'audio' ? -95 : -100;
            const dbSpan = fftSourceMode === 'audio' ? 85 : 80;
            const strokeColor =
              fftSourceMode === 'audio'
                ? '#34D399'
                : fftSourceMode === 'channel_iq'
                ? '#A78BFA'
                : '#38BDF8';
            const fillColor =
              fftSourceMode === 'audio'
                ? 'rgba(52, 211, 153, 0.18)'
                : fftSourceMode === 'channel_iq'
                ? 'rgba(167, 139, 250, 0.18)'
                : 'rgba(56, 189, 248, 0.16)';

            ctx.beginPath();
            const totalBins = fft.length;
            for (let px = 0; px < w; px++) {
              const b0 = Math.floor((px / w) * totalBins);
              const b1 = Math.min(totalBins - 1, Math.max(b0, Math.floor(((px + 1) / w) * totalBins) - 1));
              let db = fft[b0];
              for (let b = b0 + 1; b <= b1; b++) {
                if (fft[b] > db) db = fft[b];
              }
              const norm = Math.max(0, Math.min(1, (db - dbMin) / dbSpan));
              const y = h - 4 - norm * (h - 10);
              if (px === 0) ctx.moveTo(px, y);
              else ctx.lineTo(px, y);
            }
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 1.15;
            ctx.stroke();
            ctx.lineTo(w, h);
            ctx.lineTo(0, h);
            ctx.closePath();
            ctx.fillStyle = fillColor;
            ctx.fill();
          }
        }
      }

      if (
        node.kind === 'fft_waterfall' &&
        waterfallCanvasRef.current &&
        hardwareConnected &&
        isPlaying
      ) {
            const wf = waterfallCanvasRef.current;
            const wctx = wf.getContext('2d');
            if (wctx) {
              const w = wf.width;
              const h = wf.height;
              wctx.drawImage(wf, 0, 0, w, h - 1, 0, 1, w, h - 1);
              const fft =
                fftSourceMode === 'audio'
                  ? telemetryRef.current.audioFftDbm
                  : fftSourceMode === 'channel_iq'
                  ? telemetryRef.current.filteredFftDbm
                  : telemetryRef.current.fftDbm;
              const wfMin = fftSourceMode === 'audio' ? -88 : -95;
              const wfSpan = fftSourceMode === 'audio' ? 76 : 72;
              const rowImg = wctx.createImageData(w, 1);
              const totalBins = fft.length;
              for (let x = 0; x < w; x++) {
                const b0 = Math.floor((x / w) * totalBins);
                const b1 = Math.min(totalBins - 1, Math.max(b0, Math.floor(((x + 1) / w) * totalBins) - 1));
                let db = fft[b0];
                for (let b = b0 + 1; b <= b1; b++) {
                  if (fft[b] > db) db = fft[b];
                }
                const norm = (db - wfMin) / wfSpan;
                const [r, g, b] = mapSpectrumColor(norm, rfVisualRef.current.waterfallPalette);
                const idx = x * 4;
                rowImg.data[idx] = r;
                rowImg.data[idx + 1] = g;
                rowImg.data[idx + 2] = b;
                rowImg.data[idx + 3] = 255;
              }
              wctx.putImageData(rowImg, 0, 0);
            }
          }

          if (node.kind === 'fft_waterfall') {
            const fft =
              fftSourceMode === 'audio'
                ? telemetryRef.current.audioFftDbm
                : fftSourceMode === 'channel_iq'
                ? telemetryRef.current.filteredFftDbm
                : telemetryRef.current.fftDbm;
            const dbMin = fftSourceMode === 'audio' ? -95 : -100;
            const dbSpan = fftSourceMode === 'audio' ? 85 : 80;
            const viewMode = nodeParamsRef.current.fftViewMode ?? '2d';
            const now = performance.now();
            const pushInterval = viewMode === '3d' ? 52 : 90;
            if (hardwareConnected && isPlaying && now - lastHistoryPushRef.current >= pushInterval) {
              history3dRef.current.pushFromDbm(fft, 0, fft.length, dbMin, dbSpan);
              lastHistoryPushRef.current = now;
              needs3dRedrawRef.current = true;
            }
            const canvas3d = scope3dCanvasRef.current;
            const due3d =
              orbitDragRef.current !== null ||
              needs3dRedrawRef.current ||
              (hardwareConnected && isPlaying && now - last3dDrawTimeRef.current >= 42);
            if (viewMode === '3d' && canvas3d && due3d) {
              const ctx3d = canvas3d.getContext('2d');
              if (ctx3d) {
                const {
                  centerFreqHz: cf,
                  sampleRateHz: sr,
                  bandwidthHz: bw,
                  centerOffsetHz: off,
                  waterfallPalette: pal,
                } = rfVisualRef.current;
                const accentHex =
                  fftSourceMode === 'audio'
                    ? '#34D399'
                    : fftSourceMode === 'channel_iq'
                    ? '#A78BFA'
                    : '#38BDF8';
                const xLabels =
                  fftSourceMode === 'audio'
                    ? ['0', '12k', '24k']
                    : fftSourceMode === 'channel_iq'
                    ? ['-120k', '0', '+120k']
                    : [
                        ((cf - sr / 2) / 1e6).toFixed(1),
                        (cf / 1e6).toFixed(1),
                        ((cf + sr / 2) / 1e6).toFixed(1),
                      ];
                ctx3d.setTransform(1, 0, 0, 1, 0, 0);
                renderBlended3dSpectrum(ctx3d, 220, 110, history3dRef.current, {
                  palette: pal,
                  camera: camera3dRef.current,
                  liveBins: fft,
                  startBin: 0,
                  endBin: fft.length,
                  dbMin,
                  dbSpan,
                  liveActive: hardwareConnected && isPlaying,
                  standbyText: hardwareConnected ? '3D PAUSED' : '3D NO IQ',
                  compact: true,
                  accentHex,
                  passbandCenterRatio:
                    fftSourceMode === 'rf_iq' ? 0.5 + off / Math.max(1, sr) : undefined,
                  passbandWidthRatio:
                    fftSourceMode === 'rf_iq' ? bw / Math.max(1, sr) : undefined,
                  xLabels,
                });
                needs3dRedrawRef.current = false;
                last3dDrawTimeRef.current = now;
              }
            }
          }

          rafId = requestAnimationFrame(renderScope);
        };

        rafId = requestAnimationFrame(renderScope);
        return () => cancelAnimationFrame(rafId);
      }, [node.kind, isPlaying, hardwareConnected, centerOffsetHz, fftSourceMode, telemetryRef]);

  const freqMhzStr = (centerFreqHz / 1e6).toFixed(3);
  const bwHzVal = node.params.bandwidthHz ?? bandwidthHz;
  const bwKhz = Number((bwHzVal / 1000).toFixed(bwHzVal % 1000 === 0 ? 0 : 1));
  const bwPct = Math.max(0, Math.min(100, ((bwHzVal - 12500) / (240000 - 12500)) * 100));
  const offsetHzVal = node.params.centerOffsetHz ?? centerOffsetHz;
  const offsetKhz = (offsetHzVal / 1000).toFixed(1);
  const offsetPct = Math.max(0, Math.min(100, ((offsetHzVal + 240000) / 480000) * 100));
  const agcVal = node.params.agcLevel ?? 54;
  const volVal = node.params.volume ?? 65;
  const demodOn = Boolean(node.params.demodEnabled);
  const deEmph = node.params.deEmphasisUs ?? 75;
  const stereo = node.params.stereoMode ?? true;

  const inputPortTop =
    node.kind === 'dc_agc'
      ? '65%'
      : node.kind === 'freq_xlating_fir'
      ? '44%'
      : node.kind === 'wbfm_demod' || node.kind === 'nfm_demod' || node.kind === 'am_demod'
      ? '36%'
      : node.kind === 'fft_waterfall' || node.kind === 'geo_map_tracker'
      ? '52%'
      : '48%';
  const outputPortTop =
    node.kind === 'rtl_source'
      ? '89%'
      : node.kind === 'dc_agc'
      ? '65%'
      : node.kind === 'wbfm_demod' || node.kind === 'nfm_demod' || node.kind === 'am_demod'
      ? '36%'
      : node.kind === 'freq_xlating_fir'
      ? '91%'
      : '56%';

  const hasErrorIssue = dagIssues.some((i) => i.severity === 'error');
  const hasWarnIssue = !hasErrorIssue && dagIssues.some((i) => i.severity === 'warning');
  const issueTooltip = dagIssues.map((i) => i.message).join('\n');

  return (
    <div
      data-node-card={node.id}
      onMouseDown={(e) => {
        e.stopPropagation();
        onSelect(node.id);
        onDragStart(e, node.id);
      }}
      style={{
        left: node.x,
        top: node.y,
        width: node.width,
        backgroundColor: 'rgba(255, 255, 255, 0.94)',
        borderColor: hasErrorIssue
          ? '#EF4444'
          : selected
          ? theme.iconColor
          : highlighted
          ? '#F59E0B'
          : hasWarnIssue
          ? '#F59E0B'
          : theme.border,
        boxShadow: selected
          ? `0 8px 28px rgba(15, 23, 42, 0.11), 0 0 0 2px ${theme.border}`
          : hasErrorIssue
          ? '0 4px 18px rgba(239, 68, 68, 0.14)'
          : '0 4px 20px rgba(15, 23, 42, 0.05)',
      }}
      className="group absolute select-none rounded-[14px] border-[1.5px] p-2.5 backdrop-blur-[8px] transition-shadow duration-150 cursor-grab active:cursor-grabbing"
    >
      {node.inputs.map((port) => {
        const accepts = (port.acceptsTypes ?? [port.signalType])
          .map((t) => t.toUpperCase())
          .join('/');
        const wireActive = inputWireCompatibility?.active;
        const wireValid = inputWireCompatibility?.valid;
        const ringClass = wireActive
          ? wireValid
            ? 'scale-125 ring-4 ring-emerald-400/50 bg-emerald-50'
            : 'opacity-65 ring-2 ring-rose-400/70 bg-rose-50'
          : 'bg-white hover:scale-125';

        return (
          <button
            key={port.id}
            type="button"
            data-port-anchor={`${node.id}:in:${port.id}`}
            title={
              wireActive && inputWireCompatibility?.reason
                ? inputWireCompatibility.reason
                : `Input: ${port.label} (${accepts})`
            }
            onMouseDown={(e) => e.stopPropagation()}
            onMouseUp={(e) => {
              e.stopPropagation();
              onCompleteWire(node.id, port.id);
            }}
            style={{
              top: inputPortTop,
              borderColor: wireActive ? (wireValid ? '#10B981' : '#EF4444') : theme.portColor,
            }}
            className={`absolute -left-[6.5px] -translate-y-1/2 w-[11px] h-[11px] rounded-full border-[2px] transition-transform z-20 cursor-crosshair ${ringClass}`}
          />
        );
      })}

      {node.outputs.map((port) => (
        <button
          key={port.id}
          type="button"
          data-port-anchor={`${node.id}:out:${port.id}`}
          title={`Drag from ${port.label} (${port.signalType.toUpperCase()} Output) to wire`}
          onMouseDown={(e) => {
            e.stopPropagation();
            onStartWire(e, node.id, port.id);
          }}
          style={{ top: outputPortTop, backgroundColor: theme.portColor }}
          className="absolute -right-[6.5px] -translate-y-1/2 w-[11px] h-[11px] rounded-full border-[2px] border-white shadow-xs hover:scale-125 transition-transform z-20 cursor-crosshair"
        />
      ))}

      <div
        style={{ backgroundColor: theme.headerBg }}
        className="flex items-center justify-between gap-1.5 rounded-[9px] px-2.5 py-1.5 mb-2.5"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {renderDspNodeIcon(node.kind, theme.iconColor, 14)}
          <span className="text-[12px] font-semibold text-[#0F172A] truncate tracking-[-0.01em]">
            {node.title}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {hasErrorIssue && (
            <span title={issueTooltip} className="text-rose-600 flex items-center">
              <AlertCircle size={12} />
            </span>
          )}
          {hasWarnIssue && (
            <span title={issueTooltip} className="text-amber-600 flex items-center">
              <AlertTriangle size={12} />
            </span>
          )}
          {node.kind !== 'rtl_source' && (
            <button
              type="button"
              title="Remove node"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteNode(node.id);
              }}
              className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-slate-700 transition-opacity p-0.5 rounded"
            >
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {node.kind === 'rtl_source' && (
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 text-[11px] leading-tight">
              <div className="flex items-center gap-1 text-[#334155] font-medium">
                <Usb size={11} className={hardwareConnected ? 'text-emerald-600' : 'text-slate-400'} />
                <span>
                  {hardwareDiagnostics.state === 'connected'
                    ? 'WebUSB Live'
                    : hardwareDiagnostics.state === 'capture_file'
                    ? 'IQ File (.cu8)'
                    : 'WebUSB Idle'}
                </span>
              </div>
              <div className="flex items-center gap-1 pt-0.5 flex-wrap">
                {hardwareDiagnostics.directSamplingMode &&
                  hardwareDiagnostics.directSamplingMode !== 'off' && (
                    <span className="px-1 py-[0.5px] rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[9px] font-semibold">
                      HF {hardwareDiagnostics.directSamplingMode === 'q_branch' ? 'Q' : 'I'}
                    </span>
                  )}
                {hardwareDiagnostics.biasTeeEnabled && (
                  <span className="px-1 py-[0.5px] rounded bg-amber-50 border border-amber-200 text-amber-700 text-[9px] font-semibold">
                    4.5V Bias-T
                  </span>
                )}
              </div>
              <div className="text-[12.5px] font-semibold text-[#0F172A] font-mono-tabular pt-0.5">
                {freqMhzStr} MHz
              </div>
            </div>
            <canvas
              ref={scopeCanvasRef}
              width={74}
              height={64}
              className="rounded-[8px] border border-slate-800/80 shrink-0"
            />
          </div>
          <div className="flex items-center justify-end pr-1 pt-0.5">
            <span className="text-[10.5px] font-medium text-[#475569]">IQ Out</span>
          </div>
        </div>
      )}

      {node.kind === 'dc_agc' && (
        <div
          className="flex items-center justify-between gap-2.5 py-1.5 px-0.5"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <input
            type="range"
            min={10}
            max={100}
            value={agcVal}
            onChange={(e) => onUpdateParams(node.id, { agcLevel: Number(e.target.value) })}
            style={{
              background: `linear-gradient(to right, #10B981 0%, #10B981 ${agcVal}%, #E2E8F0 ${agcVal}%, #E2E8F0 100%)`,
            }}
            className="dsp-slider-green flex-1 min-w-0"
            aria-label="AGC Target Level"
          />
          <span className="text-[11px] font-medium text-[#475569] shrink-0 pr-1">Output</span>
        </div>
      )}

      {node.kind === 'freq_xlating_fir' && (
        <div className="space-y-2">
          <canvas
            ref={scopeCanvasRef}
            width={204}
            height={58}
            className="w-full h-[58px] rounded-[8px] border border-slate-800/80 block"
          />
          <div
            className="space-y-2 text-[11px] px-0.5"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Bandwidth / Span control */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">Bandwidth</span>
                <span className="font-semibold text-[#0F172A] font-mono-tabular">
                  {bwKhz} kHz
                </span>
              </div>
              <input
                type="range"
                min={12500}
                max={240000}
                step={2500}
                value={Math.min(240000, Math.max(12500, bwHzVal))}
                onChange={(e) =>
                  onUpdateParams(node.id, { bandwidthHz: Number(e.target.value) })
                }
                style={{
                  background: `linear-gradient(to right, #7C3AED 0%, #7C3AED ${bwPct}%, #E2E8F0 ${bwPct}%, #E2E8F0 100%)`,
                }}
                className="dsp-slider-indigo w-full block"
                aria-label="FIR Filter Bandwidth"
              />
              <div className="flex items-center justify-between gap-1 pt-0.5">
                {[12500, 25000, 100000, 150000, 200000].map((presetBw) => {
                  const active = Math.abs(bwHzVal - presetBw) < 1000;
                  const label = presetBw === 12500 ? '12.5k' : `${presetBw / 1000}k`;
                  return (
                    <button
                      key={presetBw}
                      type="button"
                      onClick={() => onUpdateParams(node.id, { bandwidthHz: presetBw })}
                      className={`flex-1 py-0.5 rounded-[5px] border text-[10px] font-mono-tabular transition-colors cursor-pointer ${
                        active
                          ? 'bg-violet-100 border-violet-300 text-violet-800 font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* NCO Center Offset control */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">Center Offset</span>
                <div className="flex items-center gap-1.5">
                  {Math.abs(offsetHzVal) > 500 && (
                    <button
                      type="button"
                      onClick={() => onUpdateParams(node.id, { centerOffsetHz: 0 })}
                      className="text-[9.5px] font-medium px-1 py-0.25 rounded bg-violet-50 border border-violet-200 text-violet-700 hover:bg-violet-100 cursor-pointer"
                      title="Reset NCO offset to 0 kHz"
                    >
                      0
                    </button>
                  )}
                  <span className="font-semibold text-[#0F172A] font-mono-tabular">
                    {Number(offsetKhz) > 0 ? `+${offsetKhz}` : offsetKhz} kHz
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={-240000}
                max={240000}
                step={5000}
                value={Math.min(240000, Math.max(-240000, offsetHzVal))}
                onChange={(e) =>
                  onUpdateParams(node.id, { centerOffsetHz: Number(e.target.value) })
                }
                style={{
                  background: `linear-gradient(to right, #CBD5E1 0%, #7C3AED ${offsetPct}%, #E2E8F0 ${offsetPct}%, #E2E8F0 100%)`,
                }}
                className="dsp-slider-indigo w-full block"
                aria-label="FIR NCO Center Offset"
              />
            </div>

            <div className="flex items-center justify-end pt-0.5 pr-0.5">
              <span className="text-[10.5px] font-medium text-[#475569]">Filtered IQ</span>
            </div>
          </div>
        </div>
      )}

      {node.kind === 'wbfm_demod' && (
        <div className="space-y-2 text-[11px] px-0.5" onMouseDown={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between pr-0.5">
            <span
              className={`px-1.5 py-[0.5px] rounded text-[9px] font-bold tracking-wide ${
                toneSnapshot.stereoPilotLocked && stereo
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {stereo ? (toneSnapshot.stereoPilotLocked ? '19k STEREO' : 'PILOT?') : 'MONO'}
            </span>
            <span className="text-[10.5px] font-medium text-[#475569]">Audio Baseband</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Audio Demodulator</span>
            <button
              type="button"
              onClick={() => onUpdateParams(node.id, { demodEnabled: !demodOn })}
              className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-semibold transition-colors cursor-pointer ${
                demodOn
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-800 hover:bg-emerald-200'
                  : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {demodOn ? 'On' : 'Off'}
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">De-Emphasis</span>
            <button
              type="button"
              onClick={() =>
                onUpdateParams(node.id, { deEmphasisUs: deEmph === 75 ? 50 : 75 })
              }
              className="font-semibold text-[#0F172A] font-mono-tabular hover:text-blue-600 transition-colors"
            >
              {deEmph}µs
            </button>
          </div>
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => onUpdateParams(node.id, { stereoMode: false })}
              className="flex items-center gap-1.5 text-[#334155]"
            >
              <span
                className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                  !stereo ? 'bg-blue-600 justify-end' : 'bg-slate-200 justify-start'
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
              </span>
              <span className={!stereo ? 'font-semibold text-[#0F172A]' : 'text-[#64748B]'}>
                Mono
              </span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateParams(node.id, { stereoMode: true })}
              className="flex items-center gap-1.5 text-[#334155]"
            >
              <span className={stereo ? 'font-semibold text-[#0F172A]' : 'text-[#64748B]'}>
                Stereo
              </span>
              <span
                className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                  stereo ? 'bg-blue-600 justify-end' : 'bg-slate-200 justify-start'
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
              </span>
            </button>
          </div>
        </div>
      )}

      {node.kind === 'rds_decoder' && (
        <div className="space-y-2">
          <div className="bg-[#0F172A] rounded-[8px] px-2.5 py-2 font-mono-tabular text-[10px] leading-[1.35] text-slate-100 border border-slate-800/80">
            <div className="truncate">
              PS: {rdsState.ps} | PI: {rdsState.pi}
            </div>
            <div className="truncate text-sky-300">RT: {rdsState.rt}</div>
          </div>
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="space-y-1">
              <div className="text-[10.5px] text-[#64748B]">57 kHz BPSK</div>
              <div className="text-[11.5px] font-semibold text-[#0F172A] font-mono-tabular">
                {freqMhzStr} MHz
              </div>
              <span
                className={`inline-block px-2 py-0.5 rounded-[5px] text-[9.5px] font-bold tracking-wide ${
                  rdsState.locked
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {rdsState.locked ? 'LOCKED' : hardwareConnected ? 'SEARCH' : 'IDLE'}
              </span>
            </div>
            <canvas
              ref={scopeCanvasRef}
              width={58}
              height={54}
              className="rounded-[8px] border border-slate-800/80 shrink-0"
            />
          </div>
        </div>
      )}

      {node.kind === 'audio_sink' && (
        <div className="space-y-2" onMouseDown={(e) => e.stopPropagation()}>
          <canvas
            ref={scopeCanvasRef}
            width={212}
            height={50}
            className="w-full h-[50px] rounded-[8px] border border-slate-800/80 block"
          />
          <div className="flex items-center gap-2 px-0.5">
            <span className="text-[11px] text-[#475569] shrink-0">Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              value={volVal}
              onChange={(e) => onUpdateParams(node.id, { volume: Number(e.target.value) })}
              style={{
                background: `linear-gradient(to right, #6366F1 0%, #6366F1 ${volVal}%, #E2E8F0 ${volVal}%, #E2E8F0 100%)`,
              }}
              className="dsp-slider-indigo flex-1 min-w-0"
              aria-label="Audio Volume"
            />
            <Volume2 size={13} className="text-slate-500 shrink-0" />
          </div>
          <div className="flex items-center gap-1 px-0.5 text-[10px]">
            <button
              type="button"
              onClick={() =>
                onUpdateParams(node.id, {
                  wavRecordingEnabled: !(node.params.wavRecordingEnabled ?? false),
                })
              }
              className={`flex-1 py-1 px-2 rounded-[6px] border font-semibold cursor-pointer ${
                node.params.wavRecordingEnabled
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3]'
              }`}
            >
              {node.params.wavRecordingEnabled ? '■ WAV Rec' : '● Rec .WAV'}
            </button>
            <button
              type="button"
              disabled={wavBytes === 0}
              onClick={onDownloadWav}
              title="Download 16-bit Stereo .wav"
              className="p-1 rounded-[6px] border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 cursor-pointer"
            >
              <Download size={11} />
            </button>
            {wavBytes > 0 && (
              <button
                type="button"
                onClick={onClearWav}
                title="Clear WAV buffer"
                className="p-1 rounded-[6px] border border-slate-200 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 size={11} />
              </button>
            )}
          </div>
          <div className="flex items-center justify-between text-[10.5px] px-0.5">
            <span className="text-[#64748B]">48 kHz Stereo</span>
            <span className="font-semibold text-[#0F172A] font-mono-tabular">
              {(wavBytes / (1024 * 1024)).toFixed(2)} MB
            </span>
          </div>
        </div>
      )}

      {node.kind === 'fft_waterfall' && (() => {
        const fftViewMode = node.params.fftViewMode ?? '2d';
        return (
          <div className="space-y-1.5">
            <div
              className="flex items-center justify-between gap-1 px-0.5 text-[10px]"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <span
                className={`px-1.5 py-[1px] rounded font-semibold font-mono-tabular border truncate ${
                  fftSourceMode === 'audio'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : fftSourceMode === 'channel_iq'
                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                    : 'bg-sky-50 text-sky-700 border-sky-200'
                }`}
              >
                {fftSourceMode === 'audio'
                  ? 'Audio 0–24 kHz'
                  : fftSourceMode === 'channel_iq'
                  ? 'Channel IQ ±120k'
                  : `RF ${(sampleRateHz / 1e6).toFixed(1)} MHz`}
              </span>
              <div className="inline-flex items-center rounded-[5px] bg-slate-100 border border-slate-200 p-[1px] shrink-0">
                {(['2d', '3d'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onUpdateParams(node.id, { fftViewMode: m })}
                    className={`px-1.5 py-[1px] rounded-[4px] text-[9.5px] font-bold uppercase transition-colors cursor-pointer ${
                      fftViewMode === m
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="bg-[#0F172A] rounded-[8px] p-1 border border-slate-800/80 space-y-1">
              {fftViewMode === '3d' ? (
                <div className="relative">
                  <canvas
                    ref={scope3dCanvasRef}
                    width={220}
                    height={110}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      onSelect(node.id);
                      orbitDragRef.current = {
                        startX: e.clientX,
                        startY: e.clientY,
                        startYaw: camera3dRef.current.yaw,
                        startPitch: camera3dRef.current.pitch,
                      };
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setCamera3d(DEFAULT_3D_CAMERA);
                    }}
                    onWheel={(e) => {
                      e.stopPropagation();
                      const delta = e.deltaY > 0 ? -0.07 : 0.07;
                      setCamera3d((prev) => ({
                        ...prev,
                        zoom: Math.max(0.7, Math.min(1.5, Number((prev.zoom + delta).toFixed(2)))),
                      }));
                    }}
                    title="Drag to rotate 3D view · Scroll to zoom · Double-click to reset"
                    className="w-full h-[102px] rounded-[4px] block cursor-grab active:cursor-grabbing"
                  />
                  <span className="pointer-events-none absolute right-1 top-1 px-1 py-0.25 rounded bg-slate-900/75 text-[8px] font-mono-tabular text-slate-300 border border-slate-700/70">
                    3D · Drag
                  </span>
                </div>
              ) : (
                <>
                  <canvas
                    ref={scopeCanvasRef}
                    width={204}
                    height={46}
                    className="w-full h-[46px] rounded-[4px] block"
                  />
                  <div className="flex items-center justify-between px-1 text-[8.5px] font-mono-tabular text-slate-400">
                    {fftSourceMode === 'audio' ? (
                      <>
                        <span>0 Hz</span>
                        <span>6k</span>
                        <span>12k</span>
                        <span>18k</span>
                        <span>24k</span>
                      </>
                    ) : fftSourceMode === 'channel_iq' ? (
                      <>
                        <span>-120k</span>
                        <span>0</span>
                        <span>+120k</span>
                      </>
                    ) : (
                      <>
                        <span>{((centerFreqHz - sampleRateHz / 2) / 1e6).toFixed(1)}</span>
                        <span>{(centerFreqHz / 1e6).toFixed(1)} MHz</span>
                        <span>{((centerFreqHz + sampleRateHz / 2) / 1e6).toFixed(1)}</span>
                      </>
                    )}
                  </div>
                  <canvas
                    ref={waterfallCanvasRef}
                    width={204}
                    height={46}
                    className="w-full h-[46px] rounded-[4px] block"
                  />
                </>
              )}
            </div>
          </div>
        );
      })()}

      {node.kind === 'squelch' && (() => {
        const thresh = node.params.thresholdDb ?? -48;
        const threshPct = Math.max(0, Math.min(100, ((thresh + 95) / 80) * 100));
        return (
          <div className="space-y-1.5 text-[11px] px-0.5" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Threshold</span>
              <span className="font-semibold font-mono-tabular text-[#0F172A]">
                {thresh} dBm
              </span>
            </div>
            <input
              type="range"
              min={-95}
              max={-15}
              value={thresh}
              onChange={(e) => onUpdateParams(node.id, { thresholdDb: Number(e.target.value) })}
              style={{
                background: `linear-gradient(to right, #10B981 0%, #10B981 ${threshPct}%, #E2E8F0 ${threshPct}%, #E2E8F0 100%)`,
              }}
              className="dsp-slider-green w-full"
              aria-label="Squelch Threshold dBm"
            />
          </div>
        );
      })()}

      {node.kind === 'nfm_demod' && (
        <div className="space-y-2 text-[11px] px-0.5" onMouseDown={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-end pr-0.5">
            <span className="text-[10.5px] font-medium text-[#475569]">Audio Out</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Audio Demodulator</span>
            <button
              type="button"
              onClick={() => onUpdateParams(node.id, { demodEnabled: !demodOn })}
              className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-semibold transition-colors cursor-pointer ${
                demodOn
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-800 hover:bg-emerald-200'
                  : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {demodOn ? 'On' : 'Off'}
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">FM Deviation</span>
            <button
              type="button"
              onClick={() =>
                onUpdateParams(node.id, {
                  nfmDeviationHz: (node.params.nfmDeviationHz ?? 5000) === 5000 ? 2500 : 5000,
                })
              }
              className="font-semibold text-[#0F172A] font-mono-tabular hover:text-violet-600 transition-colors"
            >
              ±{((node.params.nfmDeviationHz ?? 5000) / 1000).toFixed(1)} kHz
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">De-Emphasis</span>
            <button
              type="button"
              onClick={() => {
                const next = deEmph === 75 ? 50 : deEmph === 50 ? 0 : 75;
                onUpdateParams(node.id, { deEmphasisUs: next });
              }}
              className="font-semibold text-[#0F172A] font-mono-tabular hover:text-violet-600 transition-colors"
            >
              {deEmph === 0 ? 'Flat' : `${deEmph}µs`}
            </button>
          </div>
        </div>
      )}

      {node.kind === 'am_demod' && (
        <div className="space-y-2 text-[11px] px-0.5" onMouseDown={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-end pr-0.5">
            <span className="text-[10.5px] font-medium text-[#475569]">Audio Out</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Audio Demodulator</span>
            <button
              type="button"
              onClick={() => onUpdateParams(node.id, { demodEnabled: !demodOn })}
              className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-semibold transition-colors cursor-pointer ${
                demodOn
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-800 hover:bg-emerald-200'
                  : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {demodOn ? 'On' : 'Off'}
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Carrier AGC</span>
            <button
              type="button"
              onClick={() =>
                onUpdateParams(node.id, {
                  amAgcEnabled: !(node.params.amAgcEnabled ?? true),
                })
              }
              className={`px-2 py-0.5 rounded text-[10.5px] font-semibold ${
                node.params.amAgcEnabled ?? true
                  ? 'bg-violet-100 text-violet-700'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {node.params.amAgcEnabled ?? true ? 'On' : 'Off'}
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Detector</span>
            <span className="font-mono-tabular font-semibold text-[#0F172A]">Envelope</span>
          </div>
        </div>
      )}

      {node.kind === 'audio_filter' && (
        <div className="space-y-2 text-[11px] px-0.5" onMouseDown={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">High-Pass</span>
            <button
              type="button"
              onClick={() => {
                const cur = node.params.audioHpfHz ?? 300;
                const next = cur === 300 ? 100 : cur === 100 ? 0 : 300;
                onUpdateParams(node.id, { audioHpfHz: next });
              }}
              className="font-semibold text-[#0F172A] font-mono-tabular hover:text-emerald-700"
            >
              {(node.params.audioHpfHz ?? 300) === 0
                ? 'Bypass'
                : `${node.params.audioHpfHz ?? 300} Hz`}
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Low-Pass</span>
            <button
              type="button"
              onClick={() => {
                const cur = node.params.audioLpfHz ?? 3400;
                const next = cur === 3400 ? 8000 : cur === 8000 ? 15000 : 3400;
                onUpdateParams(node.id, { audioLpfHz: next });
              }}
              className="font-semibold text-[#0F172A] font-mono-tabular hover:text-emerald-700"
            >
              {((node.params.audioLpfHz ?? 3400) / 1000).toFixed(1)} kHz
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#64748B] shrink-0">Trim</span>
            <input
              type="range"
              min={-12}
              max={12}
              value={node.params.audioGainDb ?? 0}
              onChange={(e) => onUpdateParams(node.id, { audioGainDb: Number(e.target.value) })}
              style={{
                background: `linear-gradient(to right, #10B981 0%, #10B981 ${Math.max(
                  0,
                  Math.min(100, (((node.params.audioGainDb ?? 0) + 12) / 24) * 100)
                )}%, #E2E8F0 ${Math.max(
                  0,
                  Math.min(100, (((node.params.audioGainDb ?? 0) + 12) / 24) * 100)
                )}%, #E2E8F0 100%)`,
              }}
              className="dsp-slider-green flex-1 min-w-0"
              aria-label="Audio Filter Gain dB"
            />
            <span className="font-mono-tabular font-semibold text-[#0F172A] w-10 text-right">
              {(node.params.audioGainDb ?? 0) > 0
                ? `+${node.params.audioGainDb}`
                : node.params.audioGainDb ?? 0}{' '}
              dB
            </span>
          </div>
        </div>
      )}

      {node.kind === 'iq_recorder' && (
        <div className="space-y-2 text-[11px] px-0.5" onMouseDown={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Capture Buffer</span>
            <span className="font-semibold font-mono-tabular text-[#0F172A]">
              {(recordedBytes / (1024 * 1024)).toFixed(2)} MB
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateParams(node.id, {
                  recordingEnabled: !(node.params.recordingEnabled ?? false),
                })
              }
              className={`flex-1 py-1 px-2 rounded-[7px] font-semibold text-[11px] border transition-colors ${
                node.params.recordingEnabled
                  ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                  : 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3] hover:bg-[#E0E7FF]'
              }`}
            >
              {node.params.recordingEnabled ? '■ Stop Rec' : '● Record IQ'}
            </button>
            <button
              type="button"
              disabled={recordedBytes === 0}
              onClick={onDownloadCu8}
              title="Download captured .cu8 file"
              className="p-1.5 rounded-[7px] border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700"
            >
              <Download size={12} />
            </button>
            <button
              type="button"
              disabled={recordedBytes === 0}
              onClick={onClearCu8}
              title="Clear recorded IQ buffer"
              className="p-1.5 rounded-[7px] border border-slate-200 bg-white hover:bg-rose-50 disabled:opacity-40 text-slate-500 hover:text-rose-600"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      )}

      {(node.kind === 'sam_demod' ||
        node.kind === 'ssb_weaver_demod' ||
        node.kind === 'quadrature_demod' ||
        node.kind === 'envelope_detector') && (
        <div className="space-y-1.5 text-[11px] px-0.5" onMouseDown={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Audio Demodulator</span>
            <button
              type="button"
              onClick={() => onUpdateParams(node.id, { demodEnabled: !demodOn })}
              className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-semibold transition-colors cursor-pointer ${
                demodOn
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-800 hover:bg-emerald-200'
                  : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {demodOn ? 'On' : 'Off'}
            </button>
          </div>
          <div className="flex items-center justify-between text-[#475569]">
            <span>Mode</span>
            <span className="font-mono-tabular font-semibold text-[#0F172A]">
              {node.kind === 'ssb_weaver_demod'
                ? `${node.params.ssbSideband ?? 'USB'} Weaver`
                : node.kind === 'sam_demod'
                ? `SAM ±${node.params.samPllBwHz ?? 120}Hz`
                : node.kind === 'quadrature_demod'
                ? 'Quadrature FM'
                : 'Envelope |IQ|'}
            </span>
          </div>
        </div>
      )}

      {node.kind === 'adsb_decoder' && (
        <div className="space-y-1.5 text-[10.5px] px-0.5">
          <div className="bg-[#0F172A] rounded-[7px] px-2 py-1.5 font-mono-tabular text-slate-100 border border-slate-800/80 flex items-center justify-between">
            <span>1090 MHz PPM</span>
            <span className="text-amber-300 font-semibold">
              {trackerState.mode === 'adsb' ? `${trackerState.validFrames} CRC` : 'Standby'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#475569]">
            <span>Preambles / Targets</span>
            <span className="font-mono-tabular font-semibold text-[#0F172A]">
              {trackerState.preambleHits} / {trackerState.targets.filter((t) => t.kind === 'aircraft').length}
            </span>
          </div>
        </div>
      )}

      {node.kind === 'ais_decoder' && (
        <div className="space-y-1.5 text-[10.5px] px-0.5">
          <div className="bg-[#0F172A] rounded-[7px] px-2 py-1.5 font-mono-tabular text-slate-100 border border-slate-800/80 flex items-center justify-between">
            <span>{node.params.aisChannel === 'B_162.025' ? 'Ch B 162.025' : 'Ch A 161.975'}</span>
            <span className="text-emerald-300 font-semibold">
              {trackerState.mode === 'ais' ? `${trackerState.validFrames} AIS` : 'Standby'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#475569]">
            <span>HDLC 0x7E / Vessels</span>
            <span className="font-mono-tabular font-semibold text-[#0F172A]">
              {trackerState.preambleHits} / {trackerState.targets.filter((t) => t.kind === 'vessel').length}
            </span>
          </div>
        </div>
      )}

      {node.kind === 'noaa_apt_decoder' && (
        <div className="space-y-1.5 text-[10.5px] px-0.5" onMouseDown={(e) => e.stopPropagation()}>
          <div className="relative rounded-[7px] overflow-hidden border border-slate-800/80 bg-[#0F172A]">
            <canvas ref={aptCanvasRef} width={206} height={64} className="w-full h-[64px] block" />
            {(!hardwareConnected || !isPlaying) && (
              <span className="absolute inset-0 flex items-center justify-center text-[9px] font-mono-tabular text-slate-400">
                2400 Hz APT · {hardwareConnected ? 'PAUSED' : 'NO IQ'}
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-1.5 text-[#475569]">
            <span>{node.params.aptChannelMode ?? 'APT_AB'}</span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-tabular font-semibold text-[#0F172A]">
                {trackerState.aptSyncLocked ? 'SYNC' : 'SCAN'} · {trackerState.aptLineCount}L
              </span>
              <button
                type="button"
                disabled={aptImageLines === 0}
                onClick={onDownloadAptPng}
                title="Download NOAA APT PNG image"
                className="p-1 rounded border border-slate-200 bg-white hover:bg-indigo-50 disabled:opacity-35 text-indigo-700 cursor-pointer"
              >
                <Download size={10} />
              </button>
            </div>
          </div>
        </div>
      )}

      {node.kind === 'geo_map_tracker' && (
        <div className="space-y-1.5 text-[10.5px] px-0.5">
          <div className="relative rounded-[8px] overflow-hidden border border-slate-800/80 bg-[#0B1324]">
            <canvas ref={scopeCanvasRef} width={472} height={268} className="w-full h-[134px] block" />
            <span className="absolute left-1.5 top-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-[8.5px] font-mono-tabular text-cyan-300 border border-cyan-500/25">
              R {(node.params.mapRangeKm ?? 250).toFixed(0)} km · {(node.params.stationLat ?? -6.21).toFixed(1)}°, {(node.params.stationLon ?? 106.85).toFixed(1)}°
            </span>
            <span className="absolute right-1.5 top-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-[8.5px] font-mono-tabular text-slate-200 border border-slate-700/80">
              {trackerState.targets.length} tgt
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="truncate text-[#475569] font-mono-tabular" title={trackerState.statusText}>
              {trackerState.statusText}
            </span>
          </div>
        </div>
      )}

      {node.kind !== 'rtl_source' &&
        node.kind !== 'dc_agc' &&
        node.kind !== 'freq_xlating_fir' &&
        node.kind !== 'wbfm_demod' &&
        node.kind !== 'nfm_demod' &&
        node.kind !== 'am_demod' &&
        node.kind !== 'sam_demod' &&
        node.kind !== 'ssb_weaver_demod' &&
        node.kind !== 'quadrature_demod' &&
        node.kind !== 'envelope_detector' &&
        node.kind !== 'audio_filter' &&
        node.kind !== 'rds_decoder' &&
        node.kind !== 'adsb_decoder' &&
        node.kind !== 'ais_decoder' &&
        node.kind !== 'noaa_apt_decoder' &&
        node.kind !== 'geo_map_tracker' &&
        node.kind !== 'audio_sink' &&
        node.kind !== 'fft_waterfall' &&
        node.kind !== 'squelch' &&
        node.kind !== 'iq_recorder' && (
          <div className="space-y-1 text-[10.5px] px-0.5 text-[#475569]">
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">State</span>
              <span className="font-semibold font-mono-tabular text-[#0F172A]">
                {node.params.bypassed ? 'Bypassed' : 'Active'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Config</span>
              <span className="font-mono-tabular font-semibold text-[#0F172A] truncate max-w-[125px]">
                {node.kind === 'ddc_mixer' ||
                node.kind === 'nco_oscillator' ||
                node.kind === 'cordic_rotator' ||
                node.kind === 'duc_upconverter'
                  ? `${((node.params.ncoFreqHz ?? 0) / 1000).toFixed(1)} kHz`
                  : node.kind === 'bfo_oscillator'
                  ? `${node.params.bfoOffsetHz ?? 700} Hz`
                  : node.kind === 'cic_filter'
                  ? `${node.params.cicStages ?? 3}-stg ÷${node.params.decimationFactor ?? 8}`
                  : node.kind === 'decimation'
                  ? `÷${node.params.decimationFactor ?? 4}`
                  : node.kind === 'interpolation'
                  ? `×${node.params.interpolationFactor ?? 4}`
                  : node.kind === 'resampler_farrow'
                  ? `${(node.params.resampleRatio ?? 1).toFixed(2)}x`
                  : node.kind === 'pfb_channelizer'
                  ? `${node.params.pfbChannels ?? 8}ch · Ch${node.params.pfbSelectedChannel ?? 4}`
                  : node.kind === 'fft_ifft'
                  ? `${node.params.fftSize ?? 2048}-pt`
                  : node.kind === 'zoom_fft'
                  ? `${node.params.zoomSpanKhz ?? 50} kHz`
                  : node.kind === 'windowing'
                  ? `${node.params.windowType ?? 'blackman'}`
                  : node.kind === 'notch_filter'
                  ? `${node.params.notchFreqHz ?? 1000} Hz`
                  : node.kind === 'cw_peak_filter'
                  ? `${node.params.cwPeakFreqHz ?? 700} Hz`
                  : node.kind === 'noise_blanker'
                  ? `${(node.params.nbThreshold ?? 4.5).toFixed(1)}x RMS`
                  : node.kind === 'iq_balancer'
                  ? `${(node.params.iqPhaseSkewDeg ?? 0).toFixed(1)}°`
                  : node.kind === 'digital_nr' || node.kind === 'wiener_nr'
                  ? `${node.params.nrStrength ?? 50}% NR`
                  : node.kind === 'vad_detector'
                  ? `${node.params.vadThresholdDb ?? -42} dBFS`
                  : node.kind === 'audio_limiter'
                  ? `${node.params.limiterCeilingDb ?? -2} dBFS`
                  : node.kind === 'psk_qam_demod' || node.kind === 'pll_costas'
                  ? `${node.params.pskOrder ?? 'QPSK'}`
                  : node.kind === 'viterbi_fec'
                  ? `Rate ${node.params.fecRate ?? '1/2'}`
                  : node.kind === 'descrambler_lfsr'
                  ? `${node.params.lfsrPoly ?? 'G3RUH'}`
                  : node.kind === 'spectrum_averaging'
                  ? `${node.params.avgFrames ?? 8} avg`
                  : node.kind === 'ctcss_dcs_decoder'
                  ? toneSnapshot.ctcssHz
                    ? `${toneSnapshot.ctcssHz.toFixed(1)} Hz`
                    : 'Scan'
                  : node.kind === 'dtmf_decoder'
                  ? toneSnapshot.dtmfDigits || 'Ready'
                  : node.kind === 's_meter'
                  ? hardwareConnected && isPlaying
                    ? `${toneSnapshot.sMeterLabel}`
                    : 'Standby'
                  : 'DSP Stage'}
              </span>
            </div>
          </div>
        )}
    </div>
  );
};
