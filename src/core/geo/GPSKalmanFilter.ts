import {
  LatLng,
  angleDifference,
  computeBearing,
  destinationPoint,
  haversineDistance,
  projectPointOnRoute,
} from './GeoMath';

export interface RawGPSReading {
  lat: number;
  lng: number;
  speedMs: number | null;     // m/s nativo da Geolocation API
  heading: number | null;     // graus (0-360) ou null
  accuracy: number;           // metros
  timestamp: number;          // ms epoch
}

export interface FilteredTelemetry {
  position: LatLng;
  speedKmh: number;
  speedMs: number;
  heading: number;
  accuracy: number;
  isDeadReckoning: boolean;
  wasRejectedAsOutlier: boolean;
  timestamp: number;
}

export class GPSKalmanFilter {
  // Estado interno do Filtro de Kalman 2D adaptado a motociclos
  private lat: number | null = null;
  private lng: number | null = null;
  private variance: number = -1; // Incerteza (m²)

  // Estado de velocidade, rumo e ancoragem em paragem
  private filteredSpeedMs: number = 0;
  private lastValidHeading: number = 0;
  private lastAnchorPoint: LatLng | null = null;
  private stationaryAnchorPos: LatLng | null = null;
  private lastAcceptedTimestamp: number = 0;

  // Controlo de estagnação (Túneis)
  private lastRawLat: number | null = null;
  private lastRawLng: number | null = null;
  private lastMovementTimestamp: number = 0;
  private deadReckoningPos: LatLng | null = null;

  // Parâmetros calibrados para precisão de motociclo (Prompt 1)
  private readonly MIN_ACCURACY_M = 3.5;
  private readonly MAX_ACCEPTABLE_ACCURACY_MOVING_M = 35;
  private readonly MAX_ACCEPTABLE_ACCURACY_COLD_START_M = 50;
  private readonly STATIONARY_SPEED_THRESHOLD_KMH = 3.0;
  private readonly STATIONARY_DRIFT_RADIUS_M = 4.5;
  private readonly MAX_PLAUSIBLE_SPEED_MS = 65; // ~234 km/h limite físico de rejeição de outlier
  private readonly MIN_DISPLACEMENT_FOR_HEADING_M = 2.8;
  private readonly TUNNEL_STAGNATION_THRESHOLD_MS = 2200;
  private readonly TUNNEL_MAX_DURATION_MS = 65000;
  // Ruído de processo responsivo para não arrastar em curvas apertadas e rotundas
  private readonly Q_PROCESS_NOISE_STRAIGHT = 4.2;
  private readonly Q_PROCESS_NOISE_MANEUVER = 6.5;

  public reset(): void {
    this.lat = null;
    this.lng = null;
    this.variance = -1;
    this.filteredSpeedMs = 0;
    this.lastAnchorPoint = null;
    this.stationaryAnchorPos = null;
    this.lastAcceptedTimestamp = 0;
    this.lastRawLat = null;
    this.lastRawLng = null;
    this.lastMovementTimestamp = 0;
    this.deadReckoningPos = null;
  }

