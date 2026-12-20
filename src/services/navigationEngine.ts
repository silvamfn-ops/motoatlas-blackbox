/**
 * MotoAtlas 3 — Motor Matemático de Navegação Turn-by-Turn & Map-Matching Leve (Fase 5 — Secção 2.1)
 *
 * Premissas Inegociáveis cumpridas:
 * - Zero acoplamento com React / `App.tsx`: motor puro em TypeScript com Pub/Sub desacoplado
 *   do ciclo GPS a 1 Hz para evitar re-renders pesados da interface.
 * - Compatibilidade estrita com Safari / WebKit iOS 15.8.8 (matemática pura ES2020, sem dependências externas).
 * - Elimina falsos Off-Route parado (< 5 km/h), suporta substituição atómica de rota recalculada
 *   e avança setas com projeção ortogonal contínua + raio dinâmico R = max(25m, v * 1.8s).
 */

export type ManeuverType =
  | 'DEPART'
  | 'STRAIGHT'
  | 'SLIGHT_LEFT'
  | 'TURN_LEFT'
  | 'SHARP_LEFT'
  | 'SLIGHT_RIGHT'
  | 'TURN_RIGHT'
  | 'SHARP_RIGHT'
  | 'UTURN'
  | 'ROUNDABOUT'
  | 'EXIT_RIGHT'
  | 'EXIT_LEFT'
  | 'MERGE'
  | 'ARRIVE';

export interface RouteCoordinate {
  lat: number;
  lon: number;
}

export interface NavigationStep {
  index: number;
  maneuverType: ManeuverType;
  roundaboutExit?: number;
  roadName: string;
  destinationLabel?: string;
  rawInstruction?: string;
  distanceMeters: number;
  durationSeconds: number;
  geometryStartIndex: number;
  geometryEndIndex: number;
  maneuverLocation: RouteCoordinate;
}

export interface ActiveNavigationRoute {
  routeId: string;
  profileLabel?: string;
  geometry: RouteCoordinate[];
  steps: NavigationStep[];
  totalDistanceMeters: number;
  totalDurationSeconds: number;
}

export interface GpsNavigationSample {
  lat: number;
  lon: number;
  speedKmh: number;
  headingDeg: number | null;
  accuracyMeters?: number | null;
  timestampMs?: number;
}

export interface OrthogonalProjectionResult {
  segmentIndex: number;
  t: number;
  projectedPoint: RouteCoordinate;
  crossTrackDistanceMeters: number;
  distanceAlongRouteMeters: number;
  segmentBearingDeg: number;
}

export interface NavigationHudSnapshot {
  status: 'IDLE' | 'NAVIGATING' | 'OFF_ROUTE' | 'ARRIVED';
  routeId: string | null;
  currentStepIndex: number;
  currentStep: NavigationStep | null;
  nextStep: NavigationStep | null;
  activeArrowType: ManeuverType;
  distanceToManeuverMeters: number;
  remainingRouteDistanceMeters: number;
  remainingRouteDurationSeconds: number;
  dynamicCaptureRadiusMeters: number;
  crossTrackErrorMeters: number;
  isHeadingAligned: boolean;
  headingDeltaDeg: number | null;
  displayRoadName: string;
  nextStepBannerText: string;
  suppressRepeatedRoadNameInVoice: boolean;
  snappedPosition: RouteCoordinate | null;
  snappedBearingDeg: number | null;
  updatedAtMs: number;
}

export type NavigationStateListener = (snapshot: NavigationHudSnapshot) => void;

const EARTH_RADIUS_METERS = 6371000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/** Limite de validação de rumo exigido na Secção 2.1 (±45°) */
export const HEADING_TOLERANCE_DEG = 45;
/** Raio mínimo de captura em metros: R = max(25m, v * 1.8s) */
export const MIN_CAPTURE_RADIUS_METERS = 25;
/** Fator temporal de antecipação do raio de captura (1.8 segundos) */
export const CAPTURE_LOOKAHEAD_SECONDS = 1.8;
/** Limiar de desvio lateral para considerar fora de rota (45 metros) */
export const DEFAULT_OFF_ROUTE_THRESHOLD_METERS = 45;
/** Velocidade mínima para avaliar desvio de rota (evita falsos Off-Route parado) */
export const MIN_OFF_ROUTE_SPEED_KMH = 5;

export function computeDynamicCaptureRadius(speedKmh: number): number {
  const safeSpeedKmh = Number.isFinite(speedKmh) && speedKmh > 0 ? speedKmh : 0;
  const speedMetersPerSecond = safeSpeedKmh / 3.6;
  return Math.max(
    MIN_CAPTURE_RADIUS_METERS,
    speedMetersPerSecond * CAPTURE_LOOKAHEAD_SECONDS
  );
}

