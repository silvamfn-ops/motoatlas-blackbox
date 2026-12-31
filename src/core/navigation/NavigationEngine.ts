import { rideStore } from '../../store/rideStore';
import { telemetryBus } from '../../store/telemetryBus';
import { ActiveRouteData, ManeuverStep, RouteCoordinate } from '../../types/state';
import { intercomAudioEngine } from '../audio/IntercomAudioEngine';

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineMeters(a: RouteCoordinate, b: RouteCoordinate): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function projectPointOnSegment(
  p: RouteCoordinate,
  a: RouteCoordinate,
  b: RouteCoordinate
): { snapped: RouteCoordinate; distanceM: number; t: number } {
  const cosLat = Math.cos(toRad(a.lat));
  const bx = (b.lon - a.lon) * cosLat;
  const by = b.lat - a.lat;
  const px = (p.lon - a.lon) * cosLat;
  const py = p.lat - a.lat;

  const abLenSq = bx * bx + by * by;
  let t = 0;
  if (abLenSq > 1e-12) {
    t = Math.max(0, Math.min(1, (px * bx + py * by) / abLenSq));
  }

  const snapped: RouteCoordinate = {
    lat: a.lat + t * (b.lat - a.lat),
    lon: a.lon + t * (b.lon - a.lon),
  };

  return {
    snapped,
    distanceM: haversineMeters(p, snapped),
    t,
  };
}

class NavigationEngine {
  private lastMatchedSegment = 0;
  private spokenStages: Map<number, { preWarn: boolean; execute: boolean }> = new Map();
  private offRouteCounter = 0;
  private hasJoinedRoute = false;
  private onRerouteNeededCallback: ((pos: RouteCoordinate, heading: number) => void) | null = null;

  public setRerouteHandler(cb: (pos: RouteCoordinate, heading: number) => void): void {
    this.onRerouteNeededCallback = cb;
  }

  public resetForNewRoute(): void {
    this.lastMatchedSegment = 0;
    this.spokenStages.clear();
    this.offRouteCounter = 0;
    this.hasJoinedRoute = false;
    intercomAudioEngine.clearAll();
  }

