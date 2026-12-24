/**
 * MotoAtlas 3 — Serviço de Estilos Vetoriais MapLibre GL (Fase 3 v3)
 *
 * Funcionalidades completas 100% offline (.pmtiles) e online:
 * 1. Quatro Vistas Cartográficas portadas do MotoAtlas Solo 2:
 *    - '2D': Vista plana de navegação tática (pitch 0°).
 *    - '3D_SIMPLES': Perspetiva inclinada intermédia (pitch 45°) com extrusão 3D de edifícios.
 *    - 'BIRD_VIEW': Perspetiva panorâmica de condução (pitch 62°) com horizonte amplo.
 *    - 'CARTA_MILITAR': Estilo topográfico inspirado nas cartas militares 1:25.000 (IGeoE),
 *      com fundo creme/verde-oliva claro, estradas amarelas/alaranjadas com borda,
 *      trilhos/caminhos rurais destacados, linhas de água a azul vivo e edifícios escuros.
 * 2. Protocolo local `localglyph://` que gera glifos SDF diretamente no browser (zero rede).
 * 3. `minzoom` e `maxzoom` reais do `.pmtiles` para overzoom limpo até z18.
 */

import type maplibregl from 'maplibre-gl';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { MotoAtlasSettings, OfflineMapTheme } from '../types/settings';
import {
  getNomeArquivoPMTilesAtivo,
  inicializarProtocoloPMTiles,
  isPMTilesOfflineAtivo,
  obterMetadadosRegiaoPorFicheiro,
  selecionarArquivoRegiaoParaPosicao,
  type MapLibreProtocolRegistrar,
} from './offlineMapStorageService';

export type MapViewMode = '2D' | '3D_SIMPLES' | 'BIRD_VIEW' | 'CARTA_MILITAR';

export interface MapViewCameraPreset {
  id: MapViewMode;
  label: string;
  shortLabel: string;
  pitch: number;
  zoomDelta: number;
  extrudeBuildings: boolean;
}

export const MAP_VIEW_PRESETS: Record<MapViewMode, MapViewCameraPreset> = {
  '2D': {
    id: '2D',
    label: '2D',
    shortLabel: '2D',
    pitch: 0,
    zoomDelta: 0,
    extrudeBuildings: false,
  },
  '3D_SIMPLES': {
    id: '3D_SIMPLES',
    label: '3D Simples',
    shortLabel: '3D',
    pitch: 45,
    zoomDelta: 0.3,
    extrudeBuildings: true,
  },
  BIRD_VIEW: {
    id: 'BIRD_VIEW',
    label: 'Bird View',
    shortLabel: 'Bird',
    pitch: 62,
    zoomDelta: 0.6,
    extrudeBuildings: true,
  },
  CARTA_MILITAR: {
    id: 'CARTA_MILITAR',
    label: 'Carta Militar',
    shortLabel: 'Militar',
    pitch: 0,
    zoomDelta: 0,
    extrudeBuildings: false,
  },
};

export interface ResolvedMapStyleResult {
  style: StyleSpecification;
  mode: 'OFFLINE_PMTILES' | 'STRICT_OFFLINE_VECTOR_BASE' | 'ONLINE_VECTOR_FALLBACK' | 'ONLINE_OPENTOPOMAP_RASTER';
  activePmtilesFileName: string | null;
  statusSummary: string;
}

export const ACTIVE_ROUTE_SOURCE_ID = 'motoatlas-active-route-source';
export const ACTIVE_ROUTE_HALO_LAYER_ID = 'motoatlas-active-route-halo';
export const ACTIVE_ROUTE_CORE_LAYER_ID = 'motoatlas-active-route-core';

let localGlyphProtocolRegistered = false;
const glyphRangeCache = new Map<string, ArrayBuffer>();

function encodeVarint(value: number, out: number[]): void {
  let v = value >>> 0;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
}