export function computeAngularDifferenceDeg(
  angleADeg: number,
  angleBDeg: number
): number {
  const diff = Math.abs(((angleADeg - angleBDeg + 540) % 360) - 180);
  return diff;
}

export function validateHeadingAlignment(
  headingDeg: number | null,
  segmentBearingDeg: number,
  speedKmh: number,
  toleranceDeg: number = HEADING_TOLERANCE_DEG
): { isAligned: boolean; deltaDeg: number | null } {
  if (
    headingDeg === null ||
    !Number.isFinite(headingDeg) ||
    (Number.isFinite(speedKmh) && speedKmh < MIN_OFF_ROUTE_SPEED_KMH)
  ) {
    return { isAligned: true, deltaDeg: null };
  }

  const delta = computeAngularDifferenceDeg(headingDeg, segmentBearingDeg);
  return {
    isAligned: delta <= toleranceDeg,
    deltaDeg: Math.round(delta * 10) / 10,
  };
}

export function haversineDistanceMeters(
  a: RouteCoordinate,
  b: RouteCoordinate
): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLon = (b.lon - a.lon) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function computeSegmentBearingDeg(
  a: RouteCoordinate,
  b: RouteCoordinate
): number {
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const dLon = (b.lon - a.lon) * DEG_TO_RAD;

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const bearing = Math.atan2(y, x) * RAD_TO_DEG;
  return (bearing + 360) % 360;
}

export function projectPointOntoSegment(
  point: RouteCoordinate,
  segStart: RouteCoordinate,
  segEnd: RouteCoordinate
): {
  t: number;
  projectedPoint: RouteCoordinate;
  crossTrackDistanceMeters: number;
  segmentLengthMeters: number;
} {
  const cosLat = Math.cos(point.lat * DEG_TO_RAD);
  const metersPerDegLat = EARTH_RADIUS_METERS * DEG_TO_RAD;
  const metersPerDegLon = metersPerDegLat * Math.max(0.01, cosLat);

  const ax = (segStart.lon - point.lon) * metersPerDegLon;
  const ay = (segStart.lat - point.lat) * metersPerDegLat;
  const bx = (segEnd.lon - point.lon) * metersPerDegLon;
  const by = (segEnd.lat - point.lat) * metersPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const segLenSq = dx * dx + dy * dy;
  const segmentLengthMeters = Math.sqrt(segLenSq);

  if (segLenSq < 1e-6) {
    return {
      t: 0,
      projectedPoint: { lat: segStart.lat, lon: segStart.lon },
      crossTrackDistanceMeters: Math.hypot(ax, ay),
      segmentLengthMeters: 0,
    };
  }

  const rawT = (-ax * dx - ay * dy) / segLenSq;
  const t = Math.max(0, Math.min(1, rawT));

  const projX = ax + t * dx;
  const projY = ay + t * dy;

  return {
    t,
    projectedPoint: {
      lat: point.lat + projY / metersPerDegLat,
      lon: point.lon + projX / metersPerDegLon,
    },
    crossTrackDistanceMeters: Math.hypot(projX, projY),
    segmentLengthMeters,
  };
}

function normalizeRoadIdentifier(roadName?: string): string {
  return (roadName || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_/]+/g, '');
}

export function shouldSuppressRepeatedRoadName(
  previousStep: NavigationStep | null,
  currentStep: NavigationStep | null
): boolean {
  if (!previousStep || !currentStep) return false;
  const prevNorm = normalizeRoadIdentifier(previousStep.roadName);
  const currNorm = normalizeRoadIdentifier(currentStep.roadName);
  if (!prevNorm || !currNorm) return false;
  return prevNorm === currNorm;
}

export class NavigationEngine {
  private route: ActiveNavigationRoute | null = null;
  private cumulativeVertexDistances: number[] = [];
  private stepEndCumulativeDistances: number[] = [];
  private currentStepIndex: number = 0;
  private lastMatchedSegmentIndex: number = 0;
  private offRouteStreak: number = 0;
  private readonly offRouteThresholdMeters: number;
  private snapshot: NavigationHudSnapshot;
  private listeners: Set<NavigationStateListener> = new Set();

  constructor(options?: { offRouteThresholdMeters?: number }) {
    this.offRouteThresholdMeters =
      options?.offRouteThresholdMeters ?? DEFAULT_OFF_ROUTE_THRESHOLD_METERS;
    this.snapshot = this.createIdleSnapshot();
  }

