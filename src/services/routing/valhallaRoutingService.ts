/**
 * MotoAtlas 3 — Motor de Routing Híbrido Valhalla (Costing `motorcycle`)
 *
 * Calcula rotas dedicadas para motociclos através da API pública Valhalla (OpenStreetMap),
 * utilizando os parâmetros nativos de `costing: "motorcycle"`:
 * - `use_highways`: controla preferência por autoestradas/IC/IP (0.0 a 1.0)
 * - `use_tolls`: controla penalização de portagens (0.0 a 1.0)
 * - `use_trails`: 0.0 (asfalto estrito)
 * - Extração de `maxspeedKmh` e tipologia da via por troço da rota para validação em tempo real.
 *
 * Compatível estritamente com Safari / WebKit iOS 15.8.8 (fetch + AbortController + decoder polyline6).
 */

import type {
  ManeuverType,
  NavigationStep,
  RouteCoordinate,
} from './navigationEngine';
import type {
  CalculatedRouteOption,
  DestinationPlace,
  MotorcycleRoutingProfileId,
  RoutingProfileMeta,
} from './routingService';

declare module './navigationEngine' {
  interface NavigationStep {
    maxspeedKmh?: number;
    speedLimitSource?: 'EXPLICIT' | 'INFERRED';
    highwayTag?: string;
  }

  interface ActiveNavigationRoute {
    segmentSpeedLimitsKmh?: Array<number | null>;
  }
}

const VALHALLA_PUBLIC_ENDPOINTS = [
  'https://valhalla1.openstreetmap.de/route',
];

export function inferPortugueseSpeedLimitFromRoadClass(
  roadClassOrHighway?: string | null,
  roadName?: string | null
): number | null {
  const tag = (roadClassOrHighway || '').trim().toLowerCase();
  const upperName = (roadName || '').trim().toUpperCase();

  if (tag === 'motorway' || /^A\s*\d+/.test(upperName)) {
    return 120;
  }
  if (tag === 'trunk' || /^(IC|IP|VCI|CRIL|CREL)\s*\d*/.test(upperName)) {
    return 100;
  }
  if (
    tag === 'primary' ||
    tag === 'secondary' ||
    tag === 'tertiary' ||
    /^(N|EN|ER|EM|M)\s*\d+/.test(upperName)
  ) {
    return 90;
  }
  if (tag === 'residential' || tag === 'unclassified' || tag === 'service') {
    return 50;
  }
  if (tag === 'living_street') {
    return 30;
  }
  return null;
}

export function decodeValhallaPolyline6(encoded: string): RouteCoordinate[] {
  const coords: RouteCoordinate[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const len = encoded.length;

  while (index < len) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < len);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < len);
    const dLon = result & 1 ? ~(result >> 1) : result >> 1;
    lon += dLon;

    coords.push({
      lat: lat * 1e-6,
      lon: lon * 1e-6,
    });
  }

  return coords;
}

function mapValhallaManeuverType(typeCode?: number): ManeuverType {
  switch (typeCode) {
    case 1:
    case 2:
    case 3:
      return 'DEPART';
    case 4:
    case 5:
    case 6:
      return 'ARRIVE';
    case 7:
    case 8:
      return 'STRAIGHT';
    case 9:
      return 'SLIGHT_RIGHT';
    case 10:
      return 'TURN_RIGHT';
    case 11:
      return 'SHARP_RIGHT';
    case 12:
    case 13:
      return 'UTURN';
    case 14:
      return 'SHARP_LEFT';
    case 15:
      return 'TURN_LEFT';
    case 16:
      return 'SLIGHT_LEFT';
    case 17:
    case 18:
    case 20:
      return 'EXIT_RIGHT';
    case 19:
    case 21:
      return 'EXIT_LEFT';
    case 22:
      return 'STRAIGHT';
    case 23:
      return 'SLIGHT_RIGHT';
    case 24:
      return 'SLIGHT_LEFT';
    case 25:
      return 'MERGE';
    case 26:
    case 27:
      return 'ROUNDABOUT';
    default:
      return 'STRAIGHT';
  }
}

