/**
 * MotoAtlas 3 — Serviço de Pesquisa de Destinos e Cálculo de Rotas de Motociclo (Fase 5B)
 *
 * - Suporta perfis explícitos selecionáveis pelo motociclista:
 *   * `FAST` ("Rápido")
 *   * `NO_TOLLS` ("Rápido sem portagens")
 *   * `NATIONALS` ("Nacionais")
 *   * `TOURING` ("Touring" — curvas e estradas cénicas)
 * - Funciona online (Nominatim + OSRM com passos turn-by-turn reais) e 100% offline
 *   (pesquisa nos favoritos/histórico locais + corredor direto com passos de aproximação
 *   para testes em modo avião ou zonas sem rede).
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8.
 */

import {
  haversineDistanceMeters,
  type ActiveNavigationRoute,
  type ManeuverType,
  type NavigationStep,
  type RouteCoordinate,
} from './navigationEngine';

/**
 * Perfil do motociclista alinhado com `MotoAtlasBlackBoxLog v3.0.0`
 * (`URBAN_RIDER` | `TOURING` | `STANDARD`), mantendo compatibilidade retroativa
 * com literais legados (`URBAN`, `urban`, `touring`, `standard`, `urban_rider`).
 */
export type PerfilCondutorMota =
  | 'URBAN_RIDER'
  | 'TOURING'
  | 'STANDARD'
  | 'URBAN'
  | 'urban_rider'
  | 'touring'
  | 'standard'
  | 'urban';

/**
 * Modo de cálculo de rota alinhado com `routeMode` do `MotoAtlasBlackBoxLog v3.0.0`
 * (`FAST` | `NO_TOLLS` | `NATIONALS` | `TOURING`) com compatibilidade retroativa.
 */
export type BlackBoxRouteMode =
  | 'FAST'
  | 'NO_TOLLS'
  | 'NATIONALS'
  | 'TOURING'
  | 'NORMAL'
  | 'AI_SMART'
  | 'fast'
  | 'no_tolls'
  | 'nationals'
  | 'touring'
  | 'normal'
  | 'ai_smart';

export type MotorcycleRoutingProfileId =
  | 'FAST'
  | 'NO_TOLLS'
  | 'NATIONALS'
  | 'TOURING';

/**
 * Normaliza qualquer variante de perfil de motociclista para o literal canónico
 * exigido pelo `MotoAtlasBlackBoxLog v3.0.0`.
 */
export function normalizeRiderProfileForBlackBox(
  raw?: string | null
): 'URBAN_RIDER' | 'TOURING' | 'STANDARD' {
  const norm = (raw || '').trim().toUpperCase();
  if (norm === 'TOURING') return 'TOURING';
  if (norm === 'STANDARD') return 'STANDARD';
  return 'URBAN_RIDER';
}

/**
 * Normaliza qualquer variante de modo de rota para o literal canónico
 * exigido pelo `MotoAtlasBlackBoxLog v3.0.0`.
 */
export function normalizeRouteModeForBlackBox(
  raw?: string | null
): 'FAST' | 'NO_TOLLS' | 'NATIONALS' | 'TOURING' {
  const norm = (raw || '').trim().toUpperCase();
  if (norm === 'NO_TOLLS' || norm === 'NORMAL') return 'NO_TOLLS';
  if (norm === 'NATIONALS') return 'NATIONALS';
  if (norm === 'TOURING') return 'TOURING';
  return 'FAST';
}

export interface RoutingProfileMeta {
  id: MotorcycleRoutingProfileId;
  label: string;
  shortLabel: string;
  description: string;
  badgeColor: string;
}