function encodeSignedVarint(value: number, out: number[]): void {
  const zigzag = ((value << 1) ^ (value >> 31)) >>> 0;
  encodeVarint(zigzag, out);
}

function encodeBytesField(fieldNumber: number, bytes: Uint8Array, out: number[]): void {
  encodeVarint((fieldNumber << 3) | 2, out);
  encodeVarint(bytes.length, out);
  for (let i = 0; i < bytes.length; i++) {
    out.push(bytes[i]);
  }
}

function encodeVarintField(fieldNumber: number, value: number, out: number[]): void {
  encodeVarint((fieldNumber << 3) | 0, out);
  encodeVarint(value, out);
}

function encodeSintField(fieldNumber: number, value: number, out: number[]): void {
  encodeVarint((fieldNumber << 3) | 0, out);
  encodeSignedVarint(value, out);
}

function buildOfflineGlyphRangePbf(fontstack: string, rangeStr: string): ArrayBuffer {
  const cacheKey = `${fontstack}:${rangeStr}`;
  const cached = glyphRangeCache.get(cacheKey);
  if (cached) return cached;

  const [startStr, endStr] = rangeStr.replace(/\.pbf$/i, '').split('-');
  const start = Math.max(0, parseInt(startStr || '0', 10));
  const end = Math.min(65535, parseInt(endStr || '255', 10));

  const isBold = /bold/i.test(fontstack);
  const fontSize = 24;
  const buffer = 3;
  const canvasSize = 48;

  const canvas = document.createElement('canvas');
  canvas.width = canvasSize;
  canvas.height = canvasSize;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const glyphMessages: Uint8Array[] = [];

  if (ctx) {
    ctx.font = `${isBold ? '700' : '500'} ${fontSize}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';

    for (let code = start; code <= end; code++) {
      if (code < 32 || (code >= 127 && code < 160)) continue;

      const ch = String.fromCharCode(code);
      const metrics = ctx.measureText(ch);
      const advance = Math.max(1, Math.round(metrics.width));

      if (code === 32) {
        const gBytes: number[] = [];
        encodeVarintField(1, code, gBytes);
        encodeVarintField(3, 0, gBytes);
        encodeVarintField(4, 0, gBytes);
        encodeSintField(5, 0, gBytes);
        encodeSintField(6, 0, gBytes);
        encodeVarintField(7, advance, gBytes);
        glyphMessages.push(new Uint8Array(gBytes));
        continue;
      }

      const w = Math.min(canvasSize - buffer * 2, Math.max(1, Math.ceil(metrics.width) + 2));
      const h = fontSize + 6;
      const totalW = w + buffer * 2;
      const totalH = h + buffer * 2;

      ctx.clearRect(0, 0, canvasSize, canvasSize);
      ctx.fillText(ch, buffer + 1, buffer + fontSize - 2);

      const imgData = ctx.getImageData(0, 0, totalW, totalH).data;
      const bitmap = new Uint8Array(totalW * totalH);
      for (let i = 0; i < totalW * totalH; i++) {
        const alpha = imgData[i * 4 + 3];
        bitmap[i] = alpha > 0 ? Math.min(255, 160 + Math.round((alpha / 255) * 95)) : 0;
      }

      const gBytes: number[] = [];
      encodeVarintField(1, code, gBytes);
      encodeBytesField(2, bitmap, gBytes);
      encodeVarintField(3, w, gBytes);
      encodeVarintField(4, h, gBytes);
      encodeSintField(5, 0, gBytes);
      encodeSintField(6, -(fontSize - 5), gBytes);
      encodeVarintField(7, advance, gBytes);
      glyphMessages.push(new Uint8Array(gBytes));
    }
  }

  const fontstackBytes: number[] = [];
  const nameBytes = new TextEncoder().encode(fontstack);
  const rangeBytes = new TextEncoder().encode(`${start}-${end}`);
  encodeBytesField(1, nameBytes, fontstackBytes);
  encodeBytesField(2, rangeBytes, fontstackBytes);
  for (const gm of glyphMessages) {
    encodeBytesField(3, gm, fontstackBytes);
  }

  const rootBytes: number[] = [];
  encodeBytesField(1, new Uint8Array(fontstackBytes), rootBytes);

  const arrayBuffer = new Uint8Array(rootBytes).buffer;
  glyphRangeCache.set(cacheKey, arrayBuffer);
  return arrayBuffer;
}

function ensureLocalGlyphProtocol(registrar?: MapLibreProtocolRegistrar): void {
  if (localGlyphProtocolRegistered) return;
  localGlyphProtocolRegistered = true;

  const target = registrar;
  if (!target?.addProtocol) return;

  target.addProtocol('localglyph', async (params) => {
    const stripped = params.url.replace(/^localglyph:\/\//, '');
    const slashIdx = stripped.lastIndexOf('/');
    const fontstack =
      slashIdx > 0 ? decodeURIComponent(stripped.slice(0, slashIdx)) : 'Noto Sans Regular';
    const rangeFile = slashIdx > 0 ? stripped.slice(slashIdx + 1) : '0-255.pbf';

    const data = buildOfflineGlyphRangePbf(fontstack, rangeFile);
    return { data };
  });
}

export async function ensurePmtilesProtocol(
  maplibreglMod?: MapLibreProtocolRegistrar
): Promise<boolean> {
  ensureLocalGlyphProtocol(maplibreglMod);
  const restored = await inicializarProtocoloPMTiles(maplibreglMod);
  return restored.length > 0 || true;
}

export function buildTacticalVectorStyle(options: {
  theme: OfflineMapTheme;
  viewMode: MapViewMode;
  usarPMTilesOffline: boolean;
  nomeArquivoPMTiles: string;
  sourceMinZoom?: number;
  sourceMaxZoom?: number;
  schemaType?: 'protomaps' | 'openmaptiles';
  strictOfflineMode?: boolean;
}): StyleSpecification {
  const {
    theme,
    viewMode,
    usarPMTilesOffline,
    nomeArquivoPMTiles,
    sourceMinZoom = 0,
    sourceMaxZoom = 14,
    schemaType = 'protomaps',
    strictOfflineMode = false,
  } = options;

  const isCartaMilitar = viewMode === 'CARTA_MILITAR' || theme === 'MILITARY_TOPO';
  const isDaylight = !isCartaMilitar && theme === 'DAYLIGHT_HIGH_CONTRAST';
  const is3D = MAP_VIEW_PRESETS[viewMode].extrudeBuildings;

  // Paleta de cores inspirada nas 3 fotos (Noite Tática, Dia Alto Contraste, Carta Militar IGeoE 1:25k)
  const bgCor = isCartaMilitar ? '#f4f6ee' : isDaylight ? '#e9eef5' : '#0A0E14';
  const urbanCor = isCartaMilitar ? '#e8ebe2' : isDaylight ? '#f8fafc' : '#0f1726';
  const parqueCor = isCartaMilitar ? '#cde69c' : isDaylight ? '#bbf7d0' : '#0c2922';
  const aguaCor = isCartaMilitar ? '#6ec4f5' : isDaylight ? '#7dd3fc' : '#0c2b52';
  const aguaBordaCor = isCartaMilitar ? '#0284c7' : isDaylight ? '#0284c7' : '#1d4ed8';
  const edificioCor = isCartaMilitar ? '#4a524d' : isDaylight ? '#cbd5e1' : '#172338';
  const edificioBorda = isCartaMilitar ? '#272c29' : isDaylight ? '#94a3b8' : '#253654';
  const ruaLocalCasing = isCartaMilitar ? '#57534e' : isDaylight ? '#94a3b8' : '#05080d';
  const ruaLocalCor = isCartaMilitar ? '#ffffff' : isDaylight ? '#ffffff' : '#2c3d59';
  const ruaSecundariaCor = isCartaMilitar ? '#fde047' : isDaylight ? '#fef08a' : '#3d5478';
  const estradaNacionalCor = isCartaMilitar ? '#facc15' : isDaylight ? '#fde047' : '#5373a1';
  const autoestradaCor = isCartaMilitar ? '#f97316' : isDaylight ? '#60a5fa' : '#2563eb';
  const trilhoMilitarCor = isCartaMilitar ? '#57534e' : isDaylight ? '#94a3b8' : '#24324a';
  const ferroviaCor = isCartaMilitar ? '#1e293b' : isDaylight ? '#64748b' : '#475569';
  const textoCor = isCartaMilitar ? '#1e293b' : isDaylight ? '#0f172a' : '#f1f5f9';
  const textoHalo = isCartaMilitar ? '#f8fafc' : isDaylight ? '#ffffff' : '#05080f';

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

  if (usarPMTilesOffline && schemaType === 'protomaps') {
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
          [
            'residential',
            'urban_area',
            'commercial',
            'industrial',
            'suburb',
            'neighbourhood',
            'retail',
            'institutional',
          ],
          true,
          false,
        ],
        paint: { 'fill-color': urbanCor, 'fill-opacity': isCartaMilitar ? 0.85 : 0.78 },
      },
      {
        id: 'landuse-parks',
        type: 'fill',
        source: 'protomaps',
        'source-layer': 'landuse',
        filter: [
          'match',
          landuseKind,
          [
            'park',
            'forest',
            'nature_reserve',
            'wood',
            'grass',
            'cemetery',
            'recreation_ground',
            'pitch',
            'garden',
            'meadow',
          ],
          true,
          false,
        ],
        paint: { 'fill-color': parqueCor, 'fill-opacity': 0.9 },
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
            minzoom: 12.5,
            paint: {
              'fill-extrusion-color': edificioCor,
              'fill-extrusion-height': [
                'interpolate',
                ['linear'],
                ['zoom'],
                12.5,
                0,
                14.5,
                ['coalesce', ['get', 'height'], ['get', 'render_height'], 11],
              ],
              'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
              'fill-extrusion-opacity': 0.85,
            },
          } as LayerSpecification)
        : ({
            id: 'buildings-2d',
            type: 'fill',
            source: 'protomaps',
            'source-layer': 'buildings',
            minzoom: 12.5,
            paint: {
              'fill-color': edificioCor,
              'fill-outline-color': edificioBorda,
              'fill-opacity': isCartaMilitar ? 0.82 : 0.9,
            },
          } as LayerSpecification),
      {
        id: 'roads-rail',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        filter: ['match', roadKind, ['rail', 'railway', 'light_rail', 'subway', 'tram'], true, false],
        minzoom: 10,
        paint: {
          'line-color': ferroviaCor,
          'line-dasharray': isCartaMilitar ? [4, 3] : [3, 2],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 3.2],
        },
      },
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
        minzoom: isCartaMilitar ? 11.5 : 13,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': trilhoMilitarCor,
          'line-dasharray': [2.2, 2],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 1.1, 17, 2.8],
        },
      },
      {
        id: 'roads-fallback-all',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        minzoom: 11,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ruaLocalCor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.0, 15, 3.6, 18, 7.5],
        },
      },
      {
        id: 'roads-minor-casing',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        minzoom: 11.5,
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 1.6, 15, 5.4, 18, 12.2],
          'line-opacity': 0.88,
        },
      },
      {
        id: 'roads-minor',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        minzoom: 11.5,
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 0.9, 15, 3.6, 18, 9.5],
          'line-opacity': 0.96,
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
          'line-color': isCartaMilitar ? '#b45309' : ruaLocalCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.8, 13, 5.8, 17, 13.5],
          'line-opacity': 0.92,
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.1, 13, 3.8, 17, 10.5],
          'line-opacity': 0.98,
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
          'line-color': isCartaMilitar ? '#7c2d12' : '#04070d',
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2.2, 12, 6.5, 16, 15.0],
          'line-opacity': 0.96,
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.3, 12, 4.4, 16, 11.2],
          'line-opacity': 0.98,
        },
      },
      {
        id: 'road-labels',
        type: 'symbol',
        source: 'protomaps',
        'source-layer': 'roads',
        minzoom: 11,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 260,
          'text-font': ['Noto Sans Regular'],
          'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name'], ['get', 'ref']],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 16, 14.5],
          'text-padding': 6,
          'text-max-angle': 30,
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
          'text-size': ['interpolate', ['linear'], ['zoom'], 7, 12, 13, 17],
          'text-padding': 8,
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
      name: `MotoAtlas 3 Offline (${viewMode})`,
      glyphs: 'localglyph://{fontstack}/{range}.pbf',
      sources: {
        protomaps: {
          type: 'vector',
          url: `pmtiles://${nomeArquivoPMTiles}`,
          minzoom: sourceMinZoom,
          maxzoom: sourceMaxZoom,
          attribution: '© OpenStreetMap · MotoAtlas Offline',
        },
      },
      layers: offlineLayers,
    };
  }

  // Esquema OpenMapTiles (PMTiles OpenMapTiles ou Fallback Online)
  const openMapTilesLayers: LayerSpecification[] = [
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
      paint: { 'fill-color': urbanCor, 'fill-opacity': 0.78 },
    },
    {
      id: 'landuse-parks',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['in', 'class', 'park', 'wood', 'forest', 'grass', 'cemetery', 'stadium'],
      paint: { 'fill-color': parqueCor, 'fill-opacity': 0.9 },
    },
    {
      id: 'water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      paint: { 'fill-color': aguaCor, 'fill-outline-color': aguaBordaCor },
    },
    is3D
      ? ({
          id: 'buildings-3d',
          type: 'fill-extrusion',
          source: 'openmaptiles',
          'source-layer': 'building',
          minzoom: 12.5,
          paint: {
            'fill-extrusion-color': edificioCor,
            'fill-extrusion-height': [
              'interpolate',
              ['linear'],
              ['zoom'],
              12.5,
              0,
              14.5,
              ['coalesce', ['get', 'render_height'], 11],
            ],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-opacity': 0.85,
          },
        } as LayerSpecification)
      : ({
          id: 'buildings-2d',
          type: 'fill',
          source: 'openmaptiles',
          'source-layer': 'building',
          minzoom: 12.5,
          paint: {
            'fill-color': edificioCor,
            'fill-outline-color': edificioBorda,
            'fill-opacity': isCartaMilitar ? 0.82 : 0.9,
          },
        } as LayerSpecification),
    {
      id: 'roads-rail',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['==', 'class', 'rail'],
      minzoom: 10,
      paint: {
        'line-color': ferroviaCor,
        'line-dasharray': isCartaMilitar ? [4, 3] : [3, 2],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 3.2],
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 2.0, 15, 6.8, 18, 14.5],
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 1.2, 15, 4.8, 18, 11.5],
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.1, 14, 3.6, 17, 9.5],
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1.2, 13, 4.0, 16, 10.5],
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.4, 12, 4.4, 16, 11.2],
      },
    },
    {
      id: 'road-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'transportation_name',
      minzoom: 11,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 260,
        'text-font': ['Noto Sans Regular'],
        'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name'], ['get', 'ref']],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 16, 14.5],
        'text-padding': 6,
        'text-max-angle': 30,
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
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 7,
      layout: {
        'text-font': ['Noto Sans Bold'],
        'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']],
        'text-size': ['interpolate', ['linear'], ['zoom'], 7, 12, 13, 17],
        'text-padding': 8,
      },
      paint: {
        'text-color': textoCor,
        'text-halo-color': textoHalo,
        'text-halo-width': 2.4,
      },
    },
  ];

  if (usarPMTilesOffline) {
    return {
      version: 8,
      name: `MotoAtlas 3 Offline OpenMapTiles (${viewMode})`,
      glyphs: 'localglyph://{fontstack}/{range}.pbf',
      sources: {
        openmaptiles: {
          type: 'vector',
          url: `pmtiles://${nomeArquivoPMTiles}`,
          minzoom: sourceMinZoom,
          maxzoom: sourceMaxZoom,
          attribution: '© OpenStreetMap · MotoAtlas Offline',
        },
      },
      layers: openMapTilesLayers,
    };
  }

  return {
    version: 8,
    name: `MotoAtlas 3 Online Vector (${viewMode})`,
    glyphs: 'localglyph://{fontstack}/{range}.pbf',
    sources: {
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        attribution: '© OpenStreetMap · OpenFreeMap Vector',
      },
    },
    layers: openMapTilesLayers,
  };
}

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

