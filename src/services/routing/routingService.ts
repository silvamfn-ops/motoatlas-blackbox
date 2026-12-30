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

export async function calculateDeterministicRoute(
  origin: RouteCoordinate,
  destinationQuery: string,
  profile: RiderProfile,
  preference: RoutePreference = 'RAPIDO'
): Promise<ActiveRouteData> {
  let destCoord: RouteCoordinate;
  let destLabel = destinationQuery.trim();

  const directCoord = parseCoordinateQuery(destinationQuery);
  if (directCoord) {
    destCoord = directCoord;
    destLabel = `Ponto no Mapa (${directCoord.lat.toFixed(4)}, ${directCoord.lon.toFixed(4)})`;
  } else {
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

    destCoord = {
      lat: parseFloat(geoData[0].lat),
      lon: parseFloat(geoData[0].lon),
    };
    destLabel = geoData[0].display_name.split(',')[0] || destinationQuery;
  }

  const wantsAvoidMotorway =
    preference === 'SEM_PORTAGENS' || preference === 'NACIONAIS' || preference === 'TOURING';
  const excludeParam = wantsAvoidMotorway ? '&exclude=motorway' : '';
  const alternativesParam = preference === 'TOURING' ? '&alternatives=true' : '';

  const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lon},${origin.lat};${destCoord.lon},${destCoord.lat}?overview=full&geometries=geojson&steps=true${excludeParam}${alternativesParam}`;
  let routeRes = await fetch(osrmUrl);

  // Fallback sem exclude caso o servidor público OSRM não suporte exclude=motorway na zona
  if (!routeRes.ok && excludeParam) {
    routeRes = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${origin.lon},${origin.lat};${destCoord.lon},${destCoord.lat}?overview=full&geometries=geojson&steps=true`
    );
  }
  if (!routeRes.ok) throw new Error('Falha no servidor de rotas OSRM.');

  const routeJson = await routeRes.json();
  const routes = routeJson.routes ?? [];
  const primaryRoute =
    preference === 'TOURING' && routes.length > 1 ? routes[routes.length - 1] : routes[0];
  if (!primaryRoute) throw new Error('Nenhuma rota encontrada.');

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
    id: `route_${Date.now()}`,
    source: 'OSRM',
    originLabel: 'Posição Atual',
    destinationLabel: destLabel,
    roadSummary: majorRoads.join(' • '),
    totalDistanceM,
    baseDurationS,
    calibratedEtaS: applyRiderProfileEtaFactor(baseDurationS, totalDistanceM, profile, preference),
    polyline,
    cumulativeDistancesM,
    steps,
  };
}
