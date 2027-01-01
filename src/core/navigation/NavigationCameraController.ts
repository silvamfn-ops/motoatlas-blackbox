import maplibregl from 'maplibre-gl';
import { MapOrientationMode, MapViewMode } from '../../types/state';

export interface CameraPreset {
  zoom: number;
  pitch: number;
}

export function getCameraForViewMode(viewMode: MapViewMode): CameraPreset {
  switch (viewMode) {
    case 'BIRD_VIEW':
      return { zoom: 16.4, pitch: 52 };
    case 'CARTA_MILITAR':
      return { zoom: 15.2, pitch: 0 };
    case '2D':
    default:
      return { zoom: 16.0, pitch: 18 };
  }
}

export function getCameraPadding(
  container: HTMLElement | null,
  panelSide: 'ESQUERDA' | 'DIREITA',
  orientation: MapOrientationMode,
  isActiveRide: boolean
): maplibregl.PaddingOptions {
  const w = container?.clientWidth ?? 390;
  const h = container?.clientHeight ?? 844;
  const horizontalPad = Math.min(96, Math.round(w * 0.14));
  const topPad = isActiveRide ? Math.min(140, Math.round(h * 0.18)) : 64;
  const bottomPad = isActiveRide ? Math.min(190, Math.round(h * 0.22)) : 64;

  if (orientation === 'NORTE') {
    return { top: topPad, bottom: bottomPad, left: 32, right: 32 };
  }
  return {
    top: topPad,
    bottom: bottomPad,
    left: panelSide === 'ESQUERDA' ? horizontalPad : 28,
    right: panelSide === 'DIREITA' ? horizontalPad : 28,
  };
}

export function shouldProbeRoadFeatures(params: {
  rideMode: 'TURN_BY_TURN' | 'FREE_RIDE';
  isStyleLoaded: boolean;
  hasGpsFix: boolean;
  isOledSol: boolean;
  nowMs: number;
  lastProbeMs: number;
}): boolean {
  if (params.rideMode !== 'FREE_RIDE' || !params.isStyleLoaded || !params.hasGpsFix) {
    return false;
  }
  const minIntervalMs = params.isOledSol ? 2400 : 950;
  return params.nowMs - params.lastProbeMs >= minIntervalMs;
}
