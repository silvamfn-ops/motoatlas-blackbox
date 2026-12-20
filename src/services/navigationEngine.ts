/**
 * MotoAtlas 3 — Motor Matemático de Navegação Turn-by-Turn & Map-Matching Leve (Fase 5 — Secção 2.1)
 *
 * Premissas Inegociáveis cumpridas:
 * - Zero acoplamento com React / `App.tsx`: motor puro em TypeScript com Pub/Sub desacoplado
 *   do ciclo GPS a 1 Hz para evitar re-renders pesados da interface.
 * - Compatibilidade estrita com Safari / WebKit iOS 15.8.8 (matemática pura ES2020, sem dependências externas).
 * - Elimina o congelamento das setas indicadoras através de:
 *   1) Projeção ortogonal contínua da posição GPS sobre os segmentos da polilinha ativa;
 *   2) Raio de captura dinâmico ajustado à velocidade: R = max(25m, v * 1.8s);
 *   3) Validação de rumo (±45°) face ao azimute do segmento da via;
 *   4) Supressão inteligente de repetição do nome da via quando o motociclista permanece
 *      na mesma autoestrada/via rápida (ex.: IC19).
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
  /** Direção/saída da rotunda (1..6), quando aplicável */
  roundaboutExit?: number;
  /** Nome da via de destino (ex.: "IC19", "A5", "N120") */
  roadName: string;
  /** Destino ou placa de direção (ex.: "Sintra", "Lisboa", "Sevilha") */
  destinationLabel?: string;
  /** Texto bruto opcional vindo do motor de routing */
  rawInstruction?: string;
  /** Distância total do passo em metros */
  distanceMeters: number;
  /** Duração estimada do passo em segundos */
  durationSeconds: number;
  /** Índice do vértice inicial na polilinha da rota */
  geometryStartIndex: number;
  /** Índice do vértice final (ponto de execução da manobra) na polilinha da rota */
  geometryEndIndex: number;
  /** Coordenada exata do ponto de manobra */
  maneuverLocation: RouteCoordinate;
}

export interface ActiveNavigationRoute {
  routeId: string;
  profileLabel?: string;
  /** Polilinha completa da rota ativa */
  geometry: RouteCoordinate[];
  /** Passos sequenciais turn-by-turn */
  steps: NavigationStep[];
  /** Distância total da rota em metros */
  totalDistanceMeters: number;
  /** Duração total estimada em segundos */
  totalDurationSeconds: number;
}

export interface GpsNavigationSample {
  lat: number;
  lon: number;
  /** Velocidade instantânea em km/h */
  speedKmh: number;
  /** Rumo em graus [0, 360) ou null quando parado/indisponível */
  headingDeg: number | null;
  /** Precisão horizontal GPS em metros */
  accuracyMeters?: number | null;
  /** Timestamp em ms */
  timestampMs?: number;
}

export interface OrthogonalProjectionResult {
  segmentIndex: number;
  /** Fator de interpolação t em [0, 1] dentro do segmento [segmentIndex, segmentIndex + 1] */
  t: number;
  /** Ponto projetado ortogonalmente sobre a polilinha */
  projectedPoint: RouteCoordinate;
  /** Distância lateral (cross-track error) em metros */
  crossTrackDistanceMeters: number;
  /** Distância acumulada desde o início da polilinha até à projeção (metros) */
  distanceAlongRouteMeters: number;
  /** Azimute (bearing) do segmento da rota em graus [0, 360) */
  segmentBearingDeg: number;
}

