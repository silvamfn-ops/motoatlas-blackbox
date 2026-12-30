import React, { useEffect, useRef } from 'react';
import maplibregl, { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { telemetryBus } from '../../store/telemetryBus';
import { rideStore, useRideStore } from '../../store/rideStore';
import { ActiveRouteData, MapColorScheme, MapViewMode } from '../../types/state';
import { getSharedPmtilesProtocol, resolveActiveOfflineRegionForCoord } from '../../core/maps/pmtilesOfflineStore';

type PanelSide = 'ESQUERDA' | 'DIREITA';

interface TacticalMapViewProps {
  previewRoute?: ActiveRouteData | null;
  interactiveTouchSelect?: boolean;
}

let pmtilesProtocolRegistered = false;
function ensurePmtilesProtocolRegistered() {
  if (pmtilesProtocolRegistered) return;
  try {
    maplibregl.addProtocol('pmtiles', getSharedPmtilesProtocol().tile);
    pmtilesProtocolRegistered = true;
  } catch {
    // Already registered
  }
}

function buildMapStyle(
  viewMode: MapViewMode,
  colorScheme: MapColorScheme,
  offlinePmtilesUrl: string | null = null
): StyleSpecification {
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
      openmaptiles: offlinePmtilesUrl
        ? {
            type: 'vector',
            url: offlinePmtilesUrl,
            attribution: '© MotoAtlas Offline PMTiles © OpenStreetMap',
          }
        : {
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
      // Estradas locais não pavimentadas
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
      return { pitch: 64, zoom: 15.3 };
    case 'CARTA_MILITAR':
      return { pitch: 0, zoom: 14.5 };
    case '3D_SIMPLES':
    default:
      return { pitch: 50, zoom: 16.0 };
  }
}

/**
 * Calcula o padding assimétrico da câmara para que o marcador da mota
 * fique posicionado na zona inferior-central da área visível do mapa
 * (exatamente como na v3), maximizando a visão da rota à frente.
 */
function getCameraPadding(
  container: HTMLElement | null,
  panelSide: PanelSide,
  orientation: 'MARCHA' | 'NORTE'
): { top: number; bottom: number; left: number; right: number } {
  const width = container?.clientWidth || window.innerWidth;
  const height = container?.clientHeight || window.innerHeight;
  const isLandscape = width > height;

  // Em modo MARCHA (heading-up), empurramos a mota para baixo (top padding maior)
  // para dar máxima visibilidade do percurso à frente.
  const topPad = orientation === 'MARCHA' ? Math.round(height * 0.36) : Math.round(height * 0.12);
  const bottomPad = orientation === 'MARCHA' ? 28 : Math.round(height * 0.12);

  if (isLandscape) {
    const panelWidth = Math.min(330, Math.round(width * 0.44));
    return panelSide === 'ESQUERDA'
      ? { top: topPad, bottom: bottomPad, left: panelWidth, right: 20 }
      : { top: topPad, bottom: bottomPad, left: 20, right: panelWidth };
  }

  // Em retrato (portrait), o cockpit está no fundo e o banner no topo
  return {
    top: Math.round(height * 0.28),
    bottom: Math.round(height * 0.26),
    left: 16,
    right: 16,
  };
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
  const offlineUrlRef = useRef<string | null>(null);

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

    ensurePmtilesProtocolRegistered();
    const initial = telemetryBus.getLatest();
    const cam = getCameraForViewMode(mapUiRef.current.viewMode);
    const sig = `${mapUiRef.current.viewMode}:${mapUiRef.current.colorScheme}:${offlineUrlRef.current || 'online'}`;
    styleSignatureRef.current = sig;

    const initialPadding = getCameraPadding(
      containerRef.current,
      mapUiRef.current.panelSide,
      mapUiRef.current.orientation
    );

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildMapStyle(mapUiRef.current.viewMode, mapUiRef.current.colorScheme, offlineUrlRef.current),
      center: [initial.lon, initial.lat],
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: mapUiRef.current.orientation === 'NORTE' ? 0 : initial.heading,
      attributionControl: false,
    });

    map.setPadding(initialPadding);

    // Marcador Chevron Tático idêntico ao aprovado na v3 (Halo ciano + Chevron branco com contorno ciano)
    const el = document.createElement('div');
    el.innerHTML = `
      <div style="
        width: 58px;
        height: 58px;
        border-radius: 9999px;
        background: radial-gradient(circle, rgba(0,229,255,0.42) 0%, rgba(0,229,255,0.12) 55%, rgba(0,229,255,0) 76%);
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: none;
      ">
        <svg width="36" height="36" viewBox="0 0 36 36" fill="none" style="filter: drop-shadow(0 0 8px rgba(0,229,255,0.95));">
          <path
            d="M18 4L30 29L18 23.2L6 29L18 4Z"
            fill="#FFFFFF"
            stroke="#00E5FF"
            stroke-width="3.2"
            stroke-linejoin="round"
          />
        </svg>
      </div>
    `;

    const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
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

    const syncOfflineSource = async (lat: number, lon: number) => {
      const activeRegion = await resolveActiveOfflineRegionForCoord(lat, lon);
      const nextUrl = activeRegion ? `pmtiles://${activeRegion.id}` : null;
      if (offlineUrlRef.current !== nextUrl && mapRef.current) {
        offlineUrlRef.current = nextUrl;
        const nextSig = `${mapUiRef.current.viewMode}:${mapUiRef.current.colorScheme}:${nextUrl || 'online'}`;
        styleSignatureRef.current = nextSig;
        mapRef.current.setStyle(
          buildMapStyle(mapUiRef.current.viewMode, mapUiRef.current.colorScheme, nextUrl)
        );
      }
    };

    syncOfflineSource(initial.lat, initial.lon);

    const onPmtilesChanged = () => {
      const latest = telemetryBus.getLatest();
      syncOfflineSource(latest.snappedLat || latest.lat, latest.snappedLon || latest.lon);
    };
    window.addEventListener('motoatlas:pmtiles-changed', onPmtilesChanged);

    const unsub = telemetryBus.subscribe((frame) => {
      if (!mapRef.current || !markerRef.current) return;
      const lngLat: [number, number] = [frame.snappedLon, frame.snappedLat];
      markerRef.current.setLngLat(lngLat);

      const targetBearing =
        mapUiRef.current.orientation === 'NORTE' ? 0 : frame.heading;
      const pad = getCameraPadding(
        containerRef.current,
        mapUiRef.current.panelSide,
        mapUiRef.current.orientation
      );

      mapRef.current.easeTo({
        center: lngLat,
        bearing: targetBearing,
        padding: pad,
        duration: 850,
        easing: (t) => t,
      });
    }, 300);

    return () => {
      window.removeEventListener('motoatlas:pmtiles-changed', onPmtilesChanged);
      unsub();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      pinMarkerRef.current = null;
    };
  }, [interactiveTouchSelect]);

  // Atualizar estilo, zoomOffset e padding quando muda Modo de Vista, Dia/Noite, Lado do Painel ou Orientação
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const nextSig = `${mapUi.viewMode}:${mapUi.colorScheme}:${offlineUrlRef.current || 'online'}`;
    if (styleSignatureRef.current !== nextSig) {
      styleSignatureRef.current = nextSig;
      map.setStyle(buildMapStyle(mapUi.viewMode, mapUi.colorScheme, offlineUrlRef.current));
    }

    const cam = getCameraForViewMode(mapUi.viewMode);
    const zoomOffset =
      typeof (mapUi as unknown as { zoomOffset?: number }).zoomOffset === 'number'
        ? (mapUi as unknown as { zoomOffset: number }).zoomOffset
        : 0;
    const latest = telemetryBus.getLatest();
    const pad = getCameraPadding(
      containerRef.current,
      mapUi.panelSide,
      mapUi.orientation
    );

    map.easeTo({
      pitch: cam.pitch,
      zoom: Math.max(8, Math.min(19.5, cam.zoom + zoomOffset)),
      bearing: mapUi.orientation === 'NORTE' ? 0 : latest.heading,
      padding: pad,
      duration: 450,
    });
  }, [mapUi]);

  // Botão "Recentrar na Mota"
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapUi.recenterTrigger === 0) return;
    const latest = telemetryBus.getLatest();
    const cam = getCameraForViewMode(mapUi.viewMode);
    const pad = getCameraPadding(
      containerRef.current,
      mapUi.panelSide,
      mapUi.orientation
    );
    map.easeTo({
      center: [latest.snappedLon, latest.snappedLat],
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: mapUi.orientation === 'NORTE' ? 0 : latest.heading,
      padding: pad,
      duration: 500,
    });
  }, [mapUi.recenterTrigger]);

  // Desenhar rota ativa ou pré-visualizada
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.isStyleLoaded()) {
      drawRouteOnMap(map, routeToDraw);
    }
  }, [routeToDraw]);

  // Pin de ponto tocado no mapa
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
