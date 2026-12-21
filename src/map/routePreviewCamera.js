/**
 * routePreviewCamera.js
 * Enquadramento inteligente de pré-visualização de rota (iOS & Android):
 * - Rotas curtas/urbanas: fitBounds estático com minZoom protegido.
 * - Rotas longas: sobrevoo suave ao longo da rota a zoom legível, sem afastar em demasia.
 */

let previewAnimationId = null;

/**
 * Cancela qualquer sobrevoo em curso (chamar ao iniciar navegação, tocar no mapa ou limpar rota).
 */
export function cancelRoutePreview() {
  if (previewAnimationId !== null) {
    cancelAnimationFrame(previewAnimationId);
    previewAnimationId = null;
  }
}

/**
 * Calcula a distância total aproximada (em km) de uma lista de coordenadas [lng, lat].
 */
function calculateRouteLengthKm(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lng1, lat1] = coords[i - 1];
    const [lng2, lat2] = coords[i];
    const dLat = (lat2 - lat1) * 111.32;
    const dLng = (lng2 - lng1) * 111.32 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
    total += Math.hypot(dLat, dLng);
  }
  return total;
}

/**
 * Reamostra N pontos equidistantes ao longo da polilinha para um movimento de câmara fluido.
 */
function samplePointsAlongRoute(coords, numSamples) {
  if (coords.length <= 2) return coords;
  const sampled = [coords[0]];
  const step = (coords.length - 1) / (numSamples - 1);
  for (let i = 1; i < numSamples - 1; i++) {
    sampled.push(coords[Math.round(i * step)]);
  }
  sampled.push(coords[coords.length - 1]);
  return sampled;
}

/**
 * Mostra a pré-visualização da rota após selecionar o destino.
 * @param {object} map - Instância MapLibre / Mapbox GL
 * @param {Array<[number, number]>} routeCoords - Coordenadas [lng, lat] da rota
 * @param {object} bounds - LngLatBounds da rota
 */
export function previewRouteSmart(map, routeCoords, bounds) {
  cancelRoutePreview();

  const isLandscape = window.innerWidth > window.innerHeight;
  const padding = isLandscape
    ? { top: 45, bottom: 45, left: 340, right: 45 }
    : { top: 60, bottom: 260, left: 45, right: 45 };

  const routeKm = calculateRouteLengthKm(routeCoords);
  const MIN_PREVIEW_ZOOM = 11.2; // Limite mínimo: nunca afasta mais do que ~escala metropolitana
  const LONG_ROUTE_THRESHOLD_KM = 35; // Acima de 35 km ativa o percurso animado

  // Interrompe o sobrevoo imediatamente se o utilizador tocar/arrastar o mapa
  const stopOnUserTouch = () => {
    cancelRoutePreview();
    map.off('dragstart', stopOnUserTouch);
    map.off('zoomstart', stopOnUserTouch);
  };

  // CASO 1: Rota curta/urbana (ex: Rinchoa -> Lisboa)
  if (routeKm <= LONG_ROUTE_THRESHOLD_KM) {
    map.fitBounds(bounds, {
      padding,
      minZoom: MIN_PREVIEW_ZOOM,
      maxZoom: 14.5,
      pitch: 30,
      duration: 600
    });
    return;
  }

  // CASO 2: Rota longa (ex: Lisboa -> Porto)
  // 1. Posiciona na origem com zoom legível
  const waypoints = samplePointsAlongRoute(routeCoords, 120);
  const origin = waypoints[0];

  map.jumpTo({
    center: origin,
    zoom: MIN_PREVIEW_ZOOM,
    pitch: 35,
    padding
  });

  // Escuta interação manual para não lutar contra o dedo do utilizador
  map.on('dragstart', stopOnUserTouch);
  map.on('zoomstart', stopOnUserTouch);

  // 2. Percorre a rota até ao destino em ~3.5 segundos
  const durationMs = 3500;
  const startTime = performance.now();

  function animateFlyOver(now) {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / durationMs);

    // Curva suave (easeInOutQuad)
    const eased = progress < 0.5
      ? 2 * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 2) / 2;

    const index = Math.min(
      waypoints.length - 1,
      Math.floor(eased * (waypoints.length - 1))
    );

    map.setCenter(waypoints[index]);

    if (progress < 1) {
      previewAnimationId = requestAnimationFrame(animateFlyOver);
    } else {
      previewAnimationId = null;
      map.off('dragstart', stopOnUserTouch);
      map.off('zoomstart', stopOnUserTouch);

      // Pausa breve no destino (1.2s) e regressa suavemente à origem (posição da mota)
      setTimeout(() => {
        if (previewAnimationId === null) {
          map.easeTo({
            center: origin,
            zoom: 13.5,
            pitch: 45,
            padding,
            duration: 900
          });
        }
      }, 1200);
    }
  }

  previewAnimationId = requestAnimationFrame(animateFlyOver);
}
