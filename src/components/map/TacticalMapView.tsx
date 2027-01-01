import React, { useEffect, useRef } from 'react';
import maplibregl, { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PONTOS_NEGROS_PT } from '../../data/pontosNegrosPT';
import { shouldProbeRoadFeatures } from '../../core/navigation/NavigationCameraController';
import { telemetryBus } from '../../store/telemetryBus';
import { rideStore, useRideStore } from '../../store/rideStore';
import { ActiveRouteData, MapColorScheme, MapViewMode, RoutePreference } from '../../types/state';
import { formatPoiDistance, MapPoiItem } from '../../services/poiMapSearchService';
import {
  ensureRegionRegisteredInProtocol,
  getSharedPmtilesProtocol,
  resolveActiveOfflineRegionForCoord,
} from '../../core/maps/pmtilesOfflineStore';

type PanelSide = 'ESQUERDA' | 'DIREITA';

interface TacticalMapViewProps {
  previewRoute?: ActiveRouteData | null;
  alternativeRoutes?: ActiveRouteData[];
  onSelectAlternativeRoute?: (route: ActiveRouteData) => void;
  interactiveTouchSelect?: boolean;
  poiPins?: MapPoiItem[];
  selectedPoiId?: string | null;
  onSelectPoiPin?: (poi: MapPoiItem) => void;
}

type MapSourceTier = 'OFFLINE_PMTILES' | 'ONLINE_VECTOR' | 'ONLINE_RASTER_FALLBACK';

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
  sourceTier: MapSourceTier,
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

  // Fallback raster de segurança caso os vetores online ou .pmtiles falhem no iOS 15.8.8
  if (sourceTier === 'ONLINE_RASTER_FALLBACK') {
    return {
      version: 8,
      sources: {
        carto: {
          type: 'raster',
          tiles: isNight
            ? [
                'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
                'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
                'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
              ]
            : [
                'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
                'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
                'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
              ],
          tileSize: 256,
          attribution: '© OpenStreetMap © CARTO',
        },
      },
      layers: [
        {
          id: 'carto-raster-layer',
          type: 'raster',
          source: 'carto',
        },
      ],
    };
  }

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

  const useOffline = sourceTier === 'OFFLINE_PMTILES' && Boolean(offlinePmtilesUrl);

  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      openmaptiles: useOffline
        ? {
            type: 'vector',
            url: offlinePmtilesUrl!,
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
      // Contornos das vias para leitura 3D nítida (estilo Waze)
      {
        id: 'roads-minor-casing',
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
          'line-color': isNight ? '#131d2e' : '#94a3b8',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.4, 16, 7.2, 18, 12],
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.4, 16, 5.4, 18, 9.5],
        },
      },
      {
        id: 'roads-secondary-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', 'class', 'secondary', 'tertiary'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': isNight ? '#162438' : '#64748b',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.8, 16, 9.2, 18, 15],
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.8, 16, 7.0, 18, 12],
        },
      },
      {
        id: 'roads-primary-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', 'class', 'primary', 'trunk', 'motorway'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': isNight ? '#1a2c44' : '#b45309',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 3.4, 16, 11.5, 18, 18],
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.2, 16, 9.0, 18, 14.5],
        },
      },
      // Edifícios 3D extrudidos na perspetiva Bird View
      ...(viewMode === 'BIRD_VIEW'
        ? [
            {
              id: 'buildings-3d',
              type: 'fill-extrusion' as const,
              source: 'openmaptiles',
              'source-layer': 'building',
              minzoom: 14.5,
              paint: {
                'fill-extrusion-color': isNight ? '#132136' : '#cbd5e1',
                'fill-extrusion-height': [
                  'coalesce',
                  ['get', 'render_height'],
                  ['get', 'height'],
                  10,
                ] as unknown as number,
                'fill-extrusion-base': [
                  'coalesce',
                  ['get', 'render_min_height'],
                  ['get', 'min_height'],
                  0,
                ] as unknown as number,
                'fill-extrusion-opacity': isNight ? 0.72 : 0.65,
              },
            } as maplibregl.FillExtrusionLayerSpecification,
          ]
        : []),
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
      return { pitch: 0, zoom: 16.2 };
    case 'CARTA_MILITAR':
      return { pitch: 0, zoom: 14.8 };
    case 'BIRD_VIEW':
    default:
      return { pitch: 52, zoom: 17.2 };
  }
}

