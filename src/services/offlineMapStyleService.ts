/**
 * MotoAtlas 3 — Serviço de Estilos Vetoriais MapLibre GL (Fase 3)
 * Portado do MotoAtlas Solo 2 e refinado para o visual Tactical Dark (#0A0E14)
 * com suporte a polilinha de rota ativa em azul ciano luminoso (#00E5FF) e halo.
 *
 * Premissas Inegociáveis cumpridas:
 * - Zero dependências de API keys proprietárias (CARTO/Mapbox).
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8.
 * - Utiliza `pmtiles://<nomeFicheiro>` diretamente registado no `Protocol` do `pmtiles`.
 */

import type * as maplibregl from 'maplibre-gl';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { MotoAtlasSettings, OfflineMapTheme } from '../types/settings';
import {
  getNomeArquivoPMTilesAtivo,
  inicializarProtocoloPMTiles,
  isPMTilesOfflineAtivo,
  selecionarArquivoRegiaoParaPosicao,
} from './offlineMapStorageService';

export interface ResolvedMapStyleResult {
  style: StyleSpecification;
  mode: 'OFFLINE_PMTILES' | 'STRICT_OFFLINE_VECTOR_BASE' | 'ONLINE_VECTOR_FALLBACK';
  activePmtilesFileName: string | null;
  statusSummary: string;
}

export const ACTIVE_ROUTE_SOURCE_ID = 'motoatlas-active-route-source';
export const ACTIVE_ROUTE_HALO_LAYER_ID = 'motoatlas-active-route-halo';
export const ACTIVE_ROUTE_CORE_LAYER_ID = 'motoatlas-active-route-core';

export async function ensurePmtilesProtocol(
  maplibreglMod: typeof maplibregl
): Promise<boolean> {
  const restored = await inicializarProtocoloPMTiles(maplibreglMod);
  return restored.length > 0 || true;
}

/**
 * Constrói o estilo vetorial MapLibre GL em modo Tactical Dark (inspirado no Solo 2
 * e no mockup alvo), usando os pacotes `.pmtiles` locais ou o fallback vetorial OpenFreeMap.
 */
