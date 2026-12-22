/**
 * MotoAtlas - Motor de Estabilização GPS, Map-Matching e Filtragem Estrita de Radares
 */
class MotoRadarAndMapMatcher {
  constructor(ttsSpeakCallback) {
    this.speak = ttsSpeakCallback || ((msg) => console.log('[RADAR TTS]:', msg));

    // Parâmetros de engenharia
    this.MAX_RADAR_PERP_DIST_M = 18;      // Elimina vias paralelas (A5 vs EN117, vias locais IC19)
    this.MAX_BEARING_DIFF_DEG = 45;       // Elimina radares de sentido oposto
    this.MERGE_AVERAGE_SPEED_DIST_M = 80; // Fusão velocidade média + fixo no mesmo pórtico
    this.RADAR_COOLDOWN_MS = 20000;       // Cooldown mínimo de 20s

    // Tolerância de Map-Matching (aumentada para viadutos/nós rodoviários)
    this.BASE_SNAP_TOLERANCE_M = 35;
    this.JUNCTION_SNAP_TOLERANCE_M = 65;

    this.resetState();
  }

  resetState() {
    this.indexedRoute = [];
    this.preparedRadars = [];
    this.announcedRadarIds = new Set();
    this.lastAlertTimestamp = 0;

    // Estado do filtro GPS (Kalman 1D / EMA ponderada pela accuracy)
    this.filteredPos = null;
    this.stableHeading = null;
    this.lastValidRoadMeta = { name: '', ref: '', speedLimit: null, isHighway: false };
  }

  /**
   * Pré-processa a geometria da rota e projeta/deduplica os radares UMA ÚNICA VEZ
   * ao carregar ou recalcular a rota (custo O(1) por tick durante a condução).
   *
   * @param {Array} routeGeometry - [{ lat, lng, roadName, ref, speedLimit, isJunction, isHighway }]
   * @param {Array} rawRadars - [{ lat, lng, type: 'fixed'|'average_start'|'average_end', speedLimit, direction }]
   */
  loadRouteAndRadars(routeGeometry, rawRadars = []) {
    this.resetState();
    if (!routeGeometry || routeGeometry.length < 2) return;

    // 1. Indexar polilinha com distâncias acumuladas e azimutes por segmento
    let cumDist = 0;
    for (let i = 0; i < routeGeometry.length - 1; i++) {
      const curr = routeGeometry[i];
      const next = routeGeometry[i + 1];
      const segLen = MotoGeoUtils.haversineDistance(curr, next);
      const bearing = MotoGeoUtils.computeBearing(curr, next);

      this.indexedRoute.push({
        lat: curr.lat,
        lng: curr.lng,
        cumDistM: cumDist,
        segmentLengthM: segLen,
        bearing,
        roadMeta: {
          name: curr.roadName || '',
          ref: curr.ref || '',
          speedLimit: curr.speedLimit || null,
          isJunction: Boolean(curr.isJunction),
          isHighway: Boolean(curr.isHighway)
        }
      });

      cumDist += segLen;
    }

    // Último nó
    const lastNode = routeGeometry[routeGeometry.length - 1];
    this.indexedRoute.push({
      lat: lastNode.lat,
      lng: lastNode.lng,
      cumDistM: cumDist,
      segmentLengthM: 0,
      bearing: this.indexedRoute[this.indexedRoute.length - 1].bearing,
      roadMeta: this.indexedRoute[this.indexedRoute.length - 1].roadMeta
    });

    // 2. Filtrar, validar sentido e fundir radares sobre a polilinha da rota
    this.preparedRadars = this._filterAndMergeRouteRadars(rawRadars);
  }