function getCameraPadding(
  container: HTMLElement | null,
  panelSide: PanelSide,
  _orientation: 'MARCHA' | 'NORTE',
  isActiveRide = true,
  isOledSol = false
): { top: number; bottom: number; left: number; right: number } {
  const width = container?.clientWidth || window.innerWidth;
  const height = container?.clientHeight || window.innerHeight;
  const isLandscape = width > height;

  if (isOledSol) {
    const sidePad = Math.max(6, Math.min(24, Math.round(width * 0.04)));
    const bottomPad = Math.max(36, Math.round(height * 0.12));
    const targetCursorY = Math.round(height * 0.76);
    const topPad = Math.max(
      48,
      Math.min(Math.round(height * 0.65), 2 * targetCursorY - height + bottomPad)
    );
    return { top: topPad, bottom: bottomPad, left: sidePad, right: sidePad };
  }

  // Na fórmula do MapLibre GL, o centro (cursor da mota) é colocado em:
  // Y_cursor = top + (height - top - bottom) / 2 = (height + top - bottom) / 2.
  // Portanto, para ancorar o cursor no terço inferior (logo acima da gaveta climatérica
  // em modo vertical ou na parte inferior em modo horizontal) em TODOS os modos de vista,
  // `top` tem de ser superior a `bottom`.
  if (isLandscape) {
    const panelWidth = Math.min(330, Math.round(width * 0.44));
    const bottomPad = Math.max(44, Math.round(height * 0.12));
    const targetCursorY = Math.round(height * 0.74);
    const topPad = Math.max(
      72,
      Math.min(Math.round(height * 0.72), 2 * targetCursorY - height + bottomPad)
    );

    return panelSide === 'ESQUERDA'
      ? { top: topPad, bottom: bottomPad, left: panelWidth, right: 20 }
      : { top: topPad, bottom: bottomPad, left: 20, right: panelWidth };
  }

  // Modo vertical (portrait): posicionar o cursor imediatamente acima da gaveta climatérica
  const bottomDockClearance = isActiveRide
    ? Math.max(204, Math.min(242, Math.round(height * 0.275)))
    : Math.max(230, Math.min(280, Math.round(height * 0.31)));
  const targetCursorY = height - bottomDockClearance - 34;
  const topPad = Math.max(
    110,
    Math.min(Math.round(height * 0.72), 2 * targetCursorY - height + bottomDockClearance)
  );

  return {
    top: topPad,
    bottom: bottomDockClearance,
    left: 16,
    right: 16,
  };
}