  public processGpsFix(
    pos: RouteCoordinate,
    speedKmh: number,
    heading: number,
    accuracyM: number
  ): void {
    const store = rideStore.getState();

    if (store.rideMode === 'FREE_RIDE' || !store.activeRoute) {
      telemetryBus.publish({
        lat: pos.lat,
        lon: pos.lon,
        alt: pos.alt ?? 0,
        speedKmh,
        heading,
        gpsAccuracyM: accuracyM,
        snappedLat: pos.lat,
        snappedLon: pos.lon,
        isOffRoute: false,
      });
      return;
    }

    const route = store.activeRoute;
    const match = this.findBestRouteProjection(pos, route);

    const joinCaptureRadiusM = Math.max(35, accuracyM * 1.2);
    const offRouteThresholdM = Math.max(55, accuracyM * 1.5);

    if (!this.hasJoinedRoute && match.crossTrackDistanceM <= joinCaptureRadiusM) {
      this.hasJoinedRoute = true;
    }

    const isJoiningRoute =
      !this.hasJoinedRoute && match.crossTrackDistanceM > joinCaptureRadiusM;

    const isOffRoute =
      !isJoiningRoute && match.crossTrackDistanceM > offRouteThresholdM;

    if (isJoiningRoute) {
      this.offRouteCounter = 0;
    } else if (isOffRoute) {
      this.offRouteCounter++;
      if (this.offRouteCounter === 3 && this.onRerouteNeededCallback) {
        intercomAudioEngine.clearAll();
        intercomAudioEngine.enqueue({
          id: `reroute_${Date.now()}`,
          priority: 2,
          text: 'Saíste da rota. A recalcular o percurso.',
          expiresAt: Date.now() + 5000,
        });
        this.onRerouteNeededCallback(pos, heading);
      }
    } else {
      this.offRouteCounter = 0;
      this.lastMatchedSegment = match.segmentIndex;
    }

    const speedMs = speedKmh / 3.6;
    const dynamicCaptureRadiusM = Math.max(25, speedMs * 1.8);

    let currentStepIdx = store.currentManeuverIndex;
    let targetStep = route.steps[currentStepIdx];

    while (targetStep && currentStepIdx < route.steps.length - 1) {
      const distAlongToStep = targetStep.distanceFromStartM - match.distanceAlongRouteM;
      const directDistToStep = haversineMeters(match.snapped, targetStep.coordinate);

      if (distAlongToStep <= 4 || directDistToStep <= dynamicCaptureRadiusM) {
        intercomAudioEngine.cancelManeuverAudio(currentStepIdx);
        currentStepIdx++;
        rideStore.advanceManeuver(currentStepIdx);
        targetStep = route.steps[currentStepIdx];
      } else {
        break;
      }
    }

    const distanceToNextManeuverM = targetStep
      ? Math.max(0, targetStep.distanceFromStartM - match.distanceAlongRouteM)
      : 0;

    const distanceRemainingM = Math.max(0, route.totalDistanceM - match.distanceAlongRouteM);
    const avgSpeedMs = Math.max(8, route.totalDistanceM / Math.max(1, route.calibratedEtaS));
    const etaSecondsRemaining = Math.round(distanceRemainingM / avgSpeedMs);

    telemetryBus.publish({
      lat: pos.lat,
      lon: pos.lon,
      alt: pos.alt ?? 0,
      speedKmh,
      heading,
      gpsAccuracyM: accuracyM,
      snappedLat: match.snapped.lat,
      snappedLon: match.snapped.lon,
      activeSegmentIndex: match.segmentIndex,
      distanceAlongRouteM: match.distanceAlongRouteM,
      distanceToNextManeuverM,
      distanceRemainingM,
      etaSecondsRemaining,
      isOffRoute,
      isJoiningRoute,
      offRouteDistanceM: match.crossTrackDistanceM,
      currentRoadName: targetStep?.roadName ?? '',
      currentSpeedLimitKmh: isOffRoute || isJoiningRoute ? null : (targetStep?.speedLimitKmh ?? null),
    });

    if (!isOffRoute && targetStep) {
      this.evaluateVoiceTriggers(targetStep, distanceToNextManeuverM, speedKmh);
    }
  }

  private findBestRouteProjection(pos: RouteCoordinate, route: ActiveRouteData) {
    const poly = route.polyline;
    const startIdx = Math.max(0, this.lastMatchedSegment - 3);
    const endIdx = Math.min(poly.length - 2, this.lastMatchedSegment + 35);

    let bestSegment = this.lastMatchedSegment;
    let bestSnapped = poly[startIdx] ?? pos;
    let bestCrossTrack = Infinity;
    let bestT = 0;

    for (let i = startIdx; i <= endIdx; i++) {
      const proj = projectPointOnSegment(pos, poly[i], poly[i + 1]);
      if (proj.distanceM < bestCrossTrack) {
        bestCrossTrack = proj.distanceM;
        bestSegment = i;
        bestSnapped = proj.snapped;
        bestT = proj.t;
      }
    }

    if (!this.hasJoinedRoute || bestCrossTrack > 120) {
      for (let i = 0; i <= poly.length - 2; i++) {
        const proj = projectPointOnSegment(pos, poly[i], poly[i + 1]);
        if (proj.distanceM < bestCrossTrack) {
          bestCrossTrack = proj.distanceM;
          bestSegment = i;
          bestSnapped = proj.snapped;
          bestT = proj.t;
        }
      }
    }

    const segStartDist = route.cumulativeDistancesM[bestSegment] ?? 0;
    const segEndDist = route.cumulativeDistancesM[bestSegment + 1] ?? segStartDist;
    const distanceAlongRouteM = segStartDist + bestT * (segEndDist - segStartDist);

    return {
      segmentIndex: bestSegment,
      snapped: bestSnapped,
      crossTrackDistanceM: bestCrossTrack,
      distanceAlongRouteM,
    };
  }