  private createIdleSnapshot(): NavigationHudSnapshot {
    return {
      status: 'IDLE',
      routeId: null,
      currentStepIndex: 0,
      currentStep: null,
      nextStep: null,
      activeArrowType: 'STRAIGHT',
      distanceToManeuverMeters: 0,
      remainingRouteDistanceMeters: 0,
      remainingRouteDurationSeconds: 0,
      dynamicCaptureRadiusMeters: MIN_CAPTURE_RADIUS_METERS,
      crossTrackErrorMeters: 0,
      isHeadingAligned: true,
      headingDeltaDeg: null,
      displayRoadName: '',
      nextStepBannerText: '',
      suppressRepeatedRoadNameInVoice: false,
      snappedPosition: null,
      snappedBearingDeg: null,
      updatedAtMs: Date.now(),
    };
  }

  public subscribe(listener: NavigationStateListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): NavigationHudSnapshot {
    return this.snapshot;
  }

  public getActiveRoute(): ActiveNavigationRoute | null {
    return this.route;
  }

  public startRoute(route: ActiveNavigationRoute): NavigationHudSnapshot {
    this.route = route;
    this.currentStepIndex = 0;
    this.lastMatchedSegmentIndex = 0;
    this.offRouteStreak = 0;

    const cum: number[] = new Array(route.geometry.length).fill(0);
    for (let i = 1; i < route.geometry.length; i++) {
      cum[i] =
        cum[i - 1] +
        haversineDistanceMeters(route.geometry[i - 1], route.geometry[i]);
    }
    this.cumulativeVertexDistances = cum;

    const totalGeomDist =
      cum.length > 0 ? cum[cum.length - 1] : route.totalDistanceMeters;

    let runningStepMeters = 0;
    this.stepEndCumulativeDistances = route.steps.map((step) => {
      if (
        cum.length > 0 &&
        Number.isInteger(step.geometryEndIndex) &&
        step.geometryEndIndex >= 0 &&
        step.geometryEndIndex < cum.length
      ) {
        return cum[step.geometryEndIndex];
      }
      runningStepMeters += Math.max(0, step.distanceMeters);
      return Math.min(totalGeomDist, runningStepMeters);
    });

    const firstStep = route.steps[0] ?? null;
    const secondStep = route.steps[1] ?? null;

    this.snapshot = {
      status: route.steps.length > 0 ? 'NAVIGATING' : 'IDLE',
      routeId: route.routeId,
      currentStepIndex: 0,
      currentStep: firstStep,
      nextStep: secondStep,
      activeArrowType: firstStep?.maneuverType ?? 'STRAIGHT',
      distanceToManeuverMeters: Math.round(
        this.stepEndCumulativeDistances[0] ?? firstStep?.distanceMeters ?? 0
      ),
      remainingRouteDistanceMeters: Math.round(
        totalGeomDist || route.totalDistanceMeters
      ),
      remainingRouteDurationSeconds: Math.round(route.totalDurationSeconds),
      dynamicCaptureRadiusMeters: MIN_CAPTURE_RADIUS_METERS,
      crossTrackErrorMeters: 0,
      isHeadingAligned: true,
      headingDeltaDeg: null,
      displayRoadName: firstStep?.roadName || '',
      nextStepBannerText: this.formatNextStepBanner(secondStep),
      suppressRepeatedRoadNameInVoice: false,
      snappedPosition: route.geometry[0] ?? null,
      snappedBearingDeg:
        route.geometry.length >= 2
          ? computeSegmentBearingDeg(route.geometry[0], route.geometry[1])
          : null,
      updatedAtMs: Date.now(),
    };

    this.emitSnapshot();
    return this.snapshot;
  }

  /**
   * Substitui a rota ativa após um recálculo de percurso, limpando o estado OFF_ROUTE.
   */
  public replaceActiveRoute(
    recalculatedRoute: ActiveNavigationRoute
  ): NavigationHudSnapshot {
    return this.startRoute(recalculatedRoute);
  }

  public stopRoute(): NavigationHudSnapshot {
    this.route = null;
    this.cumulativeVertexDistances = [];
    this.stepEndCumulativeDistances = [];
    this.currentStepIndex = 0;
    this.lastMatchedSegmentIndex = 0;
    this.offRouteStreak = 0;
    this.snapshot = this.createIdleSnapshot();
    this.emitSnapshot();
    return this.snapshot;
  }

