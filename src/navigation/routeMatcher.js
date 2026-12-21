/**
 * routeMatcher.js
 * Motor de Map-Matching planar, progressão monotónica e deteção de ultrapassagem de manobra.
 * Compatível com ES6 / Safari iOS 15.8.8.
 */

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Converte coordenadas geográficas (lat, lng) para coordenadas cartesianas locais (x, y) em metros
 * relativas a um ponto de referência.
 */
function toLocalMeters(lat, lng, refLat, refLng) {
  const cosRefLat = Math.cos(refLat * DEG_TO_RAD);
  const x = (lng - refLng) * DEG_TO_RAD * EARTH_RADIUS_M * cosRefLat;
  const y = (lat - refLat) * DEG_TO_RAD * EARTH_RADIUS_M;
  return { x, y };
}

/**
 * Projeta um ponto P sobre um segmento AB em metros locais.
 * Retorna o ponto projetado, o fator de interpolação t [0..1] e a distância perpendicular ao segmento.
 */
function projectPointOnSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;

  if (abLenSq === 0) {
    const dist = Math.hypot(px - ax, py - ay);
    return { x: ax, y: ay, t: 0, distance: dist };
  }

  // Produto escalar normalizado
  let t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
  t = Math.max(0, Math.min(1, t));

  const projX = ax + t * abx;
  const projY = ay + t * aby;
  const distance = Math.hypot(px - projX, py - projY);

  return { x: projX, y: projY, t, distance };
}

export class RouteMatcher {
  /**
   * @param {Array<{lat: number, lng: number}>} routeCoords - Polilinha completa da rota
   * @param {Array<{
   *   index: number,
   *   instruction: string,
   *   roadName: string,
   *   maneuverCoord: {lat: number, lng: number},
   *   polylineEndIndex: number
   * }>} steps - Passos da rota com o índice final na polilinha correspondente à manobra
   */
  constructor(routeCoords, steps) {
    this.routeCoords = routeCoords;
    this.steps = steps;
    this.refLat = routeCoords[0].lat;
    this.refLng = routeCoords[0].lng;

    // Pré-calcula coordenadas cartesianas e distâncias acumuladas da polilinha
    this.pointsXY = routeCoords.map(c => toLocalMeters(c.lat, c.lng, this.refLat, this.refLng));
    this.cumulativeDistances = [0];
    for (let i = 1; i < this.pointsXY.length; i++) {
      const d = Math.hypot(
        this.pointsXY[i].x - this.pointsXY[i - 1].x,
        this.pointsXY[i].y - this.pointsXY[i - 1].y
      );
      this.cumulativeDistances.push(this.cumulativeDistances[i - 1] + d);
    }

    this.totalRouteDistance = this.cumulativeDistances[this.cumulativeDistances.length - 1];
    this.reset();
  }

  reset() {
    this.currentStepIndex = 0;
    this.maxDistanceAlongRoute = 0; // Garante progresso estritamente monotónico
    this.lastValidHeading = null;
    this.lastRoadName = this.steps[0]?.roadName || 'Via sem nome';
  }

  /**
   * Verifica se o motociclista já ultrapassou geometricamente o plano perpendicular
   * da manobra do passo atual.
   */
  hasPassedManeuverPlane(px, py, step) {
    const endIdx = step.polylineEndIndex;
    if (endIdx <= 0 || endIdx >= this.pointsXY.length) return false;

    const pPrev = this.pointsXY[endIdx - 1];
    const pManeuver = this.pointsXY[endIdx];

    // Vetor de aproximação ao cruzamento (V_in = P_maneuver - P_prev)
    const vx = pManeuver.x - pPrev.x;
    const vy = pManeuver.y - pPrev.y;

    // Vetor do cruzamento até à posição atual do GPS (V_pos = P_gps - P_maneuver)
    const dx = px - pManeuver.x;
    const dy = py - pManeuver.y;

    // Se o produto escalar for > 0, a posição atual já cruzou a linha perpendicular à via no vértice
    const dotProduct = vx * dx + vy * dy;
    const distToVertex = Math.hypot(dx, dy);

    // Só considera ultrapassado se estiver próximo do vértice (< 35m) para evitar falsos positivos em curvas longas
    return dotProduct > 0 && distToVertex < 35;
  }