export const TacticalMapView: React.FC<TacticalMapViewProps> = ({
  previewRoute = null,
  alternativeRoutes = [],
  onSelectAlternativeRoute,
  interactiveTouchSelect = false,
  poiPins = [],
  selectedPoiId = null,
  onSelectPoiPin,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const pinMarkerRef = useRef<maplibregl.Marker | null>(null);
  const poiMarkersRef = useRef<maplibregl.Marker[]>([]);
  const poiPinsRef = useRef<MapPoiItem[]>(poiPins);
  poiPinsRef.current = poiPins;
  const onSelectPoiPinRef = useRef(onSelectPoiPin);
  onSelectPoiPinRef.current = onSelectPoiPin;
  const lastPoiTapTsRef = useRef<number>(0);

  const styleSignatureRef = useRef<string>('');
  const offlineUrlRef = useRef<string | null>(null);
  const sourceTierRef = useRef<MapSourceTier>('ONLINE_VECTOR');

  const activeRoute = useRideStore((s) => s.activeRoute);
  const mapUi = useRideStore((s) => s.mapUi);
  const lastTouchedMapCoord = useRideStore((s) => s.lastTouchedMapCoord);

  const mapUiRef = useRef(mapUi);
  mapUiRef.current = mapUi;

  const routeToDraw = activeRoute ?? previewRoute;
  const routeRef = useRef(routeToDraw);
  const userFreePanRef = useRef(false);
  const initialCenteredOnFixRef = useRef(false);
  const programmaticMoveRef = useRef(false);
  const oledLockedBearingRef = useRef<number | null>(null);
  const lastCameraApplyRef = useRef(0);
  routeRef.current = routeToDraw;

  const altRoutesRef = useRef<ActiveRouteData[]>(alternativeRoutes);
  altRoutesRef.current = alternativeRoutes;
  const selectAltRef = useRef(onSelectAlternativeRoute);
  selectAltRef.current = onSelectAlternativeRoute;

  const drawAlternativeRoutesOnMap = (
    map: maplibregl.Map,
    alts: ActiveRouteData[],
    selectedRoute: ActiveRouteData | null
  ) => {
    try {
      const filtered = alts.filter(
        (r) => r && r.polyline.length >= 2 && r.id !== selectedRoute?.id
      );

      if (filtered.length === 0) {
        if (map.getLayer('alt-routes-line')) map.removeLayer('alt-routes-line');
        if (map.getLayer('alt-routes-casing')) map.removeLayer('alt-routes-casing');
        if (map.getSource('alt-routes')) map.removeSource('alt-routes');
        return;
      }

      const collection: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
        type: 'FeatureCollection',
        features: filtered.map((r, idx) => ({
          type: 'Feature',
          id: idx,
          properties: { preference: r.preference || '', routeId: r.id },
          geometry: {
            type: 'LineString',
            coordinates: r.polyline.map((c) => [c.lon, c.lat]),
          },
        })),
      };

      const existingSource = map.getSource('alt-routes') as maplibregl.GeoJSONSource | undefined;
      if (existingSource) {
        existingSource.setData(collection);
        return;
      }

      map.addSource('alt-routes', { type: 'geojson', data: collection });

      const beforeId = map.getLayer('active-route-casing') ? 'active-route-casing' : undefined;
      map.addLayer(
        {
          id: 'alt-routes-casing',
          type: 'line',
          source: 'alt-routes',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#1e293b',
            'line-width': 10,
            'line-opacity': 0.72,
          },
        },
        beforeId
      );
      map.addLayer(
        {
          id: 'alt-routes-line',
          type: 'line',
          source: 'alt-routes',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#94a3b8',
            'line-width': 6.5,
            'line-opacity': 0.62,
          },
        },
        beforeId
      );

      map.on('click', 'alt-routes-line', (e) => {
        const pref = e.features?.[0]?.properties?.preference as RoutePreference | undefined;
        if (!pref || !selectAltRef.current) return;
        const match = altRoutesRef.current.find((r) => r.preference === pref);
        if (match) selectAltRef.current(match);
      });
    } catch {
      // Style still transitioning
    }
  };

  const drawRouteOnMap = (map: maplibregl.Map, route: ActiveRouteData | null) => {
    try {
      if (!route || route.polyline.length < 2) {
        if (map.getLayer('active-route-arrows')) map.removeLayer('active-route-arrows');
        if (map.getLayer('active-route-core')) map.removeLayer('active-route-core');
        if (map.getLayer('active-route-line')) map.removeLayer('active-route-line');
        if (map.getLayer('active-route-casing')) map.removeLayer('active-route-casing');
        if (map.getLayer('active-route-glow')) map.removeLayer('active-route-glow');
        if (map.getSource('active-route')) map.removeSource('active-route');
        drawAlternativeRoutesOnMap(map, [], null);
        return;
      }

      const geojsonData: GeoJSON.Feature<GeoJSON.LineString> = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: route.polyline.map((c) => [c.lon, c.lat]),
        },
      };

      const existingSource = map.getSource('active-route') as maplibregl.GeoJSONSource | undefined;
      if (existingSource) {
        existingSource.setData(geojsonData);
      } else {
        map.addSource('active-route', {
          type: 'geojson',
          data: geojsonData,
        });

        map.addLayer({
          id: 'active-route-glow',
          type: 'line',
          source: 'active-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#00e5ff',
            'line-width': 24,
            'line-blur': 10,
            'line-opacity': 0.42,
          },
        });

        map.addLayer({
          id: 'active-route-casing',
          type: 'line',
          source: 'active-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#052e3d',
            'line-width': 17,
            'line-opacity': 0.94,
          },
        });

        map.addLayer({
          id: 'active-route-line',
          type: 'line',
          source: 'active-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#00e5ff',
            'line-width': 12,
            'line-opacity': 0.98,
          },
        });

        map.addLayer({
          id: 'active-route-core',
          type: 'line',
          source: 'active-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#a5f3fc',
            'line-width': 4,
            'line-opacity': 0.92,
          },
        });

        map.addLayer({
          id: 'active-route-arrows',
          type: 'symbol',
          source: 'active-route',
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 95,
            'text-field': '▶',
            'text-font': ['Noto Sans Bold'],
            'text-size': 11,
            'text-keep-upright': false,
            'text-allow-overlap': true,
          },
          paint: {
            'text-color': '#ffffff',
            'text-halo-color': '#0284c7',
            'text-halo-width': 1,
            'text-opacity': 0.95,
          },
        });
      }

      drawAlternativeRoutesOnMap(
        map,
        activeRoute ? [] : altRoutesRef.current,
        route
      );
    } catch {
      // Style still transitioning
    }
  };

  const applyResolvedStyle = (map: maplibregl.Map) => {
    const nextSig = `${mapUiRef.current.viewMode}:${mapUiRef.current.colorScheme}:${sourceTierRef.current}:${offlineUrlRef.current || 'none'}`;
    if (styleSignatureRef.current === nextSig) return;
    styleSignatureRef.current = nextSig;
    map.setStyle(
      buildMapStyle(
        mapUiRef.current.viewMode,
        mapUiRef.current.colorScheme,
        sourceTierRef.current,
        offlineUrlRef.current
      )
    );
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    ensurePmtilesProtocolRegistered();
    const initial = telemetryBus.getLatest();
    const cam = getCameraForViewMode(mapUiRef.current.viewMode);

    sourceTierRef.current = 'ONLINE_VECTOR';
    const initialSig = `${mapUiRef.current.viewMode}:${mapUiRef.current.colorScheme}:${sourceTierRef.current}:none`;
    styleSignatureRef.current = initialSig;

    const initialPadding = getCameraPadding(
      containerRef.current,
      mapUiRef.current.panelSide,
      mapUiRef.current.orientation,
      rideStore.getState().screen === 'ACTIVE_RIDE',
      (mapUiRef.current.viewMode as string) === 'OLED_SOL'
    );

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildMapStyle(
        mapUiRef.current.viewMode,
        mapUiRef.current.colorScheme,
        sourceTierRef.current,
        null
      ),
      center: [initial.lon, initial.lat],
      zoom: cam.zoom,
      pitch: cam.pitch,
      maxPitch: 62,
      bearing: mapUiRef.current.orientation === 'NORTE' ? 0 : initial.heading,
      attributionControl: false,
    });

    map.setPadding(initialPadding);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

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

    const applySkyHorizon = (m: maplibregl.Map) => {
      try {
        const isNight = mapUiRef.current.colorScheme === 'NOITE';
        const isBird = mapUiRef.current.viewMode === 'BIRD_VIEW';
        if (typeof (m as unknown as { setSky?: (sky: unknown) => void }).setSky === 'function') {
          (m as unknown as { setSky: (sky: unknown) => void }).setSky(
            isBird
              ? isNight
                ? {
                    'sky-color': '#050914',
                    'sky-horizon-blend': 0.65,
                    'horizon-color': '#0f2942',
                    'horizon-fog-blend': 0.85,
                    'fog-color': '#090d16',
                    'fog-ground-blend': 0.55,
                    'atmosphere-blend': 0.85,
                  }
                : {
                    'sky-color': '#7dd3fc',
                    'sky-horizon-blend': 0.6,
                    'horizon-color': '#e0f2fe',
                    'horizon-fog-blend': 0.8,
                    'fog-color': '#e2e8f0',
                    'fog-ground-blend': 0.45,
                    'atmosphere-blend': 0.8,
                  }
              : undefined
          );
        }
      } catch {
        // Fallback silencioso caso o WebGL/iOS 15 não suporte setSky
      }
    };

    map.on('style.load', () => {
      applySkyHorizon(map);
      drawRouteOnMap(map, routeRef.current);
    });

    // Se a fonte vetorial (offline .pmtiles ou online OpenFreeMap) falhar, desce automaticamente de nível para nunca perder as estradas
    map.on('error', (evt) => {
      const errMsg = String((evt as { error?: { message?: string } })?.error?.message || '');
      const sourceId = (evt as { sourceId?: string })?.sourceId;

      if (sourceId === 'openmaptiles' || errMsg.toLowerCase().includes('pmtiles') || errMsg.toLowerCase().includes('openfreemap')) {
        if (sourceTierRef.current === 'OFFLINE_PMTILES') {
          console.warn('[Map] Falha no .pmtiles offline, a ativar fallback vetorial online:', errMsg);
          offlineUrlRef.current = null;
          sourceTierRef.current = 'ONLINE_VECTOR';
          applyResolvedStyle(map);
        } else if (sourceTierRef.current === 'ONLINE_VECTOR') {
          console.warn('[Map] Falha no vetor online, a ativar fallback raster de estradas:', errMsg);
          sourceTierRef.current = 'ONLINE_RASTER_FALLBACK';
          applyResolvedStyle(map);
        }
      }
    });

    map.on('click', (e) => {
      if (poiPinsRef.current && poiPinsRef.current.length > 0) {
        // Se o toque caiu perto de algum PIN de POI ativo, seleciona esse POI diretamente
        const tapPt = map.project(e.lngLat);
        let closestPoi: MapPoiItem | null = null;
        let closestDistPx = 34;
        for (const p of poiPinsRef.current) {
          const pPt = map.project([p.lon, p.lat]);
          const distPx = Math.hypot(tapPt.x - pPt.x, tapPt.y - pPt.y);
          if (distPx <= closestDistPx) {
            closestDistPx = distPx;
            closestPoi = p;
          }
        }
        if (closestPoi) {
          const now = Date.now();
          if (now - lastPoiTapTsRef.current > 350) {
            lastPoiTapTsRef.current = now;
            onSelectPoiPinRef.current?.(closestPoi);
          }
          return;
        }
      }
      if (!interactiveTouchSelect) return;
      rideStore.setLastTouchedMapCoord({
        lat: Number(e.lngLat.lat.toFixed(5)),
        lon: Number(e.lngLat.lng.toFixed(5)),
      });
    });

    mapRef.current = map;
    markerRef.current = marker;

    const syncOfflineSource = async (lat: number, lon: number) => {
      if (!mapRef.current) return;
      const activeRegion = await resolveActiveOfflineRegionForCoord(lat, lon);
      if (activeRegion) {
        const registeredUrl = ensureRegionRegisteredInProtocol(activeRegion);
        offlineUrlRef.current = registeredUrl;
        sourceTierRef.current = 'OFFLINE_PMTILES';
      } else {
        offlineUrlRef.current = null;
        if (sourceTierRef.current === 'OFFLINE_PMTILES') {
          sourceTierRef.current = 'ONLINE_VECTOR';
        }
      }
      applyResolvedStyle(mapRef.current);
      if (mapRef.current && mapRef.current.isStyleLoaded()) {
        const bsSourceId = 'motoatlas-blackspots-src';
        const bsGeoJson: GeoJSON.FeatureCollection<GeoJSON.Point> = {
          type: 'FeatureCollection',
          features: PONTOS_NEGROS_PT.map((pt) => ({
            type: 'Feature',
            properties: {
              id: pt.id,
              name: pt.name,
              road: pt.road,
              severity: pt.severity,
              label: `PN · ${pt.road}`,
            },
            geometry: {
              type: 'Point',
              coordinates: [pt.lon, pt.lat],
            },
          })),
        };
        const existingSrc = mapRef.current.getSource(bsSourceId) as maplibregl.GeoJSONSource | undefined;
        if (existingSrc) {
          existingSrc.setData(bsGeoJson);
        } else {
          mapRef.current.addSource(bsSourceId, { type: 'geojson', data: bsGeoJson });
          mapRef.current.addLayer({
            id: 'motoatlas-blackspots-halo',
            type: 'circle',
            source: bsSourceId,
            paint: {
              'circle-radius': 18,
              'circle-color': [
                'match',
                ['get', 'severity'],
                'CRITICAL',
                'rgba(255, 42, 75, 0.24)',
                'rgba(245, 158, 11, 0.22)',
              ],
              'circle-stroke-width': 2,
              'circle-stroke-color': [
                'match',
                ['get', 'severity'],
                'CRITICAL',
                '#FF2A4B',
                '#F59E0B',
              ],
            },
          });
          const bsVis = rideStore.getState().mapUi.showBlackspots === false ? 'none' : 'visible';
          mapRef.current.setLayoutProperty('motoatlas-blackspots-halo', 'visibility', bsVis);
          mapRef.current.addLayer({
            id: 'motoatlas-blackspots-core',
            type: 'circle',
            source: bsSourceId,
            paint: {
              'circle-radius': 7,
              'circle-color': [
                'match',
                ['get', 'severity'],
                'CRITICAL',
                '#FF2A4B',
                '#F59E0B',
              ],
              'circle-stroke-width': 2,
              'circle-stroke-color': '#FFFFFF',
            },
          });
        }
      }
    };

    syncOfflineSource(initial.lat, initial.lon);

    const onPmtilesChanged = () => {
      const latest = telemetryBus.getLatest();
      syncOfflineSource(latest.snappedLat || latest.lat, latest.snappedLon || latest.lon);
    };
    window.addEventListener('motoatlas:pmtiles-changed', onPmtilesChanged);

    const updateJoiningLine = (
      map: maplibregl.Map,
      frame: { lon: number; lat: number; snappedLon: number; snappedLat: number; isJoiningRoute?: boolean }
    ) => {
      const showJoin = Boolean(frame.isJoiningRoute) && Boolean(routeRef.current);
      const joinData: GeoJSON.Feature<GeoJSON.LineString> = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: showJoin
            ? [
                [frame.lon, frame.lat],
                [frame.snappedLon, frame.snappedLat],
              ]
            : [],
        },
      };

      const src = map.getSource('joining-route') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(joinData);
      } else if (showJoin) {
        map.addSource('joining-route', { type: 'geojson', data: joinData });
        map.addLayer({
          id: 'joining-route-line',
          type: 'line',
          source: 'joining-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#f59e0b',
            'line-width': 4,
            'line-dasharray': [2.2, 2.2],
            'line-opacity': 0.95,
          },
        });
      }
    };

    const handleUserPanStart = (evt?: { originalEvent?: unknown }) => {
      if (programmaticMoveRef.current) return;
      if ((mapUiRef.current.viewMode as string) === 'OLED_SOL') return;
      if (evt && evt.originalEvent) {
        userFreePanRef.current = true;
      }
    };
    map.on('dragstart', handleUserPanStart);
    map.on('touchstart', handleUserPanStart);
    map.on('wheel', handleUserPanStart);

    const runProgrammaticEaseTo = (opts: maplibregl.EaseToOptions) => {
      programmaticMoveRef.current = true;
      map.easeTo(opts);
      window.setTimeout(() => {
        programmaticMoveRef.current = false;
      }, (opts.duration || 500) + 120);
    };

    let lastRoadProbeTs = 0;
    const unsub = telemetryBus.subscribe((frame) => {
      if (!mapRef.current || !markerRef.current) return;
      const nowProbe = Date.now();
      if (
        rideStore.getState().rideMode === 'FREE_RIDE' &&
        mapRef.current.isStyleLoaded() &&
        nowProbe - lastRoadProbeTs >= 900
      ) {
        lastRoadProbeTs = nowProbe;
        try {
          const anchorPt = mapRef.current.project([
            frame.snappedLon || frame.lon,
            frame.snappedLat || frame.lat,
          ]);
          const box: [maplibregl.PointLike, maplibregl.PointLike] = [
            [anchorPt.x - 48, anchorPt.y - 48],
            [anchorPt.x + 48, anchorPt.y + 48],
          ];
          const feats = mapRef.current.queryRenderedFeatures(box);
          const roadFeat = feats.find((ft) => {
            const p = ft.properties || {};
            const n = p.name || p.name_pt || p.ref || p.street;
            return typeof n === 'string' && n.trim().length > 1;
          });
          if (roadFeat && roadFeat.properties) {
            const p = roadFeat.properties as Record<string, unknown>;
            const foundName = String(p.name || p.name_pt || p.ref || p.street || '').trim();
            const foundClass =
              typeof p.class === 'string'
                ? p.class
                : typeof p.highway === 'string'
                ? p.highway
                : undefined;
            if (foundName && foundName !== frame.currentRoadName) {
              telemetryBus.publish({
                currentRoadName: foundName,
                roadClass: foundClass ?? null,
              });
            }
          }
        } catch {
          // Ignorar falhas em camadas não carregadas
        }
      }
      const useRawPos = Boolean(frame.isJoiningRoute);
      const lngLat: [number, number] = useRawPos
        ? [frame.lon, frame.lat]
        : [frame.snappedLon, frame.snappedLat];
      markerRef.current.setLngLat(lngLat);
      if (typeof frame.heading === 'number' && !Number.isNaN(frame.heading)) {
        const headingDeg = mapUiRef.current.orientation === 'NORTE' ? frame.heading : 0;
        markerRef.current.getElement().style.transformOrigin = 'center center';
        const svgEl = markerRef.current.getElement().querySelector('svg');
        if (svgEl) {
          svgEl.style.transform = `rotate(${headingDeg}deg)`;
          svgEl.style.transition = 'transform 220ms linear';
        }
      }
      if (mapRef.current.isStyleLoaded()) {
        updateJoiningLine(mapRef.current, frame);
      }

      userFreePanRef.current = false;
      if (rideStore.getState().screen !== 'ACTIVE_RIDE') {
        if (!initialCenteredOnFixRef.current && (frame.gpsAccuracyM ?? 99) < 80) {
          initialCenteredOnFixRef.current = true;
          const cam = getCameraForViewMode(mapUiRef.current.viewMode);
          const pad = getCameraPadding(
            containerRef.current,
            mapUiRef.current.panelSide,
            mapUiRef.current.orientation,
            false
          );
          runProgrammaticEaseTo({
            center: lngLat,
            zoom: Math.max(15.2, cam.zoom - 0.8),
            pitch: mapUiRef.current.viewMode === 'BIRD_VIEW' ? Math.min(44, cam.pitch) : cam.pitch,
            bearing: mapUiRef.current.orientation === 'NORTE' ? 0 : frame.heading,
            padding: pad,
            duration: 500,
          });
        }
        return;
      }

      const now = Date.now();
      if (now - lastCameraApplyRef.current < 450) return;
      lastCameraApplyRef.current = now;

      const storeState = rideStore.getState();
      const nextStep = storeState.nextManeuver;
      const safetyAlert = storeState.activeSafetyAlert;
      const hasApproachManeuver =
        Boolean(nextStep) &&
        frame.distanceToNextManeuverM <= 260 &&
        ['ROUNDABOUT', 'TURN_LEFT', 'TURN_RIGHT', 'SHARP_LEFT', 'SHARP_RIGHT', 'UTURN'].includes(
          String(nextStep?.type || '')
        );
      const hasAlertFocus =
        Boolean(frame.activeRadarWarning && frame.activeRadarWarning.distanceM <= 500) ||
        Boolean(frame.averageSpeedZone?.isExceedingThreshold) ||
        Boolean(safetyAlert && safetyAlert.severity === 'CRITICAL');

      const isOledSol = (mapUiRef.current.viewMode as string) === 'OLED_SOL';
      if (isOledSol && oledLockedBearingRef.current === null) {
        oledLockedBearingRef.current =
          mapUiRef.current.orientation === 'NORTE' ? 0 : frame.heading || map.getBearing();
      } else if (!isOledSol) {
        oledLockedBearingRef.current = null;
      }
      const targetBearing = isOledSol
        ? (oledLockedBearingRef.current ?? 0)
        : mapUiRef.current.orientation === 'NORTE'
        ? 0
        : frame.heading;
      const pad = getCameraPadding(
        containerRef.current,
        mapUiRef.current.panelSide,
        mapUiRef.current.orientation,
        true,
        isOledSol
      );

      const baseCam = getCameraForViewMode(mapUiRef.current.viewMode);
      const zoomOffset =
        typeof (mapUiRef.current as unknown as { zoomOffset?: number }).zoomOffset === 'number'
          ? (mapUiRef.current as unknown as { zoomOffset: number }).zoomOffset
          : 0;

      const isDynamicZoomEnabled = mapUiRef.current.dynamicZoom !== false;
      const isBirdView = mapUiRef.current.viewMode === 'BIRD_VIEW';

      const speedShift =
        isDynamicZoomEnabled && isBirdView
          ? frame.speedKmh >= 95
            ? -0.8
            : frame.speedKmh >= 60
            ? -0.25
            : 0.55
          : 0;

      const eventZoomBoost = isDynamicZoomEnabled
        ? hasAlertFocus
          ? 0.85
          : hasApproachManeuver
          ? 0.65
          : 0
        : 0;

      const dynamicPitch =
        isDynamicZoomEnabled && isBirdView
          ? hasAlertFocus || hasApproachManeuver
            ? 48
            : frame.speedKmh >= 85
            ? 55
            : 51
          : baseCam.pitch;

      runProgrammaticEaseTo({
        center: lngLat,
        bearing: targetBearing,
        pitch: dynamicPitch,
        zoom: isOledSol ? baseCam.zoom : Math.max(12, Math.min(19.6, baseCam.zoom + zoomOffset + speedShift + eventZoomBoost)),
        padding: pad,
        duration: 850,
        easing: (t) => t,
      });
    }, 300);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('motoatlas:pmtiles-changed', onPmtilesChanged);
      map.off('dragstart', handleUserPanStart);
      map.off('touchstart', handleUserPanStart);
      map.off('wheel', handleUserPanStart);
      unsub();
      poiMarkersRef.current.forEach((m) => m.remove());
      poiMarkersRef.current = [];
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

    applyResolvedStyle(map);
    map.resize();
    window.requestAnimationFrame(() => map.resize());
    const resizeTimer1 = window.setTimeout(() => map.resize(), 120);
    const resizeTimer2 = window.setTimeout(() => map.resize(), 360);

    userFreePanRef.current = false;
    const isOledSolNow = (mapUi.viewMode as string) === 'OLED_SOL';
    const latest = telemetryBus.getLatest();
    if (isOledSolNow) {
      oledLockedBearingRef.current =
        mapUi.orientation === 'NORTE' ? 0 : latest.heading || map.getBearing();
    } else {
      oledLockedBearingRef.current = null;
    }

    const cam = getCameraForViewMode(mapUi.viewMode);
    const zoomOffset =
      typeof (mapUi as unknown as { zoomOffset?: number }).zoomOffset === 'number'
        ? (mapUi as unknown as { zoomOffset: number }).zoomOffset
        : 0;
    const pad = getCameraPadding(
      containerRef.current,
      mapUi.panelSide,
      mapUi.orientation,
      rideStore.getState().screen === 'ACTIVE_RIDE',
      isOledSolNow
    );

    const isActiveRideNow = rideStore.getState().screen === 'ACTIVE_RIDE';
    const targetAnchor: [number, number] = latest.isJoiningRoute
      ? [latest.lon, latest.lat]
      : [latest.snappedLon || latest.lon, latest.snappedLat || latest.lat];
    const hasValidAnchor =
      Math.abs(targetAnchor[0]) > 0.001 || Math.abs(targetAnchor[1]) > 0.001;

    programmaticMoveRef.current = true;
    map.easeTo({
      ...(hasValidAnchor ? { center: targetAnchor } : {}),
      pitch: isActiveRideNow
        ? cam.pitch
        : mapUi.viewMode === 'BIRD_VIEW'
        ? Math.min(44, cam.pitch)
        : 0,
      zoom: isOledSolNow ? cam.zoom : Math.max(8, Math.min(19.5, cam.zoom + zoomOffset)),
      bearing: isOledSolNow
        ? (oledLockedBearingRef.current ?? 0)
        : mapUi.orientation === 'NORTE'
        ? 0
        : latest.heading,
      padding: pad,
      duration: 450,
    });
    const moveTimer = window.setTimeout(() => {
      programmaticMoveRef.current = false;
    }, 570);

    return () => {
      window.clearTimeout(resizeTimer1);
      window.clearTimeout(resizeTimer2);
      window.clearTimeout(moveTimer);
    };
  }, [mapUi]);

  // Botão "Recentrar na Mota" / Origem
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapUi.recenterTrigger === 0) return;
    userFreePanRef.current = false;
    const storeState = rideStore.getState();
    const latest = telemetryBus.getLatest();
    const cam = getCameraForViewMode(mapUi.viewMode);
    const pad = getCameraPadding(
      containerRef.current,
      mapUi.panelSide,
      mapUi.orientation,
      rideStore.getState().screen === 'ACTIVE_RIDE',
      (mapUi.viewMode as string) === 'OLED_SOL'
    );

    const isBeforeNavigation = storeState.screen !== 'ACTIVE_RIDE';
    const originCoord = routeRef.current?.polyline?.[0];
    const targetCenter: [number, number] = isBeforeNavigation && originCoord
      ? [originCoord.lon, originCoord.lat]
      : latest.isJoiningRoute
      ? [latest.lon, latest.lat]
      : [latest.snappedLon || latest.lon, latest.snappedLat || latest.lat];

    programmaticMoveRef.current = true;
    map.easeTo({
      center: targetCenter,
      zoom: isBeforeNavigation ? Math.max(15.2, cam.zoom - 0.8) : cam.zoom,
      pitch: isBeforeNavigation
        ? mapUi.viewMode === 'BIRD_VIEW'
          ? Math.min(44, cam.pitch)
          : 0
        : cam.pitch,
      bearing: mapUi.orientation === 'NORTE' ? 0 : latest.heading,
      padding: pad,
      duration: 500,
    });
    window.setTimeout(() => {
      programmaticMoveRef.current = false;
    }, 620);
  }, [mapUi.recenterTrigger]);

  // Desenhar rota ativa ou pré-visualizada (e garantir redesenho após style.load)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const renderRoutes = () => {
      drawRouteOnMap(map, routeToDraw);
      if (!activeRoute && routeToDraw && routeToDraw.polyline.length >= 2 && alternativeRoutes.length > 0) {
        const bounds = new maplibregl.LngLatBounds();
        routeToDraw.polyline.forEach((c) => bounds.extend([c.lon, c.lat]));
        alternativeRoutes.forEach((r) =>
          r.polyline.forEach((c) => bounds.extend([c.lon, c.lat]))
        );
        if (!bounds.isEmpty()) {
          userFreePanRef.current = true;
          programmaticMoveRef.current = true;
          map.fitBounds(bounds, {
            padding: { top: 80, bottom: 260, left: 340, right: 60 },
            pitch: 0,
            bearing: 0,
            duration: 600,
          });
          window.setTimeout(() => {
            programmaticMoveRef.current = false;
          }, 720);
        }
      }
    };
    if (map.isStyleLoaded()) {
      renderRoutes();
    } else {
      map.once('style.load', renderRoutes);
    }
  }, [routeToDraw, alternativeRoutes, activeRoute]);

  // PINs georreferenciados de POIs (Combustível, Parques, Oficinas) no mapa
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    poiMarkersRef.current.forEach((m) => m.remove());
    poiMarkersRef.current = [];

    if (!poiPins || poiPins.length === 0) return;

    const bounds = new maplibregl.LngLatBounds();
    const latest = telemetryBus.getLatest();
    if (Math.abs(latest.lat) > 0.001 || Math.abs(latest.lon) > 0.001) {
      bounds.extend([latest.lon, latest.lat]);
    }

    poiPins.forEach((poi) => {
      const isSelected = selectedPoiId === poi.id;
      const iconEmoji =
        poi.poiCategory === 'FUEL'
          ? '⛽'
          : poi.poiCategory === 'PARKING'
          ? '🅿️'
          : '🔧';

      const el = document.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', `${poi.name} (${formatPoiDistance(poi.distanceMeters)})`);
      el.style.cssText = `
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-height: 34px;
        padding: 6px 11px;
        border-radius: 9999px;
        border: 2px solid ${isSelected ? '#FFFFFF' : '#F59E0B'};
        background: ${isSelected ? '#00E5FF' : '#0D131E'};
        color: ${isSelected ? '#0A0E14' : '#FFFFFF'};
        font-size: 12px;
        font-weight: 900;
        line-height: 1.1;
        white-space: nowrap;
        box-shadow: 0 4px 14px rgba(0,0,0,0.78);
        cursor: pointer;
        pointer-events: auto;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
        transform: ${isSelected ? 'scale(1.12)' : 'scale(1)'};
        z-index: ${isSelected ? '25' : '15'};
      `;
      el.innerHTML = `<span>${iconEmoji}</span><span>${formatPoiDistance(poi.distanceMeters)}</span>`;

      const triggerSelect = (ev: Event) => {
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        const now = Date.now();
        if (now - lastPoiTapTsRef.current < 350) return;
        lastPoiTapTsRef.current = now;
        onSelectPoiPinRef.current?.(poi);
      };

      let downX = 0;
      let downY = 0;
      let moved = false;

      const onPointerDown = (ev: PointerEvent) => {
        ev.stopPropagation();
        downX = ev.clientX;
        downY = ev.clientY;
        moved = false;
      };
      const onPointerMove = (ev: PointerEvent) => {
        if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 14) {
          moved = true;
        }
      };
      const onPointerUp = (ev: PointerEvent) => {
        ev.stopPropagation();
        if (moved) return;
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        triggerSelect(ev);
      };

      let touchStartX = 0;
      let touchStartY = 0;
      const onTouchStart = (ev: TouchEvent) => {
        ev.stopPropagation();
        const t = ev.touches[0];
        if (t) {
          touchStartX = t.clientX;
          touchStartY = t.clientY;
        }
      };
      const onTouchEnd = (ev: TouchEvent) => {
        ev.stopPropagation();
        const t = ev.changedTouches[0];
        if (t && Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY) > 14) {
          return;
        }
        // No Android Chrome, evitar preventDefault no touchend para não bloquear o ciclo nativo
        const now = Date.now();
        if (now - lastPoiTapTsRef.current < 350) return;
        lastPoiTapTsRef.current = now;
        onSelectPoiPinRef.current?.(poi);
      };

      el.addEventListener('pointerdown', onPointerDown);
      el.addEventListener('pointermove', onPointerMove);
      el.addEventListener('pointerup', onPointerUp);
      el.addEventListener('touchstart', onTouchStart, { passive: true });
      el.addEventListener('touchend', onTouchEnd, { passive: true });
      el.addEventListener('click', triggerSelect);

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([poi.lon, poi.lat])
        .addTo(map);
      const markerRoot = marker.getElement();
      if (markerRoot) {
        markerRoot.style.zIndex = isSelected ? '30' : '20';
        markerRoot.style.pointerEvents = 'auto';
        markerRoot.style.touchAction = 'manipulation';
      }

      poiMarkersRef.current.push(marker);
      bounds.extend([poi.lon, poi.lat]);
    });

    const selectedPoi = poiPins.find((p) => p.id === selectedPoiId);
    if (selectedPoi) {
      userFreePanRef.current = true;
      programmaticMoveRef.current = true;
      map.easeTo({
        center: [selectedPoi.lon, selectedPoi.lat],
        zoom: Math.max(map.getZoom(), 14.5),
        padding: { top: 70, bottom: 320, left: 24, right: 24 },
        duration: 450,
      });
      window.setTimeout(() => {
        programmaticMoveRef.current = false;
      }, 550);
    } else if (!bounds.isEmpty()) {
      userFreePanRef.current = true;
      programmaticMoveRef.current = true;
      map.fitBounds(bounds, {
        padding: { top: 76, bottom: 330, left: 32, right: 32 },
        maxZoom: 14.2,
        pitch: 0,
        bearing: 0,
        duration: 550,
      });
      window.setTimeout(() => {
        programmaticMoveRef.current = false;
      }, 650);
    }
  }, [poiPins, selectedPoiId]);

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

  const isBirdView = mapUi.viewMode === 'BIRD_VIEW';
  const isNight = mapUi.colorScheme === 'NOITE';

  return (
    <div className="h-full w-full relative bg-[#090d16]">
      <div ref={containerRef} className="h-full w-full" />
      {isBirdView && (
        <div
          aria-hidden="true"
          style={{
            background: isNight
              ? 'linear-gradient(180deg, rgba(5,10,22,0.42) 0%, rgba(9,13,22,0.10) 10%, rgba(9,13,22,0) 18%)'
              : 'linear-gradient(180deg, rgba(226,232,240,0.35) 0%, rgba(226,232,240,0.08) 10%, rgba(226,232,240,0) 18%)',
          }}
          className="pointer-events-none absolute inset-x-0 top-0 h-[18%] z-[1]"
        />
      )}
    </div>
  );
};
