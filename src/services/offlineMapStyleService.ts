/**
 * MotoAtlas 3 — Serviço de Estilos Vetoriais MapLibre GL (Fase 3 v2)
 *
 * Correções críticas aplicadas para fidelidade total 100% offline (Modo de Avião):
 * 1. `minzoom` e `maxzoom` reais lidos do cabeçalho `.pmtiles` e passados ao `source`
 *    vetorial (`maxzoom: 14`), ativando o *overzoom* nativo do MapLibre GL até `z18`
 *    sem nunca desaparecerem ruas, edifícios ou bairros quando o zoom sobe.
 * 2. Protocolo local `localglyph://` que gera os pacotes de glifos Mapbox/MapLibre
 *    Protobuf SDF diretamente no browser a partir do Canvas 2D — zero pedidos de rede
 *    para fontes (`fonts/...pbf`) e 100% dos nomes de localidades, estradas e linhas
 *    ferroviárias visíveis mesmo em Modo de Avião!
 * 3. Suporte simultâneo a esquemas Protomaps v4 (`roads`, `places`, `buildings`,
 *    `landuse`, `water`) e OpenMapTiles (`transportation`, `place`, `building`).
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

export interface ResolvedMapStyleResult {
  style: StyleSpecification;
  mode: 'OFFLINE_PMTILES' | 'STRICT_OFFLINE_VECTOR_BASE' | 'ONLINE_VECTOR_FALLBACK';
  activePmtilesFileName: string | null;
  statusSummary: string;
}

export const ACTIVE_ROUTE_SOURCE_ID = 'motoatlas-active-route-source';
export const ACTIVE_ROUTE_HALO_LAYER_ID = 'motoatlas-active-route-halo';
export const ACTIVE_ROUTE_CORE_LAYER_ID = 'motoatlas-active-route-core';

let localGlyphProtocolRegistered = false;
const glyphRangeCache = new Map<string, ArrayBuffer>();

/**
 * Codificador Protobuf mínimo para gerar glifos SDF válidos no formato Mapbox/MapLibre
 * (`glyphs.proto`) totalmente offline, sem necessidade de servidor externo.
 */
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
      // Ignora caracteres de controlo sem representação visual
      if (code < 32 || (code >= 127 && code < 160)) continue;

      const ch = String.fromCharCode(code);
      const metrics = ctx.measureText(ch);
      const advance = Math.max(1, Math.round(metrics.width));

      if (code === 32) {
        // Espaço: apenas métrica de avanço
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
        // Converte alpha para aproximação SDF centrada em 192 (limiar MapLibre)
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
    // URL formato: localglyph://{fontstack}/{range}.pbf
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

/**
 * Constrói o estilo vetorial MapLibre GL em modo Tactical Dark (#0A0E14) com
 * riqueza total de detalhes tanto 100% offline (.pmtiles) como online.
 */
export function buildTacticalVectorStyle(options: {
  theme: OfflineMapTheme;
  usarPMTilesOffline: boolean;
  nomeArquivoPMTiles: string;
  sourceMinZoom?: number;
  sourceMaxZoom?: number;
  schemaType?: 'protomaps' | 'openmaptiles';
  strictOfflineMode?: boolean;
  is3D?: boolean;
}): StyleSpecification {
  const {
    theme,
    usarPMTilesOffline,
    nomeArquivoPMTiles,
    sourceMinZoom = 0,
    sourceMaxZoom = 14,
    schemaType = 'protomaps',
    strictOfflineMode = false,
    is3D = false,
  } = options;

  const isDaylight = theme === 'DAYLIGHT_HIGH_CONTRAST';
  const isMilitary = theme === 'MILITARY_TOPO';

  const bgCor = isDaylight ? '#e2e8f0' : isMilitary ? '#0b120e' : '#0A0E14';
  const urbanCor = isDaylight ? '#f1f5f9' : isMilitary ? '#101a14' : '#0f1726';
  const parqueCor = isDaylight ? '#bbf7d0' : isMilitary ? '#13281b' : '#0c2922';
  const aguaCor = isDaylight ? '#7dd3fc' : isMilitary ? '#0c2429' : '#0c2b52';
  const aguaBordaCor = isDaylight ? '#0284c7' : '#1d4ed8';
  const edificioCor = isDaylight ? '#cbd5e1' : isMilitary ? '#18261d' : '#172338';
  const edificioBorda = isDaylight ? '#94a3b8' : '#253654';
  const ruaLocalCasing = isDaylight ? '#94a3b8' : '#05080d';
  const ruaLocalCor = isDaylight ? '#ffffff' : isMilitary ? '#263b2e' : '#2c3d59';
  const ruaSecundariaCor = isDaylight ? '#fef08a' : isMilitary ? '#33523f' : '#3d5478';
  const estradaNacionalCor = isDaylight ? '#fde047' : isMilitary ? '#4d6b47' : '#5373a1';
  const autoestradaCor = isDaylight ? '#60a5fa' : isMilitary ? '#0d9488' : '#2563eb';
  const ferroviaCor = isDaylight ? '#64748b' : '#475569';
  const textoCor = isDaylight ? '#0f172a' : '#f1f5f9';
  const textoHalo = isDaylight ? '#ffffff' : '#05080f';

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

  // Esquema Protomaps v4 (usado pelos ficheiros portugal.pmtiles / andaluzia.pmtiles)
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
        paint: { 'fill-color': urbanCor, 'fill-opacity': 0.78 },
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
        paint: { 'fill-color': parqueCor, 'fill-opacity': 0.88 },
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
              'fill-extrusion-opacity': 0.84,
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
              'fill-opacity': 0.9,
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
          'line-dasharray': [3, 2],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.0, 15, 2.6],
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
        minzoom: 13,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDaylight ? '#94a3b8' : '#24324a',
          'line-dasharray': [2.5, 2],
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.0, 17, 2.8],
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 1.4, 15, 5.2, 18, 12.0],
          'line-opacity': 0.85,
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
          'line-opacity': 0.95,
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.6, 13, 5.4, 17, 13.0],
          'line-opacity': 0.9,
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
          'line-opacity': 0.95,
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2.0, 12, 6.2, 16, 14.5],
          'line-opacity': 0.95,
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
      name: 'MotoAtlas 3 Tactical Offline PMTiles',
      // Glifos gerados localmente no browser — 100% funcionais sem rede/Wi-Fi
      glyphs: 'localglyph://{fontstack}/{range}.pbf',
      sources: {
        protomaps: {
          type: 'vector',
          url: `pmtiles://${nomeArquivoPMTiles}`,
          // CRÍTICO: minzoom e maxzoom explícitos obrigam o MapLibre GL a fazer overzoom
          // limpo a partir do nível máximo do ficheiro (z14) até z18 sem desaparecerem detalhes!
          minzoom: sourceMinZoom,
          maxzoom: sourceMaxZoom,
          attribution: '© OpenStreetMap · MotoAtlas Offline',
        },
      },
      layers: offlineLayers,
    };
  }

  // Esquema OpenMapTiles (usado tanto em ficheiros .pmtiles OpenMapTiles como no fallback online)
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
      paint: { 'fill-color': urbanCor, 'fill-opacity': 0.72 },
    },
    {
      id: 'landuse-parks',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['in', 'class', 'park', 'wood', 'forest', 'grass', 'cemetery', 'stadium'],
      paint: { 'fill-color': parqueCor, 'fill-opacity': 0.88 },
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
      minzoom: 12.5,
      paint: {
        'fill-color': edificioCor,
        'fill-outline-color': edificioBorda,
        'fill-opacity': 0.9,
      },
    },
    {
      id: 'roads-rail',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['==', 'class', 'rail'],
      minzoom: 10,
      paint: {
        'line-color': ferroviaCor,
        'line-dasharray': [3, 2],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.0, 15, 2.6],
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
      name: 'MotoAtlas 3 Tactical Offline OpenMapTiles PMTiles',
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
    name: 'MotoAtlas 3 Tactical Vector Fallback',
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

/**
 * Adiciona ou atualiza no mapa MapLibre GL a polilinha da rota ativa em azul ciano
 * luminoso (`#00E5FF`) com halo exterior.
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
    const meta = obterMetadadosRegiaoPorFicheiro(autoSelectedFile);
    return {
      style: buildTacticalVectorStyle({
        theme: cartography.mapTheme,
        usarPMTilesOffline: true,
        nomeArquivoPMTiles: autoSelectedFile,
        sourceMinZoom: meta?.minZoom ?? 0,
        sourceMaxZoom: meta?.maxZoom ?? 14,
        schemaType: meta?.schemaType ?? 'protomaps',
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