  public projectOntoActivePolyline(
    point: RouteCoordinate,
    headingDeg: number | null,
    speedKmh: number
  ): OrthogonalProjectionResult | null {
    if (!this.route || this.route.geometry.length < 2) return null;

    const geom = this.route.geometry;
    const totalSegments = geom.length - 1;

    const evaluateRange = (
      startSeg: number,
      endSeg: number
    ): OrthogonalProjectionResult | null => {
      let best: OrthogonalProjectionResult | null = null;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let i = startSeg; i <= endSeg; i++) {
        const a = geom[i];
        const b = geom[i + 1];
        const proj = projectPointOntoSegment(point, a, b);
        const bearing = computeSegmentBearingDeg(a, b);
        const headingCheck = validateHeadingAlignment(
          headingDeg,
          bearing,
          speedKmh
        );

        const headingPenalty = headingCheck.isAligned ? 0 : 45;
        const backwardPenalty = i < this.lastMatchedSegmentIndex ? 8 : 0;
        const score =
          proj.crossTrackDistanceMeters + headingPenalty + backwardPenalty;

        if (score < bestScore) {
          bestScore = score;
          const distAlong =
            this.cumulativeVertexDistances[i] +
            proj.t * proj.segmentLengthMeters;
          best = {
            segmentIndex: i,
            t: proj.t,
            projectedPoint: proj.projectedPoint,
            crossTrackDistanceMeters: proj.crossTrackDistanceMeters,
            distanceAlongRouteMeters: distAlong,
            segmentBearingDeg: bearing,
          };
        }
      }

      return best;
    };

    const localStart = Math.max(0, this.lastMatchedSegmentIndex - 3);
    const localEnd = Math.min(
      totalSegments - 1,
      this.lastMatchedSegmentIndex + 25
    );
    const localCandidate = evaluateRange(localStart, localEnd);

    if (
      localCandidate &&
      localCandidate.crossTrackDistanceMeters <= this.offRouteThresholdMeters
    ) {
      return localCandidate;
    }