  /**
   * Atualiza o estado de navegação com base na nova leitura GPS.
   */
  update(lat, lng, speedMs, rawHeading) {
    const speedKmh = (speedMs || 0) * 3.6;

    // Filtro de ruído em paragem (< 5 km/h): congela heading e evita recálculos falsos
    if (speedKmh >= 5 && rawHeading !== null && !Number.isNaN(rawHeading)) {
      this.lastValidHeading = rawHeading;
    }

    const pos = toLocalMeters(lat, lng, this.refLat, this.refLng);

    // Procura o segmento mais próximo numa janela à frente do progresso atual (evita saltos para trás em rotas circulares)
    let bestMatch = {
      segmentIndex: 0,
      distance: Infinity,
      distanceAlongRoute: this.maxDistanceAlongRoute
    };

    for (let i = 0; i < this.pointsXY.length - 1; i++) {
      const a = this.pointsXY[i];
      const b = this.pointsXY[i + 1];
      const proj = projectPointOnSegment(pos.x, pos.y, a.x, a.y, b.x, b.y);

      const segStartDist = this.cumulativeDistances[i];
      const segLength = this.cumulativeDistances[i + 1] - segStartDist;
      const distAlong = segStartDist + proj.t * segLength;

      // Tolera apenas um recuo máximo de 8m para absorver jitter, privilegiando avanço monotónico
      if (distAlong >= this.maxDistanceAlongRoute - 8 && proj.distance < bestMatch.distance) {
        bestMatch = {
          segmentIndex: i,
          distance: proj.distance,
          distanceAlongRoute: distAlong
        };
      }
    }

    // Atualiza progresso monotónico se estiver dentro do corredor da rota (< 35m)
    const isOffRoute = bestMatch.distance > 35;
    if (!isOffRoute && bestMatch.distanceAlongRoute > this.maxDistanceAlongRoute) {
      this.maxDistanceAlongRoute = bestMatch.distanceAlongRoute;
    }

    // Avanço de passos (Steps)
    while (this.currentStepIndex < this.steps.length - 1) {
      const currentStep = this.steps[this.currentStepIndex];
      const maneuverDistAlong = this.cumulativeDistances[currentStep.polylineEndIndex];
      const remainingToManeuver = maneuverDistAlong - this.maxDistanceAlongRoute;

      const passedByDistance = remainingToManeuver <= 15;
      const passedByPlane = this.hasPassedManeuverPlane(pos.x, pos.y, currentStep);

      if (passedByDistance || passedByPlane) {
        this.currentStepIndex++;
      } else {
        break;
      }
    }

    const activeStep = this.steps[this.currentStepIndex];
    const activeManeuverDist = this.cumulativeDistances[activeStep.polylineEndIndex];
    const distanceToManeuver = Math.max(0, activeManeuverDist - this.maxDistanceAlongRoute);

    // Atualização do nome da via: mantém o nome do passo ativo enquanto estiver a < 25m do traçado
    if (bestMatch.distance < 25 && activeStep.roadName) {
      this.lastRoadName = activeStep.roadName;
    } else if (bestMatch.distance >= 25) {
      this.lastRoadName = 'Via sem nome';
    }

    return {
      isOffRoute: isOffRoute && speedKmh >= 5, // Nunca dispara recálculo parado
      crossTrackError: bestMatch.distance,
      distanceAlongRoute: this.maxDistanceAlongRoute,
      currentStepIndex: this.currentStepIndex,
      activeStep,
      distanceToManeuver,
      roadName: this.lastRoadName,
      speedMs: speedMs || 0,
      speedKmh,
      heading: this.lastValidHeading
    };
  }
}