  /**
   * Processa uma leitura GPS bruta, rejeita outliers/saltos e aplica filtragem Kalman 2D
   * com bloqueio de deriva parado (< 3 km/h) e resposta rápida em curva.
   */
  public update(
    raw: RawGPSReading,
    activeRoute?: { polyline: LatLng[]; cumulativeDistances: number[] }
  ): FilteredTelemetry | null {
    const now = raw.timestamp;

    if (!Number.isFinite(raw.lat) || !Number.isFinite(raw.lng)) {
      return null;
    }

    const rawAccuracy =
      Number.isFinite(raw.accuracy) && raw.accuracy > 0 ? raw.accuracy : 25;

    // 1. Rejeita leituras com precisão degradada (> 35m após fix inicial)
    const maxAcc =
      this.variance < 0
        ? this.MAX_ACCEPTABLE_ACCURACY_COLD_START_M
        : this.MAX_ACCEPTABLE_ACCURACY_MOVING_M;
    if (rawAccuracy > maxAcc && this.variance >= 0) {
      return null;
    }

    // 2. Deteção de estagnação de sinal (ex.: entrada em túnel a > 20 km/h)
    const isSameCoords =
      this.lastRawLat !== null &&
      this.lastRawLng !== null &&
      Math.abs(raw.lat - this.lastRawLat) < 1e-7 &&
      Math.abs(raw.lng - this.lastRawLng) < 1e-7;

    const timeSinceMove = now - this.lastMovementTimestamp;
    const prevSpeedKmh = this.filteredSpeedMs * 3.6;

    if (
      isSameCoords &&
      prevSpeedKmh > 20 &&
      timeSinceMove >= this.TUNNEL_STAGNATION_THRESHOLD_MS &&
      timeSinceMove <= this.TUNNEL_MAX_DURATION_MS
    ) {
      return this.estimateTunnelDeadReckoning(now, activeRoute);
    }

    // 3. Validação cinemática anti-salto (rejeita saltos instantâneos impossíveis)
    if (this.lat !== null && this.lng !== null && this.lastAcceptedTimestamp > 0) {
      const dtSec = Math.max(0.25, (now - this.lastAcceptedTimestamp) / 1000);
      const jumpMeters = haversineDistance(
        { lat: this.lat, lng: this.lng },
        { lat: raw.lat, lng: raw.lng }
      );
      const maxAllowedJump = Math.max(
        28,
        this.MAX_PLAUSIBLE_SPEED_MS * dtSec + rawAccuracy * 1.2
      );
      if (jumpMeters > maxAllowedJump && dtSec < 6) {
        return null;
      }
    }

    // Sinal válido confirmado
    this.deadReckoningPos = null;
    this.lastRawLat = raw.lat;
    this.lastRawLng = raw.lng;
    const prevTimestamp = this.lastAcceptedTimestamp || now;
    this.lastMovementTimestamp = now;
    this.lastAcceptedTimestamp = now;

    const effectiveAccuracy = Math.max(rawAccuracy, this.MIN_ACCURACY_M);

    // 4. Inicialização no primeiro ponto
    if (this.variance < 0 || this.lat === null || this.lng === null) {
      this.lat = raw.lat;
      this.lng = raw.lng;
      this.variance = effectiveAccuracy * effectiveAccuracy;
      this.filteredSpeedMs = Math.max(0, raw.speedMs ?? 0);
      this.lastAnchorPoint = { lat: raw.lat, lng: raw.lng };
      this.stationaryAnchorPos = { lat: raw.lat, lng: raw.lng };
      if (raw.heading !== null && !Number.isNaN(raw.heading)) {
        this.lastValidHeading = raw.heading;
      }

      return {
        position: { lat: this.lat, lng: this.lng },
        speedMs: this.filteredSpeedMs,
        speedKmh: this.filteredSpeedMs * 3.6,
        heading: this.lastValidHeading,
        accuracy: effectiveAccuracy,
        isDeadReckoning: false,
        wasRejectedAsOutlier: false,
        timestamp: now,
      };
    }

    // 5. Suavização exponencial da velocidade (EMA ponderada pela accuracy)
    if (raw.speedMs !== null && Number.isFinite(raw.speedMs) && raw.speedMs >= 0) {
      const alphaSpeed = effectiveAccuracy <= 10 ? 0.72 : 0.45;
      this.filteredSpeedMs =
        alphaSpeed * raw.speedMs + (1 - alphaSpeed) * this.filteredSpeedMs;
    }

    const candidateSpeedKmh = this.filteredSpeedMs * 3.6;
    const rawPos: LatLng = { lat: raw.lat, lng: raw.lng };

    // 6. Bloqueio de deriva quando a mota está parada (< 3 km/h)
    if (candidateSpeedKmh < this.STATIONARY_SPEED_THRESHOLD_KMH) {
      if (!this.stationaryAnchorPos) {
        this.stationaryAnchorPos = { lat: this.lat, lng: this.lng };
      }
      const driftFromStop = haversineDistance(this.stationaryAnchorPos, rawPos);
      if (driftFromStop < this.STATIONARY_DRIFT_RADIUS_M) {
        this.filteredSpeedMs = 0;
        return {
          position: this.stationaryAnchorPos,
          speedMs: 0,
          speedKmh: 0,
          heading: this.lastValidHeading,
          accuracy: effectiveAccuracy,
          isDeadReckoning: false,
          wasRejectedAsOutlier: false,
          timestamp: now,
        };
      }
    }

    // Em movimento: liberta âncora de paragem
    this.stationaryAnchorPos = null;

    // 7. Predição e Atualização Kalman 2D com ganho adaptativo em curva
    const dtSeconds = Math.max(0.1, Math.min(5.0, (now - prevTimestamp) / 1000));
    const isTurning =
      raw.heading !== null &&
      !Number.isNaN(raw.heading) &&
      angleDifference(raw.heading, this.lastValidHeading) > 14;
    const qNoise = isTurning
      ? this.Q_PROCESS_NOISE_MANEUVER
      : this.Q_PROCESS_NOISE_STRAIGHT;

    this.variance += dtSeconds * qNoise * qNoise;

    const measurementVariance = effectiveAccuracy * effectiveAccuracy;
    // Garante ganho mínimo de 0.35 em movimento para evitar arrasto atrás da mota
    const rawGain = this.variance / (this.variance + measurementVariance);
    const kalmanGain = candidateSpeedKmh >= 5 ? Math.max(0.35, rawGain) : rawGain;

    this.lat += kalmanGain * (raw.lat - this.lat);
    this.lng += kalmanGain * (raw.lng - this.lng);
    this.variance = (1 - kalmanGain) * this.variance;

    const currentPos: LatLng = { lat: this.lat, lng: this.lng };

    // 8. Resolução híbrida de Heading
    this.lastValidHeading = this.resolveHeading(
      raw.heading,
      candidateSpeedKmh,
      currentPos,
      activeRoute
    );

    return {
      position: currentPos,
      speedMs: this.filteredSpeedMs,
      speedKmh: candidateSpeedKmh,
      heading: this.lastValidHeading,
      accuracy: effectiveAccuracy,
      isDeadReckoning: false,
      wasRejectedAsOutlier: false,
      timestamp: now,
    };
  }

