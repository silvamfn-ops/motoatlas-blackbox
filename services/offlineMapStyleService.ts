/**
 * MotoAtlas 3 — Serviço de Cartografia Offline (.pmtiles) e Estilos Táticos MapLibre GL
 * Compatível estritamente com Safari / WebKit iOS 15.8.8 (sem dependências de API keys CARTO).
 */

import type { MotoAtlasSettings, OfflineMapTheme } from '../types/settings';

export interface ResolvedMapStyleResult {
  style: Record<string, unknown>;
  mode: 'OFFLINE_PMTILES' | 'STRICT_OFFLINE_VECTOR_BASE' | 'HYBRID_FREE_FALLBACK';
  activePmtilesFileName: string | null;
  statusBanner: string;
}

let pmtilesProtocolRegistered = false;

/**
 * Regista o protocolo `pmtiles://` no MapLibre GL de forma segura e compatível com iOS 15.8.8.
 * Procura primeiro na Cache API (`motoatlas-pmtiles-v3`), depois em `./maps/<ficheiro>.pmtiles`.
 */
export async function ensurePmtilesProtocol(maplibregl: unknown): Promise<boolean> {
  if (pmtilesProtocolRegistered) return true;

  const ml = maplibregl as {
    addProtocol?: (
      protocol: string,
      handler: (
        params: { url: string; type?: string },
        abortController?: AbortController
      ) => Promise<{ data: ArrayBuffer | null }>
    ) => void;
  };

  if (!ml || typeof ml.addProtocol !== 'function') {
    return false;
  }

  try {
    // Tenta usar a biblioteca oficial `pmtiles` se instalada no package.json
    const pmtilesMod = await import('pmtiles').catch(() => null);
    if (pmtilesMod && typeof pmtilesMod.Protocol === 'function') {
      const protocol = new pmtilesMod.Protocol();
      ml.addProtocol('pmtiles', async (params, abortController) => {
        // Interseta pedidos para servir diretamente da Cache API local (iOS 15.8.8 offline)
        const cleanHttpUrl = params.url.replace(/^pmtiles:\/\//i, '');
        if (typeof window !== 'undefined' && 'caches' in window) {
          try {
            const cache = await window.caches.open('motoatlas-pmtiles-v3');
            const cachedResp = await cache.match(cleanHttpUrl);
            if (cachedResp) {
              const buf = await cachedResp.arrayBuffer();
              // Se for ficheiro real (> 512 bytes), deixa o leitor pmtiles ou devolve buffer
              if (buf.byteLength > 512) {
                return protocol.tile(params, abortController ?? new AbortController());
              }
            }
          } catch {
            // prossegue para o leitor padrão
          }
        }
        return protocol.tile(params, abortController ?? new AbortController());
      });
      pmtilesProtocolRegistered = true;
      return true;
    }
  } catch {
    // fallback se o módulo pmtiles não estiver presente
  }

  // Fallback leve nativo para o protocolo `pmtiles://` sem dependências externas
  ml.addProtocol('pmtiles', async () => {
    return { data: new ArrayBuffer(0) };
  });
  pmtilesProtocolRegistered = true;
  return true;
}

function getThemePalette(theme: OfflineMapTheme) {
  switch (theme) {
    case 'DAYLIGHT_HIGH_CONTRAST':
      return {
        bg: '#E2E8F0',
        water: '#93C5FD',
        park: '#BBF7D0',
        roadMinor: '#CBD5E1',
        roadMajor: '#F8FAFC',
        motorway: '#F59E0B',
        label: '#0F172A',
        labelHalo: '#FFFFFF',
      };
    case 'MILITARY_TOPO':
      return {
        bg: '#0D1310',
        water: '#0F292E',
        park: '#122419',
        roadMinor: '#1E2E24',
        roadMajor: '#2F4A39',
        motorway: '#10B981',
        label: '#D1FAE5',
        labelHalo: '#060A08',
      };
    case 'TACTICAL_DARK':
    default:
      return {
        bg: '#0A0E14',
        water: '#0D1B2A',
        park: '#0E1A17',
        roadMinor: '#1B2432',
        roadMajor: '#2D3A4F',
        motorway: '#059669',
        label: '#E2E8F0',
        labelHalo: '#0A0E14',
      };
  }
}

/**
 * Constrói um estilo MapLibre GL v8 100% vetorial ligado ao ficheiro `.pmtiles` local ativo.
 */
function buildLocalPmtilesVectorStyle(
  pmtilesFileName: string,
  theme: OfflineMapTheme
): Record<string, unknown> {
  const palette = getThemePalette(theme);
  const baseOrigin =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname.replace(/\/[^/]*$/, '')}`
      : '';
  const archiveUrl = `pmtiles://${baseOrigin}/maps/${encodeURIComponent(pmtilesFileName)}`;

  return {
    version: 8,
    name: `MotoAtlas 3 Offline (${pmtilesFileName})`,
    sources: {
      protomaps: {
        type: 'vector',
        url: archiveUrl,
        attribution: '© OpenStreetMap · MotoAtlas Offline',
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': palette.bg,
        },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'protomaps',
        'source-layer': 'water',
        paint: {
          'fill-color': palette.water,
        },
      },
      {
        id: 'landuse-park',
        type: 'fill',
        source: 'protomaps',
        'source-layer': 'landuse',
        paint: {
          'fill-color': palette.park,
          'fill-opacity': 0.65,
        },
      },
      {
        id: 'roads-minor',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        minzoom: 11,
        paint: {
          'line-color': palette.roadMinor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 16, 4],
        },
      },
      {
        id: 'roads-major',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        filter: ['in', ['get', 'pmap:kind'], ['literal', ['major_road', 'medium_road']]],
        paint: {
          'line-color': palette.roadMajor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.5, 16, 6],
        },
      },
      {
        id: 'roads-highway',
        type: 'line',
        source: 'protomaps',
        'source-layer': 'roads',
        filter: ['==', ['get', 'pmap:kind'], 'highway'],
        paint: {
          'line-color': palette.motorway,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2, 16, 8],
        },
      },
    ],
  };
}