interface ValhallaManeuverRaw {
  type?: number;
  instruction?: string;
  verbal_succinct_transition_instruction?: string;
  street_names?: string[];
  begin_street_names?: string[];
  length?: number; // em km
  time?: number; // em segundos
  begin_shape_index?: number;
  end_shape_index?: number;
  roundabout_exit_count?: number;
  travel_type?: string;
  highway?: boolean;
  speed_limit?: number;
  road_class?: string;
  sign?: {
    exit_number_elements?: Array<{ text?: string }>;
    exit_branch_elements?: Array<{ text?: string }>;
    exit_toward_elements?: Array<{ text?: string }>;
    exit_name_elements?: Array<{ text?: string }>;
  };
}

interface ValhallaLegRaw {
  summary?: {
    length?: number;
    time?: number;
  };
  maneuvers?: ValhallaManeuverRaw[];
  shape?: string;
}

interface ValhallaTripRaw {
  summary?: {
    length?: number;
    time?: number;
  };
  legs?: ValhallaLegRaw[];
}

function buildMotorcycleCostingOptions(
  profileId: MotorcycleRoutingProfileId,
  riderMode: 'URBAN' | 'TOURING'
): Record<string, number | boolean> {
  if (profileId === 'NO_TOLLS') {
    return {
      use_highways: 0.72,
      use_tolls: 0.0,
      use_ferry: 0.2,
      use_trails: 0.0,
      top_speed: riderMode === 'URBAN' ? 115 : 120,
    };
  }
  if (profileId === 'NATIONALS') {
    return {
      use_highways: 0.12,
      use_tolls: 0.0,
      use_ferry: 0.2,
      use_trails: 0.0,
      top_speed: 95,
    };
  }
  if (profileId === 'TOURING') {
    return {
      use_highways: 0.08,
      use_tolls: 0.1,
      use_ferry: 0.3,
      use_trails: 0.05,
      top_speed: 90,
    };
  }
  return {
    use_highways: 1.0,
    use_tolls: 0.85,
    use_ferry: 0.3,
    use_trails: 0.0,
    top_speed: riderMode === 'URBAN' ? 125 : 130,
  };
}

function extractValhallaDestinationLabel(m: ValhallaManeuverRaw): string | undefined {
  const toward = (m.sign?.exit_toward_elements || [])
    .map((el) => (el.text || '').trim())
    .filter(Boolean);
  const branch = (m.sign?.exit_branch_elements || [])
    .map((el) => (el.text || '').trim())
    .filter(Boolean);
  const exitNums = (m.sign?.exit_number_elements || [])
    .map((el) => (el.text || '').trim())
    .filter(Boolean);

  const combined = [...toward, ...branch].slice(0, 2);
  if (combined.length > 0) {
    const prefix = exitNums.length > 0 ? `Saída ${exitNums[0]} · ` : '';
    return `${prefix}${combined.join(' / ')}`;
  }
  if (exitNums.length > 0) {
    return `Saída ${exitNums[0]}`;
  }
  return undefined;
}

function resolveStepSpeedLimitKmh(
  m: ValhallaManeuverRaw,
  roadName: string
): { maxspeedKmh: number | null; source: 'EXPLICIT' | 'INFERRED' | null } {
  if (typeof m.speed_limit === 'number' && m.speed_limit >= 20 && m.speed_limit <= 140) {
    return { maxspeedKmh: Math.round(m.speed_limit), source: 'EXPLICIT' };
  }

  const inferredByTag = inferPortugueseSpeedLimitFromRoadClass(
    m.road_class || (m.highway ? 'motorway' : null),
    roadName
  );
  if (inferredByTag !== null) {
    return { maxspeedKmh: inferredByTag, source: 'INFERRED' };
  }

  // Estima a partir da velocidade média esperada do troço quando não há tag explícita
  const lenKm = m.length ?? 0;
  const timeSec = m.time ?? 0;
  if (lenKm > 0.15 && timeSec > 5) {
    const avgKmh = (lenKm / timeSec) * 3600;
    if (avgKmh >= 98) return { maxspeedKmh: 120, source: 'INFERRED' };
    if (avgKmh >= 78) return { maxspeedKmh: 100, source: 'INFERRED' };
    if (avgKmh >= 56) return { maxspeedKmh: 90, source: 'INFERRED' };
    return { maxspeedKmh: 50, source: 'INFERRED' };
  }

  return { maxspeedKmh: null, source: null };
}