export function buildOpenTopoMapRasterStyle(): StyleSpecification {
  return {
    version: 8,
    name: 'MotoAtlas 3 OpenTopoMap (Carta Militar Topográfica)',
    glyphs: 'localglyph://{fontstack}/{range}.pbf',
    sources: {
      opentopomap: {
        type: 'raster',
        tiles: [
          'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
          'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
          'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
        ],
        tileSize: 256,
        maxzoom: 17,
        attribution: '© OpenStreetMap contributors, SRTM | Map style: © OpenTopoMap (CC-BY-SA)',
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': '#f4f6ee' },
      },
      {
        id: 'opentopomap-raster-layer',
        type: 'raster',
        source: 'opentopomap',
        paint: {
          'raster-opacity': 1,
        },
      },
    ],
  };
}

export function resolveActiveMapStyle(
  settings: MotoAtlasSettings,
  coords?: [number, number],
  viewMode: MapViewMode = '2D'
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

  const isCartaMilitar =
    viewMode === 'CARTA_MILITAR' || cartography.mapTheme === 'MILITARY_TOPO';
  const isBrowserOnline =
    typeof navigator === 'undefined' ? true : navigator.onLine !== false;

  // Em Vista Militar / Topográfica, carrega os tiles raster reais do OpenTopoMap (com curvas de nível SRTM e simbologia completa),
  // mantendo o fallback automático para o PMTiles vetorial caso o dispositivo esteja offline ou em strictOfflineMode.
  if (isCartaMilitar && !strictOffline && isBrowserOnline) {
    return {
      style: buildOpenTopoMapRasterStyle(),
      mode: 'ONLINE_OPENTOPOMAP_RASTER',
      activePmtilesFileName: null,
      statusSummary: 'Carta Militar Topográfica (OpenTopoMap + SRTM)',
    };
  }

  if (hasLoadedArchives && preferOffline && autoSelectedFile) {
    const meta = obterMetadadosRegiaoPorFicheiro(autoSelectedFile);
    return {
      style: buildTacticalVectorStyle({
        theme: cartography.mapTheme,
        viewMode,
        usarPMTilesOffline: true,
        nomeArquivoPMTiles: autoSelectedFile,
        sourceMinZoom: meta?.minZoom ?? 0,
        sourceMaxZoom: meta?.maxZoom ?? 14,
        schemaType: meta?.schemaType ?? 'protomaps',
        strictOfflineMode: strictOffline,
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
        viewMode,
        usarPMTilesOffline: false,
        nomeArquivoPMTiles: 'portugal.pmtiles',
        strictOfflineMode: true,
      }),
      mode: 'STRICT_OFFLINE_VECTOR_BASE',
      activePmtilesFileName: null,
      statusSummary: 'Modo 100% Offline (sem ficheiro .pmtiles importado)',
    };
  }

  return {
    style: buildTacticalVectorStyle({
      theme: cartography.mapTheme,
      viewMode,
      usarPMTilesOffline: false,
      nomeArquivoPMTiles: 'portugal.pmtiles',
      strictOfflineMode: false,
    }),
    mode: 'ONLINE_VECTOR_FALLBACK',
    activePmtilesFileName: null,
    statusSummary: 'Vetorial Online (importa um .pmtiles para uso 100% offline)',
  };
}
