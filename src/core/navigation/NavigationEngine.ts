// src/core/navigation/NavigationEngine.ts
import { rideStore } from '../../store/rideStore';
import { telemetryBus } from '../../store/telemetryBus';
import {
  ActiveManeuverState,
  ManeuverType,
  PlannedRoute,
  RouteStep,
  TelemetryFrame,
} from '../../types/state';
import { AudioPriority, intercomAudioEngine } from '../audio/IntercomAudioEngine';
import { GPSKalmanFilter } from '../geo/GPSKalmanFilter';
import { projectPointOnPolyline } from '../geo/GeoMath';

const TOTAL_AUDIO_LATENCY_S = 1.4;
const OFF_ROUTE_CONSECUTIVE_LIMIT = 3;

class NavigationEngine {
  private kalman = new GPSKalmanFilter();
  private activeRoute: PlannedRoute | null = null;
  private currentStepIndex = 0;
  private lastMatchedSegmentIndex = 0;
  private offRouteCounter = 0;
  private unsubscribeBus: (() => void) | null = null;

  private announcedFlags = {
    farPreWarning: false,
    approachWarning: false,
    executionTrigger: false,
  };

  public start(): void {
    if (this.unsubscribeBus) return;
    this.unsubscribeBus = telemetryBus.subscribeImmediate((frame) => {
      this.onTelemetryTick(frame);
    });
  }

  public stop(): void {
    this.unsubscribeBus?.();
    this.unsubscribeBus = null;
    this.activeRoute = null;
  }

  public setRoute(route: PlannedRoute | null): void {
    this.activeRoute = route;
    this.currentStepIndex = 0;
    this.lastMatchedSegmentIndex = 0;
    this.offRouteCounter = 0;
    this.resetStepFlags();

    if (route && route.steps.length > 0) {
      const firstStep = route.steps[0];
      rideStore.setState({
        activeRoute: route,
        rideMode: 'TURN_BY_TURN',
        maneuverState: this.buildManeuverState(firstStep, firstStep.distanceFromStartM, route),
      });
    } else {
      rideStore.setState({
        activeRoute: null,
        rideMode: 'FREE_RIDE',
        maneuverState: null,
      });
    }
  }

  public ingestRawGPS(
    lat: number,
    lon: number,
    speedMs: number | null,
    headingDeg: number | null,
    accuracyM: number,
    timestamp: number = Date.now()
  ): void {
    if (accuracyM > 65) return;

    const filtered = this.kalman.update(lat, lon, speedMs ?? 0, accuracyM, timestamp);
    const speedKmh = Math.max(0, filtered.speedMs * 3.6);
    const resolvedHeading =
      headingDeg !== null && !Number.isNaN(headingDeg) ? headingDeg : filtered.bearingDeg;

    let snappedLat = filtered.lat;
    let snappedLon = filtered.lon;
    let routeDistanceTraveledM = 0;
    let crossTrackErrorM = 0;
    let isOffRoute = false;

    if (this.activeRoute && this.activeRoute.geometry.length >= 2) {
      const projection = projectPointOnPolyline(
        [filtered.lon, filtered.lat],
        this.activeRoute.geometry,
        this.activeRoute.cumulativeDistancesM,
        this.lastMatchedSegmentIndex
      );

      this.lastMatchedSegmentIndex = projection.segmentIndex;
      snappedLon = projection.snappedPoint[0];
      snappedLat = projection.snappedPoint[1];
      routeDistanceTraveledM = projection.distanceAlongRouteM;
      crossTrackErrorM = projection.crossTrackErrorM;

      const dynamicCaptureRadiusM = Math.max(25, filtered.speedMs * 1.8);
      isOffRoute = crossTrackErrorM > dynamicCaptureRadiusM;
    }

    telemetryBus.publish({
      timestamp,
      rawLat: lat,
      rawLon: lon,
      snappedLat,
      snappedLon,
      headingDeg: resolvedHeading,
      speedKmh,
      gpsAccuracyM: accuracyM,
      routeDistanceTraveledM,
      crossTrackErrorM,
      isOffRoute,
    });
  }