export function buildTacticalVectorStyle(options: {
  theme: OfflineMapTheme;
  usarPMTilesOffline: boolean;
  nomeArquivoPMTiles: string;
  strictOfflineMode?: boolean;
  is3D?: boolean;
}): StyleSpecification {
  const {
    theme,
    usarPMTilesOffline,
    nomeArquivoPMTiles,
    strictOfflineMode = false,
    is3D = false,
  } = options;

  const isDaylight = theme === 'DAYLIGHT_HIGH_CONTRAST';
  const isMilitary = theme === 'MILITARY_TOPO';

  const bgCor = isDaylight ? '#e2e8f0' : isMilitary ? '#0b120e' : '#0A0E14';
  const urbanCor = isDaylight ? '#f1f5f9' : isMilitary ? '#101a14' : '#0f1623';
  const parqueCor = isDaylight ? '#bbf7d0' : isMilitary ? '#13281b' : '#0b221e';
  const aguaCor = isDaylight ? '#7dd3fc' : isMilitary ? '#0c2429' : '#0c2647';
  const aguaBordaCor = isDaylight ? '#0284c7' : '#1d4ed8';
  const edificioCor = isDaylight ? '#cbd5e1' : isMilitary ? '#18261d' : '#151e2e';
  const ruaLocalCasing = isDaylight ? '#94a3b8' : '#05080d';
  const ruaLocalCor = isDaylight ? '#ffffff' : isMilitary ? '#23362a' : '#243044';
  const ruaSecundariaCor = isDaylight ? '#fef08a' : isMilitary ? '#2f4938' : '#33445e';
  const estradaNacionalCor = isDaylight ? '#fde047' : isMilitary ? '#4d6b47' : '#475e7e';
  const autoestradaCor = isDaylight ? '#60a5fa' : isMilitary ? '#0d9488' : '#1e4976';
  const textoCor = isDaylight ? '#0f172a' : '#e2e8f0';
  const textoHalo = isDaylight ? '#ffffff' : '#06090f';

  // Modo 100% Offline sem nenhum pacote .pmtiles instalado ainda: grelha tática limpa sem chamadas de rede
  if (!usarPMTilesOffline && strictOfflineMode) {
    return {
      version: 8,
      name: 'MotoAtlas 3 Tactical Grid (Strict Offline)',
      sources: {},
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: { 'background-color': bgCor },
        },
      ],
    };
  }

  // Modo Offline .pmtiles (padrão MotoAtlas Solo 2)
  if (usarPMTilesOffline) {
    const roadKind: any = ['coalesce', ['get', 'kind'], ['get', 'pmap:kind'], ['get', 'class']];
    const landuseKind: any = ['coalesce', ['get', 'kind'], ['get', 'pmap:kind'], ['get', 'class']];

    const offlineLayers: LayerSpecification[] = [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': bgCor },
      },
      {
        id: 'landuse-urban',
        type: 'fill',
        source: 'protomaps',
        'source-layer': 'landuse',
        filter: [
          'match',
          landuseKind,
          ['residential', 'urban_area', 'commercial', 'industrial', 'suburb', 'neighbourhood'],
          true,
          false,
        ],
        paint: { 'fill-color': urbanCor, 'fill-opacity': 0.72 },
      },
      {
        id: 'landuse-parks',
        type: 'fill',
        source: 'protomaps',
        'source-layer': 'landuse',
        filter: [
          'match',
          landuseKind,
          ['park', 'forest', 'nature_reserve', 'wood', 'grass', 'cemetery', 'recreation_ground'],
          true,
          false,
        ],
        paint: { 'fill-color': parqueCor, 'fill-opacity': 0.85 },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'protomaps',
        'source-layer': 'water',
        paint: {
          'fill-color': aguaCor,
          'fill-outline-color': aguaBordaCor,
        },
      },
      is3D
        ? ({
            id: 'buildings-3d',
            type: 'fill-extrusion',
            source: 'protomaps',
            'source-layer': 'buildings',
            minzoom: 13.5,
            paint: {
              'fill-extrusion-color': edificioCor,
              'fill-extrusion-height': [
                'interpolate',
                ['linear'],
                ['zoom'],
                13.5,
                0,
                15.0,
                ['coalesce', ['get', 'height'], ['get', 'render_height'], 11],
              ],
              'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
              'fill-extrusion-opacity': 0.78,
            },
          } as LayerSpecification)
        : ({
            id: 'buildings-2d',
            type: 'fill',
            source: 'protomaps',
            'source-layer': 'buildings',
            minzoom: 13.5,
            paint: {
              'fill-color': edificioCor,
              'fill-outline-color': isDaylight ? '#94a3b8' : '#1e293b',
              'fill-opacity': 0.85,
            },
          } as LayerSpecification),
      {
        id: 'roads-path-pedestrian',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        filter: [
          'match',
          roadKind,
          ['path', 'pedestrian', 'footway', 'cycleway', 'steps', 'track'],
          true,
          false,
        ],
        minzoom: 14,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDaylight ? '#94a3b8' : '#1e293b',
          'line-dasharray': [2.5, 2],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.2, 17, 3.2],
        },
      },
      {
        id: 'roads-fallback-all',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        minzoom: 12,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ruaLocalCor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.0, 16, 4.0],
        },
      },
      {
        id: 'roads-minor-casing',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        minzoom: 12.5,
        filter: [
          'match',
          roadKind,
          [
            'minor_road',
            'minor',
            'other',
            'service',
            'residential',
            'unclassified',
            'living_street',
            'track',
          ],
          true,
          false,
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ruaLocalCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12.5, 1.2, 15, 4.2, 18, 10.5],
          'line-opacity': 0.78,
        },
      },
      {
        id: 'roads-minor',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        minzoom: 12.5,
        filter: [
          'match',
          roadKind,
          [
            'minor_road',
            'minor',
            'other',
            'service',
            'residential',
            'unclassified',
            'living_street',
            'track',
          ],
          true,
          false,
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ruaLocalCor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12.5, 0.8, 15, 2.9, 18, 8.2],
          'line-opacity': 0.9,
        },
      },
      {
        id: 'roads-major-casing',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        filter: [
          'match',
          roadKind,
          ['medium_road', 'major_road', 'secondary', 'tertiary', 'primary', 'trunk'],
          true,
          false,
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ruaLocalCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.4, 13, 4.6, 17, 11.5],
          'line-opacity': 0.85,
        },
      },
      {
        id: 'roads-major',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        filter: [
          'match',
          roadKind,
          ['medium_road', 'major_road', 'secondary', 'tertiary', 'primary', 'trunk'],
          true,
          false,
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'case',
            ['match', roadKind, ['major_road', 'primary', 'trunk'], true, false],
            estradaNacionalCor,
            ruaSecundariaCor,
          ],
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.9, 13, 3.2, 17, 9.2],
          'line-opacity': 0.9,
        },
      },
      {
        id: 'roads-highway-casing',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        filter: ['match', roadKind, ['highway', 'motorway'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#04070d',
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.8, 12, 5.2, 16, 13.0],
          'line-opacity': 0.9,
        },
      },
      {
        id: 'roads-highway',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        filter: ['match', roadKind, ['highway', 'motorway'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': autoestradaCor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.1, 12, 3.6, 16, 9.8],
          'line-opacity': 0.92,
        },
      },
      {
        id: 'road-labels',
        type: 'symbol',
        source: 'protomaps',
        'source-layer': 'roads',
        minzoom: 11.5,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 320,
          'text-font': ['Noto Sans Regular'],
          'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name'], ['get', 'ref']],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11.5, 11, 16, 14],
          'text-padding': 8,
          'text-max-angle': 28,
        },
        paint: {
          'text-color': textoCor,
          'text-halo-color': textoHalo,
          'text-halo-width': 2.2,
        },
      },
      {
        id: 'place-labels',
        type: 'symbol',
        source: 'protomaps',
        'source-layer': 'places',
        minzoom: 7,
        layout: {
          'text-font': ['Noto Sans Bold'],
          'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']],
          'text-size': ['interpolate', ['linear'], ['zoom'], 7, 11.5, 13, 16.5],
          'text-padding': 10,
        },
        paint: {
          'text-color': textoCor,
          'text-halo-color': textoHalo,
          'text-halo-width': 2.4,
        },
      },
    ];

    return {
      version: 8,
      name: 'MotoAtlas 3 Tactical Offline PMTiles',
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: {
        protomaps: {
          type: 'vector',
          url: `pmtiles://${nomeArquivoPMTiles}`,
          attribution: '© OpenStreetMap · MotoAtlas Offline',
        },
      },
      layers: offlineLayers,
    };
  }

  // Fallback vetorial gratuito (OpenFreeMap) quando o utilizador ainda não importou nenhum .pmtiles
  const onlineLayers: LayerSpecification[] = [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': bgCor },
    },
    {
      id: 'landuse-residential',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['in', 'class', 'residential', 'suburb', 'commercial', 'industrial'],
      paint: { 'fill-color': urbanCor, 'fill-opacity': 0.65 },
    },
    {
      id: 'landuse-parks',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['in', 'class', 'park', 'wood', 'forest', 'grass', 'cemetery', 'stadium'],
      paint: { 'fill-color': parqueCor, 'fill-opacity': 0.85 },
    },
    {
      id: 'water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      paint: { 'fill-color': aguaCor, 'fill-outline-color': aguaBordaCor },
    },
    {
      id: 'buildings-2d',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 13.5,
      paint: {
        'fill-color': edificioCor,
        'fill-outline-color': isDaylight ? '#94a3b8' : '#1e293b',
        'fill-opacity': 0.85,
      },
    },
    {
      id: 'roads-minor-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: [
        'in',
        'class',
        'minor',
        'service',
        'track',
        'unclassified',
        'residential',
        'living_street',
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ruaLocalCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.0, 15, 6.8, 18, 14.5],
      },
    },
    {
      id: 'roads-minor',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: [
        'in',
        'class',
        'minor',
        'service',
        'track',
        'unclassified',
        'residential',
        'living_street',
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ruaLocalCor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 15, 4.8, 18, 11.5],
      },
    },
    {
      id: 'roads-secondary',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', 'class', 'secondary', 'tertiary'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ruaSecundariaCor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.9, 14, 3.0, 17, 8.5],
      },
    },
    {
      id: 'roads-primary',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', 'class', 'primary', 'trunk'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': estradaNacionalCor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1.0, 13, 3.4, 16, 9.2],
      },
    },
    {
      id: 'roads-motorway',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['==', 'class', 'motorway'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': autoestradaCor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.2, 12, 3.8, 16, 10.0],
      },
    },
    {
      id: 'road-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'transportation_name',
      minzoom: 12,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 320,
        'text-font': ['Noto Sans Regular'],
        'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name'], ['get', 'ref']],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.5, 16, 13.5],
        'text-padding': 8,
        'text-max-angle': 28,
      },
      paint: {
        'text-color': textoCor,
        'text-halo-color': textoHalo,
        'text-halo-width': 2.0,
      },
    },
    {
      id: 'place-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 7,
      layout: {
        'text-font': ['Noto Sans Bold'],
        'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']],
        'text-size': ['interpolate', ['linear'], ['zoom'], 7, 11.5, 13, 16],
        'text-padding': 10,
      },
      paint: {
        'text-color': textoCor,
        'text-halo-color': textoHalo,
        'text-halo-width': 2.2,
      },
    },
  ];

  return {
    version: 8,
    name: 'MotoAtlas 3 Tactical Vector Fallback',
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        attribution: '© OpenStreetMap · OpenFreeMap Vector',
      },
    },
    layers: onlineLayers,
  };
}