function parseValhallaTripToRouteOption(
  trip: ValhallaTripRaw,
  profileMeta: RoutingProfileMeta,
  riderMode: 'URBAN' | 'TOURING',
  altIndex: number
): CalculatedRouteOption | null {
  const legs = trip.legs || [];
  if (legs.length === 0) return null;

  const fullGeometry: RouteCoordinate[] = [];
  const steps: NavigationStep[] = [];
  const segmentSpeedLimitsKmh: Array<number | null> = [];
  let stepCounter = 0;

  for (const leg of legs) {
    const shapeOffset = fullGeometry.length;
    const legCoords = leg.shape ? decodeValhallaPolyline6(leg.shape) : [];
    fullGeometry.push(...legCoords);

    while (segmentSpeedLimitsKmh.length < Math.max(0, fullGeometry.length - 1)) {
      segmentSpeedLimitsKmh.push(null);
    }

    const maneuvers = leg.maneuvers || [];
    for (let i = 0; i < maneuvers.length; i++) {
      const m = maneuvers[i];
      const beginIdx = Math.min(
        Math.max(0, shapeOffset + (m.begin_shape_index ?? 0)),
        Math.max(0, fullGeometry.length - 1)
      );
      const endIdx = Math.min(
        Math.max(beginIdx, shapeOffset + (m.end_shape_index ?? beginIdx)),
        Math.max(0, fullGeometry.length - 1)
      );

      const roadName = (
        (m.begin_street_names && m.begin_street_names[0]) ||
        (m.street_names && m.street_names[0]) ||
        ''
      ).trim();

      const { maxspeedKmh, source } = resolveStepSpeedLimitKmh(m, roadName);
      for (let segIdx = beginIdx; segIdx < endIdx && segIdx < segmentSpeedLimitsKmh.length; segIdx++) {
        segmentSpeedLimitsKmh[segIdx] = maxspeedKmh;
      }

      const destLabel = extractValhallaDestinationLabel(m);
      const maneuverLoc =
        fullGeometry[endIdx] || fullGeometry[beginIdx] || { lat: 0, lon: 0 };

      const vType = mapValhallaManeuverType(m.type);
      const vExit = m.roundabout_exit_count;
      const defaultTurnDeg =
        vType === 'TURN_RIGHT'
          ? 90
          : vType === 'SHARP_RIGHT'
            ? 135
            : vType === 'SLIGHT_RIGHT' || vType === 'EXIT_RIGHT'
              ? 42
              : vType === 'TURN_LEFT'
                ? -90
                : vType === 'SHARP_LEFT'
                  ? -135
                  : vType === 'SLIGHT_LEFT' || vType === 'EXIT_LEFT'
                    ? -42
                    : vType === 'UTURN'
                      ? 180
                      : 0;

      const valhallaIntersectionContext: NavigationStep['intersectionContext'] =
        vType === 'ROUNDABOUT'
          ? {
              totalRoundaboutExits: Math.max(vExit ?? 1, 3),
              selectedRoundaboutExit: vExit ?? 1,
              roundaboutExitAngleDeg:
                vExit === 1 ? 85 : vExit === 2 ? 0 : vExit === 3 ? -85 : -140,
              turnAngleDeg:
                vExit === 1 ? 85 : vExit === 2 ? 0 : vExit === 3 ? -85 : -140,
              branches: [90, 0, -90, ...(vExit && vExit >= 4 ? [-145] : [])].map(
                (ang, idx) => ({
                  relativeAngleDeg: ang,
                  isSelectedRoute: idx === (vExit ?? 1) - 1,
                })
              ),
            }
          : {
              turnAngleDeg: defaultTurnDeg,
              branches:
                vType === 'EXIT_RIGHT' || vType === 'SLIGHT_RIGHT' || vType === 'TURN_RIGHT'
                  ? [
                      { relativeAngleDeg: 0, isSelectedRoute: false },
                      { relativeAngleDeg: defaultTurnDeg, isSelectedRoute: true },
                    ]
                  : vType === 'EXIT_LEFT' || vType === 'SLIGHT_LEFT' || vType === 'TURN_LEFT'
                    ? [
                        { relativeAngleDeg: 0, isSelectedRoute: false },
                        { relativeAngleDeg: defaultTurnDeg, isSelectedRoute: true },
                      ]
                    : [{ relativeAngleDeg: defaultTurnDeg, isSelectedRoute: true }],
            };

      steps.push({
        index: stepCounter++,
        maneuverType: vType,
        roundaboutExit: vExit,
        roadName,
        destinationLabel: destLabel,
        rawInstruction: m.verbal_succinct_transition_instruction || m.instruction,
        distanceMeters: Math.max(0, Math.round((m.length ?? 0) * 1000)),
        durationSeconds: Math.max(0, Math.round(m.time ?? 0)),
        geometryStartIndex: beginIdx,
        geometryEndIndex: endIdx,
        maneuverLocation: maneuverLoc,
        maxspeedKmh: maxspeedKmh ?? undefined,
        speedLimitSource: source ?? undefined,
        highwayTag: m.road_class || undefined,
        intersectionContext: valhallaIntersectionContext,
      });
    }
  }

  if (fullGeometry.length < 2 || steps.length === 0) return null;

  const totalDistanceMeters = Math.round(
    (trip.summary?.length ?? 0) * 1000
  );
  const rawDurationSeconds = Math.max(60, Math.round(trip.summary?.time ?? 60));
  const riderFactor =
    riderMode === 'URBAN'
      ? 0.88
      : profileMeta.id === 'TOURING'
        ? 1.03
        : 0.95;
  const adjustedDuration = Math.max(60, Math.round(rawDurationSeconds * riderFactor));

  const majorRoads = Array.from(
    new Set(
      steps
        .map((s) => s.roadName)
        .filter((name) => name && name.length >= 2)
    )
  ).slice(0, 3);

  const label =
    altIndex === 0
      ? profileMeta.label
      : `${profileMeta.label} (Alt. ${altIndex + 1})`;
  const routeId = `valhalla_${profileMeta.id.toLowerCase()}_${altIndex}_${Date.now()}`;

  return {
    optionId: routeId,
    profileId: profileMeta.id,
    profileLabel: label,
    summaryText:
      majorRoads.length > 0
        ? `Moto · ${majorRoads.join(' → ')}`
        : profileMeta.description,
    distanceMeters: totalDistanceMeters,
    durationSeconds: adjustedDuration,
    isOfflineFallback: false,
    route: {
      routeId,
      profileLabel: label,
      geometry: fullGeometry,
      steps,
      segmentSpeedLimitsKmh,
      totalDistanceMeters,
      totalDurationSeconds: adjustedDuration,
    },
  };
}

