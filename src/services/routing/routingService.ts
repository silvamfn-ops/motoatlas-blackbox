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
import {
  avaliarRotasComIA,
  extrairPontosAmostragem,
  type DecisaoRotaIA,
  type RotaCandidata,
} from './aiRouteService';
import { detetarPontosNegrosNaRota } from '../data/pontosNegrosPT';
import { avaliarTransitoNaRota } from './trafficService';
import { getAppSettings } from '../db/localDatabase';
import { estimateSmartMotorcycleEta, type RoadCategory, type SmartEtaEstimate } from './habitLearningService';
import { fetchValhallaMotorcycleRoutes } from './valhallaRoutingService';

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

export const GEMINI_API_KEY_STORAGE_KEY = 'motoatlas3_gemini_api_key_v1';

export function resolveConfiguredGeminiApiKey(explicitKey?: string): string {
  if (explicitKey && explicitKey.trim().length > 0) {
    return explicitKey.trim();
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY);
      if (stored && stored.trim().length > 0) {
        return stored.trim();
      }
    }
  } catch {
    // ignora erro de acesso a storage
  }
  const envKey = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  ).env?.VITE_GEMINI_API_KEY;
  return typeof envKey === 'string' ? envKey.trim() : '';
}

export function persistConfiguredGeminiApiKey(apiKey: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const clean = apiKey.trim();
      if (clean) {
        window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
      }
    }
  } catch {
    // ignora erro de quota
  }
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
  aiRecommended?: boolean;
  aiDecision?: DecisaoRotaIA;
  smartEta?: SmartEtaEstimate;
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

function isExpresswayOrHighwayName(roadName?: string): boolean {
  if (!roadName) return false;
  const upper = roadName.trim().toUpperCase();
  return /^(A|IC|IP|VCI|CRIL|CREL|EIXO|2[ªa.]?\s*CIRCULAR)\s*\d*/i.test(upper);
}

function mapOsrmStepToManeuver(
  maneuverType?: string,
  modifier?: string,
  context?: {
    hasDestinations?: boolean;
    prevRoadName?: string;
    nextRoadName?: string;
  }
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

  // Saídas de vias rápidas (IC19, A5, 2.ª Circular, CRIL) muitas vezes vêm no OSRM como 'fork' + 'slight right/left'
  // acompanhadas de placa de destino (`destinations`) ou mudança de via principal.
  if (t === 'fork') {
    const comingFromExpressway = isExpresswayOrHighwayName(context?.prevRoadName);
    const hasExitSignage = Boolean(context?.hasDestinations);
    if (hasExitSignage || comingFromExpressway) {
      if (m.includes('left')) return 'EXIT_LEFT';
      if (m.includes('right')) return 'EXIT_RIGHT';
    }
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
      intersections?: Array<{
        location: [number, number];
        bearings?: number[];
        entry?: boolean[];
        in?: number;
        out?: number;
      }>;
      maneuver: {
        type?: string;
        modifier?: string;
        exit?: number;
        bearing_before?: number;
        bearing_after?: number;
        location: [number, number];
      };
    }>;
  }>;
}

function normalizeRelativeAngle(deg: number): number {
  let a = ((deg + 540) % 360) - 180;
  if (a === -180) a = 180;
  return Math.round(a);
}

