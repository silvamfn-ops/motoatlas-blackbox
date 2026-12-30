import React, { useEffect, useRef } from 'react';
import maplibregl, { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { telemetryBus } from '../../store/telemetryBus';
import { rideStore, useRideStore } from '../../store/rideStore';
import { ActiveRouteData, MapColorScheme, MapViewMode } from '../../types/state';

interface TacticalMapViewProps {
  previewRoute?: ActiveRouteData | null;
  interactiveTouchSelect?: boolean;
}

function buildMapStyle(viewMode: MapViewMode, colorScheme: MapColorScheme): StyleSpecification {
  if (viewMode === 'CARTA_MILITAR') {
    return {
      version: 8,
      sources: {
        opentopo: {
          type: 'raster',
          tiles: [
            'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
            'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
            'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
          ],
          tileSize: 256,
          attribution: '© OpenTopoMap © OpenStreetMap',
        },
      },
      layers: [
        {
          id: 'opentopo-layer',
          type: 'raster',
          source: 'opentopo',
        },
      ],
    };
  }

  const isNight = colorScheme === 'NOITE';
  const bg = isNight ? '#090d16' : '#e2e8f0';
  const water = isNight ? '#0f172a' : '#7dd3fc';
  const park = isNight ? '#0b1918' : '#bbf7d0';
  const roadTrack = isNight ? '#2d4159' : '#94a3b8';
  const roadUnpaved = isNight ? '#364d68' : '#78889b';
  const roadMinor = isNight ? '#263549' : '#cbd5e1';
  const roadSec = isNight ? '#3b4e68' : '#ffffff';
  const roadPrim = isNight ? '#526885' : '#facc15';
  const textColor = isNight ? '#cbd5e1' : '#0f172a';
  const haloColor = isNight ? '#090d16' : '#ffffff';

  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        attribution: '© OpenFreeMap © OpenStreetMap',
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': bg },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        paint: { 'fill-color': water },
      },
      {
        id: 'landuse-park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'park',
        paint: { 'fill-color': park, 'fill-opacity': 0.65 },
      },
      // Caminhos rurais, terra batida, trilhos e acessos agrícolas (estilo Waze)
      {
        id: 'roads-tracks-unpaved',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 12,
        filter: [
          'any',
          ['in', 'class', 'track', 'path'],
          ['in', 'subclass', 'track', 'bridleway', 'byway'],
          ['==', 'surface', 'unpaved'],
        ],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': roadTrack,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 15, 2.8, 17, 4.5],
          'line-dasharray': [2.2, 1.6],
          'line-opacity': 0.92,
        },
      },
      // Estradas locais não pavimentadas ou municipais secundárias
      {
        id: 'roads-minor-unpaved',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 12,
        filter: [
          'all',
          ['in', 'class', 'minor', 'service', 'street'],
          ['==', 'surface', 'unpaved'],
        ],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': roadUnpaved,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 16, 4.5],
          'line-dasharray': [3, 1.5],
        },
      },
      // Estradas locais pavimentadas e vias de serviço
      {
        id: 'roads-minor',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 12,
        filter: [
          'all',
          ['in', 'class', 'minor', 'service', 'street'],
          ['!=', 'surface', 'unpaved'],
        ],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': roadMinor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.4, 16, 4.8],
        },
      },
      // Estradas nacionais / regionais / municipais principais
      {
        id: 'roads-secondary',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', 'class', 'secondary', 'tertiary'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': roadSec,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.8, 16, 6.5],
        },
      },
      // Itinerários Principais / Autoestradas
      {
        id: 'roads-primary',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', 'class', 'primary', 'trunk', 'motorway'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': roadPrim,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.2, 16, 8.5],
        },
      },
      {
        id: 'road-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: {
          'text-color': textColor,
          'text-halo-color': haloColor,
          'text-halo-width': 1.5,
        },
      },
      {
        id: 'place-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 13,
        },
        paint: {
          'text-color': textColor,
          'text-halo-color': haloColor,
          'text-halo-width': 2,
        },
      },
    ],
  };
}

function getCameraForViewMode(viewMode: MapViewMode): { pitch: number; zoom: number } {
  switch (viewMode) {
    case '2D':
      return { pitch: 0, zoom: 15.8 };
    case 'BIRD_VIEW':
      return { pitch: 66, zoom: 15.2 };
    case 'CARTA_MILITAR':
      return { pitch: 0, zoom: 14.5 };
    case '3D_SIMPLES':
    default:
      return { pitch: 52, zoom: 16.0 };
  }
}