export const MOTORCYCLE_ROUTING_PROFILES: RoutingProfileMeta[] = [
  {
    id: 'FAST',
    label: 'Rápido',
    shortLabel: 'Rápido',
    description: 'Trajeto mais direto incluindo autoestradas e vias rápidas.',
    badgeColor: '#00E5FF',
  },
  {
    id: 'NO_TOLLS',
    label: 'Rápido sem portagens',
    shortLabel: 'Sem Portagens',
    description: 'Evita autoestradas com portagem eletrónica ou pórticos.',
    badgeColor: '#10B981',
  },
  {
    id: 'NATIONALS',
    label: 'Nacionais',
    shortLabel: 'Nacionais',
    description: 'Privilegia estradas nacionais e regionais fora de autoestradas.',
    badgeColor: '#F59E0B',
  },
  {
    id: 'TOURING',
    label: 'Touring',
    shortLabel: 'Touring',
    description: 'Estradas secundárias, curvas e percurso cénico de mota.',
    badgeColor: '#A855F7',
  },
];

export interface DestinationPlace {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  isFavorite?: boolean;
  category?: 'FAVORITE' | 'PRESET' | 'SEARCH' | 'MAP_PIN';
}

export interface CalculatedRouteOption {
  optionId: string;
  profileId: MotorcycleRoutingProfileId;
  profileLabel: string;
  summaryText: string;
  distanceMeters: number;
  durationSeconds: number;
  isOfflineFallback: boolean;
  route: ActiveNavigationRoute;
}

const FAVORITES_STORAGE_KEY = 'motoatlas3_saved_destinations_v1';

const BUILTIN_PRESET_DESTINATIONS: DestinationPlace[] = [
  {
    id: 'preset_lisboa_centro',
    name: 'Lisboa — Marquês de Pombal',
    subtitle: 'Centro de Lisboa · Eixo IC19 / A5',
    lat: 38.7253,
    lon: -9.15,
    category: 'PRESET',
  },
  {
    id: 'preset_cabo_da_roca',
    name: 'Cabo da Roca (Sintra)',
    subtitle: 'N247 · Rota Touring Serra & Costa',
    lat: 38.7804,
    lon: -9.4989,
    category: 'PRESET',
  },
  {
    id: 'preset_arrabida',
    name: 'Serra da Arrábida — Portinho',
    subtitle: 'N379-1 · Curvas & Miradouros',
    lat: 38.4819,
    lon: -8.9836,
    category: 'PRESET',
  },
  {
    id: 'preset_milfontes',
    name: 'Vila Nova de Milfontes',
    subtitle: 'Costa Alentejana · IC1 / N120',
    lat: 37.7269,
    lon: -8.7819,
    category: 'PRESET',
  },
];

export function loadSavedDestinations(): DestinationPlace[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [...BUILTIN_PRESET_DESTINATIONS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...BUILTIN_PRESET_DESTINATIONS];
    return parsed as DestinationPlace[];
  } catch {
    return [...BUILTIN_PRESET_DESTINATIONS];
  }
}

export function saveFavoriteDestination(place: DestinationPlace): DestinationPlace[] {
  const current = loadSavedDestinations();
  const filtered = current.filter((item) => item.id !== place.id);
  const next: DestinationPlace[] = [
    { ...place, isFavorite: true, category: 'FAVORITE' as const },
    ...filtered,
  ].slice(0, 20);
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignora
  }
  return next;
}

export function removeSavedDestination(placeId: string): DestinationPlace[] {
  const next = loadSavedDestinations().filter((item) => item.id !== placeId);
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignora
  }
  return next;
}

/**
 * Pesquisa destinos localmente (favoritos/predefinições) e via Nominatim OpenStreetMap
 * quando há ligação de dados, com fallback silencioso caso esteja offline.
 */
