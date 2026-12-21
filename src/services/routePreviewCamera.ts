import type maplibregl from 'maplibre-gl';
import type { HudLandscapeSide } from '../components/map/TacticalMapHUD';

let previewAnimationId: number | null = null;

/**
 * Cancela qualquer sobrevoo de pré-visualização em curso.
 */
export function cancelRoutePreview(): void {
  if (previewAnimationId !== null) {
    cancelAnimationFrame(previewAnimationId);
    previewAnimationId = null;
  }
}

function calculateRouteLengthKm(coords: Array<[number, number]>): number {
  let total = 0;
  for (let i = 1; i < coords.length; i += 1) {
    const [lng1, lat1] = coords[i - 1];
    const [lng2, lat2] = coords[i];
    const dLat = (lat2 - lat1) * 111.32;
    const dLng =
      (lng2 - lng1) * 111.32 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
    total += Math.hypot(dLat, dLng);
  }
  return total;
}

function samplePointsAlongRoute(
  coords: Array<[number, number]>,
  numSamples: number
): Array<[number, number]> {
  if (coords.length <= 2) return coords;
  const sampled: Array<[number, number]> = [coords[0]];
  const step = (coords.length - 1) / (numSamples - 1);
  for (let i = 1; i < numSamples - 1; i += 1) {
    sampled.push(coords[Math.round(i * step)]);
  }
  sampled.push(coords[coords.length - 1]);
  return sampled;
}

function getPreviewPadding(side: HudLandscapeSide): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  const isLandscape =
    typeof window !== 'undefined' && window.innerWidth > window.innerHeight;
  if (isLandscape) {
    return side === 'LEFT'
      ? { top: 64, bottom: 32, left: 335, right: 36 }
      : { top: 64, bottom: 32, left: 36, right: 335 };
  }
  return { top: 76, bottom: 290, left: 36, right: 36 };
}

/**
 * Calcula matematicamente o zoom seguro para enquadrar os bounds na área visível do ecrã,
 * evitando o bug do fitBounds do MapLibre GL quando pitch > 0 (VISTA BIRD) e garantindo
 * que o zoom nunca desce abaixo de minZoom.
 */
function computeClampedZoomForBounds(
  map: maplibregl.Map,
  bounds: maplibregl.LngLatBounds,
  padding: { top: number; bottom: number; left: number; right: number },
  minZoom: number,
  maxZoom: number
): number {
  const canvas = map.getCanvas();
  const clientWidth = canvas?.clientWidth || window.innerWidth || 800;
  const clientHeight = canvas?.clientHeight || window.innerHeight || 480;

  const availW = Math.max(120, clientWidth - padding.left - padding.right);
  const availH = Math.max(120, clientHeight - padding.top - padding.bottom);

  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();

  const lngSpan = Math.max(0.002, Math.abs(ne.lng - sw.lng));
  const latRad1 = (sw.lat * Math.PI) / 180;
  const latRad2 = (ne.lat * Math.PI) / 180;
  const mercY1 = Math.log(Math.tan(Math.PI / 4 + latRad1 / 2));
  const mercY2 = Math.log(Math.tan(Math.PI / 4 + latRad2 / 2));
  const latMercSpan = Math.max(0.002, Math.abs(mercY2 - mercY1) / (2 * Math.PI));
  const lngFraction = lngSpan / 360;

  const TILE_SIZE = 512;
  const zoomX = Math.log2(availW / (TILE_SIZE * lngFraction));
  const zoomY = Math.log2(availH / (TILE_SIZE * latMercSpan));

  // Margem de folga de 0.35 níveis de zoom para a rota respirar dentro da área útil
  const rawZoom = Math.min(zoomX, zoomY) - 0.35;

  if (!Number.isFinite(rawZoom)) {
    return minZoom;
  }
  return Math.max(minZoom, Math.min(maxZoom, rawZoom));
}

/**
 * Enquadramento inteligente de pré-visualização de rota (iOS & Android):
 * - Rotas curtas/urbanas (<= 35 km): easeTo direto para o centro e zoom calculado com minZoom garantido.
 * - Rotas longas (> 35 km): sobrevoo suave ao longo da rota a zoom legível até ao destino e regresso à mota.
 */
export function previewRouteSmart(
  map: maplibregl.Map,
  routeCoords: Array<[number, number]>,
  bounds: maplibregl.LngLatBounds,
  landscapeSide: HudLandscapeSide
): void {
  cancelRoutePreview();
  if (!routeCoords || routeCoords.length === 0) return;

  const padding = getPreviewPadding(landscapeSide);
  const routeKm = calculateRouteLengthKm(routeCoords);
  const MIN_PREVIEW_ZOOM = 11.4;
  const MAX_PREVIEW_ZOOM = 14.8;
  const LONG_ROUTE_THRESHOLD_KM = 35;

  const stopOnUserTouch = () => {
    cancelRoutePreview();
    map.off('dragstart', stopOnUserTouch);
    map.off('zoomstart', stopOnUserTouch);
  };

  // CASO 1: Rota curta/urbana (ex: Rinchoa -> Lisboa, ~20.7 km)
  if (routeKm <= LONG_ROUTE_THRESHOLD_KM) {
    const center = bounds.getCenter();
    const targetZoom = computeClampedZoomForBounds(
      map,
      bounds,
      padding,
      MIN_PREVIEW_ZOOM,
      MAX_PREVIEW_ZOOM
    );

    map.easeTo({
      center: [center.lng, center.lat],
      zoom: targetZoom,
      bearing: 0,
      pitch: Math.min(map.getPitch(), 35),
      padding,
      duration: 500,
    });
    return;
  }

  // CASO 2: Rota longa (ex: Lisboa -> Porto, ~324 km)
  const waypoints = samplePointsAlongRoute(routeCoords, 120);
  const origin = waypoints[0];

  map.jumpTo({
    center: origin,
    zoom: MIN_PREVIEW_ZOOM,
    bearing: 0,
    pitch: 32,
    padding,
  });

  map.on('dragstart', stopOnUserTouch);
  map.on('zoomstart', stopOnUserTouch);

  const durationMs = 3400;
  const startTime = performance.now();

  const animateFlyOver = (now: number) => {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / durationMs);

    const eased =
      progress < 0.5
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

      window.setTimeout(() => {
        if (previewAnimationId === null) {
          map.easeTo({
            center: origin,
            zoom: 13.5,
            pitch: 42,
            padding,
            duration: 850,
          });
        }
      }, 1100);
    }
  };

  previewAnimationId = requestAnimationFrame(animateFlyOver);
}