export interface NavigationHudSnapshot {
  status: 'IDLE' | 'NAVIGATING' | 'OFF_ROUTE' | 'ARRIVED';
  routeId: string | null;
  /** Passo atual em curso */
  currentStepIndex: number;
  currentStep: NavigationStep | null;
  /** Próximo passo seguinte (ex.: "Next: IC19 / Sintra") */
  nextStep: NavigationStep | null;
  /** Tipo de seta dinâmica a desenhar no HUD */
  activeArrowType: ManeuverType;
  /** Distância real restante até à manobra atual (metros) */
  distanceToManeuverMeters: number;
  /** Distância total restante até ao destino final (metros) */
  remainingRouteDistanceMeters: number;
  /** Tempo restante estimado até ao destino (segundos) */
  remainingRouteDurationSeconds: number;
  /** Raio de captura dinâmico calculado no ciclo atual: R = max(25m, v * 1.8s) */
  dynamicCaptureRadiusMeters: number;
  /** Desvio lateral da posição GPS em relação à via projetada (metros) */
  crossTrackErrorMeters: number;
  /** Indica se o rumo atual está alinhado (±45°) com a via projetada */
  isHeadingAligned: boolean;
  /** Diferença angular absoluta em graus [0, 180] */
  headingDeltaDeg: number | null;
  /** Nome da via atual para exibição compacta no HUD */
  displayRoadName: string;
  /** Subtítulo da próxima etapa (ex.: "Next: IC19 / Sintra") */
  nextStepBannerText: string;
  /** True quando o motociclista permanece na mesma via e o nome repetido deve ser omitido na voz */
  suppressRepeatedRoadNameInVoice: boolean;
  /** Coordenada projetada (snapped) na polilinha para centrar o marcador no mapa */
  snappedPosition: RouteCoordinate | null;
  /** Rumo suavizado da via projetada */
  snappedBearingDeg: number | null;
  /** Timestamp da última atualização */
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
/** Limiar padrão de desvio lateral para considerar fora de rota (metros) */
export const DEFAULT_OFF_ROUTE_THRESHOLD_METERS = 55;

/**
 * Calcula o raio de captura dinâmico ajustado à velocidade atual:
 * R = max(25m, v * 1.8s), onde v é a velocidade em m/s.
 */
export function computeDynamicCaptureRadius(speedKmh: number): number {
  const safeSpeedKmh = Number.isFinite(speedKmh) && speedKmh > 0 ? speedKmh : 0;
  const speedMetersPerSecond = safeSpeedKmh / 3.6;
  return Math.max(
    MIN_CAPTURE_RADIUS_METERS,
    speedMetersPerSecond * CAPTURE_LOOKAHEAD_SECONDS
  );
}

/**
 * Calcula a diferença angular mínima entre dois azimutes em graus [0, 180].
 */
export function computeAngularDifferenceDeg(
  angleADeg: number,
  angleBDeg: number
): number {
  const diff = Math.abs(((angleADeg - angleBDeg + 540) % 360) - 180);
  return diff;
}

/**
 * Valida se o rumo do motociclista está dentro da tolerância de ±45° do segmento.
 * Quando a velocidade é muito baixa (< 5 km/h) ou `headingDeg` é nulo, o GPS não tem
 * vetor de curso fiável e a validação retorna `true` com `deltaDeg: null`.
 */
export function validateHeadingAlignment(
  headingDeg: number | null,
  segmentBearingDeg: number,
  speedKmh: number,
  toleranceDeg: number = HEADING_TOLERANCE_DEG
): { isAligned: boolean; deltaDeg: number | null } {
  if (
    headingDeg === null ||
    !Number.isFinite(headingDeg) ||
    (Number.isFinite(speedKmh) && speedKmh < 5)
  ) {
    return { isAligned: true, deltaDeg: null };
  }

  const delta = computeAngularDifferenceDeg(headingDeg, segmentBearingDeg);
  return {
    isAligned: delta <= toleranceDeg,
    deltaDeg: Math.round(delta * 10) / 10,
  };
}

/**
 * Calcula a distância Haversine em metros entre duas coordenadas WGS84.
 */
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

/**
 * Calcula o azimute (bearing) inicial de `a` para `b` em graus [0, 360).
 */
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

/**
 * Projeta ortogonalmente um ponto P sobre um segmento [A, B] num plano métrico local
 * centrado na latitude de P (precisão sub-métrica e execução O(1) sem trigonometria pesada).
 */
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

  // Projeção escalar de (-A) sobre (B - A): t = clamp((-ax*dx - ay*dy) / |B-A|^2, 0, 1)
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

/**
 * Normaliza o nome de uma via para comparação (ex.: "IC 19" -> "IC19", "A-5" -> "A5").
 */
function normalizeRoadIdentifier(roadName?: string): string {
  return (roadName || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_/]+/g, '');
}