/**
 * Adiciona ou atualiza no mapa MapLibre GL a polilinha da rota ativa em azul ciano
 * luminoso (`#00E5FF`) com halo exterior (fidelidade ao mockup alvo).
 */
export function ensureCyanRouteLayers(
  map: maplibregl.Map,
  routeCoordinates?: Array<[number, number]>
): void {
  const geojsonData: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features:
      routeCoordinates && routeCoordinates.length >= 2
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: routeCoordinates,
              },
            },
          ]
        : [],
  };

  const existingSource = map.getSource(ACTIVE_ROUTE_SOURCE_ID) as
    | maplibregl.GeoJSONSource
    | undefined;

  if (existingSource) {
    existingSource.setData(geojsonData);
  } else {
    map.addSource(ACTIVE_ROUTE_SOURCE_ID, {
      type: 'geojson',
      data: geojsonData,
    });
  }

  if (!map.getLayer(ACTIVE_ROUTE_HALO_LAYER_ID)) {
    map.addLayer({
      id: ACTIVE_ROUTE_HALO_LAYER_ID,
      type: 'line',
      source: ACTIVE_ROUTE_SOURCE_ID,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': '#00E5FF',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 8, 14, 15, 18, 22],
        'line-opacity': 0.28,
        'line-blur': 4,
      },
    });
  }

  if (!map.getLayer(ACTIVE_ROUTE_CORE_LAYER_ID)) {
    map.addLayer({
      id: ACTIVE_ROUTE_CORE_LAYER_ID,
      type: 'line',
      source: ACTIVE_ROUTE_SOURCE_ID,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': '#00E5FF',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 3.5, 14, 6.5, 18, 10],
        'line-opacity': 0.98,
      },
    });
  }
}