export async function searchDestinations(
  query: string,
  nearCoords?: RouteCoordinate
): Promise<DestinationPlace[]> {
  const trimmed = query.trim();
  const saved = loadSavedDestinations();

  if (!trimmed) {
    return saved;
  }

  const lower = trimmed.toLowerCase();
  const localMatches = saved.filter(
    (item) =>
      item.name.toLowerCase().includes(lower) ||
      item.subtitle.toLowerCase().includes(lower)
  );

  // Verifica se o utilizador introduziu coordenadas diretas (ex.: "38.7812, -9.3389")
  const coordMatch = trimmed.match(
    /^(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)$/
  );
  if (coordMatch) {
    const lat = parseFloat(coordMatch[1]);
    const lon = parseFloat(coordMatch[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      return [
        {
          id: `coord_${lat.toFixed(5)}_${lon.toFixed(5)}`,
          name: `Coordenadas GPS (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
          subtitle: 'Destino introduzido por coordenadas',
          lat,
          lon,
          category: 'MAP_PIN',
        },
        ...localMatches,
      ];
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return localMatches;
  }

  try {
    const viewboxParam = nearCoords
      ? `&viewbox=${(nearCoords.lon - 1.5).toFixed(3)},${(
          nearCoords.lat + 1.5
        ).toFixed(3)},${(nearCoords.lon + 1.5).toFixed(3)},${(
          nearCoords.lat - 1.5
        ).toFixed(3)}`
      : '';

    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=pt,es&accept-language=pt-PT&q=${encodeURIComponent(
      trimmed
    )}${viewboxParam}`;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });
    window.clearTimeout(timeoutId);

    if (!response.ok) {
      return localMatches;
    }

    const data = (await response.json()) as Array<{
      place_id: number | string;
      display_name: string;
      name?: string;
      lat: string;
      lon: string;
      type?: string;
    }>;

    const remotePlaces: DestinationPlace[] = data.map((item) => {
      const parts = item.display_name.split(',').map((p) => p.trim());
      const title = item.name && item.name.trim() ? item.name.trim() : parts[0] || trimmed;
      const subtitle = parts.slice(1, 4).join(' · ') || 'Portugal / Espanha';
      return {
        id: `osm_${item.place_id}`,
        name: title,
        subtitle,
        lat: parseFloat(item.lat),
        lon: parseFloat(item.lon),
        category: 'SEARCH',
      };
    });

    // Combina resultados locais sem duplicar
    const merged = [...localMatches];
    for (const remote of remotePlaces) {
      const isDup = merged.some(
        (m) =>
          Math.abs(m.lat - remote.lat) < 0.0008 &&
          Math.abs(m.lon - remote.lon) < 0.0008
      );
      if (!isDup) merged.push(remote);
    }
    return merged;
  } catch {
    return localMatches;
  }
}

function mapOsrmStepToManeuver(
  maneuverType?: string,
  modifier?: string
): ManeuverType {
  const t = (maneuverType || '').toLowerCase();
  const m = (modifier || '').toLowerCase();

  if (t === 'depart') return 'DEPART';
  if (t === 'arrive') return 'ARRIVE';
  if (t === 'roundabout' || t === 'rotary' || t === 'exit roundabout' || t === 'exit rotary') {
    return 'ROUNDABOUT';
  }
  if (t === 'off ramp' || t === 'exit') {
    return m.includes('left') ? 'EXIT_LEFT' : 'EXIT_RIGHT';
  }
  if (t === 'merge') return 'MERGE';

  if (m === 'uturn') return 'UTURN';
  if (m === 'sharp left') return 'SHARP_LEFT';
  if (m === 'left') return 'TURN_LEFT';
  if (m === 'slight left') return 'SLIGHT_LEFT';
  if (m === 'sharp right') return 'SHARP_RIGHT';
  if (m === 'right') return 'TURN_RIGHT';
  if (m === 'slight right') return 'SLIGHT_RIGHT';

  return 'STRAIGHT';
}

interface OsrmRouteRaw {
  distance: number;
  duration: number;
  weight_name?: string;
  geometry: {
    coordinates: Array<[number, number]>;
  };
  legs: Array<{
    summary?: string;
    steps: Array<{
      name?: string;
      ref?: string;
      destinations?: string;
      distance: number;
      duration: number;
      geometry?: {
        coordinates: Array<[number, number]>;
      };
      maneuver: {
        type?: string;
        modifier?: string;
        exit?: number;
        location: [number, number];
      };
    }>;
  }>;
}

function findClosestVertexIndex(
  geometry: RouteCoordinate[],
  target: RouteCoordinate,
  minIndex: number
): number {
  if (geometry.length === 0) return 0;
  let bestIdx = Math.max(0, Math.min(geometry.length - 1, minIndex));
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = bestIdx; i < geometry.length; i++) {
    const d = haversineDistanceMeters(geometry[i], target);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
    if (bestDist < 12 && d > bestDist + 30) {
      break;
    }
  }
  return bestIdx;
}

function buildActiveRouteFromOsrm(
  raw: OsrmRouteRaw,
  profile: RoutingProfileMeta,
  riderMode: 'URBAN' | 'TOURING'
): CalculatedRouteOption {
  const fullGeometry: RouteCoordinate[] = raw.geometry.coordinates.map(
    ([lon, lat]) => ({ lat, lon })
  );

  const rawSteps = raw.legs.flatMap((leg) => leg.steps || []);
  const steps: NavigationStep[] = [];
  let cursorVertexIdx = 0;

  for (let i = 0; i < rawSteps.length; i++) {
    const s = rawSteps[i];
    const nextRaw = rawSteps[i + 1];
    const maneuverLoc: RouteCoordinate = {
      lat: s.maneuver.location[1],
      lon: s.maneuver.location[0],
    };

    const startIdx = findClosestVertexIndex(
      fullGeometry,
      maneuverLoc,
      cursorVertexIdx
    );

    const endLoc: RouteCoordinate = nextRaw
      ? {
          lat: nextRaw.maneuver.location[1],
          lon: nextRaw.maneuver.location[0],
        }
      : fullGeometry[fullGeometry.length - 1] || maneuverLoc;

    const endIdx = nextRaw
      ? findClosestVertexIndex(fullGeometry, endLoc, startIdx)
      : Math.max(startIdx, fullGeometry.length - 1);

    cursorVertexIdx = endIdx;

    const roadLabel = (s.ref || s.name || '').trim();
    const destLabel = (s.destinations || '').split(',')[0]?.trim() || '';

    steps.push({
      index: i,
      maneuverType: mapOsrmStepToManeuver(
        s.maneuver.type,
        s.maneuver.modifier
      ),
      roundaboutExit: s.maneuver.exit,
      roadName: roadLabel,
      destinationLabel: destLabel || undefined,
      distanceMeters: Math.round(s.distance),
      durationSeconds: Math.round(s.duration),
      geometryStartIndex: startIdx,
      geometryEndIndex: endIdx,
      maneuverLocation: endLoc,
    });
  }

  // Fator realista de mota (Urban Rider ganha agilidade em trânsito; Touring privilegia ritmo fluido)
  const riderFactor =
    riderMode === 'URBAN'
      ? 0.88
      : profile.id === 'TOURING'
        ? 1.04
        : 0.95;

  const adjustedDuration = Math.max(60, Math.round(raw.duration * riderFactor));
  const legSummary =
    raw.legs.map((l) => l.summary).filter(Boolean).join(' · ') ||
    profile.description;

  const routeId = `route_${profile.id.toLowerCase()}_${Date.now()}`;

  return {
    optionId: routeId,
    profileId: profile.id,
    profileLabel: profile.label,
    summaryText: legSummary,
    distanceMeters: Math.round(raw.distance),
    durationSeconds: adjustedDuration,
    isOfflineFallback: false,
    route: {
      routeId,
      profileLabel: profile.label,
      geometry: fullGeometry,
      steps,
      totalDistanceMeters: Math.round(raw.distance),
      totalDurationSeconds: adjustedDuration,
    },
  };
}

/**
 * Gera uma rota estruturada offline (interpolada por pontos intermédios) caso o iPhone
 * esteja em modo avião ou sem dados móveis, permitindo validar setas e voz em movimento.
 */
function buildOfflineFallbackRoute(
  origin: RouteCoordinate,
  destination: DestinationPlace,
  profile: RoutingProfileMeta
): CalculatedRouteOption {
  const straightMeters = Math.max(120, haversineDistanceMeters(origin, destination));
  const detourFactor =
    profile.id === 'TOURING' ? 1.28 : profile.id === 'NATIONALS' ? 1.18 : 1.12;
  const totalDist = Math.round(straightMeters * detourFactor);
  const avgSpeedMs = profile.id === 'FAST' ? 21 : profile.id === 'TOURING' ? 15 : 17;
  const totalDuration = Math.max(45, Math.round(totalDist / avgSpeedMs));

  const segmentsCount = 12;
  const geometry: RouteCoordinate[] = [];
  for (let i = 0; i <= segmentsCount; i++) {
    const t = i / segmentsCount;
    const curveOffset =
      profile.id === 'TOURING' ? Math.sin(t * Math.PI) * 0.0025 : 0;
    geometry.push({
      lat: origin.lat + (destination.lat - origin.lat) * t + curveOffset,
      lon: origin.lon + (destination.lon - origin.lon) * t - curveOffset * 0.6,
    });
  }

  const midIdx = Math.floor(segmentsCount / 2);
  const lastIdx = geometry.length - 1;

  const steps: NavigationStep[] = [
    {
      index: 0,
      maneuverType: 'STRAIGHT',
      roadName: profile.label,
      destinationLabel: destination.name,
      distanceMeters: Math.round(totalDist * 0.55),
      durationSeconds: Math.round(totalDuration * 0.55),
      geometryStartIndex: 0,
      geometryEndIndex: midIdx,
      maneuverLocation: geometry[midIdx],
    },
    {
      index: 1,
      maneuverType: 'ARRIVE',
      roadName: destination.name,
      distanceMeters: Math.round(totalDist * 0.45),
      durationSeconds: Math.round(totalDuration * 0.45),
      geometryStartIndex: midIdx,
      geometryEndIndex: lastIdx,
      maneuverLocation: geometry[lastIdx],
    },
  ];

  const routeId = `offline_${profile.id.toLowerCase()}_${Date.now()}`;

  return {
    optionId: routeId,
    profileId: profile.id,
    profileLabel: profile.label,
    summaryText: `Modo Offline · ${destination.name}`,
    distanceMeters: totalDist,
    durationSeconds: totalDuration,
    isOfflineFallback: true,
    route: {
      routeId,
      profileLabel: profile.label,
      geometry,
      steps,
      totalDistanceMeters: totalDist,
      totalDurationSeconds: totalDuration,
    },
  };
}

/**
 * Calcula alternativas de rota para o perfil selecionado e alternativas complementares.
 */
export async function calculateMotorcycleRoutes(params: {
  origin: RouteCoordinate;
  destination: DestinationPlace;
  selectedProfile: MotorcycleRoutingProfileId;
  riderMode?: 'URBAN' | 'TOURING';
}): Promise<CalculatedRouteOption[]> {
  const {
    origin,
    destination,
    selectedProfile,
    riderMode = 'URBAN',
  } = params;

  const profileMeta =
    MOTORCYCLE_ROUTING_PROFILES.find((p) => p.id === selectedProfile) ||
    MOTORCYCLE_ROUTING_PROFILES[0];

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return [buildOfflineFallbackRoute(origin, destination, profileMeta)];
  }

  try {
    const excludeParam =
      selectedProfile === 'NO_TOLLS'
        ? '&exclude=toll'
        : selectedProfile === 'NATIONALS' || selectedProfile === 'TOURING'
          ? '&exclude=motorway'
          : '';

    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lon.toFixed(
      6
    )},${origin.lat.toFixed(6)};${destination.lon.toFixed(
      6
    )},${destination.lat.toFixed(
      6
    )}?overview=full&geometries=geojson&steps=true&alternatives=true${excludeParam}`;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);

    const response = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timeoutId);

    if (!response.ok) {
      return [buildOfflineFallbackRoute(origin, destination, profileMeta)];
    }

    const payload = (await response.json()) as {
      code?: string;
      routes?: OsrmRouteRaw[];
    };

    if (payload.code !== 'Ok' || !payload.routes || payload.routes.length === 0) {
      return [buildOfflineFallbackRoute(origin, destination, profileMeta)];
    }

    return payload.routes.slice(0, 3).map((rawRoute, idx) => {
      const optionProfile =
        idx === 0
          ? profileMeta
          : {
              ...profileMeta,
              id: profileMeta.id,
              label: `${profileMeta.label} (Alt. ${idx + 1})`,
            };
      return buildActiveRouteFromOsrm(rawRoute, optionProfile, riderMode);
    });
  } catch {
    return [buildOfflineFallbackRoute(origin, destination, profileMeta)];
  }
}