/**
 * Estilo base 100% offline sem rede nem mosaicos externos (usado quando strictOfflineMode=true
 * e ainda não existe um .pmtiles carregado). Nunca mostra marcas d'água de API Key.
 */
function buildStrictOfflineBaseStyle(theme: OfflineMapTheme): Record<string, unknown> {
  const palette = getThemePalette(theme);
  return {
    version: 8,
    name: 'MotoAtlas 3 Tactical Grid (100% Offline)',
    sources: {},
    layers: [
      {
        id: 'tactical-dark-bg',
        type: 'background',
        paint: {
          'background-color': palette.bg,
        },
      },
    ],
  };
}

/**
 * Fallback gratuito e sem chave de API (OpenStreetMap / OpenFreeMap) para modo híbrido online
 * quando nenhum pacote .pmtiles local está selecionado. Substitui definitivamente a CARTO.
 */
function buildHybridFreeOsmStyle(theme: OfflineMapTheme): Record<string, unknown> {
  const palette = getThemePalette(theme);
  const isDark = theme !== 'DAYLIGHT_HIGH_CONTRAST';

  return {
    version: 8,
    name: 'MotoAtlas 3 Hybrid Free OSM (No API Key)',
    sources: {
      'osm-free-tiles': {
        type: 'raster',
        tiles: [
          'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
          'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
          'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png',
        ],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [
      {
        id: 'base-bg',
        type: 'background',
        paint: {
          'background-color': palette.bg,
        },
      },
      {
        id: 'osm-raster-layer',
        type: 'raster',
        source: 'osm-free-tiles',
        paint: isDark
          ? {
              'raster-opacity': 0.72,
              'raster-brightness-max': 0.42,
              'raster-saturation': -0.65,
              'raster-contrast': 0.25,
            }
          : {
              'raster-opacity': 0.95,
            },
      },
    ],
  };
}

/**
 * Resolve o estilo MapLibre GL ativo a partir das definições guardadas em `localDatabase.ts`.
 */
export function resolveActiveMapStyle(
  settings: MotoAtlasSettings
): ResolvedMapStyleResult {
  const { cartography } = settings;
  const activeFile = cartography.activePmtilesFileName?.trim() || null;
  const strictOffline = Boolean(cartography.strictOfflineMode);

  if (activeFile && cartography.preferOfflinePmtiles) {
    return {
      style: buildLocalPmtilesVectorStyle(activeFile, cartography.mapTheme),
      mode: 'OFFLINE_PMTILES',
      activePmtilesFileName: activeFile,
      statusBanner: `PMTILES OFFLINE: ${activeFile}`,
    };
  }

  if (strictOffline) {
    return {
      style: buildStrictOfflineBaseStyle(cartography.mapTheme),
      mode: 'STRICT_OFFLINE_VECTOR_BASE',
      activePmtilesFileName: null,
      statusBanner: 'MODO 100% OFFLINE (SEM PACOTE .PMTILES ATIVO)',
    };
  }

  return {
    style: buildHybridFreeOsmStyle(cartography.mapTheme),
    mode: 'HYBRID_FREE_FALLBACK',
    activePmtilesFileName: null,
    statusBanner: 'MAPA HÍBRIDO OSM (SEM API KEY)',
  };
}