/**
 * Determina se dois passos consecutivos permanecem na mesma via/autoestrada
 * para suprimir a repetição desnecessária do nome da via nos comandos de voz.
 */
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

/**
 * Motor matemático de navegação turn-by-turn com map-matching ortogonal contínuo.
 * Projetado para funcionar de forma autónoma fora da árvore de renderização React.
 */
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

  /**
   * Subscreve atualizações do estado de navegação.
   * Devolve função de cancelamento (`unsubscribe`).
   */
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

  /**
   * Carrega uma nova rota ativa e pré-calcula as distâncias acumuladas dos vértices
   * e dos pontos de manobra para projeção ortogonal O(N) ultra-rápida.
   */
  public startRoute(route: ActiveNavigationRoute): NavigationHudSnapshot {
    this.route = route;
    this.currentStepIndex = 0;
    this.lastMatchedSegmentIndex = 0;
    this.offRouteStreak = 0;

    // 1. Pré-calcula distâncias acumuladas ao longo da polilinha
    const cum: number[] = new Array(route.geometry.length).fill(0);
    for (let i = 1; i < route.geometry.length; i++) {
      cum[i] =
        cum[i - 1] +
        haversineDistanceMeters(route.geometry[i - 1], route.geometry[i]);
    }
    this.cumulativeVertexDistances = cum;

    const totalGeomDist =
      cum.length > 0 ? cum[cum.length - 1] : route.totalDistanceMeters;

    // 2. Pré-calcula a distância acumulada de execução de cada passo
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

  /**
   * Projeta a posição GPS atual sobre a polilinha ativa, dando preferência a uma janela
   * local à volta do último segmento correspondente (evita saltos em viadutos/cruzamentos)
   * e recorrendo a pesquisa global se o desvio exceder o limiar.
   */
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

        // Penaliza segmentos em sentido contrário (> 45°) para evitar snap na faixa oposta
        const headingPenalty = headingCheck.isAligned ? 0 : 45;
        // Ligeira penalização para saltos bruscos para trás na rota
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

    // 1. Janela local à volta do progresso atual (evita falsos snaps em loops/viadutos)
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

    // 2. Pesquisa global na polilinha inteira (caso o condutor tenha saltado ou retomado a rota)
    const globalCandidate = evaluateRange(0, totalSegments - 1);
    return globalCandidate ?? localCandidate;
  }

  /**
   * Processa uma amostra GPS a 1 Hz, recalcula projeção ortogonal, raio dinâmico R,
   * validação de rumo (±45°) e avança automaticamente o índice do passo.
   */
  public ingestGpsSample(sample: GpsNavigationSample): NavigationHudSnapshot {
    if (!this.route || this.route.steps.length === 0) {
      return this.snapshot;
    }

    const nowMs = sample.timestampMs ?? Date.now();
    const captureRadiusMeters = computeDynamicCaptureRadius(sample.speedKmh);
    const projection = this.projectOntoActivePolyline(
      { lat: sample.lat, lon: sample.lon },
      sample.headingDeg,
      sample.speedKmh
    );

    if (!projection) {
      return this.snapshot;
    }

    const headingValidation = validateHeadingAlignment(
      sample.headingDeg,
      projection.segmentBearingDeg,
      sample.speedKmh
    );

    const isOffRouteNow =
      projection.crossTrackDistanceMeters > this.offRouteThresholdMeters;

    if (isOffRouteNow) {
      this.offRouteStreak += 1;
    } else {
      this.offRouteStreak = 0;
      this.lastMatchedSegmentIndex = projection.segmentIndex;
    }

    // Avanço automático do índice do passo com raio de captura dinâmico R = max(25m, v * 1.8s)
    // e validação de rumo (±45°), impedindo o congelamento das setas!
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

    // Verifica chegada ao destino final dentro do raio dinâmico R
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

  /**
   * Filtra micro-variações irrelevantes para desacoplar o ciclo GPS a 1 Hz
   * dos re-renders da interface principal.
   */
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
    // Atualiza distância exibida em degraus >= 5m (ou < 50m metro a metro)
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

/** Instância singleton partilhada entre o ciclo GPS e o HUD tático */
export const navigationEngine = new NavigationEngine();