export async function fetchValhallaMotorcycleRoutes(params: {
  origin: RouteCoordinate;
  destination: DestinationPlace;
  profileMeta: RoutingProfileMeta;
  riderMode: 'URBAN' | 'TOURING';
  includeAlternatives?: boolean;
  timeoutMs?: number;
}): Promise<CalculatedRouteOption[]> {
  const {
    origin,
    destination,
    profileMeta,
    riderMode,
    includeAlternatives = true,
    timeoutMs = 5500,
  } = params;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return [];
  }

  const requestBody = {
    locations: [
      { lat: Number(origin.lat.toFixed(6)), lon: Number(origin.lon.toFixed(6)) },
      {
        lat: Number(destination.lat.toFixed(6)),
        lon: Number(destination.lon.toFixed(6)),
      },
    ],
    costing: 'motorcycle',
    costing_options: {
      motorcycle: buildMotorcycleCostingOptions(profileMeta.id, riderMode),
    },
    alternates: includeAlternatives ? 2 : 0,
    language: 'pt-PT',
    directions_options: {
      units: 'kilometers',
    },
  };

  for (const endpoint of VALHALLA_PUBLIC_ENDPOINTS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
      window.clearTimeout(timer);

      if (!response.ok) continue;

      const data = (await response.json()) as {
        trip?: ValhallaTripRaw;
        alternates?: Array<{ trip?: ValhallaTripRaw }>;
      };

      const rawTrips: ValhallaTripRaw[] = [];
      if (data.trip) rawTrips.push(data.trip);
      if (Array.isArray(data.alternates)) {
        for (const alt of data.alternates) {
          if (alt?.trip) rawTrips.push(alt.trip);
        }
      }

      const parsedOptions: CalculatedRouteOption[] = [];
      rawTrips.slice(0, 3).forEach((trip, idx) => {
        const parsed = parseValhallaTripToRouteOption(
          trip,
          profileMeta,
          riderMode,
          idx
        );
        if (parsed) {
          parsedOptions.push(parsed);
        }
      });

      if (parsedOptions.length > 0) {
        return parsedOptions;
      }
    } catch {
      window.clearTimeout(timer);
    }
  }

  return [];
}
