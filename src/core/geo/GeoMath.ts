// src/core/geo/GeoMath.ts

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineDistanceM(a: [number, number], b: [number, number]): number {
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function calculateBearingDeg(from: [number, number], to: [number, number]): number {
  const lat1 = toRad(from[1]);
  const lat2 = toRad(to[1]);
  const dLon = toRad(to[0] - from[0]);

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function buildCumulativeDistances(geometry: [number, number][]): number[] {
  const distances: number[] = new Array(geometry.length).fill(0);
  for (let i = 1; i < geometry.length; i++) {
    distances[i] = distances[i - 1] + haversineDistanceM(geometry[i - 1], geometry[i]);
  }
  return distances;
}

export interface PolylineProjectionResult {
  segmentIndex: number;
  snappedPoint: [number, number];
  distanceAlongRouteM: number;
  crossTrackErrorM: number;
}

export function projectPointOnPolyline(
  point: [number, number],
  geometry: [number, number][],
  cumulativeDistancesM: number[],
  hintSegmentIndex: number = 0
): PolylineProjectionResult {
  if (geometry.length === 0) {
    return {
      segmentIndex: 0,
      snappedPoint: point,
      distanceAlongRouteM: 0,
      crossTrackErrorM: 0,
    };
  }

  if (geometry.length === 1) {
    return {
      segmentIndex: 0,
      snappedPoint: geometry[0],
      distanceAlongRouteM: 0,
      crossTrackErrorM: haversineDistanceM(point, geometry[0]),
    };
  }

  const startIdx = Math.max(0, hintSegmentIndex - 8);
  const endIdx = Math.min(geometry.length - 2, hintSegmentIndex + 45);

  let bestResult = evaluateSegment(point, geometry, cumulativeDistancesM, startIdx);

  for (let i = startIdx + 1; i <= endIdx; i++) {
    const candidate = evaluateSegment(point, geometry, cumulativeDistancesM, i);
    if (candidate.crossTrackErrorM < bestResult.crossTrackErrorM) {
      bestResult = candidate;
    }
  }

  if (bestResult.crossTrackErrorM > 120 && (startIdx > 0 || endIdx < geometry.length - 2)) {
    for (let i = 0; i < geometry.length - 1; i++) {
      if (i >= startIdx && i <= endIdx) continue;
      const candidate = evaluateSegment(point, geometry, cumulativeDistancesM, i);
      if (candidate.crossTrackErrorM < bestResult.crossTrackErrorM) {
        bestResult = candidate;
      }
    }
  }

  return bestResult;
}

function evaluateSegment(
  p: [number, number],
  geometry: [number, number][],
  cumulativeDistancesM: number[],
  segIdx: number
): PolylineProjectionResult {
  const a = geometry[segIdx];
  const b = geometry[segIdx + 1];

  const cosLat = Math.cos(toRad((a[1] + b[1]) * 0.5));
  const ax = a[0] * cosLat;
  const ay = a[1];
  const bx = b[0] * cosLat;
  const by = b[1];
  const px = p[0] * cosLat;
  const py = p[1];

  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;

  let t = 0;
  if (abLenSq > 1e-14) {
    t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
    t = Math.max(0, Math.min(1, t));
  }

  const snappedLon = a[0] + t * (b[0] - a[0]);
  const snappedLat = a[1] + t * (b[1] - a[1]);
  const snappedPoint: [number, number] = [snappedLon, snappedLat];

  const segmentLengthM =
    (cumulativeDistancesM[segIdx + 1] ?? 0) - (cumulativeDistancesM[segIdx] ?? 0);
  const distanceAlongRouteM = (cumulativeDistancesM[segIdx] ?? 0) + t * segmentLengthM;
  const crossTrackErrorM = haversineDistanceM(p, snappedPoint);

  return {
    segmentIndex: segIdx,
    snappedPoint,
    distanceAlongRouteM,
    crossTrackErrorM,
  };
}