  /**
   * REGRAS 1, 2 e 3 (Pré-processamento):
   * Projeta radares na rota (< 18m), valida azimute (< 45°) e funde duplicados (< 80m).
   */
  _filterAndMergeRouteRadars(rawRadars) {
    const snappedCandidates = [];

    for (const radar of rawRadars) {
      const snap = MotoGeoUtils.snapToPolyline(
        { lat: radar.lat, lng: radar.lng },
        this.indexedRoute
      );

      if (!snap) continue;

      // REGRA 1a: Distância perpendicular estrita (< 18 metros)
      if (snap.perpendicularDistM > this.MAX_RADAR_PERP_DIST_M) {
        continue;
      }

      // REGRA 2: Validação de sentido de fiscalização vs azimute da rota
      if (radar.direction !== null && radar.direction !== undefined && !isNaN(radar.direction)) {
        const angleDiff = MotoGeoUtils.angularDifference(snap.routeBearing, Number(radar.direction));
        if (angleDiff > this.MAX_BEARING_DIFF_DEG) {
          continue; // Radar aponta para o sentido oposto ou via transversal
        }
      }

      // REGRA 3a: ID determinístico baseado nas coordenadas arredondadas e tipo
      const deterministicId = this._buildDeterministicRadarId(radar);

      snappedCandidates.push({
        id: deterministicId,
        lat: radar.lat,
        lng: radar.lng,
        type: radar.type || 'fixed',
        speedLimit: radar.speedLimit ? Number(radar.speedLimit) : null,
        distAlongRouteM: snap.distAlongRouteM,
        perpendicularDistM: snap.perpendicularDistM,
        routeBearing: snap.routeBearing,
        roadMeta: snap.roadMeta
      });
    }

    // Ordenar por distância acumulada ao longo da rota
    snappedCandidates.sort((a, b) => a.distAlongRouteM - b.distAlongRouteM);

    // REGRA 3b: Fusão de radares próximos (< 80m) com prioridade para Velocidade Média
    const mergedRadars = [];
    for (const candidate of snappedCandidates) {
      const prev = mergedRadars[mergedRadars.length - 1];

      if (
        prev &&
        Math.abs(candidate.distAlongRouteM - prev.distAlongRouteM) <= this.MERGE_AVERAGE_SPEED_DIST_M
      ) {
        // Se um deles for início de velocidade média, promove/mantém como evento único prioritário
        const isCurrentAvgStart = candidate.type === 'average_start';
        const isPrevAvgStart = prev.type === 'average_start';

        if (isCurrentAvgStart && !isPrevAvgStart) {
          prev.type = 'average_start';
          prev.id = `${prev.id}_merged_${candidate.id}`;
          prev.speedLimit = candidate.speedLimit || prev.speedLimit;
        } else if (isPrevAvgStart) {
          prev.id = `${prev.id}_merged_${candidate.id}`;
          prev.speedLimit = prev.speedLimit || candidate.speedLimit;
        }
        // Descarta o segundo nó duplicado
        continue;
      }

      mergedRadars.push(candidate);
    }

    return mergedRadars;
  }

  _buildDeterministicRadarId(radar) {
    const latRound = Number(radar.lat).toFixed(4); // ~11m precisão
    const lngRound = Number(radar.lng).toFixed(4);
    const type = radar.type || 'fixed';
    return `radar_${type}_${latRound}_${lngRound}`;
  }

  /**
   * REGRA 5: Estabilização de GPS (Kalman/EMA) + Congelamento a baixa velocidade.
   */
  updateGpsTelemetry(rawGps) {
    const { lat, lng, speedKmh = 0, rawHeading = null, accuracy = 10, timestamp = Date.now() } = rawGps;

    // Ignorar saltos espúrios se GPS estiver muito degradado ou moto quase parada
    const isLowSpeed = speedKmh < 7;
    const isPoorAccuracy = accuracy > 25;

    if (!this.filteredPos) {
      this.filteredPos = { lat, lng };
      if (rawHeading !== null && !isNaN(rawHeading)) {
        this.stableHeading = rawHeading;
      }
    } else if (!isPoorAccuracy && !isLowSpeed) {
      // Peso dinâmico inversamente proporcional à imprecisão GPS (alpha entre 0.25 e 0.85)
      const alpha = Math.max(0.25, Math.min(0.85, 10 / Math.max(accuracy, 10)));
      this.filteredPos = {
        lat: this.filteredPos.lat + alpha * (lat - this.filteredPos.lat),
        lng: this.filteredPos.lng + alpha * (lng - this.filteredPos.lng)
      };

      // Atualiza heading apenas em movimento real (>= 7 km/h) e boa precisão
      if (rawHeading !== null && !isNaN(rawHeading)) {
        if (this.stableHeading === null) {
          this.stableHeading = rawHeading;
        } else {
          // Suavização circular do ângulo
          const diff = ((rawHeading - this.stableHeading + 540) % 360) - 180;
          this.stableHeading = (this.stableHeading + 0.5 * diff + 360) % 360;
        }
      }
    }
    // Se speedKmh < 7 ou accuracy > 25, congela filteredPos e stableHeading (Anti-Drift em semáforos)

    // Map-Matching na rota ativa
    const snap = MotoGeoUtils.snapToPolyline(this.filteredPos, this.indexedRoute);
    if (!snap) {
      return {
        position: this.filteredPos,
        heading: this.stableHeading,
        isOffRoute: true,
        roadMeta: this.lastValidRoadMeta
      };
    }

    // Tolerância dinâmica maior em viadutos/nós rodoviários (ex: entrada da IC19)
    const activeTolerance = snap.roadMeta.isJunction
      ? this.JUNCTION_SNAP_TOLERANCE_M
      : this.BASE_SNAP_TOLERANCE_M;

    const isOffRoute = snap.perpendicularDistM > activeTolerance;

    // Bloqueia metadados da via ao segmento ativo (evita "Via sem nome" transitório)
    if (!isOffRoute && (snap.roadMeta.name || snap.roadMeta.ref)) {
      this.lastValidRoadMeta = snap.roadMeta;
    }

    // Avaliar proximidade de radares elegíveis à frente
    this._evaluateUpcomingRadars(snap, speedKmh, timestamp);

    return {
      position: snap.snappedPoint,
      heading: this.stableHeading !== null ? this.stableHeading : snap.routeBearing,
      isOffRoute,
      distAlongRouteM: snap.distAlongRouteM,
      roadMeta: this.lastValidRoadMeta
    };
  }