export function resolveActiveMapStyle(
  settings: MotoAtlasSettings,
  coords?: [number, number],
  is3D = false
): ResolvedMapStyleResult {
  const { cartography } = settings;
  const strictOffline = Boolean(cartography.strictOfflineMode);
  const preferOffline = cartography.preferOfflinePmtiles !== false;

  const hasLoadedArchives = isPMTilesOfflineAtivo();
  const autoSelectedFile = coords
    ? selecionarArquivoRegiaoParaPosicao(
        coords[1],
        coords[0],
        cartography.activePmtilesFileName
      )
    : cartography.activePmtilesFileName || getNomeArquivoPMTilesAtivo();

  if (hasLoadedArchives && preferOffline && autoSelectedFile) {
    return {
      style: buildTacticalVectorStyle({
        theme: cartography.mapTheme,
        usarPMTilesOffline: true,
        nomeArquivoPMTiles: autoSelectedFile,
        strictOfflineMode: strictOffline,
        is3D,
      }),
      mode: 'OFFLINE_PMTILES',
      activePmtilesFileName: autoSelectedFile,
      statusSummary: `Offline PMTiles (${autoSelectedFile})`,
    };
  }

  if (strictOffline) {
    return {
      style: buildTacticalVectorStyle({
        theme: cartography.mapTheme,
        usarPMTilesOffline: false,
        nomeArquivoPMTiles: 'portugal.pmtiles',
        strictOfflineMode: true,
        is3D,
      }),
      mode: 'STRICT_OFFLINE_VECTOR_BASE',
      activePmtilesFileName: null,
      statusSummary: 'Modo 100% Offline (sem ficheiro .pmtiles importado)',
    };
  }

  return {
    style: buildTacticalVectorStyle({
      theme: cartography.mapTheme,
      usarPMTilesOffline: false,
      nomeArquivoPMTiles: 'portugal.pmtiles',
      strictOfflineMode: false,
      is3D,
    }),
    mode: 'ONLINE_VECTOR_FALLBACK',
    activePmtilesFileName: null,
    statusSummary: 'Vetorial Online (importa um .pmtiles para uso 100% offline)',
  };
}