export const TacticalMapView: React.FC<TacticalMapViewProps> = ({
  previewRoute = null,
  interactiveTouchSelect = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const pinMarkerRef = useRef<maplibregl.Marker | null>(null);
  const styleSignatureRef = useRef<string>('');

  const activeRoute = useRideStore((s) => s.activeRoute);
  const mapUi = useRideStore((s) => s.mapUi);
  const lastTouchedMapCoord = useRideStore((s) => s.lastTouchedMapCoord);

  const mapUiRef = useRef(mapUi);
  mapUiRef.current = mapUi;

  const routeToDraw = activeRoute ?? previewRoute;
  const routeRef = useRef(routeToDraw);
  routeRef.current = routeToDraw;

  const drawRouteOnMap = (map: maplibregl.Map, route: ActiveRouteData | null) => {
    try {
      if (map.getLayer('active-route-line')) map.removeLayer('active-route-line');
      if (map.getLayer('active-route-casing')) map.removeLayer('active-route-casing');
      if (map.getSource('active-route')) map.removeSource('active-route');

      if (!route || route.polyline.length < 2) return;

      map.addSource('active-route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: route.polyline.map((c) => [c.lon, c.lat]),
          },
        },
      });

      map.addLayer({
        id: 'active-route-casing',
        type: 'line',
        source: 'active-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#083344',
          'line-width': 11,
          'line-opacity': 0.85,
        },
      });

      map.addLayer({
        id: 'active-route-line',
        type: 'line',
        source: 'active-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#22d3ee',
          'line-width': 6,
          'line-opacity': 0.95,
        },
      });
    } catch {
      // Style still transitioning
    }
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initial = telemetryBus.getLatest();
    const cam = getCameraForViewMode(mapUiRef.current.viewMode);
    const sig = `${mapUiRef.current.viewMode}:${mapUiRef.current.colorScheme}`;
    styleSignatureRef.current = sig;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildMapStyle(mapUiRef.current.viewMode, mapUiRef.current.colorScheme),
      center: [initial.lon, initial.lat],
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: mapUiRef.current.orientation === 'NORTE' ? 0 : initial.heading,
      attributionControl: false,
    });

    const el = document.createElement('div');
    el.innerHTML = `
      <div style="width:44px;height:44px;border-radius:9999px;background:rgba(34,211,238,0.18);border:2px solid #22d3ee;display:flex;align-items:center;justify-content:center;box-shadow:0 0 14px rgba(34,211,238,0.55);">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="#22d3ee">
          <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z"/>
        </svg>
      </div>
    `;

    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([initial.lon, initial.lat])
      .addTo(map);

    map.on('style.load', () => {
      drawRouteOnMap(map, routeRef.current);
    });

    map.on('click', (e) => {
      if (!interactiveTouchSelect) return;
      rideStore.setLastTouchedMapCoord({
        lat: Number(e.lngLat.lat.toFixed(5)),
        lon: Number(e.lngLat.lng.toFixed(5)),
      });
    });

    mapRef.current = map;
    markerRef.current = marker;

    const unsub = telemetryBus.subscribe((frame) => {
      if (!mapRef.current || !markerRef.current) return;
      const lngLat: [number, number] = [frame.snappedLon, frame.snappedLat];
      markerRef.current.setLngLat(lngLat);

      const targetBearing =
        mapUiRef.current.orientation === 'NORTE' ? 0 : frame.heading;

      mapRef.current.easeTo({
        center: lngLat,
        bearing: targetBearing,
        duration: 850,
        easing: (t) => t,
      });
    }, 300);

    return () => {
      unsub();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      pinMarkerRef.current = null;
    };
  }, [interactiveTouchSelect]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const nextSig = `${mapUi.viewMode}:${mapUi.colorScheme}`;
    if (styleSignatureRef.current !== nextSig) {
      styleSignatureRef.current = nextSig;
      map.setStyle(buildMapStyle(mapUi.viewMode, mapUi.colorScheme));
    }

    const cam = getCameraForViewMode(mapUi.viewMode);
    const zoomOffset =
      typeof (mapUi as unknown as { zoomOffset?: number }).zoomOffset === 'number'
        ? (mapUi as unknown as { zoomOffset: number }).zoomOffset
        : 0;
    const latest = telemetryBus.getLatest();
    map.easeTo({
      pitch: cam.pitch,
      zoom: Math.max(8, Math.min(19.5, cam.zoom + zoomOffset)),
      bearing: mapUi.orientation === 'NORTE' ? 0 : latest.heading,
      duration: 450,
    });
  }, [mapUi]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapUi.recenterTrigger === 0) return;
    const latest = telemetryBus.getLatest();
    const cam = getCameraForViewMode(mapUi.viewMode);
    map.easeTo({
      center: [latest.snappedLon, latest.snappedLat],
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: mapUi.orientation === 'NORTE' ? 0 : latest.heading,
      duration: 500,
    });
  }, [mapUi.recenterTrigger]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.isStyleLoaded()) {
      drawRouteOnMap(map, routeToDraw);
    }
  }, [routeToDraw]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pinMarkerRef.current) {
      pinMarkerRef.current.remove();
      pinMarkerRef.current = null;
    }

    if (lastTouchedMapCoord) {
      const pinEl = document.createElement('div');
      pinEl.className =
        'w-5 h-5 rounded-full bg-amber-400 border-2 border-slate-950 shadow-[0_0_12px_#fbbf24] cursor-pointer';
      pinEl.title = 'Tocar para remover ponto do mapa';
      pinEl.addEventListener('click', (ev) => {
        ev.stopPropagation();
        rideStore.setLastTouchedMapCoord(null);
      });
      pinMarkerRef.current = new maplibregl.Marker({ element: pinEl })
        .setLngLat([lastTouchedMapCoord.lon, lastTouchedMapCoord.lat])
        .addTo(map);
    }
  }, [lastTouchedMapCoord]);

  return <div ref={containerRef} className="h-full w-full" />;
};