  private onTelemetryTick(frame: TelemetryFrame): void {
    intercomAudioEngine.purgeStaleItems();

    if (!this.activeRoute || this.activeRoute.steps.length === 0) return;

    if (frame.isOffRoute) {
      this.offRouteCounter++;
      if (this.offRouteCounter === OFF_ROUTE_CONSECUTIVE_LIMIT) {
        this.triggerOffRouteReroute();
      }
      return;
    } else {
      this.offRouteCounter = 0;
    }

    const steps = this.activeRoute.steps;
    let activeStep = steps[this.currentStepIndex];
    if (!activeStep) return;

    let distanceToManeuverM = activeStep.distanceFromStartM - frame.routeDistanceTraveledM;

    while (distanceToManeuverM < -15 && this.currentStepIndex < steps.length - 1) {
      this.currentStepIndex++;
      this.resetStepFlags();
      activeStep = steps[this.currentStepIndex];
      distanceToManeuverM = activeStep.distanceFromStartM - frame.routeDistanceTraveledM;
    }

    if (activeStep.type === 'ARRIVE' && distanceToManeuverM <= 25 && !this.announcedFlags.executionTrigger) {
      this.announcedFlags.executionTrigger = true;
      intercomAudioEngine.enqueue({
        id: `arrive_${activeStep.index}`,
        priority: AudioPriority.MANEUVER,
        text: 'Chegaste ao teu destino.',
        ttlMs: 10000,
      });
    }

    this.evaluateVoiceTriggers(activeStep, distanceToManeuverM, frame.speedKmh);

    const prevManeuver = rideStore.getState().maneuverState;
    const roundedDist = Math.max(0, Math.round(distanceToManeuverM));
    if (
      !prevManeuver ||
      prevManeuver.stepIndex !== activeStep.index ||
      Math.abs(prevManeuver.distanceToManeuverM - roundedDist) >= 5
    ) {
      rideStore.setState({
        maneuverState: this.buildManeuverState(activeStep, roundedDist, this.activeRoute),
      });
    }
  }

  private evaluateVoiceTriggers(step: RouteStep, distanceM: number, speedKmh: number): void {
    if (step.type === 'DEPART' || step.type === 'ARRIVE') return;

    const speedMs = speedKmh / 3.6;
    const latencyCompensationM = speedMs * TOTAL_AUDIO_LATENCY_S;
    const minAbortDistM = Math.max(18, speedMs * 1.1);

    const farThresholdM = 900 + latencyCompensationM;
    if (
      !this.announcedFlags.farPreWarning &&
      speedKmh > 75 &&
      distanceM <= farThresholdM &&
      distanceM > 550
    ) {
      this.announcedFlags.farPreWarning = true;
      const phrase = this.formatWazePhrase(step, 900, 'FAR');
      this.enqueueManeuverSpeech(step, 'far', phrase, 450);
    }

    const baseApproachM = speedKmh > 70 ? 400 : 320;
    const approachThresholdM = baseApproachM + latencyCompensationM;
    if (
      !this.announcedFlags.approachWarning &&
      distanceM <= approachThresholdM &&
      distanceM > 160
    ) {
      this.announcedFlags.approachWarning = true;
      const roundedPromptDist = Math.round(baseApproachM / 50) * 50;
      const phrase = this.formatWazePhrase(step, roundedPromptDist, 'APPROACH');
      this.enqueueManeuverSpeech(step, 'approach', phrase, 130);
    }

    const executionThresholdM = 85 + latencyCompensationM;
    if (
      !this.announcedFlags.executionTrigger &&
      distanceM <= executionThresholdM &&
      distanceM > minAbortDistM
    ) {
      this.announcedFlags.executionTrigger = true;
      const phrase = this.formatWazePhrase(step, 0, 'EXECUTION');
      this.enqueueManeuverSpeech(step, 'exec', phrase, minAbortDistM);
    }
  }

