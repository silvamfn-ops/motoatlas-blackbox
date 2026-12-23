import {
  LatLng,
  angleDifference,
  haversineDistance,
  projectPointOnRoute,
} from './GeoMath';
import { FilteredTelemetry } from './GPSKalmanFilter';

export interface SpeedCameraNode {
  id: string;
  lat: number;
  lng: number;
  speedLimitKmh: number;
  type: 'FIXED' | 'AVERAGE_START' | 'AVERAGE_END' | 'MOBILE' | 'RED_LIGHT';
  /** Rumo da via/fiscalização (0-360°), se disponível nos metadados OSM/BD */
  directionBearing?: number | null;
  /** true se o radar fiscaliza ambos os sentidos */
  bidirectional?: boolean;
  roadName?: string;
}

export interface SnappedCamera extends SpeedCameraNode {
  distanceAlongRouteMeters: number;
  perpendicularOffsetMeters: number;
  routeBearingAtCamera: number;
}

export interface ActiveRadarAlert {
  camera: SnappedCamera;
  distanceToCameraMeters: number;
  triggerDistanceMeters: number;
  timeToCameraSeconds: number;
  isSpeeding: boolean;
}

export class RouteRadarMatcher {
  private routePolyline: LatLng[] = [];
  private cumulativeDistances: number[] = [];
  private snappedCameras: SnappedCamera[] = [];
  private routeManeuverPoints: LatLng[] = []; // Pontos de saída/ramal da rota

  // Constantes de filtragem ADAS
  private readonly MAX_BASE_OFFSET_M = 25;
  private readonly MAX_BEARING_DIFF_DEG = 35;
  private readonly MIN_TRIGGER_DIST_M = 350;
  private readonly MAX_TRIGGER_DIST_M = 900;
  private readonly TARGET_TTC_SECONDS = 20;

  /**
   * Pré-processa a rota ativa e filtra apenas os radares que pertencem
   * geometricamente e direcionalmente ao trajeto planeado.
   */
  public bindRoute(
    polyline: LatLng[],
    allCameras: SpeedCameraNode[],
    maneuverPoints: LatLng[] = []
  ): SnappedCamera[] {
    this.routePolyline = polyline;
    this.routeManeuverPoints = maneuverPoints;
    this.cumulativeDistances = [0];

    for (let i = 1; i < polyline.length; i++) {
      const segDist = haversineDistance(polyline[i - 1], polyline[i]);
      this.cumulativeDistances.push(this.cumulativeDistances[i - 1] + segDist);
    }

    this.snappedCameras = [];

    for (const cam of allCameras) {
      const proj = projectPointOnRoute(
        { lat: cam.lat, lng: cam.lng },
        this.routePolyline,
        this.cumulativeDistances
      );

      if (!proj) continue;

      // 1. Filtro de distância perpendicular à polilinha da rota
      if (proj.perpendicularDistanceMeters > this.MAX_BASE_OFFSET_M) {
        continue;
      }

      // 2. Validação de Sentido (Bearing Check ±35°) usando metadados do radar
      if (
        cam.directionBearing !== undefined &&
        cam.directionBearing !== null &&
        !cam.bidirectional
      ) {
        const bearingDiff = angleDifference(proj.segmentBearing, cam.directionBearing);
        if (bearingDiff > this.MAX_BEARING_DIFF_DEG) {
          // Radar pertence ao sentido contrário ou via perpendicular
          continue;
        }
      }

      this.snappedCameras.push({
        ...cam,
        distanceAlongRouteMeters: proj.distanceAlongRouteMeters,
        perpendicularOffsetMeters: proj.perpendicularDistanceMeters,
        routeBearingAtCamera: proj.segmentBearing,
      });
    }

    // Ordena por ordem de encontro ao longo da rota
    this.snappedCameras.sort(
      (a, b) => a.distanceAlongRouteMeters - b.distanceAlongRouteMeters
    );

    return this.snappedCameras;
  }

  /**
   * Calcula a distância dinâmica de aviso com base num TTC alvo de 20s
   * clamped entre 350m (urbano) e 900m (via rápida/autoestrada).
   */
  public computeDynamicTriggerDistance(speedMs: number): number {
    const rawDistance = speedMs * this.TARGET_TTC_SECONDS;
    return Math.round(
      Math.max(this.MIN_TRIGGER_DIST_M, Math.min(this.MAX_TRIGGER_DIST_M, rawDistance))
    );
  }

