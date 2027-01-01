import { habitLearningService, HabitRoadCategory } from './habitLearningService';
import { detectPoiCategoryFromQuery, searchNearbyMapPois } from '../poiMapSearchService';
import {
  ActiveRouteData,
  ManeuverStep,
  ManeuverType,
  RiderProfile,
  RouteCoordinate,
  RoutePreference,
} from '../../types/state';

const EARTH_RADIUS_M = 6371000;

function haversineMeters(a: RouteCoordinate, b: RouteCoordinate): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function buildCumulativeDistances(polyline: RouteCoordinate[]): number[] {
  const cum: number[] = new Array(polyline.length).fill(0);
  for (let i = 1; i < polyline.length; i++) {
    cum[i] = cum[i - 1] + haversineMeters(polyline[i - 1], polyline[i]);
  }
  return cum;
}

function decodePolyline6(encoded: string): RouteCoordinate[] {
  const coords: RouteCoordinate[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  while (index < encoded.length) {
    let b = 0;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lon += result & 1 ? ~(result >> 1) : result >> 1;

    coords.push({ lat: lat / 1e6, lon: lon / 1e6 });
  }
  return coords;
}

function applyRiderProfileEtaFactor(
  baseDurationS: number,
  distanceM: number,
  profile: RiderProfile,
  preference: RoutePreference
): number {
  const avgSpeedKmh = (distanceM / Math.max(1, baseDurationS)) * 3.6;
  let factor = 1.0;
  if (profile === 'URBAN_RIDER' && avgSpeedKmh < 65) {
    factor = 0.85;
  } else if (profile === 'TOURING' || preference === 'TOURING' || preference === 'NACIONAIS') {
    factor = 0.97;
  }
  return Math.round(baseDurationS * factor);
}

function mapOsrmManeuverType(type: string, modifier?: string): ManeuverType {
  if (type === 'depart') return 'DEPART';
  if (type === 'arrive') return 'ARRIVE';
  if (type === 'roundabout' || type === 'rotary') return 'ROUNDABOUT';
  if (type === 'merge') return 'MERGE';
  if (type === 'off ramp' || type === 'exit roundabout') return 'EXIT';
  if (type === 'fork' || type === 'keep') {
    return modifier?.includes('left') ? 'KEEP_LEFT' : 'KEEP_RIGHT';
  }
  switch (modifier) {
    case 'left':
      return 'TURN_LEFT';
    case 'right':
      return 'TURN_RIGHT';
    case 'slight left':
      return 'SLIGHT_LEFT';
    case 'slight right':
      return 'SLIGHT_RIGHT';
    case 'sharp left':
      return 'SHARP_LEFT';
    case 'sharp right':
      return 'SHARP_RIGHT';
    case 'uturn':
      return 'UTURN';
    default:
      return 'CONTINUE';
  }
}

function mapValhallaManeuverType(type: number): ManeuverType {
  if (type === 1 || type === 2 || type === 3) return 'DEPART';
  if (type === 4 || type === 5 || type === 6) return 'ARRIVE';
  if (type === 27 || type === 28) return 'ROUNDABOUT';
  if (type === 24 || type === 25) return 'MERGE';
  if (type === 16 || type === 17) return 'EXIT';
  if (type === 9 || type === 10 || type === 15) return 'TURN_LEFT';
  if (type === 11 || type === 12 || type === 14) return 'TURN_RIGHT';
  if (type === 13) return 'UTURN';
  return 'CONTINUE';
}

function parseCoordinateQuery(query: string): RouteCoordinate | null {
  const match = query.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lon = parseFloat(match[2]);
  if (Number.isNaN(lat) || Number.isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return null;
  }
  return { lat, lon };
}

function buildDetourWaypoint(
  origin: RouteCoordinate,
  dest: RouteCoordinate,
  side: 1 | -1,
  ratio = 0.16
): RouteCoordinate {
  const midLat = (origin.lat + dest.lat) / 2;
  const midLon = (origin.lon + dest.lon) / 2;
  const dLat = dest.lat - origin.lat;
  const dLon = dest.lon - origin.lon;
  return { lat: midLat - dLon * ratio * side, lon: midLon + dLat * ratio * side };
}

async function fetchValhallaRoute(
  origin: RouteCoordinate,
  dest: RouteCoordinate,
  destLabel: string,
  profile: RiderProfile,
  preference: RoutePreference
): Promise<ActiveRouteData | null> {
  const costingOptions =
    preference === 'RAPIDO'
      ? { use_highways: 1.0, use_tolls: 1.0, shortest: false }
      : preference === 'SEM_PORTAGENS'
      ? { use_highways: 0.65, use_tolls: 0.0, shortest: false }
      : preference === 'NACIONAIS'
      ? { use_highways: 0.05, use_tolls: 0.0, use_tracks: 0.0, shortest: false }
      : {
          use_highways: 0.0,
          use_tolls: 0.0,
          use_tracks: 0.05,
          maneuver_penalty: 12,
        };

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5500);

  try {
    const res = await fetch('https://valhalla1.openstreetmap.de/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        locations: [
          { lat: origin.lat, lon: origin.lon },
          { lat: dest.lat, lon: dest.lon },
        ],
        costing: 'motorcycle',
        costing_options: { motorcycle: costingOptions },
        directions_options: { language: 'pt-PT', units: 'kilometers' },
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const leg = json?.trip?.legs?.[0];
    if (!leg?.shape) return null;

    const polyline = decodePolyline6(leg.shape);
    if (polyline.length < 2) return null;
    const cumulativeDistancesM = buildCumulativeDistances(polyline);
    const totalDistanceM =
      cumulativeDistancesM[cumulativeDistancesM.length - 1] ||
      Math.round((json.trip.summary?.length ?? 0) * 1000);
    const baseDurationS = Math.round(json.trip.summary?.time ?? 0);

    const majorRoads: string[] = [];
    const steps: ManeuverStep[] = (leg.maneuvers ?? []).map((m: any, idx: number) => {
      const road = Array.isArray(m.street_names) ? m.street_names[0] || '' : '';
      if (road && !majorRoads.includes(road) && majorRoads.length < 3) {
        majorRoads.push(road);
      }
      const polyIdx = Math.min(polyline.length - 1, Math.max(0, m.begin_shape_index ?? 0));
      return {
        index: idx,
        type: mapValhallaManeuverType(m.type),
        instructionRaw: m.instruction || road || 'Seguir em frente',
        roadName: road,
        exitNumber: m.exit_sign?.text ? Number(m.exit_sign.text) || undefined : undefined,
        coordinate: polyline[polyIdx],
        polylineStartIndex: polyIdx,
        polylineEndIndex: Math.min(polyline.length - 1, m.end_shape_index ?? polyIdx),
        distanceFromStartM: cumulativeDistancesM[polyIdx] ?? 0,
        stepDistanceM: Math.round((m.length ?? 0) * 1000),
        stepDurationS: Math.round(m.time ?? 0),
      };
    });

    return {
      id: `route_${preference.toLowerCase()}_${Date.now()}`,
      source: 'VALHALLA',
      preference,
      originLabel: 'Posição Atual',
      destinationLabel: destLabel,
      roadSummary: majorRoads.join(' • ') || preference,
      totalDistanceM,
      baseDurationS,
      calibratedEtaS: applyRiderProfileEtaFactor(baseDurationS, totalDistanceM, profile, preference),
      polyline,
      cumulativeDistancesM,
      steps,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function fetchOsrmRouteWithFallback(
  origin: RouteCoordinate,
  dest: RouteCoordinate,
  destLabel: string,
  profile: RiderProfile,
  preference: RoutePreference,
  referenceDistanceM?: number
): Promise<ActiveRouteData> {
  const wantsAvoidMotorway =
    preference === 'SEM_PORTAGENS' || preference === 'NACIONAIS' || preference === 'TOURING';
  const excludeParam = wantsAvoidMotorway ? '&exclude=motorway' : '';
  const waypoints =
    preference === 'NACIONAIS'
      ? [buildDetourWaypoint(origin, dest, 1, 0.14)]
      : preference === 'TOURING'
      ? [buildDetourWaypoint(origin, dest, -1, 0.22)]
      : [];

  const coordsParam = [origin, ...waypoints, dest]
    .map((c) => `${c.lon},${c.lat}`)
    .join(';');

  const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=geojson&steps=true${excludeParam}`;
  let routeRes = await fetch(osrmUrl);
  if (!routeRes.ok && excludeParam) {
    routeRes = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=geojson&steps=true`
    );
  }
  if (!routeRes.ok) throw new Error('Falha no servidor de rotas OSRM.');

  const routeJson = await routeRes.json();
  let primaryRoute = routeJson.routes?.[0];
  if (!primaryRoute) throw new Error('Nenhuma rota encontrada.');

  if (
    waypoints.length === 0 &&
    referenceDistanceM &&
    Math.abs(primaryRoute.distance - referenceDistanceM) < 800 &&
    (preference === 'NACIONAIS' || preference === 'TOURING')
  ) {
    const altWp = buildDetourWaypoint(
      origin,
      dest,
      preference === 'NACIONAIS' ? 1 : -1,
      preference === 'NACIONAIS' ? 0.15 : 0.23
    );
    const altUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lon},${origin.lat};${altWp.lon},${altWp.lat};${dest.lon},${dest.lat}?overview=full&geometries=geojson&steps=true`;
    const altRes = await fetch(altUrl);
    if (altRes.ok) {
      const altJson = await altRes.json();
      if (altJson.routes?.[0]) primaryRoute = altJson.routes[0];
    }
  }

  const polyline: RouteCoordinate[] = primaryRoute.geometry.coordinates.map(
    ([lon, lat]: [number, number]) => ({ lat, lon })
  );
  const cumulativeDistancesM = buildCumulativeDistances(polyline);

  const steps: ManeuverStep[] = [];
  const majorRoads: string[] = [];
  let runningDistM = 0;
  let polyCursor = 0;

  const legSteps = primaryRoute.legs?.[0]?.steps ?? [];
  legSteps.forEach((rawStep: any, idx: number) => {
    const stepCoord: RouteCoordinate = {
      lat: rawStep.maneuver.location[1],
      lon: rawStep.maneuver.location[0],
    };
    if (rawStep.name && !majorRoads.includes(rawStep.name) && majorRoads.length < 3) {
      majorRoads.push(rawStep.name);
    }
    let bestIdx = polyCursor;
    let bestDist = Infinity;
    for (let i = polyCursor; i < Math.min(polyline.length, polyCursor + 80); i++) {
      const d = haversineMeters(polyline[i], stepCoord);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    polyCursor = bestIdx;

    steps.push({
      index: idx,
      type: mapOsrmManeuverType(rawStep.maneuver.type, rawStep.maneuver.modifier),
      instructionRaw: rawStep.name || 'Seguir em frente',
      roadName: rawStep.name || '',
      exitNumber: rawStep.maneuver.exit,
      coordinate: stepCoord,
      polylineStartIndex: bestIdx,
      polylineEndIndex: bestIdx,
      distanceFromStartM: cumulativeDistancesM[bestIdx] ?? runningDistM,
      stepDistanceM: rawStep.distance ?? 0,
      stepDurationS: rawStep.duration ?? 0,
    });
    runningDistM += rawStep.distance ?? 0;
  });

  const totalDistanceM =
    cumulativeDistancesM[cumulativeDistancesM.length - 1] || primaryRoute.distance;
  const baseDurationS = primaryRoute.duration;

  return {
    id: `route_${preference.toLowerCase()}_${Date.now()}`,
    source: 'OSRM',
    preference,
    originLabel: 'Posição Atual',
    destinationLabel: destLabel,
    roadSummary: majorRoads.join(' • ') || preference,
    totalDistanceM,
    baseDurationS,
    calibratedEtaS: applyRiderProfileEtaFactor(baseDurationS, totalDistanceM, profile, preference),
    polyline,
    cumulativeDistancesM,
    steps,
  };
}

async function resolveDestination(
  destinationQuery: string
): Promise<{ destCoord: RouteCoordinate; destLabel: string }> {
  const directCoord = parseCoordinateQuery(destinationQuery);
  if (directCoord) {
    return {
      destCoord: directCoord,
      destLabel: `Ponto no Mapa (${directCoord.lat.toFixed(4)}, ${directCoord.lon.toFixed(4)})`,
    };
  }
  const geoUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=pt,es&q=${encodeURIComponent(
    destinationQuery
  )}`;
  const geoRes = await fetch(geoUrl, {
    headers: { 'Accept-Language': 'pt-PT' },
  });
  if (!geoRes.ok) throw new Error('Falha na geocodificação do destino.');
  const geoData = await geoRes.json();
  if (!Array.isArray(geoData) || geoData.length === 0) {
    throw new Error('Destino não encontrado.');
  }
  return {
    destCoord: {
      lat: parseFloat(geoData[0].lat),
      lon: parseFloat(geoData[0].lon),
    },
    destLabel: geoData[0].display_name.split(',')[0] || destinationQuery,
  };
}

export async function calculateAllRoutePreferences(
  origin: RouteCoordinate,
  destinationQuery: string,
  profile: RiderProfile,
  selectedPreference: RoutePreference = 'RAPIDO'
): Promise<{
  routesByPref: Partial<Record<RoutePreference, ActiveRouteData>>;
  primaryRoute: ActiveRouteData;
}> {
  const poiCategory = detectPoiCategoryFromQuery(destinationQuery);
  let destCoord: RouteCoordinate;
  let destLabel: string;
  if (poiCategory) {
    const pois = await searchNearbyMapPois({
      category: poiCategory,
      lat: origin.lat,
      lon: origin.lon,
      radiusMeters: 15000,
    });
    const nearest = pois[0];
    if (nearest) {
      destCoord = { lat: nearest.lat, lon: nearest.lon };
      destLabel = nearest.name;
    } else {
      const resolved = await resolveDestination(destinationQuery);
      destCoord = resolved.destCoord;
      destLabel = resolved.destLabel;
    }
  } else {
    const resolved = await resolveDestination(destinationQuery);
    destCoord = resolved.destCoord;
    destLabel = resolved.destLabel;
  }
  const prefs: RoutePreference[] = ['RAPIDO', 'SEM_PORTAGENS', 'NACIONAIS', 'TOURING'];

  const valhallaResults = await Promise.all(
    prefs.map((pref) => fetchValhallaRoute(origin, destCoord, destLabel, profile, pref))
  );

  const routesByPref: Partial<Record<RoutePreference, ActiveRouteData>> = {};
  prefs.forEach((pref, i) => {
    if (valhallaResults[i]) {
      routesByPref[pref] = valhallaResults[i]!;
    }
  });

  if (!routesByPref.RAPIDO) {
    routesByPref.RAPIDO = await fetchOsrmRouteWithFallback(
      origin,
      destCoord,
      destLabel,
      profile,
      'RAPIDO'
    );
  }
  const refDist = routesByPref.RAPIDO.totalDistanceM;

  for (const pref of prefs) {
    if (!routesByPref[pref]) {
      routesByPref[pref] = await fetchOsrmRouteWithFallback(
        origin,
        destCoord,
        destLabel,
        profile,
        pref,
        refDist
      );
    }
  }

  const primaryRoute = routesByPref[selectedPreference] ?? routesByPref.RAPIDO;
  return { routesByPref, primaryRoute };
}

export async function calculateDeterministicRoute(
  origin: RouteCoordinate,
  destinationQuery: string,
  profile: RiderProfile,
  preference: RoutePreference = 'RAPIDO'
): Promise<ActiveRouteData> {
  const { primaryRoute } = await calculateAllRoutePreferences(
    origin,
    destinationQuery,
    profile,
    preference
  );
  return primaryRoute;
}


export async function calibrateRouteEtaSeconds(params: {
  baseDurationS: number;
  profile: 'STANDARD' | 'URBAN_RIDER' | 'TOURING';
  roadCategory?: HabitRoadCategory;
}): Promise<number> {
  const category = params.roadCategory ?? (params.profile === 'URBAN_RIDER' ? 'URBAN' : 'REGIONAL');
  const factor = await habitLearningService.getCalibrationFactor(params.profile, category);
  return Math.round(params.baseDurationS * factor);
}
