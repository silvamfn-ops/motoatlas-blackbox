export interface LatLng {
  lat: number;
  lng: number;
}

export interface RouteProjection {
  snappedPoint: LatLng;
  perpendicularDistanceMeters: number;
  distanceAlongRouteMeters: number;
  segmentIndex: number;
  segmentBearing: number;
}

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Distância Haversine em metros entre dois pontos
 */
export function haversineDistance(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Rumo inicial (0° a 360°) de A para B
 */
export function computeBearing(a: LatLng, b: LatLng): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Diferença angular mínima absoluta (0° a 180°) entre dois rumos
 */
export function angleDifference(bearingA: number, bearingB: number): number {
  const diff = Math.abs(((bearingA - bearingB + 540) % 360) - 180);
  return diff;
}

/**
 * Avança uma distância (m) segundo um rumo (graus) a partir de um ponto
 */
export function destinationPoint(start: LatLng, distanceMeters: number, bearingDeg: number): LatLng {
  const angularDist = distanceMeters / EARTH_RADIUS_M;
  const bearingRad = toRad(bearingDeg);
  const lat1 = toRad(start.lat);
  const lng1 = toRad(start.lng);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDist) +
      Math.cos(lat1) * Math.sin(angularDist) * Math.cos(bearingRad)
  );

  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angularDist) * Math.cos(lat1),
      Math.cos(angularDist) - Math.sin(lat1) * Math.sin(lat2)
    );

  return {
    lat: toDeg(lat2),
    lng: ((toDeg(lng2) + 540) % 360) - 180,
  };
}

/**
 * Projeta ortogonalmente um ponto P numa polilinha de rota (Route-Snapping)
 */
export function projectPointOnRoute(
  point: LatLng,
  routePolyline: LatLng[],
  cumulativeDistances: number[]
): RouteProjection | null {
  if (routePolyline.length < 2) return null;

  let bestDistance = Infinity;
  let bestProjection: RouteProjection | null = null;

  // Projeção planar local (Equirectangular) calibrada à latitude do ponto
  const cosLat = Math.cos(toRad(point.lat));
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * cosLat;

  const px = point.lng * mPerDegLng;
  const py = point.lat * mPerDegLat;

  for (let i = 0; i < routePolyline.length - 1; i++) {
    const a = routePolyline[i];
    const b = routePolyline[i + 1];

    const ax = a.lng * mPerDegLng;
    const ay = a.lat * mPerDegLat;
    const bx = b.lng * mPerDegLng;
    const by = b.lat * mPerDegLat;

    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;

    let t = 0;
    if (abLenSq > 0) {
      t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
      t = Math.max(0, Math.min(1, t));
    }

    const projX = ax + t * abx;
    const projY = ay + t * aby;

    const dx = px - projX;
    const dy = py - projY;
    const distMeters = Math.sqrt(dx * dx + dy * dy);

    if (distMeters < bestDistance) {
      bestDistance = distMeters;
      const snappedLat = projY / mPerDegLat;
      const snappedLng = projX / mPerDegLng;
      const segLength = cumulativeDistances[i + 1] - cumulativeDistances[i];

      bestProjection = {
        snappedPoint: { lat: snappedLat, lng: snappedLng },
        perpendicularDistanceMeters: distMeters,
        distanceAlongRouteMeters: cumulativeDistances[i] + t * segLength,
        segmentIndex: i,
        segmentBearing: computeBearing(a, b),
      };
    }
  }

  return bestProjection;
}