function buildOsrmIntersectionContext(
  currentStep: OsrmRouteRaw['legs'][0]['steps'][0],
  nextStep: OsrmRouteRaw['legs'][0]['steps'][0] | undefined,
  mappedType: ManeuverType
): NavigationStep['intersectionContext'] {
  // O diagrama no HUD mostra a manobra NO FIM do segmento atual (transição para nextStep)
  const targetStep = nextStep ?? currentStep;
  const maneuver = targetStep.maneuver;
  const intersections = targetStep.intersections || [];
  const primaryIntersection = intersections[0];

  const bearingBefore =
    typeof maneuver.bearing_before === 'number'
      ? maneuver.bearing_before
      : primaryIntersection &&
          typeof primaryIntersection.in === 'number' &&
          primaryIntersection.bearings
        ? primaryIntersection.bearings[primaryIntersection.in]
        : 0;

  const bearingAfter =
    typeof maneuver.bearing_after === 'number'
      ? maneuver.bearing_after
      : primaryIntersection &&
          typeof primaryIntersection.out === 'number' &&
          primaryIntersection.bearings
        ? primaryIntersection.bearings[primaryIntersection.out]
        : bearingBefore;

  const turnAngleDeg = normalizeRelativeAngle(bearingAfter - bearingBefore);

  if (mappedType === 'ROUNDABOUT') {
    const exitNum = maneuver.exit ?? currentStep.maneuver.exit ?? 1;
    const exitAngles: number[] = [];
    for (const inter of intersections) {
      const bearings = inter.bearings || [];
      const entries = inter.entry || [];
      const inIdx = typeof inter.in === 'number' ? inter.in : -1;
      for (let idx = 0; idx < bearings.length; idx++) {
        if (idx === inIdx) continue;
        if (entries[idx] === true) {
          const rel = normalizeRelativeAngle(bearings[idx] - bearingBefore);
          if (!exitAngles.some((existing) => Math.abs(existing - rel) < 18)) {
            exitAngles.push(rel);
          }
        }
      }
    }

    const totalExits = Math.max(exitNum, exitAngles.length >= 2 ? exitAngles.length : 3);
    const defaultExitAngle =
      exitNum === 1 ? 85 : exitNum === 2 ? 0 : exitNum === 3 ? -85 : -140;
    const chosenAngle =
      exitAngles.length >= exitNum
        ? exitAngles[exitNum - 1]
        : Math.abs(turnAngleDeg) > 10
          ? turnAngleDeg
          : defaultExitAngle;

    const branches =
      exitAngles.length >= 2
        ? exitAngles.map((ang, idx) => ({
            relativeAngleDeg: ang,
            isSelectedRoute: idx === exitNum - 1,
          }))
        : [90, 0, -90, ...(totalExits >= 4 ? [-145] : [])].map((ang, idx) => ({
            relativeAngleDeg: ang,
            isSelectedRoute: idx === exitNum - 1,
          }));

    return {
      branches,
      totalRoundaboutExits: totalExits,
      selectedRoundaboutExit: exitNum,
      roundaboutExitAngleDeg: chosenAngle,
      turnAngleDeg: chosenAngle,
    };
  }

  const branches: Array<{ relativeAngleDeg: number; isSelectedRoute: boolean }> = [];
  if (
    primaryIntersection &&
    Array.isArray(primaryIntersection.bearings) &&
    primaryIntersection.bearings.length >= 2
  ) {
    const inIdx =
      typeof primaryIntersection.in === 'number' ? primaryIntersection.in : -1;
    const outIdx =
      typeof primaryIntersection.out === 'number' ? primaryIntersection.out : -1;

    primaryIntersection.bearings.forEach((b, idx) => {
      if (idx === inIdx) return;
      const rel = normalizeRelativeAngle(b - bearingBefore);
      branches.push({
        relativeAngleDeg: rel,
        isSelectedRoute: idx === outIdx,
      });
    });
  }

  if (!branches.some((b) => b.isSelectedRoute)) {
    branches.push({
      relativeAngleDeg: turnAngleDeg,
      isSelectedRoute: true,
    });
  }

  if (branches.length === 1) {
    if (mappedType === 'EXIT_RIGHT' || mappedType === 'SLIGHT_RIGHT' || mappedType === 'TURN_RIGHT') {
      branches.push({ relativeAngleDeg: 0, isSelectedRoute: false });
    } else if (mappedType === 'EXIT_LEFT' || mappedType === 'SLIGHT_LEFT' || mappedType === 'TURN_LEFT') {
      branches.push({ relativeAngleDeg: 0, isSelectedRoute: false });
    }
  }

  return {
    branches,
    turnAngleDeg,
  };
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

    const prevRaw = i > 0 ? rawSteps[i - 1] : undefined;
    const prevRoadLabel = prevRaw ? (prevRaw.ref || prevRaw.name || '').trim() : '';
    const roadLabel = (s.ref || s.name || '').trim();
    const destLabel = (s.destinations || '')
      .split(/[;,]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .slice(0, 2)
      .join(' / ');

    const mappedManeuverType = mapOsrmStepToManeuver(
      s.maneuver.type,
      s.maneuver.modifier,
      {
        hasDestinations: destLabel.length > 0,
        prevRoadName: prevRoadLabel,
        nextRoadName: roadLabel,
      }
    );

    steps.push({
      index: i,
      maneuverType: mappedManeuverType,
      roundaboutExit: s.maneuver.exit,
      roadName: roadLabel,
      destinationLabel: destLabel || undefined,
      distanceMeters: Math.round(s.distance),
      durationSeconds: Math.round(s.duration),
      geometryStartIndex: startIdx,
      geometryEndIndex: endIdx,
      maneuverLocation: endLoc,
      intersectionContext: buildOsrmIntersectionContext(
        s,
        nextRaw,
        mappedManeuverType
      ),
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

async function fetchOsrmCandidateRoutes(
  origin: RouteCoordinate,
  destination: DestinationPlace,
  profileMeta: RoutingProfileMeta,
  riderMode: 'URBAN' | 'TOURING',
  includeAlternatives = true
): Promise<CalculatedRouteOption[]> {
  const excludeParam =
    profileMeta.id === 'NO_TOLLS'
      ? '&exclude=toll'
      : profileMeta.id === 'NATIONALS' || profileMeta.id === 'TOURING'
        ? '&exclude=motorway'
        : '';

  const url = `https://router.project-osrm.org/route/v1/driving/${origin.lon.toFixed(
    6
  )},${origin.lat.toFixed(6)};${destination.lon.toFixed(
    6
  )},${destination.lat.toFixed(
    6
  )}?overview=full&geometries=geojson&steps=true&alternatives=${
    includeAlternatives ? 'true' : 'false'
  }${excludeParam}`;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 7000);

  const response = await fetch(url, { signal: controller.signal });
  window.clearTimeout(timeoutId);

  if (!response.ok) return [];

  const payload = (await response.json()) as {
    code?: string;
    routes?: OsrmRouteRaw[];
  };

  if (payload.code !== 'Ok' || !payload.routes || payload.routes.length === 0) {
    return [];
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
}

function inferDominantRoadCategory(
  profileId: MotorcycleRoutingProfileId
): RoadCategory {
  if (profileId === 'FAST') return 'HIGHWAY';
  if (profileId === 'TOURING') return 'MOUNTAIN_TWISTY';
  if (profileId === 'NATIONALS') return 'SUBURBAN';
  return 'URBAN';
}

function mapRiderProfileForAi(
  riderMode: 'URBAN' | 'TOURING',
  urbanAgility?: 'CONSERVATIVE' | 'MODERATE' | 'AGILE'
): 'urban' | 'standard' | 'touring' {
  if (riderMode === 'TOURING') return 'touring';
  if (urbanAgility === 'AGILE') return 'urban';
  return 'standard';
}

/**
 * Calcula alternativas de rota e submete-as ao motor inteligente `aiRouteService`
 * (Gemini API + Meteorologia Open-Meteo + Trânsito TomTom + Pontos Negros ANSR),
 * mantendo fallback offline gracioso caso não haja rede.
 */
export async function calculateMotorcycleRoutes(params: {
  origin: RouteCoordinate;
  destination: DestinationPlace;
  selectedProfile: MotorcycleRoutingProfileId;
  riderMode?: 'URBAN' | 'TOURING';
  urbanAgility?: 'CONSERVATIVE' | 'MODERATE' | 'AGILE';
  geminiApiKey?: string;
  tomtomApiKey?: string;
  enableAiEvaluation?: boolean;
}): Promise<CalculatedRouteOption[]> {
  const {
    origin,
    destination,
    selectedProfile,
    riderMode = 'URBAN',
    urbanAgility = 'AGILE',
    geminiApiKey,
    tomtomApiKey = '',
    enableAiEvaluation = true,
  } = params;

  const profileMeta =
    MOTORCYCLE_ROUTING_PROFILES.find((p) => p.id === selectedProfile) ||
    MOTORCYCLE_ROUTING_PROFILES[0];

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return [buildOfflineFallbackRoute(origin, destination, profileMeta)];
  }

  try {
    // 1. Motor Híbrido Primário: Valhalla com perfil dedicado `motorcycle` (inclui rampas, saídas e sinalética)
    let primaryOptions = await fetchValhallaMotorcycleRoutes({
      origin,
      destination,
      profileMeta,
      riderMode,
      includeAlternatives: true,
      timeoutMs: 5500,
    }).catch(() => []);

    // 2. Fallback automático e transparente para OSRM se Valhalla estiver indisponível
    if (primaryOptions.length === 0) {
      primaryOptions = await fetchOsrmCandidateRoutes(
        origin,
        destination,
        profileMeta,
        riderMode,
        true
      );
    }

    if (primaryOptions.length === 0) {
      return [buildOfflineFallbackRoute(origin, destination, profileMeta)];
    }

    let candidateOptions = [...primaryOptions];

    // Se o OSRM devolveu apenas 1 trajeto para o perfil principal, procura uma alternativa
    // complementar (ex.: Sem Portagens vs Rápido) para a IA poder comparar e evitar bloqueios/chuva
    if (candidateOptions.length < 2) {
      const altProfileId: MotorcycleRoutingProfileId =
        selectedProfile === 'FAST' ? 'NO_TOLLS' : 'FAST';
      const altMeta =
        MOTORCYCLE_ROUTING_PROFILES.find((p) => p.id === altProfileId) ||
        MOTORCYCLE_ROUTING_PROFILES[1];

      let secondaryOptions = await fetchValhallaMotorcycleRoutes({
        origin,
        destination,
        profileMeta: altMeta,
        riderMode,
        includeAlternatives: false,
        timeoutMs: 4500,
      }).catch(() => []);

      if (secondaryOptions.length === 0) {
        secondaryOptions = await fetchOsrmCandidateRoutes(
          origin,
          destination,
          altMeta,
          riderMode,
          false
        ).catch(() => []);
      }

      for (const sec of secondaryOptions) {
        const isDistinct = candidateOptions.every(
          (existing) =>
            Math.abs(existing.distanceMeters - sec.distanceMeters) > 350 ||
            existing.summaryText !== sec.summaryText
        );
        if (isDistinct) {
          candidateOptions.push(sec);
        }
      }
    }

    if (!enableAiEvaluation) {
      return candidateOptions;
    }

    const resolvedGeminiKey = resolveConfiguredGeminiApiKey(geminiApiKey);
    const agora = new Date();
    const currentSettings = await getAppSettings().catch(() => null);

    const rotasCandidatasIA: RotaCandidata[] = await Promise.all(
      candidateOptions.map(async (opt, idx) => {
        const latLngCoords: Array<[number, number]> = opt.route.geometry.map(
          (c) => [c.lat, c.lon]
        );
        const pontosNegros = detetarPontosNegrosNaRota(latLngCoords);

        let atrasoTransitoMin = 0;
        let congestionLevel: 0 | 1 | 2 | 3 = 1;
        let incidentesTexto: string[] = [];

        if (tomtomApiKey.trim().length > 0 && latLngCoords.length >= 2) {
          try {
            const resumoTransito = await avaliarTransitoNaRota(
              tomtomApiKey.trim(),
              latLngCoords
            );
            incidentesTexto = resumoTransito.incidentes
              .slice(0, 4)
              .map((inc) => `${inc.tipo}: ${inc.descricao}`);
            atrasoTransitoMin = resumoTransito.atrasoTotalMin;
            if (resumoTransito.nivelFluxo === 'parado') {
              congestionLevel = 3;
            } else if (resumoTransito.nivelFluxo === 'lento') {
              congestionLevel = 2;
            } else if (resumoTransito.nivelFluxo === 'moderado') {
              congestionLevel = 1;
            } else {
              congestionLevel = 0;
            }
          } catch {
            // mantém 0 min de atraso se TomTom falhar
          }
        }

        // Ajusta ETA com base no perfil da mota (malas, passageiro, agilidade) e histórico local de corredores
        if (currentSettings) {
          try {
            const smartEta = await estimateSmartMotorcycleEta({
              origin,
              destination: { lat: destination.lat, lon: destination.lon },
              distanceMeters: opt.distanceMeters,
              theoreticalDurationSeconds: opt.durationSeconds,
              dominantRoadCategory: inferDominantRoadCategory(opt.profileId),
              trafficCongestionLevel: congestionLevel,
              departureDate: agora,
              settings: currentSettings,
            });
            candidateOptions[idx] = {
              ...opt,
              durationSeconds: smartEta.estimatedDurationSeconds,
              smartEta,
              route: {
                ...opt.route,
                totalDurationSeconds: smartEta.estimatedDurationSeconds,
              },
            };
          } catch {
            // mantém duração base se IndexedDB falhar
          }
        }

        const effectiveDurationSec = candidateOptions[idx].durationSeconds;
        const tempoMin = Math.max(1, Math.round(effectiveDurationSec / 60));
        const pontosAmostragem = extrairPontosAmostragem(
          opt.route.geometry.map((c) => ({ lat: c.lat, lng: c.lon })),
          tempoMin,
          agora
        );

        return {
          id: opt.optionId,
          resumo: `${opt.profileLabel} (${opt.summaryText})`,
          distanciaKm: Number((opt.distanceMeters / 1000).toFixed(1)),
          tempoEstimadoMin: tempoMin,
          atrasoTransitoMin,
          temPortagens: opt.profileId === 'FAST',
          indiceSinuosidade: opt.profileId === 'TOURING' ? 0.8 : 0.25,
          incidentes: incidentesTexto,
          pontosNegrosCount: pontosNegros.length,
          pontosNegrosVias: Array.from(
            new Set(pontosNegros.map((pn) => pn.via))
          ),
          pontosAmostragem,
        };
      })
    );

    const decisaoIA = await avaliarRotasComIA(
      resolvedGeminiKey,
      rotasCandidatasIA,
      {
        veiculo: 'mota',
        perfilCondutor: mapRiderProfileForAi(riderMode, urbanAgility),
        timeoutMs: 9000,
      }
    );

    const chosenIdx = candidateOptions.findIndex(
      (opt) => opt.optionId === decisaoIA.rota_escolhida_id
    );

    if (chosenIdx >= 0) {
      const chosenOpt: CalculatedRouteOption = {
        ...candidateOptions[chosenIdx],
        aiRecommended: true,
        aiDecision: decisaoIA,
      };
      const others = candidateOptions.filter((_, idx) => idx !== chosenIdx);
      return [chosenOpt, ...others];
    }

    if (candidateOptions.length > 0) {
      candidateOptions[0] = {
        ...candidateOptions[0],
        aiRecommended: true,
        aiDecision: decisaoIA,
      };
    }

    return candidateOptions;
  } catch {
    return [buildOfflineFallbackRoute(origin, destination, profileMeta)];
  }
}