  private enqueueManeuverSpeech(
    step: RouteStep,
    stage: string,
    text: string,
    abortBelowDistanceM: number
  ): void {
    intercomAudioEngine.enqueue({
      id: `maneuver_${step.index}_${stage}`,
      priority: AudioPriority.MANEUVER,
      text,
      ttlMs: 6000,
      abortBelowDistanceM,
      getCurrentDistanceM: () => {
        const currentDist = telemetryBus.getLatest().routeDistanceTraveledM;
        return step.distanceFromStartM - currentDist;
      },
    });
  }

  private formatWazePhrase(
    step: RouteStep,
    approxMeters: number,
    stage: 'FAR' | 'APPROACH' | 'EXECUTION'
  ): string {
    const actionText = this.getManeuverActionPT(step.type, step.roundaboutExit);
    const roadTarget = step.roadRef || step.streetName;
    const targetSuffix =
      roadTarget && stage !== 'EXECUTION' && roadTarget.length <= 24
        ? ` para ${roadTarget}`
        : '';

    if (stage === 'EXECUTION') {
      return `Agora, ${actionText}.`;
    }

    return `Em ${approxMeters} metros, ${actionText}${targetSuffix}.`;
  }

  private getManeuverActionPT(type: ManeuverType, roundaboutExit?: number): string {
    switch (type) {
      case 'TURN_LEFT':
        return 'vira à esquerda';
      case 'TURN_RIGHT':
        return 'vira à direita';
      case 'SLIGHT_LEFT':
        return 'vira ligeiramente à esquerda';
      case 'SLIGHT_RIGHT':
        return 'vira ligeiramente à direita';
      case 'SHARP_LEFT':
        return 'vira fechado à esquerda';
      case 'SHARP_RIGHT':
        return 'vira fechado à direita';
      case 'KEEP_LEFT':
        return 'mantém-te à esquerda';
      case 'KEEP_RIGHT':
        return 'mantém-te à direita';
      case 'UTURN':
        return 'inverte o sentido de marcha';
      case 'ROUNDABOUT': {
        const ordinals = ['', 'primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta'];
        const exitWord =
          roundaboutExit && ordinals[roundaboutExit]
            ? ordinals[roundaboutExit]
            : `${roundaboutExit ?? 1}ª`;
        return `na rotunda, sai na ${exitWord} saída`;
      }
      default:
        return 'segue em frente';
    }
  }

  private triggerOffRouteReroute(): void {
    if (rideStore.getState().isRerouting) return;

    intercomAudioEngine.enqueue({
      id: `reroute_${Date.now()}`,
      priority: AudioPriority.INFO,
      text: 'A recalcular rota.',
      ttlMs: 4000,
    });

    rideStore.setState({ isRerouting: true });
    window.dispatchEvent(new CustomEvent('motoatlas:request-reroute'));
  }

  private buildManeuverState(
    step: RouteStep,
    distanceToManeuverM: number,
    route: PlannedRoute
  ): ActiveManeuverState {
    const nextStep = route.steps[step.index + 1];
    return {
      stepIndex: step.index,
      type: step.type,
      roundaboutExit: step.roundaboutExit,
      streetName: step.streetName,
      roadRef: step.roadRef,
      distanceToManeuverM,
      announcedStages: { ...this.announcedFlags },
      nextManeuverPreview: nextStep
        ? {
            type: nextStep.type,
            distanceAfterCurrentM: Math.max(0, nextStep.distanceFromStartM - step.distanceFromStartM),
          }
        : undefined,
    };
  }

  private resetStepFlags(): void {
    this.announcedFlags = {
      farPreWarning: false,
      approachWarning: false,
      executionTrigger: false,
    };
  }
}

export const navigationEngine = new NavigationEngine();