  /**
   * Resolve o rumo híbrido:
   * 1) Sensor GPS nativo em marcha (>= 8 km/h)
   * 2) Vetor geométrico entre posições válidas consecutivas (>= 2.8m)
   * 3) Azimute do segmento da rota ativa
   * 4) Último rumo válido
   */
  private resolveHeading(
    rawHeading: number | null,
    speedKmh: number,
    currentPos: LatLng,
    activeRoute?: { polyline: LatLng[]; cumulativeDistances: number[] }
  ): number {
    if (
      rawHeading !== null &&
      !Number.isNaN(rawHeading) &&
      rawHeading >= 0 &&
      rawHeading <= 360 &&
      speedKmh >= 8
    ) {
      this.lastAnchorPoint = currentPos;
      return rawHeading;
    }

    if (this.lastAnchorPoint) {
      const movedMeters = haversineDistance(this.lastAnchorPoint, currentPos);
      if (movedMeters >= this.MIN_DISPLACEMENT_FOR_HEADING_M) {
        const vectorBearing = computeBearing(this.lastAnchorPoint, currentPos);
        this.lastAnchorPoint = currentPos;
        return vectorBearing;
      }
    } else {
      this.lastAnchorPoint = currentPos;
    }

    if (activeRoute && activeRoute.polyline.length >= 2) {
      const proj = projectPointOnRoute(
        currentPos,
        activeRoute.polyline,
        activeRoute.cumulativeDistances
      );
      if (proj && proj.perpendicularDistanceMeters <= 28) {
        return proj.segmentBearing;
      }
    }

    return this.lastValidHeading;
  }

  private estimateTunnelDeadReckoning(
    now: number,
    activeRoute?: { polyline: LatLng[]; cumulativeDistances: number[] }
  ): FilteredTelemetry {
    const basePos = this.deadReckoningPos ?? { lat: this.lat!, lng: this.lng! };
    const estimatedSpeedMs = this.filteredSpeedMs * 0.95;
    const stepDistance = estimatedSpeedMs * 1.0;

    let projectedPos = destinationPoint(
      basePos,
      stepDistance,
      this.lastValidHeading
    );
    let projectedHeading = this.lastValidHeading;

    if (activeRoute && activeRoute.polyline.length >= 2) {
      const proj = projectPointOnRoute(
        projectedPos,
        activeRoute.polyline,
        activeRoute.cumulativeDistances
      );
      if (proj && proj.perpendicularDistanceMeters <= 35) {
        projectedPos = proj.snappedPoint;
        projectedHeading = proj.segmentBearing;
      }
    }

    this.deadReckoningPos = projectedPos;
    this.lat = projectedPos.lat;
    this.lng = projectedPos.lng;
    this.lastValidHeading = projectedHeading;

    return {
      position: projectedPos,
      speedMs: estimatedSpeedMs,
      speedKmh: estimatedSpeedMs * 3.6,
      heading: projectedHeading,
      accuracy: 25,
      isDeadReckoning: true,
      wasRejectedAsOutlier: false,
      timestamp: now,
    };
  }
}