  private evaluateVoiceTriggers(
    step: ManeuverStep,
    distanceM: number,
    speedKmh: number
  ): void {
    if (step.type === 'DEPART' || step.type === 'CONTINUE') return;

    const stage = this.spokenStages.get(step.index) ?? { preWarn: false, execute: false };
    const speedMs = Math.max(5, speedKmh / 3.6);
    const leadDistanceM = speedMs * 1.5;

    const isFastRoad = speedKmh > 70;
    const preWarnTriggerM = (isFastRoad ? 850 : 380) + leadDistanceM;
    const executeTriggerM = (isFastRoad ? 130 : 75) + leadDistanceM;
    const abortThresholdM = isFastRoad ? 45 : 22;

    if (!stage.preWarn && distanceM <= preWarnTriggerM && distanceM > executeTriggerM + 60) {
      stage.preWarn = true;
      this.spokenStages.set(step.index, stage);

      const roundedDist = this.roundDistanceForSpeech(distanceM - leadDistanceM);
      const text = this.buildWazePhrase(step, roundedDist, false);

      intercomAudioEngine.enqueue({
        id: `maneuver_pre_${step.index}`,
        priority: 2,
        text,
        expiresAt: Date.now() + 7000,
        maneuverIndex: step.index,
        minValidDistanceM: executeTriggerM,
      });
    }

    if (!stage.execute && distanceM <= executeTriggerM && distanceM > abortThresholdM) {
      stage.execute = true;
      this.spokenStages.set(step.index, stage);

      const text = this.buildWazePhrase(step, 0, true);

      intercomAudioEngine.enqueue({
        id: `maneuver_exec_${step.index}`,
        priority: 2,
        text,
        expiresAt: Date.now() + 4500,
        maneuverIndex: step.index,
        minValidDistanceM: abortThresholdM,
      });
    }
  }

  private roundDistanceForSpeech(meters: number): number {
    if (meters >= 750) return Math.round(meters / 100) * 100;
    if (meters >= 250) return Math.round(meters / 50) * 50;
    return Math.max(100, Math.round(meters / 25) * 25);
  }

  private buildWazePhrase(step: ManeuverStep, distanceM: number, isNow: boolean): string {
    const prefix = isNow ? 'Agora,' : `Em ${distanceM} metros,`;

    if (step.type === 'ARRIVE') {
      return isNow
        ? 'Chegaste ao teu destino.'
        : `Em ${distanceM} metros, chegas ao destino.`;
    }

    if (step.type === 'ROUNDABOUT') {
      const exitOrdinal = this.getPortugueseOrdinal(step.exitNumber ?? 1);
      return isNow
        ? `Na rotunda, sai na ${exitOrdinal} saída.`
        : `Em ${distanceM} metros, na rotunda, sai na ${exitOrdinal} saída.`;
    }

    const actionMap: Record<string, string> = {
      TURN_LEFT: 'vira à esquerda',
      TURN_RIGHT: 'vira à direita',
      SLIGHT_LEFT: 'mantém-te à esquerda',
      SLIGHT_RIGHT: 'mantém-te à direita',
      SHARP_LEFT: 'vira fechado à esquerda',
      SHARP_RIGHT: 'vira fechado à direita',
      UTURN: 'faz inversão de marcha',
      KEEP_LEFT: 'segue pela esquerda',
      KEEP_RIGHT: 'segue pela direita',
      MERGE: 'entra na via',
      EXIT: step.exitNumber ? `sai na saída ${step.exitNumber}` : 'sai à direita',
    };

    const action = actionMap[step.type] ?? 'segue em frente';
    const cleanRoad =
      !isNow && step.roadName && step.roadName.length <= 22 && !step.roadName.includes(';')
        ? ` para ${step.roadName}`
        : '';

    return `${prefix} ${action}${cleanRoad}.`;
  }

  private getPortugueseOrdinal(n: number): string {
    const ordinals: Record<number, string> = {
      1: 'primeira',
      2: 'segunda',
      3: 'terceira',
      4: 'quarta',
      5: 'quinta',
    };
    return ordinals[n] ?? `${n}ª`;
  }
}

export const navigationEngine = new NavigationEngine();