  /**
   * REGRAS 1b, 2, 3c e 4: Avaliação em tempo real dos radares à frente na rota.
   */
  _evaluateUpcomingRadars(currentSnap, speedKmh, nowMs) {
    if (!this.preparedRadars.length) return;

    // Cooldown global de 20s entre alertas consecutivos
    if (nowMs - this.lastAlertTimestamp < this.RADAR_COOLDOWN_MS) {
      return;
    }

    // REGRA 4: Antecedência dinâmica (~18 segundos de reação, mínimo 400m)
    const currentSpeedMs = Math.max(speedKmh / 3.6, 0);
    const dynamicLookaheadM = Math.max(400, Math.round(currentSpeedMs * 18));

    for (const radar of this.preparedRadars) {
      // Já foi anunciado nesta viagem
      if (this.announcedRadarIds.has(radar.id)) continue;

      // REGRA 1b: Distância ao longo da rota (positivo = à frente; negativo = já passou)
      const distanceAheadM = radar.distAlongRouteM - currentSnap.distAlongRouteM;

      if (distanceAheadM < 0) {
        // Já ultrapassado sem disparar (ex: entrou na via depois do ponto de aviso)
        this.announcedRadarIds.add(radar.id);
        continue;
      }

      if (distanceAheadM <= dynamicLookaheadM) {
        // REGRA 2: Validação cruzada final entre o heading do motociclo e o vetor da rota no radar
        if (this.stableHeading !== null) {
          const headingVsRadarBearing = MotoGeoUtils.angularDifference(
            this.stableHeading,
            radar.routeBearing
          );
          if (headingVsRadarBearing > 60) {
            continue; // Ainda não está alinhado com o troço do radar (ex: rampa antes de curva fechada)
          }
        }

        // Bloquear imediatamente este radar e atualizar timestamp
        this.announcedRadarIds.add(radar.id);
        this.lastAlertTimestamp = nowMs;

        const alertPhrase = this._buildRadarSpeech(radar, distanceAheadM);
        this.speak(alertPhrase);
        break;
      }
    }
  }

  /**
   * REGRA 4b: Validação de coerência do limite de velocidade e construção da frase PT-PT.
   */
  _buildRadarSpeech(radar, distanceAheadM) {
    // Arredondar distância aos 50m mais próximos para leitura natural
    const roundedDist = Math.max(100, Math.round(distanceAheadM / 50) * 50);

    // Validar coerência do limite (ex: ignorar 30 km/h anómalo em IC/Autoestrada)
    const isHighwayOrIC =
      this.lastValidRoadMeta.isHighway ||
      /^(A|IC|IP)\s*\d+/i.test(this.lastValidRoadMeta.ref || '');

    const hasValidLimit =
      radar.speedLimit &&
      radar.speedLimit >= 30 &&
      radar.speedLimit <= 120 &&
      !(isHighwayOrIC && radar.speedLimit < 50);

    const limitSuffix = hasValidLimit ? ` Limite de ${radar.speedLimit} quilómetros por hora.` : '';

    if (radar.type === 'average_start') {
      return `Início de controlo de velocidade média a ${roundedDist} metros.${limitSuffix}`;
    }

    if (radar.type === 'average_end') {
      return `Fim de controlo de velocidade média a ${roundedDist} metros.`;
    }

    return `Radar a ${roundedDist} metros.${limitSuffix}`;
  }
}

if (typeof window !== 'undefined') window.MotoRadarAndMapMatcher = MotoRadarAndMapMatcher;
if (typeof module !== 'undefined' && module.exports) module.exports = MotoRadarAndMapMatcher;