    const globalCandidate = evaluateRange(0, totalSegments - 1);
    return globalCandidate ?? localCandidate;
  }

  public ingestGpsSample(sample: GpsNavigationSample): NavigationHudSnapshot {
    if (!this.route || this.route.steps.length === 0) {
      return this.snapshot;
    }

    const nowMs = sample.timestampMs ?? Date.now();
    const safeSpeedKmh =
      Number.isFinite(sample.speedKmh) && sample.speedKmh > 0
        ? sample.speedKmh
        : 0;
    const captureRadiusMeters = computeDynamicCaptureRadius(safeSpeedKmh);
    const projection = this.projectOntoActivePolyline(
      { lat: sample.lat, lon: sample.lon },
      sample.headingDeg,
      safeSpeedKmh
    );

    if (!projection) {
      return this.snapshot;
    }

    const headingValidation = validateHeadingAlignment(
      sample.headingDeg,
      projection.segmentBearingDeg,
      safeSpeedKmh
    );

    // Nunca dispara Off-Route parado ou abaixo de 5 km/h
    const isMovingFastEnough = safeSpeedKmh >= MIN_OFF_ROUTE_SPEED_KMH;
    const isOffRouteNow =
      isMovingFastEnough &&
      projection.crossTrackDistanceMeters > this.offRouteThresholdMeters;

    if (isOffRouteNow) {
      this.offRouteStreak += 1;
    } else {
      this.offRouteStreak = 0;
      if (projection.crossTrackDistanceMeters <= this.offRouteThresholdMeters) {
        this.lastMatchedSegmentIndex = projection.segmentIndex;
      }
    }

    while (this.currentStepIndex < this.route.steps.length - 1) {
      const currentStep = this.route.steps[this.currentStepIndex];
      const stepEndDist =
        this.stepEndCumulativeDistances[this.currentStepIndex] ?? 0;
      const remainingToStepEnd =
        stepEndDist - projection.distanceAlongRouteMeters;
      const directDistToManeuver = haversineDistanceMeters(
        projection.projectedPoint,
        currentStep.maneuverLocation
      );

      const effectiveDistToManeuver = Math.min(
        Math.max(0, remainingToStepEnd),
        directDistToManeuver
      );

      const alreadyPassedAlongPolyline = remainingToStepEnd < -4;
      const withinDynamicCaptureRadius =
        effectiveDistToManeuver <= captureRadiusMeters &&
        headingValidation.isAligned &&
        !isOffRouteNow;

      if (alreadyPassedAlongPolyline || withinDynamicCaptureRadius) {
        this.currentStepIndex += 1;
      } else {
        break;
      }
    }

    const activeStep = this.route.steps[this.currentStepIndex] ?? null;
    const previousStep =
      this.currentStepIndex > 0
        ? this.route.steps[this.currentStepIndex - 1]
        : null;
    const nextStep =
      this.currentStepIndex + 1 < this.route.steps.length
        ? this.route.steps[this.currentStepIndex + 1]
        : null;

    const totalRouteMeters =
      this.cumulativeVertexDistances[
        this.cumulativeVertexDistances.length - 1
      ] || this.route.totalDistanceMeters;

    const activeStepEndMeters =
      this.stepEndCumulativeDistances[this.currentStepIndex] ??
      totalRouteMeters;

    const distanceToManeuverMeters = Math.max(
      0,
      Math.round(activeStepEndMeters - projection.distanceAlongRouteMeters)
    );

    const remainingRouteDistanceMeters = Math.max(
      0,
      Math.round(totalRouteMeters - projection.distanceAlongRouteMeters)
    );

    const isLastStep = this.currentStepIndex >= this.route.steps.length - 1;
    const hasArrived =
      isLastStep &&
      remainingRouteDistanceMeters <= captureRadiusMeters &&
      !isOffRouteNow;

    const remainingRatio =
      totalRouteMeters > 0
        ? Math.min(1, remainingRouteDistanceMeters / totalRouteMeters)
        : 0;
    const remainingRouteDurationSeconds = hasArrived
      ? 0
      : Math.max(
          0,
          Math.round(this.route.totalDurationSeconds * remainingRatio)
        );

    const nextStatus: NavigationHudSnapshot['status'] = hasArrived
      ? 'ARRIVED'
      : this.offRouteStreak >= 2
        ? 'OFF_ROUTE'
        : 'NAVIGATING';

    const suppressRoadName = shouldSuppressRepeatedRoadName(
      previousStep,
      activeStep
    );

    const nextSnapshot: NavigationHudSnapshot = {
      status: nextStatus,
      routeId: this.route.routeId,
      currentStepIndex: this.currentStepIndex,
      currentStep: activeStep,
      nextStep,
      activeArrowType: hasArrived
        ? 'ARRIVE'
        : (activeStep?.maneuverType ?? 'STRAIGHT'),
      distanceToManeuverMeters,
      remainingRouteDistanceMeters,
      remainingRouteDurationSeconds,
      dynamicCaptureRadiusMeters: Math.round(captureRadiusMeters * 10) / 10,
      crossTrackErrorMeters:
        Math.round(projection.crossTrackDistanceMeters * 10) / 10,
      isHeadingAligned: headingValidation.isAligned,
      headingDeltaDeg: headingValidation.deltaDeg,
      displayRoadName: activeStep?.roadName || '',
      nextStepBannerText: this.formatNextStepBanner(nextStep),
      suppressRepeatedRoadNameInVoice: suppressRoadName,
      snappedPosition: projection.projectedPoint,
      snappedBearingDeg: Math.round(projection.segmentBearingDeg * 10) / 10,
      updatedAtMs: nowMs,
    };

    const hasMeaningfulChange = this.didHudSnapshotChange(
      this.snapshot,
      nextSnapshot
    );
    this.snapshot = nextSnapshot;

    if (hasMeaningfulChange) {
      this.emitSnapshot();
    }

    return this.snapshot;
  }

  private formatNextStepBanner(nextStep: NavigationStep | null): string {
    if (!nextStep) return '';
    const parts = [nextStep.roadName, nextStep.destinationLabel]
      .map((p) => (p || '').trim())
      .filter(Boolean);
    return parts.length > 0 ? `Next: ${parts.join(' / ')}` : '';
  }

  private didHudSnapshotChange(
    prev: NavigationHudSnapshot,
    next: NavigationHudSnapshot
  ): boolean {
    if (prev.status !== next.status) return true;
    if (prev.routeId !== next.routeId) return true;
    if (prev.currentStepIndex !== next.currentStepIndex) return true;
    if (prev.activeArrowType !== next.activeArrowType) return true;
    if (prev.displayRoadName !== next.displayRoadName) return true;
    if (prev.isHeadingAligned !== next.isHeadingAligned) return true;
    const distDiff = Math.abs(
      prev.distanceToManeuverMeters - next.distanceToManeuverMeters
    );
    if (next.distanceToManeuverMeters <= 60 ? distDiff >= 2 : distDiff >= 5) {
      return true;
    }
    return false;
  }

  private emitSnapshot(): void {
    this.listeners.forEach((listener) => {
      try {
        listener(this.snapshot);
      } catch {
        // Isola erros de subscritores UI
      }
    });
  }
}

export const navigationEngine = new NavigationEngine();
