import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Layers, Minus, Plus } from 'lucide-react';
import { GeoTrackerSnapshot, TrackerTarget } from '../../types/dsp';

export type LeafletMapStyle = 'dark' | 'street' | 'satellite';

interface LeafletRadarMapProps {
  stationLat: number;
  stationLon: number;
  mapRangeKm: number;
  trackerMode: 'auto' | 'adsb' | 'ais' | 'noaa';
  trackerState: GeoTrackerSnapshot;
  hardwareConnected: boolean;
  isPlaying: boolean;
  focusTarget?: TrackerTarget | null;
}

const TILE_LAYERS: Record<
  LeafletMapStyle,
  { label: string; url: string; attribution: string; maxZoom: number; bg: string }
> = {
  dark: {
    label: 'Dark',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
    bg: '#0B1324',
  },
  street: {
    label: 'OSM',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
    bg: '#E2E8F0',
  },
  satellite: {
    label: 'Sat',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
    maxZoom: 18,
    bg: '#0F172A',
  },
};

function computeRangeBounds(lat: number, lon: number, rangeKm: number): L.LatLngBounds {
  const rKm = Math.max(25, rangeKm);
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLat = rKm / 111.132;
  const dLon = rKm / (111.32 * cosLat);
  return L.latLngBounds([lat - dLat, lon - dLon], [lat + dLat, lon + dLon]);
}

function offsetLatLon(
  lat: number,
  lon: number,
  kmNorth: number,
  kmEast: number
): [number, number] {
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return [lat + kmNorth / 111.132, lon + kmEast / (111.32 * cosLat)];
}

function createTargetIcon(tgt: TrackerTarget, isLightBg: boolean): L.DivIcon {
  const color =
    tgt.kind === 'aircraft'
      ? isLightBg
        ? '#D97706'
        : '#FBBF24'
      : tgt.kind === 'vessel'
      ? isLightBg
        ? '#059669'
        : '#34D399'
      : isLightBg
      ? '#DB2777'
      : '#F472B6';
  const heading = Math.round(tgt.headingDeg ?? 0);
  const shapeSvg =
    tgt.kind === 'aircraft'
      ? `<polygon points="10,2 15,17 10,13.5 5,17" fill="${color}" stroke="#0F172A" stroke-width="1"/>`
      : tgt.kind === 'vessel'
      ? `<polygon points="10,2 14,10 13,17 7,17 6,10" fill="${color}" stroke="#0F172A" stroke-width="1"/>`
      : `<polygon points="10,2 16,10 10,18 4,10" fill="${color}" stroke="#0F172A" stroke-width="1"/>`;

  const labelBg = isLightBg ? 'rgba(255,255,255,0.9)' : 'rgba(15,23,42,0.86)';
  const labelBorder = isLightBg ? 'rgba(148,163,184,0.6)' : 'rgba(51,65,85,0.85)';

  return L.divIcon({
    className: 'dsp-leaflet-target-icon',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    html: `
      <div style="position:relative;width:20px;height:20px;">
        <svg width="20" height="20" viewBox="0 0 20 20" style="transform:rotate(${heading}deg);display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.45));">
          ${shapeSvg}
        </svg>
        <div style="position:absolute;left:22px;top:2px;white-space:nowrap;padding:1px 4px;border-radius:4px;background:${labelBg};border:1px solid ${labelBorder};color:${color};font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:700;line-height:1.2;pointer-events:none;">
          ${tgt.label}
        </div>
      </div>
    `,
  });
}