  /**
   * Avalia em tempo real quais os radares elegíveis à frente do motociclista
   */
  public evaluate(
    telemetry: FilteredTelemetry,
    currentRoadSpeedLimitKmh?: number | null
  ): ActiveRadarAlert[] {
    if (this.routePolyline.length < 2 || this.snappedCameras.length === 0) {
      return [];
    }

    // Projeta a posição atual do motociclista na rota
    const riderProj = projectPointOnRoute(
      telemetry.position,
      this.routePolyline,
      this.cumulativeDistances
    );

    const maxAllowedSnapOffset = Math.max(
      this.MAX_BASE_OFFSET_M,
      telemetry.accuracy * 1.2
    );

    if (!riderProj || riderProj.perpendicularDistanceMeters > maxAllowedSnapOffset) {
      // Motociclista saiu da rota planeada (off-route)
      return [];
    }

    // Verifica coerência de rumo do motociclista com o segmento atual da rota
    const riderHeadingDiff = angleDifference(
      telemetry.heading,
      riderProj.segmentBearing
    );
    if (riderHeadingDiff > this.MAX_BEARING_DIFF_DEG && telemetry.speedKmh > 15) {
      return [];
    }

    const triggerDistanceMeters = this.computeDynamicTriggerDistance(telemetry.speedMs);
    const activeAlerts: ActiveRadarAlert[] = [];

    for (const cam of this.snappedCameras) {
      const distAhead =
        cam.distanceAlongRouteMeters - riderProj.distanceAlongRouteMeters;

      // Ignora radares já ultrapassados (margem de -15m) ou ainda fora do alcance dinâmico
      if (distAhead < -15 || distAhead > triggerDistanceMeters) {
        continue;
      }

      // 3. Validação de rumo motociclista vs segmento do radar (evita falsos positivos em curvas apertadas/viadutos)
      const headingVsCameraSegment = angleDifference(
        telemetry.heading,
        cam.routeBearingAtCamera
      );
      if (headingVsCameraSegment > this.MAX_BEARING_DIFF_DEG && telemetry.speedKmh > 20) {
        continue;
      }

      // 4. Filtro de Hierarquia de Via / Coerência de Limite (Caso IC19: 94 km/h vs Radar 30 km/h)
      if (this.isParallelLowSpeedFalsePositive(cam, telemetry, currentRoadSpeedLimitKmh)) {
        continue;
      }

      const safeSpeedMs = Math.max(telemetry.speedMs, 1);
      const ttcSeconds = Math.max(0, distAhead) / safeSpeedMs;

      activeAlerts.push({
        camera: cam,
        distanceToCameraMeters: Math.max(0, Math.round(distAhead)),
        triggerDistanceMeters,
        timeToCameraSeconds: Number(ttcSeconds.toFixed(1)),
        isSpeeding: telemetry.speedKmh > cam.speedLimitKmh + 3,
      });
    }

    return activeAlerts;
  }

  /**
   * Descarta radares de <= 40 km/h (vias locais/rotundas/acessos) quando o motociclista
   * circula em via rápida/autoestrada sem manobra de saída planeada nas imediações.
   */
  private isParallelLowSpeedFalsePositive(
    cam: SnappedCamera,
    telemetry: FilteredTelemetry,
    currentRoadSpeedLimitKmh?: number | null
  ): boolean {
    const isHighSpeedRoad =
      (currentRoadSpeedLimitKmh !== undefined &&
        currentRoadSpeedLimitKmh !== null &&
        currentRoadSpeedLimitKmh >= 80) ||
      telemetry.speedKmh > 70;

    if (!isHighSpeedRoad || cam.speedLimitKmh > 40) {
      return false;
    }

    // Verifica se existe uma saída/manobra planeada na rota num raio de 120m do radar
    const hasPlannedExitNearCamera = this.routeManeuverPoints.some(
      (maneuverPos) =>
        haversineDistance(maneuverPos, { lat: cam.lat, lng: cam.lng }) <= 120
    );

    // Se NÃO há saída planeada nesse nó, o radar pertence a uma via paralela ou rotunda inferior
    return !hasPlannedExitNearCamera;
  }
}
