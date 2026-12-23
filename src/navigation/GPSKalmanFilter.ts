import {
  LatLng,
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
  timestamp: number;
}

export class GPSKalmanFilter {
  // Estado interno do Filtro de Kalman 2D simplificado
  private lat: number | null = null;
  private lng: number | null = null;
  private variance: number = -1; // Incerteza (m²)

  // Estado de velocidade e rumo
  private filteredSpeedMs: number = 0;
  private lastValidHeading: number = 0;
  private lastAnchorPoint: LatLng | null = null;

  // Controlo de estagnação (Túneis)
  private lastRawLat: number | null = null;
  private lastRawLng: number | null = null;
  private lastMovementTimestamp: number = 0;
  private deadReckoningPos: LatLng | null = null;

  // Parâmetros de calibração para motociclo
  private readonly MIN_ACCURACY_M = 4;
  private readonly MAX_ACCEPTABLE_ACCURACY_M = 65;
  private readonly MIN_DISPLACEMENT_FOR_HEADING_M = 3.5;
  private readonly TUNNEL_STAGNATION_THRESHOLD_MS = 2200;
  private readonly TUNNEL_MAX_DURATION_MS = 65000; // Ex.: Túnel do Marquês (~1.7 km)
  private readonly Q_PROCESS_NOISE = 3.0; // Ruído de processo (m²/s)

  public reset(): void {
    this.lat = null;
    this.lng = null;
    this.variance = -1;
    this.filteredSpeedMs = 0;
    this.lastAnchorPoint = null;
    this.lastRawLat = null;
    this.lastRawLng = null;
    this.deadReckoningPos = null;
  }

  /**
   * Processa uma leitura GPS (ou tick de timer durante perda de sinal em túnel)
   */
  public update(
    raw: RawGPSReading,
    activeRoute?: { polyline: LatLng[]; cumulativeDistances: number[] }
  ): FilteredTelemetry | null {
    const now = raw.timestamp;

    // 1. Rejeita leituras com erro catastrófico (salto de antena celular)
    if (raw.accuracy > this.MAX_ACCEPTABLE_ACCURACY_M && this.variance >= 0) {
      return null;
    }

    // 2. Deteção de estagnação de sinal (ex.: entrada no Túnel do Marquês a > 20 km/h)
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

    // Sinal válido recuperado — sai de modo Dead-Reckoning
    this.deadReckoningPos = null;
    this.lastRawLat = raw.lat;
    this.lastRawLng = raw.lng;
    const prevTimestamp = this.lastMovementTimestamp || now;
    this.lastMovementTimestamp = now;

    const effectiveAccuracy = Math.max(raw.accuracy, this.MIN_ACCURACY_M);

    // 3. Inicialização no primeiro ponto
    if (this.variance < 0 || this.lat === null || this.lng === null) {
      this.lat = raw.lat;
      this.lng = raw.lng;
      this.variance = effectiveAccuracy * effectiveAccuracy;
      this.filteredSpeedMs = Math.max(0, raw.speedMs ?? 0);
      this.lastAnchorPoint = { lat: raw.lat, lng: raw.lng };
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
        timestamp: now,
      };
    }

    // 4. Predição e Atualização Kalman 2D ponderada pela accuracy
    const dtSeconds = Math.max(0.1, (now - prevTimestamp) / 1000);
    this.variance += dtSeconds * this.Q_PROCESS_NOISE * this.Q_PROCESS_NOISE;

    const measurementVariance = effectiveAccuracy * effectiveAccuracy;
    const kalmanGain = this.variance / (this.variance + measurementVariance);

    this.lat += kalmanGain * (raw.lat - this.lat);
    this.lng += kalmanGain * (raw.lng - this.lng);
    this.variance = (1 - kalmanGain) * this.variance;

    const currentPos: LatLng = { lat: this.lat, lng: this.lng };

    // 5. Suavização exponencial da velocidade (EMA ponderada pela accuracy)
    if (raw.speedMs !== null && raw.speedMs >= 0) {
      const alphaSpeed = effectiveAccuracy <= 10 ? 0.65 : 0.35;
      this.filteredSpeedMs = alphaSpeed * raw.speedMs + (1 - alphaSpeed) * this.filteredSpeedMs;
    }

    // 6. Resolução robusta de Heading com Fallback em cascata
    this.lastValidHeading = this.resolveHeading(
      raw.heading,
      this.filteredSpeedMs * 3.6,
      currentPos,
      activeRoute
    );

    return {
      position: currentPos,
      speedMs: this.filteredSpeedMs,
      speedKmh: this.filteredSpeedMs * 3.6,
      heading: this.lastValidHeading,
      accuracy: effectiveAccuracy,
      isDeadReckoning: false,
      timestamp: now,
    };
  }

  /**
   * Resolve o rumo quando o GPS devolve null ou ruído a baixa velocidade
   */
  private resolveHeading(
    rawHeading: number | null,
    speedKmh: number,
    currentPos: LatLng,
    activeRoute?: { polyline: LatLng[]; cumulativeDistances: number[] }
  ): number {
    // Nível 1: Sensor GPS nativo fiável acima de 15 km/h
    if (
      rawHeading !== null &&
      !Number.isNaN(rawHeading) &&
      rawHeading >= 0 &&
      rawHeading <= 360 &&
      speedKmh >= 15
    ) {
      this.lastAnchorPoint = currentPos;
      return rawHeading;
    }

    // Nível 2: Vetor geométrico entre os últimos pontos com deslocamento > 3.5m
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

    // Nível 3: Herda o rumo do segmento da polilinha da rota ativa
    if (activeRoute && activeRoute.polyline.length >= 2) {
      const proj = projectPointOnRoute(
        currentPos,
        activeRoute.polyline,
        activeRoute.cumulativeDistances
      );
      if (proj && proj.perpendicularDistanceMeters <= 30) {
        return proj.segmentBearing;
      }
    }

    // Nível 4: Mantém último rumo válido conhecido
    return this.lastValidHeading;
  }

  /**
   * Projeta a posição ao longo da rota durante perda de GPS em túnel
   */
  private estimateTunnelDeadReckoning(
    now: number,
    activeRoute?: { polyline: LatLng[]; cumulativeDistances: number[] }
  ): FilteredTelemetry {
    const basePos = this.deadReckoningPos ?? { lat: this.lat!, lng: this.lng! };
    // Assume desaceleração conservadora de 5% no túnel
    const estimatedSpeedMs = this.filteredSpeedMs * 0.95;
    const stepDistance = estimatedSpeedMs * 1.0; // avanço estimado por segundo

    let projectedPos = destinationPoint(basePos, stepDistance, this.lastValidHeading);
    let projectedHeading = this.lastValidHeading;

    // Faz snap à geometria da rota no interior do túnel
    if (activeRoute && activeRoute.polyline.length >= 2) {
      const proj = projectPointOnRoute(
        projectedPos,
        activeRoute.polyline,
        activeRoute.cumulativeDistances
      );
      if (proj && proj.perpendicularDistanceMeters <= 40) {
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
      accuracy: 25, // Incerteza sintética durante dead-reckoning
      isDeadReckoning: true,
      timestamp: now,
    };
  }
}