export const LeafletRadarMap: React.FC<LeafletRadarMapProps> = ({
  stationLat,
  stationLon,
  mapRangeKm,
  trackerMode,
  trackerState,
  hardwareConnected,
  isPlaying,
  focusTarget,
}) => {
  const [mapStyle, setMapStyle] = useState<LeafletMapStyle>('dark');
  const [liveZoom, setLiveZoom] = useState<number>(8);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const targetsGroupRef = useRef<L.LayerGroup | null>(null);
  const sweepLineRef = useRef<L.Polyline | null>(null);
  const targetMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const sweepAngleRef = useRef<number>(0);

  const stationRef = useRef({ stationLat, stationLon, mapRangeKm });
  stationRef.current = { stationLat, stationLon, mapRangeKm };

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [stationLat, stationLon],
      zoom: 8,
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: true,
    });

    const spec = TILE_LAYERS[mapStyle];
    const tileLayer = L.tileLayer(spec.url, {
      attribution: spec.attribution,
      maxZoom: spec.maxZoom,
    }).addTo(map);

    const overlayGroup = L.layerGroup().addTo(map);
    const targetsGroup = L.layerGroup().addTo(map);
    const sweepLine = L.polyline(
      [
        [stationLat, stationLon],
        [stationLat, stationLon],
      ],
      {
        color: '#22D3EE',
        weight: 1.8,
        opacity: 0.65,
        interactive: false,
      }
    ).addTo(map);

    mapRef.current = map;
    tileLayerRef.current = tileLayer;
    overlayGroupRef.current = overlayGroup;
    targetsGroupRef.current = targetsGroup;
    sweepLineRef.current = sweepLine;

    map.fitBounds(computeRangeBounds(stationLat, stationLon, mapRangeKm), {
      padding: [18, 18],
      animate: false,
    });
    setLiveZoom(map.getZoom());

    const handleZoomEnd = () => {
      setLiveZoom(map.getZoom());
    };
    map.on('zoomend', handleZoomEnd);

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ pan: false, animate: false });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      map.off('zoomend', handleZoomEnd);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
      targetsGroupRef.current = null;
      sweepLineRef.current = null;
      targetMarkersRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch tile layer when user changes Dark / OSM / Sat style
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const spec = TILE_LAYERS[mapStyle];
    const nextLayer = L.tileLayer(spec.url, {
      attribution: spec.attribution,
      maxZoom: spec.maxZoom,
    }).addTo(map);
    nextLayer.bringToBack();
    tileLayerRef.current = nextLayer;
  }, [mapStyle]);

  // Fit bounds & redraw concentric radar range rings + RX station + NOAA orbit horizon
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const isLight = mapStyle === 'street';
    const ringColor = isLight ? '#0284C7' : '#38BDF8';
    const labelColor = isLight ? '#0369A1' : '#7DD3FC';
    const labelBg = isLight ? 'rgba(255,255,255,0.88)' : 'rgba(15,23,42,0.78)';

    for (const frac of [0.33, 0.66, 1.0]) {
      const rKm = mapRangeKm * frac;
      L.circle([stationLat, stationLon], {
        radius: rKm * 1000,
        color: ringColor,
        weight: frac === 1 ? 1.25 : 0.9,
        opacity: frac === 1 ? 0.55 : 0.36,
        dashArray: '4 4',
        fillColor: ringColor,
        fillOpacity: frac === 1 ? 0.03 : 0,
        interactive: false,
      }).addTo(group);

      const diagKm = rKm * 0.7071;
      const [lblLat, lblLon] = offsetLatLon(stationLat, stationLon, diagKm, diagKm);
      L.marker([lblLat, lblLon], {
        interactive: false,
        icon: L.divIcon({
          className: 'dsp-leaflet-ring-label',
          iconSize: [52, 16],
          iconAnchor: [0, 8],
          html: `<span style="padding:1px 4px;border-radius:4px;background:${labelBg};color:${labelColor};font-family:'JetBrains Mono',monospace;font-size:8.5px;font-weight:600;white-space:nowrap;">${Math.round(
            rKm
          )} km</span>`,
        }),
      }).addTo(group);
    }

    if (trackerMode === 'noaa' || trackerState.mode === 'noaa') {
      const [nLat, nLon] = offsetLatLon(stationLat, stationLon, mapRangeKm, mapRangeKm * 0.25);
      const [sLat, sLon] = offsetLatLon(stationLat, stationLon, -mapRangeKm, -mapRangeKm * 0.25);
      L.polyline(
        [
          [sLat, sLon],
          [nLat, nLon],
        ],
        {
          color: '#F472B6',
          weight: 1.5,
          opacity: 0.65,
          dashArray: '6 4',
          interactive: false,
        }
      ).addTo(group);
    }

    const rxMarker = L.marker([stationLat, stationLon], {
      icon: L.divIcon({
        className: 'dsp-leaflet-rx-icon',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
        html: `
          <div style="width:18px;height:18px;border-radius:9999px;background:rgba(56,189,248,0.22);border:1.5px solid #38BDF8;display:flex;align-items:center;justify-content:center;box-shadow:0 0 8px rgba(56,189,248,0.45);">
            <div style="width:6px;height:6px;border-radius:9999px;background:#38BDF8;"></div>
          </div>
        `,
      }),
    }).addTo(group);
    rxMarker.bindTooltip(
      `RX Station (${stationLat.toFixed(3)}°, ${stationLon.toFixed(3)}°)`,
      { direction: 'top', offset: [0, -8] }
    );

    map.fitBounds(computeRangeBounds(stationLat, stationLon, mapRangeKm), {
      padding: [18, 18],
      animate: false,
    });
  }, [stationLat, stationLon, mapRangeKm, trackerMode, trackerState.mode, mapStyle]);

  // Fly/pan cleanly when user clicks a target in the Live Targets sidebar
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.panTo([focusTarget.lat, focusTarget.lon], { animate: true, duration: 0.35 });
  }, [focusTarget]);

  // Animate radar sweep polyline when streaming IQ
  useEffect(() => {
    const line = sweepLineRef.current;
    if (!line) return;
    if (!hardwareConnected || !isPlaying) {
      line.setStyle({ opacity: 0 });
      return;
    }
    line.setStyle({ opacity: 0.65 });
    const id = window.setInterval(() => {
      sweepAngleRef.current = (sweepAngleRef.current + 0.08) % (Math.PI * 2);
      const { stationLat: sLat, stationLon: sLon, mapRangeKm: rKm } = stationRef.current;
      const kmNorth = Math.cos(sweepAngleRef.current) * rKm;
      const kmEast = Math.sin(sweepAngleRef.current) * rKm;
      const [endLat, endLon] = offsetLatLon(sLat, sLon, kmNorth, kmEast);
      line.setLatLngs([
        [sLat, sLon],
        [endLat, endLon],
      ]);
    }, 45);
    return () => window.clearInterval(id);
  }, [hardwareConnected, isPlaying]);

  // Sync decoded ADS-B / AIS / NOAA target markers
  useEffect(() => {
    const group = targetsGroupRef.current;
    if (!group) return;
    const markers = targetMarkersRef.current;
    const activeIds = new Set(trackerState.targets.map((t) => t.id));
    const isLight = mapStyle === 'street';

    for (const [id, marker] of markers.entries()) {
      if (!activeIds.has(id)) {
        group.removeLayer(marker);
        markers.delete(id);
      }
    }

    for (const tgt of trackerState.targets) {
      const tooltipHtml = `
        <div style="font-family:'JetBrains Mono',monospace;font-size:10.5px;line-height:1.35;">
          <div><strong>${tgt.label}</strong> (${tgt.kind.toUpperCase()})</div>
          <div>${tgt.lat.toFixed(4)}°, ${tgt.lon.toFixed(4)}°</div>
          <div>HDG ${Math.round(tgt.headingDeg)}° · ${tgt.rssiDb.toFixed(1)} dBm${
            tgt.altitudeFt !== undefined
              ? ` · FL${Math.round(tgt.altitudeFt / 100)}`
              : tgt.speedKnots !== undefined
              ? ` · ${tgt.speedKnots} kt`
              : ''
          }</div>
        </div>
      `;
      const existing = markers.get(tgt.id);
      if (existing) {
        existing.setLatLng([tgt.lat, tgt.lon]);
        existing.setIcon(createTargetIcon(tgt, isLight));
        existing.setTooltipContent(tooltipHtml);
      } else {
        const marker = L.marker([tgt.lat, tgt.lon], {
          icon: createTargetIcon(tgt, isLight),
        }).addTo(group);
        marker.bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -8] });
        markers.set(tgt.id, marker);
      }
    }
  }, [trackerState.targets, mapStyle]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    map.fitBounds(computeRangeBounds(stationLat, stationLon, mapRangeKm), {
      padding: [18, 18],
      animate: true,
    });
  };

  return (
    <div
      className="relative flex-1 min-w-0 min-h-0 rounded-[8px] border border-slate-800 overflow-hidden"
      style={{ backgroundColor: TILE_LAYERS[mapStyle].bg }}
    >
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Top-Left Telemetry HUD */}
      <div className="absolute left-2 top-1.5 z-[400] px-2 py-0.5 rounded bg-slate-950/80 border border-slate-700/75 text-[9.5px] font-mono-tabular text-sky-300 pointer-events-none">
        RX {stationLat.toFixed(2)}°, {stationLon.toFixed(2)}° · {mapRangeKm} km · Z{liveZoom}
      </div>

      {/* Top-Right Signal + Tile Layer Switcher */}
      <div className="absolute right-2 top-1.5 z-[400] flex items-center gap-1.5">
        <div className="px-2 py-0.5 rounded bg-slate-950/80 border border-slate-700/75 text-[9.5px] font-mono-tabular text-emerald-300 pointer-events-none flex items-center gap-1.5">
          <span className="uppercase">{trackerState.mode}</span>
          <span>·</span>
          <span>SNR {trackerState.carrierSnrDb.toFixed(1)} dB</span>
          <span>·</span>
          <span>{trackerState.targets.length} tgt</span>
          {trackerState.mode === 'noaa' && (
            <>
              <span>·</span>
              <span className="text-pink-300">{trackerState.aptLineCount}L APT</span>
            </>
          )}
        </div>

        <div className="h-[20px] p-[2px] rounded-[5px] bg-slate-950/85 border border-slate-700 flex items-center gap-0.5">
          <Layers size={10} className="text-slate-400 mx-1 shrink-0" />
          {(['dark', 'street', 'satellite'] as const).map((styleId) => (
            <button
              key={styleId}
              type="button"
              onClick={() => setMapStyle(styleId)}
              className={`h-full px-1.5 rounded-[3px] text-[9.5px] font-semibold transition-colors cursor-pointer ${
                mapStyle === styleId
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {TILE_LAYERS[styleId].label}
            </button>
          ))}
        </div>
      </div>

      {/* Bottom-Left Status Text */}
      <div className="absolute left-2 bottom-1.5 z-[400] px-2 py-0.5 rounded bg-slate-950/78 border border-slate-800 text-[9.5px] font-mono-tabular text-slate-300 pointer-events-none max-w-[68%] truncate">
        {trackerState.statusText}
      </div>

      {/* Bottom-Right Compact Map Navigation */}
      <div className="absolute right-2 bottom-6 z-[400] flex items-center gap-1 bg-slate-950/85 border border-slate-700/80 rounded-[6px] p-0.5">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          title="Zoom In Map"
          className="w-5 h-5 rounded flex items-center justify-center text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <Plus size={11} />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          title="Zoom Out Map"
          className="w-5 h-5 rounded flex items-center justify-center text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <Minus size={11} />
        </button>
        <button
          type="button"
          onClick={handleRecenter}
          title="Fit Radar Range to RX Station"
          className="h-5 px-1.5 rounded flex items-center gap-1 text-[9.5px] font-semibold text-cyan-300 hover:bg-slate-800 cursor-pointer"
        >
          <Crosshair size={10} />
          <span>RX</span>
        </button>
      </div>
    </div>
  );
};
