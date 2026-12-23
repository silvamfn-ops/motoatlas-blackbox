import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../../styles/radarMarker.css';
import { getAppSettings, saveAppSettings } from '../../db/localDatabase';
import {
  DEFAULT_MOTOATLAS_SETTINGS,
  type MotoAtlasSettings,
  type OfflineMapTheme,
} from '../../types/settings';
import {
  ensureCyanRouteLayers,
  ensurePmtilesProtocol,
  MAP_VIEW_PRESETS,
  resolveActiveMapStyle,
  type MapViewMode,
} from '../../services/offlineMapStyleService';
import {
  navigationEngine,
  type NavigationHudSnapshot,
  type RouteCoordinate,
} from '../../services/navigationEngine';
import {
  buildWazeStyleAlertPhrasePt,
  buildWazeStyleManeuverPhrasePt,
  intercomAudioService,
  type BluetoothPrewarmDurationMs,
} from '../../services/intercomAudioService';
import * as routingModule from '../../services/routingService';
import type {
  CalculatedRouteOption,
  MotorcycleRoutingProfileId,
} from '../../services/routingService';
import { WazeDestinationBottomSheet } from '../navigation/WazeDestinationBottomSheet';
import {
  getPoiCategoryMeta,
  searchNearbyMapPois,
  type MapPoiCategory,
  type MapPoiItem,
} from '../../services/poiMapSearchService';
import type { DestinationPlace } from '../../services/routingService';
import { TurnByTurnHudBanner } from '../navigation/TurnByTurnHudBanner';
import { FreeRideHudBanner } from '../navigation/FreeRideHudBanner';
import { MotorsportCockpitDock, type CriticalRadarBannerData } from '../cockpit';
import {
  blackboxRecorderService,
  type RecorderStatusSnapshot,
} from '../../services/blackboxRecorderService';
import { tacticalSafetyMonitor } from '../../services/tacticalSafetyMonitor';
import {
  weatherService,
  type WeatherTelemetrySnapshot,
} from '../../services/weatherService';
import {
  RADARES_SINCRO_PT,
  procurarRadaresOSMNaRota,
  procurarRadaresOSMEmRaio,
} from '../../data/radaresPT';
import { PONTOS_NEGROS_ANSR } from '../../data/pontosNegrosPT';
import {
  avaliarTransitoNaRota,
  construirGeoJsonMarcadoresIncidentes,
  construirGeoJsonRotaComTransito,
  consultarIncidentesEmRaio,
  type IncidenteTransito,
} from '../../services/trafficService';
import { useInertialSensors } from '../../hooks/useInertialSensors';
import { useWakeLock } from '../../hooks/useWakeLock';

export interface TacticalMapHUDProps {
  settings?: MotoAtlasSettings;
  onSettingsUpdated?: (next: MotoAtlasSettings) => void;
  onOpenSettings: () => void;
  onExitApp?: () => void;
  onToggleRecording?: (nextRecording: boolean) => void;
  onQuickReportRadar?: (coords: { lat: number; lon: number }) => void;
  isRecording?: boolean;
  speedKmh?: number;
  leanAngleDeg?: number;
  speedLimitKmh?: number | null;
  gpsAccuracyMeters?: number | null;
  radarsCount?: number;
  ansrCount?: number;
  activeRouteCoordinates?: Array<[number, number]>;
  activeCriticalAlert?: CriticalRadarBannerData | null;
  audioMuted?: boolean;
  onToggleAudio?: () => void;
}

const DEFAULT_LISBON_COORDS: [number, number] = [-9.3389, 38.7812]; // Rinchoa / Sintra
const MAP_VIEW_MODE_STORAGE_KEY = 'motoatlas3_map_view_mode_v1';
const MAP_ORIENTATION_STORAGE_KEY = 'motoatlas3_map_orientation_v1';
const HUD_LANDSCAPE_SIDE_STORAGE_KEY = 'motoatlas3_hud_landscape_side_v1';
const SCREEN_LAYOUT_ORIENTATION_STORAGE_KEY = 'motoatlas3_screen_layout_orientation_v1';
const SAVED_USER_ZOOM_OFFSET_STORAGE_KEY = 'motoatlas3_user_zoom_offset_v1';

function loadSavedZoomOffset(): number {
  try {
    const raw = window.localStorage.getItem(SAVED_USER_ZOOM_OFFSET_STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= -4 && parsed <= 4) {
        return parsed;
      }
    }
  } catch {
    // ignora
  }
  return 0;
}

function persistZoomOffset(offset: number): void {
  try {
    window.localStorage.setItem(
      SAVED_USER_ZOOM_OFFSET_STORAGE_KEY,
      String(Number(offset.toFixed(2)))
    );
  } catch {
    // ignora
  }
}

/**
 * Reforça o traçado da rota com halo ciano luminoso + núcleo branco brilhante
 * (inspirado na interface de referência para máxima visibilidade em Bird View / 3D).
 */
function ensureEnhancedRouteCoreAndHalo(
  map: maplibregl.Map,
  coords?: Array<[number, number]>,
  trafficIncidents: IncidenteTransito[] = []
): void {
  ensureCyanRouteLayers(map, coords);
  if (!map.isStyleLoaded()) return;

  const geojson = construirGeoJsonRotaComTransito(coords, trafficIncidents);
  const incidentsGeoJson = construirGeoJsonMarcadoresIncidentes(trafficIncidents);

  const existingCoreSource = map.getSource(
    'motoatlas-route-bright-core-src'
  ) as maplibregl.GeoJSONSource | undefined;

  const existingIncidentsSource = map.getSource(
    'motoatlas-traffic-incidents-src'
  ) as maplibregl.GeoJSONSource | undefined;

  if (existingCoreSource) {
    existingCoreSource.setData(geojson);
    if (existingIncidentsSource) {
      existingIncidentsSource.setData(incidentsGeoJson);
    }
    return;
  }

  map.addSource('motoatlas-route-bright-core-src', {
    type: 'geojson',
    data: geojson,
  });

  // Halo exterior largo colorido conforme intensidade do trânsito na borda da rota
  map.addLayer({
    id: 'motoatlas-route-outer-glow',
    type: 'line',
    source: 'motoatlas-route-bright-core-src',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': [
        'match',
        ['get', 'trafficLevel'],
        4, '#EF4444', // Engarrafamento / Parado (Vermelho)
        3, '#F97316', // Congestionado (Laranja)
        2, '#FACC15', // Trânsito Lento (Amarelo)
        '#00E5FF',    // Livre (Ciano padrão)
      ],
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 14, 15, 25, 18, 34],
      'line-opacity': 0.42,
      'line-blur': 5,
    },
  });

  // Borda exterior da rota assinalando engarrafamentos/trânsito lento por cor
  map.addLayer({
    id: 'motoatlas-route-cyan-casing',
    type: 'line',
    source: 'motoatlas-route-bright-core-src',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': [
        'match',
        ['get', 'trafficLevel'],
        4, '#EF4444', // Engarrafamento / Parado (Vermelho)
        3, '#F97316', // Congestionado (Laranja)
        2, '#FACC15', // Trânsito Lento (Amarelo)
        '#00E5FF',    // Livre (Ciano)
      ],
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 9, 15, 16, 18, 22],
      'line-opacity': 0.98,
    },
  });

  // Núcleo azul/ciano da linha da rota (preservado no interior da borda de trânsito)
  map.addLayer({
    id: 'motoatlas-route-white-core',
    type: 'line',
    source: 'motoatlas-route-bright-core-src',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': '#0284C7',
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.6, 15, 6.8, 18, 9.5],
      'line-opacity': 0.98,
    },
  });

  // Fonte e camada para marcadores táticos de acidentes, cortes e obstáculos na via
  map.addSource('motoatlas-traffic-incidents-src', {
    type: 'geojson',
    data: incidentsGeoJson,
  });

  map.addLayer({
    id: 'motoatlas-traffic-incidents-circle',
    type: 'circle',
    source: 'motoatlas-traffic-incidents-src',
    minzoom: 10,
    paint: {
      'circle-radius': 10,
      'circle-color': [
        'match',
        ['get', 'tipo'],
        'acidente', '#EF4444',
        'corte_estrada', '#DC2626',
        'obras', '#F97316',
        'engarrafamento', '#EAB308',
        '#F59E0B',
      ],
      'circle-stroke-width': 2.5,
      'circle-stroke-color': '#FFFFFF',
    },
  });
}

export type HudLandscapeSide = 'LEFT' | 'RIGHT';
export type SavedScreenOrientation = 'LANDSCAPE' | 'PORTRAIT';

function detectCurrentScreenOrientation(): SavedScreenOrientation {
  if (typeof window === 'undefined') return 'LANDSCAPE';
  return window.innerWidth > window.innerHeight ? 'LANDSCAPE' : 'PORTRAIT';
}

function loadSavedScreenOrientation(): SavedScreenOrientation {
  try {
    const raw = window.localStorage.getItem(SCREEN_LAYOUT_ORIENTATION_STORAGE_KEY);
    if (raw === 'LANDSCAPE' || raw === 'PORTRAIT') return raw;
  } catch {
    // ignora
  }
  return detectCurrentScreenOrientation();
}

function persistScreenOrientation(orientation: SavedScreenOrientation): void {
  try {
    window.localStorage.setItem(SCREEN_LAYOUT_ORIENTATION_STORAGE_KEY, orientation);
  } catch {
    // ignora
  }
}

async function tryApplyNativeOrientationLock(
  target: SavedScreenOrientation
): Promise<boolean> {
  try {
    const orientApi = (window.screen as unknown as {
      orientation?: { lock?: (mode: string) => Promise<void> };
    })?.orientation;
    if (orientApi && typeof orientApi.lock === 'function') {
      await orientApi.lock(target === 'LANDSCAPE' ? 'landscape' : 'portrait');
      return true;
    }
  } catch {
    // Safari iOS 15.8.8 não suporta screen.orientation.lock()
  }
  return false;
}

function loadSavedLandscapeSide(): HudLandscapeSide {
  try {
    const raw = window.localStorage.getItem(HUD_LANDSCAPE_SIDE_STORAGE_KEY);
    if (raw === 'LEFT' || raw === 'RIGHT') return raw;
  } catch {
    // ignora
  }
  return 'RIGHT';
}

// Constantes de filtragem de ruído GPS e tolerância de rota
const GPS_DRIFT_MIN_DISTANCE_METERS = 5;
const GPS_DRIFT_MIN_SPEED_KMH = 3;
const OFF_ROUTE_MIN_SPEED_KMH = 5;
const OFF_ROUTE_INITIAL_TOLERANCE_METERS = 45;

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function minDistanceToPolylineMeters(
  lat: number,
  lon: number,
  polyline: Array<[number, number]>
): number {
  if (!polyline || polyline.length === 0) return Infinity;
  let minDist = Infinity;
  for (let i = 0; i < polyline.length; i += 1) {
    const [pLon, pLat] = polyline[i];
    const d = haversineMeters(lat, lon, pLat, pLon);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function getViewportMapPadding(
  side: HudLandscapeSide = 'RIGHT',
  mode: MapViewMode = '2D'
): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  if (typeof window === 'undefined') {
    return { top: 48, bottom: 150, left: 0, right: 0 };
  }
  const h = window.innerHeight || 720;
  const isLandscape = window.innerWidth > window.innerHeight;

  // Em BIRD_VIEW (e 3D_SIMPLES), aumenta o padding superior para deslocar a seta da mota
  // para o quarto inferior do ecrã (~25% da base), libertando campo de visão à frente.
  const birdExtraTop =
    mode === 'BIRD_VIEW'
      ? Math.round(h * (isLandscape ? 0.44 : 0.46))
      : mode === '3D_SIMPLES'
        ? Math.round(h * (isLandscape ? 0.28 : 0.30))
        : 0;

  if (isLandscape) {
    return side === 'LEFT'
      ? { top: 32 + birdExtraTop, bottom: 24, left: 315, right: 16 }
      : { top: 32 + birdExtraTop, bottom: 24, left: 16, right: 315 };
  }
  return { top: 56 + birdExtraTop, bottom: 165, left: 0, right: 0 };
}

function loadSavedViewMode(): MapViewMode {
  try {
    const raw = window.localStorage.getItem(MAP_VIEW_MODE_STORAGE_KEY);
    if (
      raw === '2D' ||
      raw === '3D_SIMPLES' ||
      raw === 'BIRD_VIEW' ||
      raw === 'CARTA_MILITAR'
    ) {
      return raw;
    }
  } catch {
    // ignora
  }
  return '2D';
}

function loadSavedOrientation(): 'MARCHA' | 'NORTE' {
  try {
    const raw = window.localStorage.getItem(MAP_ORIENTATION_STORAGE_KEY);
    if (raw === 'NORTE' || raw === 'MARCHA') return raw;
  } catch {
    // ignora
  }
  return 'MARCHA';
}

function normalizePrewarmMs(raw?: number): BluetoothPrewarmDurationMs {
  if (raw === 250 || raw === 400 || raw === 600) return raw;
  return 400;
}


interface LaneGuidanceItem {
  direction: 'LEFT' | 'SLIGHT_LEFT' | 'STRAIGHT' | 'SLIGHT_RIGHT' | 'RIGHT' | 'UTURN';
  recommended: boolean;
}

function deriveLaneGuidanceFromSnapshot(
  snapshot: NavigationHudSnapshot
): LaneGuidanceItem[] | null {
  const step = snapshot.currentStep;
  if (!step) return null;

  const rawText = `${step.rawInstruction || ''} ${step.roadName || ''}`.toLowerCase();
  const maneuver = String(step.maneuverType || '').toUpperCase();

  // Determina número de vias típico da estrada atual (autoestrada/IC = 3 vias, urbana/nacional = 2 vias)
  const isHighwayOrIc = / (a\d+|ic\d+|ip\d+|vci|cril|crel|2\.ª circular|eixo) /i.test(
    rawText
  );
  const laneCount = isHighwayOrIc ? 3 : 2;

  let targetDir: LaneGuidanceItem['direction'] = 'STRAIGHT';
  if (maneuver.includes('UTURN') || rawText.includes('inversão')) {
    targetDir = 'UTURN';
  } else if (
    maneuver.includes('SHARP_LEFT') ||
    maneuver === 'TURN_LEFT' ||
    rawText.includes('esquerda')
  ) {
    targetDir = 'LEFT';
  } else if (
    maneuver.includes('SLIGHT_LEFT') ||
    maneuver.includes('KEEP_LEFT') ||
    rawText.includes('mantenha-se à esquerda')
  ) {
    targetDir = 'SLIGHT_LEFT';
  } else if (
    maneuver.includes('SHARP_RIGHT') ||
    maneuver === 'TURN_RIGHT' ||
    rawText.includes('direita')
  ) {
    targetDir = 'RIGHT';
  } else if (
    maneuver.includes('SLIGHT_RIGHT') ||
    maneuver.includes('KEEP_RIGHT') ||
    maneuver.includes('EXIT') ||
    rawText.includes('saída') ||
    rawText.includes('mantenha-se à direita')
  ) {
    targetDir = 'SLIGHT_RIGHT';
  }

  if (laneCount === 3) {
    if (targetDir === 'LEFT' || targetDir === 'UTURN') {
      return [
        { direction: 'LEFT', recommended: true },
        { direction: 'STRAIGHT', recommended: false },
        { direction: 'SLIGHT_RIGHT', recommended: false },
      ];
    }
    if (targetDir === 'SLIGHT_LEFT') {
      return [
        { direction: 'SLIGHT_LEFT', recommended: true },
        { direction: 'STRAIGHT', recommended: true },
        { direction: 'SLIGHT_RIGHT', recommended: false },
      ];
    }
    if (targetDir === 'RIGHT' || targetDir === 'SLIGHT_RIGHT') {
      return [
        { direction: 'STRAIGHT', recommended: false },
        { direction: 'STRAIGHT', recommended: false },
        { direction: targetDir, recommended: true },
      ];
    }
    return [
      { direction: 'STRAIGHT', recommended: false },
      { direction: 'STRAIGHT', recommended: true },
      { direction: 'SLIGHT_RIGHT', recommended: false },
    ];
  }

  // Estrada de 2 vias
  if (targetDir === 'LEFT' || targetDir === 'SLIGHT_LEFT' || targetDir === 'UTURN') {
    return [
      { direction: targetDir, recommended: true },
      { direction: 'STRAIGHT', recommended: false },
    ];
  }
  if (targetDir === 'RIGHT' || targetDir === 'SLIGHT_RIGHT') {
    return [
      { direction: 'STRAIGHT', recommended: false },
      { direction: targetDir, recommended: true },
    ];
  }
  return [
    { direction: 'STRAIGHT', recommended: true },
    { direction: 'STRAIGHT', recommended: true },
  ];
}

function LaneGuidanceStrip({
  snapshot,
}: {
  snapshot: NavigationHudSnapshot;
}) {
  const lanes = deriveLaneGuidanceFromSnapshot(snapshot);
  if (!lanes || lanes.length === 0) return null;

  const renderLaneArrow = (
    dir: LaneGuidanceItem['direction'],
    recommended: boolean
  ) => {
    const strokeColor = recommended ? '#FFFFFF' : '#475569';
    const glowClass = recommended
      ? 'drop-shadow-[0_0_6px_rgba(255,255,255,0.9)]'
      : 'opacity-55';

    switch (dir) {
      case 'LEFT':
        return (
          <svg viewBox="0 0 24 24" className={`w-5 h-5 ${glowClass}`} fill="none" stroke={strokeColor} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 20v-7a4 4 0 0 0-4-4H6" />
            <polyline points="10 5 6 9 10 13" />
          </svg>
        );
      case 'SLIGHT_LEFT':
        return (
          <svg viewBox="0 0 24 24" className={`w-5 h-5 ${glowClass}`} fill="none" stroke={strokeColor} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 20v-6l-6-7" />
            <polyline points="9 13 9 7 15 7" />
          </svg>
        );
      case 'RIGHT':
        return (
          <svg viewBox="0 0 24 24" className={`w-5 h-5 ${glowClass}`} fill="none" stroke={strokeColor} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 20v-7a4 4 0 0 1 4-4h6" />
            <polyline points="14 5 18 9 14 13" />
          </svg>
        );
      case 'SLIGHT_RIGHT':
        return (
          <svg viewBox="0 0 24 24" className={`w-5 h-5 ${glowClass}`} fill="none" stroke={strokeColor} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 20v-6l6-7" />
            <polyline points="9 7 15 7 15 13" />
          </svg>
        );
      case 'UTURN':
        return (
          <svg viewBox="0 0 24 24" className={`w-5 h-5 ${glowClass}`} fill="none" stroke={strokeColor} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 20V9a4 4 0 0 0-8 0v9" />
            <polyline points="5 14 9 18 13 14" />
          </svg>
        );
      default:
        return (
          <svg viewBox="0 0 24 24" className={`w-5 h-5 ${glowClass}`} fill="none" stroke={strokeColor} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="20" x2="12" y2="5" />
            <polyline points="7 10 12 5 17 10" />
          </svg>
        );
    }
  };

  return (
    <div
      aria-label="Indicação de vias de rodagem"
      className="mx-auto mt-1 inline-flex items-center rounded-xl bg-[#070B12]/95 border border-slate-700/90 px-1.5 py-1 shadow-[0_8px_20px_rgba(0,0,0,0.75)]"
    >
      {lanes.map((lane, idx) => (
        <div
          key={idx}
          className={`px-2.5 py-0.5 flex items-center justify-center ${
            idx > 0 ? 'border-l border-dashed border-slate-600/80' : ''
          } ${lane.recommended ? 'bg-cyan-400/15 rounded-lg' : ''}`}
        >
          {renderLaneArrow(lane.direction, lane.recommended)}
        </div>
      ))}
    </div>
  );
}

export const TacticalMapHUD: React.FC<TacticalMapHUDProps> = ({
  settings: externalSettings,
  onSettingsUpdated,
  onOpenSettings,
  onExitApp,
  onToggleRecording,
  onQuickReportRadar,
  isRecording = false,
  speedKmh = 0,
  leanAngleDeg = 0,
  speedLimitKmh = null,
  gpsAccuracyMeters = null,
  radarsCount = 22,
  ansrCount = 28,
  activeRouteCoordinates,
  activeCriticalAlert = null,
  audioMuted = false,
  onToggleAudio,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const riderMarkerRef = useRef<maplibregl.Marker | null>(null);
  const destinationMarkerRef = useRef<maplibregl.Marker | null>(null);
  const poiMarkersRef = useRef<maplibregl.Marker[]>([]);
  const [activePoiCategory, setActivePoiCategory] =
    useState<MapPoiCategory | null>(null);
  const [mapPoiItems, setMapPoiItems] = useState<MapPoiItem[]>([]);
  const [isLoadingPois, setIsLoadingPois] = useState<boolean>(false);
  const [externalPoiDestination, setExternalPoiDestination] =
    useState<DestinationPlace | null>(null);
  const activeStyleKeyRef = useRef<string>('');
  const latestRouteRef = useRef<Array<[number, number]> | undefined>(
    activeRouteCoordinates
  );
  const activeTrafficIncidentsRef = useRef<IncidenteTransito[]>([]);
  const spokenThresholdsRef = useRef<Set<string>>(new Set());

  // Refs mutáveis para desacoplar o loop GPS 1Hz dos re-renders da UI
  const currentCoordsRef = useRef<[number, number]>(DEFAULT_LISBON_COORDS);
  const lastAcceptedGpsRef = useRef<{ lat: number; lon: number } | null>(null);
  const lastHeadingRef = useRef<number>(0);
  const orientationModeRef = useRef<'MARCHA' | 'NORTE'>(loadSavedOrientation());
  const viewModeRef = useRef<MapViewMode>(loadSavedViewMode());
  const activeRadarPulseMarkerRef = useRef<maplibregl.Marker | null>(null);
  const speedPropRef = useRef<number>(speedKmh);
  const leanPropRef = useRef<number>(leanAngleDeg);
  const inertialRef = useRef({
    isReceivingData: false,
    leanAngleDeg: 0,
    accelLongG: 0,
    accelLatG: 0,
  });

  // Controlo de destino ativo, recálculo e cancelamento de fetches
  const activeDestinationRef = useRef<RouteCoordinate | null>(null);
  const activeProfileRef = useRef<MotorcycleRoutingProfileId>('FAST');
  const isRecalculatingRef = useRef<boolean>(false);
  const lastRecalculationTimeRef = useRef<number>(0);
  const routeAbortControllerRef = useRef<AbortController | null>(null);
  const routeSessionKeyRef = useRef<number>(0);

  const [localSettings, setLocalSettings] = useState<MotoAtlasSettings>(
    externalSettings ?? DEFAULT_MOTOATLAS_SETTINGS
  );
  const [viewMode, setViewMode] = useState<MapViewMode>(() => loadSavedViewMode());
  const [orientationMode, setOrientationMode] = useState<'MARCHA' | 'NORTE'>(() =>
    loadSavedOrientation()
  );
  const [isViewMenuOpen, setIsViewMenuOpen] = useState<boolean>(false);
  const [hudLandscapeSide, setHudLandscapeSide] = useState<HudLandscapeSide>(() =>
    loadSavedLandscapeSide()
  );
  const [userZoomOffset, setUserZoomOffset] = useState<number>(() =>
    loadSavedZoomOffset()
  );
  const userZoomOffsetRef = useRef<number>(loadSavedZoomOffset());

  // Ao iniciar a app, recupera a última orientação (Vertical/Horizontal) em que foi encerrada
  useEffect(() => {
    const saved = loadSavedScreenOrientation();
    void tryApplyNativeOrientationLock(saved);

    const handleViewportChange = () => {
      const current = detectCurrentScreenOrientation();
      persistScreenOrientation(current);
      window.setTimeout(() => {
        mapInstanceRef.current?.resize();
      }, 120);
    };

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
    };
  }, []);
  const hudLandscapeSideRef = useRef<HudLandscapeSide>(hudLandscapeSide);
  hudLandscapeSideRef.current = hudLandscapeSide;

  const handleToggleLandscapeSide = () => {
    const nextSide: HudLandscapeSide =
      hudLandscapeSide === 'RIGHT' ? 'LEFT' : 'RIGHT';
    setHudLandscapeSide(nextSide);
    hudLandscapeSideRef.current = nextSide;
    try {
      window.localStorage.setItem(HUD_LANDSCAPE_SIDE_STORAGE_KEY, nextSide);
    } catch {
      // ignora
    }
    mapInstanceRef.current?.easeTo({
      padding: getViewportMapPadding(nextSide, viewModeRef.current),
      duration: 320,
    });
  };
  const [isExitConfirmOpen, setIsExitConfirmOpen] = useState<boolean>(false);
  const [hasExitedApp, setHasExitedApp] = useState<boolean>(false);
  const [isDestinationSheetExpanded, setIsDestinationSheetExpanded] = useState<boolean>(false);
  const [pinnedMapCoords, setPinnedMapCoords] =
    useState<RouteCoordinate | null>(null);
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(
    gpsAccuracyMeters
  );
  const [liveGpsSpeedKmh, setLiveGpsSpeedKmh] = useState<number>(speedKmh);
  const [localAudioMuted, setLocalAudioMuted] = useState<boolean>(audioMuted);
  const [navSnapshot, setNavSnapshot] = useState<NavigationHudSnapshot>(() =>
    navigationEngine.getSnapshot()
  );
  const [isFreeRideActive, setIsFreeRideActive] = useState<boolean>(false);
  const [liveCurrentRoadName, setLiveCurrentRoadName] = useState<string>('');
  const lastRoadLookupCoordsRef = useRef<{ lat: number; lon: number } | null>(null);
  const [internalRouteCoords, setInternalRouteCoords] = useState<
    Array<[number, number]> | undefined
  >(undefined);
  const [recorderStatus, setRecorderStatus] = useState<RecorderStatusSnapshot>(() =>
    blackboxRecorderService.getStatusSnapshot()
  );
  const [syncToast, setSyncToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Alertas táticos em tempo real (Radares Fixos, Velocidade Média IC19, Pontos Negros ANSR e Trânsito)
  const [liveSafetyBanner, setLiveSafetyBanner] =
    useState<CriticalRadarBannerData | null>(null);
  const [liveZoneSpeedLimitKmh, setLiveZoneSpeedLimitKmh] = useState<number | null>(
    null
  );
  const activeTrafficLevelRef = useRef<1 | 2 | 3 | 4>(1);
  const lastFreeRideTrafficCheckRef = useRef<number>(0);
  const [liveWeatherSnapshot, setLiveWeatherSnapshot] =
    useState<WeatherTelemetrySnapshot | null>(() =>
      weatherService.getCachedSnapshot()
    );
  const liveWeatherRef = useRef<WeatherTelemetrySnapshot | null>(
    weatherService.getCachedSnapshot()
  );

  // Picos máximos de inclinação lateral (Esquerda e Direita)
  const [peakLeanLeftDeg, setPeakLeanLeftDeg] = useState<number>(0);
  const [peakLeanRightDeg, setPeakLeanRightDeg] = useState<number>(0);

  const inertial = useInertialSensors({
    enabled: true,
    zeroOffsetDeg:
      localSettings.app.sensorCalibration.zeroRollOffsetDeg ??
      localSettings.app.sensorCalibration.leanAngleOffsetDeg ??
      0,
  });

  // Mantém refs sincronizadas sem reiniciar efeitos
  orientationModeRef.current = orientationMode;
  viewModeRef.current = viewMode;
  speedPropRef.current = speedKmh;
  leanPropRef.current = leanAngleDeg;
  inertialRef.current = {
    isReceivingData: inertial.isReceivingData,
    leanAngleDeg: inertial.leanAngleDeg,
    accelLongG: inertial.accelLongG,
    accelLatG: inertial.accelLatG,
  };

  const effectiveRecording = isRecording || recorderStatus.isRecording;
  const effectiveLeanAngle = inertial.isReceivingData
    ? inertial.leanAngleDeg
    : leanAngleDeg;

  // Atualiza continuamente os picos máximos de Lean Angle (Esq < 0, Dir > 0)
  useEffect(() => {
    if (!Number.isFinite(effectiveLeanAngle)) return;
    if (effectiveLeanAngle < 0) {
      const absLeft = Math.abs(effectiveLeanAngle);
      setPeakLeanLeftDeg((prev) => (absLeft > prev ? absLeft : prev));
    } else if (effectiveLeanAngle > 0) {
      setPeakLeanRightDeg((prev) =>
        effectiveLeanAngle > prev ? effectiveLeanAngle : prev
      );
    }
  }, [effectiveLeanAngle]);

  // Sincroniza volume 3D e inclinação lateral da seta com a Vista do Mapa e o Lean Angle
  useEffect(() => {
    const markerEl = riderMarkerRef.current?.getElement();
    if (!markerEl) return;

    const baseEl = markerEl.querySelector('[data-puck-base]') as HTMLElement | null;
    const arrowEl = markerEl.querySelector('[data-puck-arrow]') as HTMLElement | null;
    if (!baseEl || !arrowEl) return;

    const is3dView = viewMode === '3D_SIMPLES' || viewMode === 'BIRD_VIEW';
    if (!is3dView) {
      // Em 2D e Carta Militar mantém a seta plana
      baseEl.style.transform = 'scale(1)';
      arrowEl.style.transform = 'translateZ(0px) rotateX(0deg) rotateY(0deg)';
      return;
    }

    const clampedLean = Math.max(-45, Math.min(45, effectiveLeanAngle || 0));
    const tiltX = viewMode === 'BIRD_VIEW' ? -24 : -16;
    const liftZ = viewMode === 'BIRD_VIEW' ? 10 : 6;

    baseEl.style.transform = 'scale(1.06)';
    arrowEl.style.transform = `translateZ(${liftZ}px) rotateX(${tiltX}deg) rotateY(${clampedLean}deg)`;
  }, [viewMode, effectiveLeanAngle]);

  const isRouteNavigating = navSnapshot.status !== 'IDLE';
  const isCockpitActive = isRouteNavigating || isFreeRideActive;

  // Mantém ecrã ativo durante gravação, navegação ativa ou condução (> 5 km/h)
  const displayedSpeed = speedKmh > 0 ? speedKmh : liveGpsSpeedKmh;
  useWakeLock({
    enabled:
      effectiveRecording ||
      isCockpitActive ||
      displayedSpeed >= 5,
  });

  useEffect(() => {
    return blackboxRecorderService.subscribeStatus((status) => {
      setRecorderStatus(status);
    });
  }, []);

  const effectiveRouteCoords = activeRouteCoordinates ?? internalRouteCoords;
  latestRouteRef.current = effectiveRouteCoords;

  useEffect(() => {
    setLocalAudioMuted(audioMuted);
    intercomAudioService.setMuted(audioMuted);
  }, [audioMuted]);

  // Renderiza ponto pulsante cor de laranja no mapa quando surge um aviso de radar ativo
  useEffect(() => {
    const map = mapInstanceRef.current;
    const banner = activeCriticalAlert ?? liveSafetyBanner;

    if (!map || !banner) {
      activeRadarPulseMarkerRef.current?.remove();
      activeRadarPulseMarkerRef.current = null;
      return;
    }

    const bannerRecord = banner as unknown as Record<string, unknown>;
    let targetLat =
      typeof bannerRecord.lat === 'number' ? bannerRecord.lat : null;
    let targetLng =
      typeof bannerRecord.lng === 'number'
        ? bannerRecord.lng
        : typeof bannerRecord.lon === 'number'
          ? bannerRecord.lon
          : null;

    // Fallback: procura o radar SINCRO mais próximo à frente caso o banner não traga lat/lng explícitos
    if (targetLat === null || targetLng === null) {
      const [curLon, curLat] = currentCoordsRef.current;
      let bestDist = Infinity;
      for (let i = 0; i < RADARES_SINCRO_PT.length; i += 1) {
        const r = RADARES_SINCRO_PT[i];
        const d = haversineMeters(curLat, curLon, r.lat, r.lng);
        if (d < bestDist && d <= 1000) {
          bestDist = d;
          targetLat = r.lat;
          targetLng = r.lng;
        }
      }
    }

    if (targetLat === null || targetLng === null) {
      activeRadarPulseMarkerRef.current?.remove();
      activeRadarPulseMarkerRef.current = null;
      return;
    }

    const isSpeeding =
      typeof banner.speedLimitKmh === 'number' &&
      displayedSpeed > banner.speedLimitKmh + 3;

    if (!activeRadarPulseMarkerRef.current) {
      const el = document.createElement('div');
      el.className = `motoatlas-radar-marker${isSpeeding ? ' is-speeding' : ''}`;
      el.innerHTML =
        '<span class="motoatlas-radar-pulse"></span><span class="motoatlas-radar-core"></span>';

      activeRadarPulseMarkerRef.current = new maplibregl.Marker({
        element: el,
        anchor: 'center',
      })
        .setLngLat([targetLng, targetLat])
        .addTo(map);
    } else {
      activeRadarPulseMarkerRef.current.setLngLat([targetLng, targetLat]);
      activeRadarPulseMarkerRef.current
        .getElement()
        .classList.toggle('is-speeding', isSpeeding);
    }
  }, [activeCriticalAlert, liveSafetyBanner, displayedSpeed]);

  // Atualização meteorológica inicial e periódica (respeita cache inteligente de 3 min / 5 km)
  useEffect(() => {
    let active = true;
    const syncWeather = () => {
      const [lon, lat] = currentCoordsRef.current;
      void weatherService.getWeatherForCoords(lat, lon).then((snap) => {
        if (!active || !snap) return;
        liveWeatherRef.current = snap;
        setLiveWeatherSnapshot(snap);
      });
    };
    syncWeather();
    const timer = window.setInterval(syncWeather, 180000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (externalSettings) {
      setLocalSettings(externalSettings);
      return;
    }
    let mounted = true;
    getAppSettings()
      .then((loaded) => {
        if (mounted) setLocalSettings(loaded);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [externalSettings]);

  useEffect(() => {
    const prewarm = normalizePrewarmMs(
      localSettings.app.bluetoothAudioPrewarm?.prewarmLeadTimeMs ??
        localSettings.app.intercomBluetoothWarmupMs
    );
    intercomAudioService.setPrewarmDurationMs(prewarm);
  }, [localSettings.app]);

  const triggerRealRouteRecalculation = useCallback(
    async (originLat: number, originLon: number) => {
      const destination = activeDestinationRef.current;
      if (!destination || isRecalculatingRef.current) return;

      const now = Date.now();
      if (now - lastRecalculationTimeRef.current < 8000) return;

      isRecalculatingRef.current = true;
      lastRecalculationTimeRef.current = now;

      routeAbortControllerRef.current?.abort();
      const controller = new AbortController();
      routeAbortControllerRef.current = controller;

      try {
        const mod = routingModule as Record<string, unknown>;
        const calcFn =
          mod.calculateMotorcycleRoutes ??
          mod.calcularRotasMota ??
          mod.calculateRouteOptions;

        if (typeof calcFn === 'function') {
          const options = (await (
            calcFn as (params: unknown) => Promise<CalculatedRouteOption[]>
          )({
            origin: { lat: originLat, lon: originLon },
            destination,
            selectedProfile: activeProfileRef.current,
            signal: controller.signal,
          })) as CalculatedRouteOption[];

          if (controller.signal.aborted) return;

          const bestOption = Array.isArray(options) ? options[0] : null;
          if (bestOption?.route) {
            spokenThresholdsRef.current.clear();
            const restartedSnap = navigationEngine.replaceActiveRoute(
              bestOption.route
            );
            setNavSnapshot(restartedSnap);

            const newCoords: Array<[number, number]> =
              bestOption.route.geometry.map((pt) => [pt.lon, pt.lat]);
            setInternalRouteCoords(newCoords);

            if (mapInstanceRef.current && mapInstanceRef.current.isStyleLoaded()) {
              ensureEnhancedRouteCoreAndHalo(mapInstanceRef.current, newCoords, activeTrafficIncidentsRef.current);
            }
          }
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          console.warn('[MotoAtlas] Falha no recálculo de rota:', err);
        }
      } finally {
        isRecalculatingRef.current = false;
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = navigationEngine.subscribe((nextSnap) => {
      if (nextSnap.status === 'OFF_ROUTE') {
        const [curLon, curLat] = currentCoordsRef.current;
        const routePoly = latestRouteRef.current;
        const distToRoute = routePoly
          ? minDistanceToPolylineMeters(curLat, curLon, routePoly)
          : Infinity;

        if (distToRoute <= OFF_ROUTE_INITIAL_TOLERANCE_METERS) {
          return;
        }
      }

      setNavSnapshot(nextSnap);
      maybeTriggerManeuverVoicePrompt(nextSnap);
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeCriticalAlert) return;
    const phrase = buildWazeStyleAlertPhrasePt({
      type: 'RADAR_FIXED',
      distanceMeters: activeCriticalAlert.distanceMeters,
    });
    intercomAudioService.enqueue({
      id: `crit_${activeCriticalAlert.title}_${Math.round(
        activeCriticalAlert.distanceMeters / 50
      )}`,
      priority: 'CRITICAL',
      alertType: 'RADAR_FIXED',
      spokenText: phrase,
      ttlMs: 9000,
    });
  }, [activeCriticalAlert]);

  const maybeTriggerManeuverVoicePrompt = (snap: NavigationHudSnapshot) => {
    if (snap.status === 'IDLE') return;

    if (snap.status === 'OFF_ROUTE') {
      const offKey = `offroute_${snap.routeId}_${snap.currentStepIndex}`;
      if (!spokenThresholdsRef.current.has(offKey)) {
        spokenThresholdsRef.current.add(offKey);
        intercomAudioService.enqueue({
          id: offKey,
          priority: 'INFO',
          alertType: 'ROUTE_RECALCULATED',
          spokenText: buildWazeStyleAlertPhrasePt({
            type: 'ROUTE_RECALCULATED',
          }),
          ttlMs: 6000,
        });
      }
      const [curLon, curLat] = currentCoordsRef.current;
      void triggerRealRouteRecalculation(curLat, curLon);
      return;
    }

    if (snap.status === 'ARRIVED') {
      const arriveKey = `arrived_${snap.routeId}`;
      if (!spokenThresholdsRef.current.has(arriveKey)) {
        spokenThresholdsRef.current.add(arriveKey);
        intercomAudioService.enqueue({
          id: arriveKey,
          priority: 'MANEUVER',
          alertType: 'NAVIGATION_MANEUVER',
          spokenText: 'Chegaste ao teu destino.',
          ttlMs: 10000,
        });
      }
      return;
    }

    const step = snap.currentStep;
    if (!step) return;

    const dist = snap.distanceToManeuverMeters;
    let bucket: '500M' | '200M' | 'NOW' | null = null;
    if (dist <= 45) bucket = 'NOW';
    else if (dist >= 150 && dist <= 230) bucket = '200M';
    else if (dist >= 440 && dist <= 540) bucket = '500M';

    if (!bucket) return;

    const key = `${snap.routeId}_step_${snap.currentStepIndex}_${bucket}`;
    if (spokenThresholdsRef.current.has(key)) return;
    spokenThresholdsRef.current.add(key);

    const phrase = buildWazeStyleManeuverPhrasePt({
      maneuverType: step.maneuverType,
      distanceMeters: dist,
      roadName: step.roadName,
      roundaboutExit: step.roundaboutExit,
      suppressRoadName: snap.suppressRepeatedRoadNameInVoice,
    });

    intercomAudioService.enqueue({
      id: key,
      priority: 'MANEUVER',
      alertType: 'NAVIGATION_MANEUVER',
      spokenText: phrase,
      ttlMs: bucket === 'NOW' ? 4500 : 7500,
    });
  };

  useEffect(() => {
    if (!mapContainerRef.current) return;
    let disposed = false;

    async function initOrUpdateMap() {
      await ensurePmtilesProtocol(maplibregl);
      if (disposed || !mapContainerRef.current) return;

      const resolved = resolveActiveMapStyle(
        localSettings,
        currentCoordsRef.current,
        viewMode
      );
      // Ignora o viewMode na chave de estilo exceto quando entra/sai de CARTA_MILITAR,
      // evitando destruir o estilo WebGL e as camadas de rota ao alternar 2D / 3D / BIRD.
      const effectiveVisualVariant =
        viewMode === 'CARTA_MILITAR' ? 'CARTA_MILITAR' : 'VECTOR_STANDARD';
      const nextStyleKey = `${resolved.mode}:${
        resolved.activePmtilesFileName ?? 'none'
      }:${localSettings.cartography.mapTheme}:${effectiveVisualVariant}`;

      const preset = MAP_VIEW_PRESETS[viewMode];

      clearMapPoiOverlay();
      if (mapInstanceRef.current) {
        const existingMap = mapInstanceRef.current;
        if (activeStyleKeyRef.current !== nextStyleKey) {
          activeStyleKeyRef.current = nextStyleKey;
          existingMap.setStyle(resolved.style);

          const restoreRouteAfterStyleChange = () => {
            if (!mapInstanceRef.current) return;
            if (mapInstanceRef.current.isStyleLoaded()) {
              ensureEnhancedRouteCoreAndHalo(
                mapInstanceRef.current,
                latestRouteRef.current,
                activeTrafficIncidentsRef.current
              );
              const radarsGeoJson: GeoJSON.FeatureCollection = {
                type: 'FeatureCollection',
                features: RADARES_SINCRO_PT.map((r) => ({
                  type: 'Feature',
                  properties: { id: r.id, limite: r.limiteKmh, tipo: r.tipo },
                  geometry: { type: 'Point', coordinates: [r.lng, r.lat] },
                })),
              };
              if (!mapInstanceRef.current.getSource('motoatlas-radares')) {
                mapInstanceRef.current.addSource('motoatlas-radares', {
                  type: 'geojson',
                  data: radarsGeoJson,
                });
                mapInstanceRef.current.addLayer({
                  id: 'motoatlas-radares-core',
                  type: 'circle',
                  source: 'motoatlas-radares',
                  minzoom: 11,
                  paint: {
                    'circle-radius': 6,
                    'circle-color': [
                      'case',
                      ['==', ['get', 'tipo'], 'velocidade_media'],
                      '#0284C7',
                      '#EF4444',
                    ],
                    'circle-stroke-width': 2,
                    'circle-stroke-color': '#FFFFFF',
                  },
                });
              }
            }
          };

          existingMap.once('style.load', restoreRouteAfterStyleChange);
          existingMap.once('idle', restoreRouteAfterStyleChange);
          window.setTimeout(restoreRouteAfterStyleChange, 250);
        } else {
          // Mesmo quando o estilo base não muda, garante que a rota permanece visível
          if (existingMap.isStyleLoaded()) {
            ensureEnhancedRouteCoreAndHalo(existingMap, latestRouteRef.current, activeTrafficIncidentsRef.current);
          }
        }
        existingMap.easeTo({
          pitch: preset.pitch,
          zoom: 14.8 + preset.zoomDelta + userZoomOffsetRef.current,
          padding: getViewportMapPadding(hudLandscapeSideRef.current, viewMode),
          duration: 420,
        });
        return;
      }

      activeStyleKeyRef.current = nextStyleKey;
      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: resolved.style,
        center: currentCoordsRef.current,
        zoom: 14.8 + preset.zoomDelta + userZoomOffsetRef.current,
        pitch: preset.pitch,
        bearing: 0,
        attributionControl: false,
      });
      map.setPadding(getViewportMapPadding(hudLandscapeSideRef.current, viewMode));

      const ensureSafetyOverlayLayers = (targetMap: maplibregl.Map) => {
        if (!targetMap.isStyleLoaded()) return;

        const radarsGeoJson: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: RADARES_SINCRO_PT.map((r) => ({
            type: 'Feature',
            properties: {
              id: r.id,
              limite: r.limiteKmh,
              tipo: r.tipo,
            },
            geometry: { type: 'Point', coordinates: [r.lng, r.lat] },
          })),
        };

        if (!targetMap.getSource('motoatlas-radares')) {
          targetMap.addSource('motoatlas-radares', {
            type: 'geojson',
            data: radarsGeoJson,
          });
          targetMap.addLayer({
            id: 'motoatlas-radares-halo',
            type: 'circle',
            source: 'motoatlas-radares',
            minzoom: 11,
            paint: {
              'circle-radius': 12,
              'circle-color': [
                'case',
                ['==', ['get', 'tipo'], 'velocidade_media'],
                '#38BDF8',
                '#EF4444',
              ],
              'circle-opacity': 0.28,
            },
          });
          targetMap.addLayer({
            id: 'motoatlas-radares-core',
            type: 'circle',
            source: 'motoatlas-radares',
            minzoom: 11,
            paint: {
              'circle-radius': 6,
              'circle-color': [
                'case',
                ['==', ['get', 'tipo'], 'velocidade_media'],
                '#0284C7',
                '#EF4444',
              ],
              'circle-stroke-width': 2,
              'circle-stroke-color': '#FFFFFF',
            },
          });
        }

        const pnGeoJson: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: PONTOS_NEGROS_ANSR.map((pn) => ({
            type: 'Feature',
            properties: { id: pn.id, via: pn.via },
            geometry: { type: 'Point', coordinates: [pn.lng, pn.lat] },
          })),
        };

        if (!targetMap.getSource('motoatlas-pontos-negros')) {
          targetMap.addSource('motoatlas-pontos-negros', {
            type: 'geojson',
            data: pnGeoJson,
          });
          targetMap.addLayer({
            id: 'motoatlas-pn-core',
            type: 'circle',
            source: 'motoatlas-pontos-negros',
            minzoom: 11,
            paint: {
              'circle-radius': 5.5,
              'circle-color': '#F59E0B',
              'circle-stroke-width': 1.8,
              'circle-stroke-color': '#090D16',
            },
          });
        }
      };

      const syncRouteLayers = () => {
        if (map.isStyleLoaded()) {
          ensureEnhancedRouteCoreAndHalo(map, latestRouteRef.current, activeTrafficIncidentsRef.current);
          ensureSafetyOverlayLayers(map);
        }
      };

      map.on('load', syncRouteLayers);
      map.on('style.load', syncRouteLayers);

      // Toque simples no mapa serve apenas para explorar o mapa (não abre menu de destino)

      mapInstanceRef.current = map;

      const markerEl = document.createElement('div');
      markerEl.style.width = '62px';
      markerEl.style.height = '62px';
      markerEl.style.display = 'flex';
      markerEl.style.alignItems = 'center';
      markerEl.style.justifyContent = 'center';
      markerEl.style.perspective = '260px';
      markerEl.innerHTML = `
        <div data-puck-base style="
          width: 54px;
          height: 54px;
          border-radius: 9999px;
          background: radial-gradient(circle, rgba(0,229,255,0.38) 0%, rgba(14,165,233,0.16) 58%, rgba(0,229,255,0.02) 78%);
          border: 2.5px solid #38BDF8;
          box-shadow: 0 0 28px rgba(0,229,255,0.85), inset 0 0 12px rgba(224,242,254,0.35);
          display: flex;
          align-items: center;
          justify-content: center;
          transform-style: preserve-3d;
          transition: transform 140ms ease-out;
        ">
          <div data-puck-arrow style="
            width: 36px;
            height: 36px;
            display: flex;
            align-items: center;
            justify-content: center;
            transform-style: preserve-3d;
            transition: transform 110ms ease-out;
            filter: drop-shadow(0 6px 6px rgba(0,0,0,0.92)) drop-shadow(0 0 8px rgba(56,189,248,0.85));
          ">
            <svg viewBox="0 0 36 36" class="w-9 h-9" fill="none">
              <!-- Base/Espessura 3D inferior -->
              <path d="M18 31L6.5 30L18 24.5L29.5 30L18 31Z" fill="#0F172A" />
              <!-- Asa esquerda metálica iluminada -->
              <path d="M18 3L6.5 28.5L18 23V3Z" fill="#E0F2FE" />
              <!-- Asa direita metálica sombreada -->
              <path d="M18 3L29.5 28.5L18 23V3Z" fill="#0284C7" />
              <!-- Chanfro traseiro 3D -->
              <path d="M6.5 28.5L18 23L29.5 28.5L18 25.8L6.5 28.5Z" fill="#0369A1" />
              <!-- Contorno metálico branco/ciano -->
              <path d="M18 3L29.5 28.5L18 23L6.5 28.5L18 3Z" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round" />
            </svg>
          </div>
        </div>
      `;

      riderMarkerRef.current = new maplibregl.Marker({
        element: markerEl,
        pitchAlignment: 'map',
        rotationAlignment: 'map',
      })
        .setLngLat(currentCoordsRef.current)
        .addTo(map);
    }

    initOrUpdateMap();

    return () => {
      disposed = true;
    };
  }, [localSettings, viewMode]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !map.isStyleLoaded()) return;
    ensureEnhancedRouteCoreAndHalo(map, effectiveRouteCoords, activeTrafficIncidentsRef.current);
  }, [effectiveRouteCoords]);

  // Atualização periódica (3 min) do trânsito e incidentes ao longo da rota ativa
  useEffect(() => {
    if (!isRouteNavigating || !effectiveRouteCoords || effectiveRouteCoords.length < 2) {
      return;
    }
    const tomtomKey =
      (
        localSettings as unknown as {
          integrations?: { tomtomApiKey?: string };
        }
      )?.integrations?.tomtomApiKey ?? '';
    if (!tomtomKey.trim()) return;

    const refreshRouteTraffic = () => {
      const latLonCoords: Array<[number, number]> = effectiveRouteCoords.map(
        ([lon, lat]) => [lat, lon]
      );
      void avaliarTransitoNaRota(tomtomKey, latLonCoords).then((resumo) => {
        activeTrafficIncidentsRef.current = resumo.incidentes;
        tacticalSafetyMonitor.setTrafficIncidents(resumo.incidentes);
        if (mapInstanceRef.current && mapInstanceRef.current.isStyleLoaded()) {
          ensureEnhancedRouteCoreAndHalo(
            mapInstanceRef.current,
            effectiveRouteCoords,
            resumo.incidentes
          );
        }
      });
    };

    const intervalId = window.setInterval(refreshRouteTraffic, 180000);
    return () => window.clearInterval(intervalId);
  }, [isRouteNavigating, effectiveRouteCoords, localSettings]);

  useEffect(() => {
    return () => {
      routeAbortControllerRef.current?.abort();
      poiMarkersRef.current.forEach((m) => m.remove());
      poiMarkersRef.current = [];
      activeRadarPulseMarkerRef.current?.remove();
      destinationMarkerRef.current?.remove();
      riderMarkerRef.current?.remove();
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Ciclo GPS 1 Hz estável
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const rawLat = pos.coords.latitude;
        const rawLon = pos.coords.longitude;
        const rawSpeedKmh =
          typeof pos.coords.speed === 'number' &&
          !Number.isNaN(pos.coords.speed) &&
          pos.coords.speed >= 0
            ? pos.coords.speed * 3.6
            : speedPropRef.current;

        const nextAccuracy = Math.round(pos.coords.accuracy);
        setLiveAccuracy((prev) => (prev === nextAccuracy ? prev : nextAccuracy));

        const prevAccepted = lastAcceptedGpsRef.current;
        let effectiveLat = rawLat;
        let effectiveLon = rawLon;
        let effectiveSpeedKmh = rawSpeedKmh;

        if (prevAccepted) {
          const movedMeters = haversineMeters(
            prevAccepted.lat,
            prevAccepted.lon,
            rawLat,
            rawLon
          );
          if (
            movedMeters < GPS_DRIFT_MIN_DISTANCE_METERS &&
            rawSpeedKmh < GPS_DRIFT_MIN_SPEED_KMH
          ) {
            effectiveLat = prevAccepted.lat;
            effectiveLon = prevAccepted.lon;
            effectiveSpeedKmh = 0;
          } else {
            lastAcceptedGpsRef.current = { lat: rawLat, lon: rawLon };
          }
        } else {
          lastAcceptedGpsRef.current = { lat: rawLat, lon: rawLon };
        }

        const roundedSpeed = Math.round(effectiveSpeedKmh);
        setLiveGpsSpeedKmh((prev) =>
          Math.round(prev) === roundedSpeed ? prev : effectiveSpeedKmh
        );

        const nextLngLat: [number, number] = [effectiveLon, effectiveLat];
        currentCoordsRef.current = nextLngLat;

        const validHeading =
          typeof pos.coords.heading === 'number' &&
          !Number.isNaN(pos.coords.heading) &&
          effectiveSpeedKmh >= GPS_DRIFT_MIN_SPEED_KMH
            ? pos.coords.heading
            : lastHeadingRef.current;
        lastHeadingRef.current = validHeading;

        const currentHudStatus = navigationEngine.getSnapshot().status;
        let updatedNav = navigationEngine.getSnapshot();

        if (
          currentHudStatus === 'IDLE' ||
          effectiveSpeedKmh >= OFF_ROUTE_MIN_SPEED_KMH
        ) {
          updatedNav = navigationEngine.ingestGpsSample({
            lat: effectiveLat,
            lon: effectiveLon,
            speedKmh: effectiveSpeedKmh,
            headingDeg:
              typeof pos.coords.heading === 'number' &&
              !Number.isNaN(pos.coords.heading)
                ? pos.coords.heading
                : null,
            accuracyMeters: pos.coords.accuracy,
            timestampMs: pos.timestamp || Date.now(),
          });
        }

        intercomAudioService.updateTelemetryAndProgress({
          routeProgressMeters: 0,
          lat: effectiveLat,
          lon: effectiveLon,
          speedAtAlertKmh: effectiveSpeedKmh,
        });

        // Atualização meteorológica não bloqueante (cache 3 min / 5 km)
        void weatherService
          .getWeatherForCoords(effectiveLat, effectiveLon)
          .then((wxSnap) => {
            if (!wxSnap) return;
            const prev = liveWeatherRef.current;
            liveWeatherRef.current = wxSnap;
            if (
              !prev ||
              prev.timestampMs !== wxSnap.timestampMs ||
              prev.ambientTempC !== wxSnap.ambientTempC ||
              prev.hazardType !== wxSnap.hazardType
            ) {
              setLiveWeatherSnapshot(wxSnap);
            }
          });

        // Avaliação tática 1 Hz: Radares Fixos, Velocidade Média IC19, Pontos Negros ANSR, Trânsito e Meteorologia
        const safetyEval = tacticalSafetyMonitor.evaluateTick({
          lat: effectiveLat,
          lon: effectiveLon,
          speedKmh: effectiveSpeedKmh,
          headingDeg:
            typeof pos.coords.heading === 'number' &&
            !Number.isNaN(pos.coords.heading)
              ? pos.coords.heading
              : validHeading,
          timestampMs: pos.timestamp || Date.now(),
          weatherSnapshot: liveWeatherRef.current,
        });

        activeTrafficLevelRef.current = safetyEval.activeTrafficLevel;
        setLiveSafetyBanner(safetyEval.activeBanner);
        setLiveZoneSpeedLimitKmh(safetyEval.currentZoneSpeedLimitKmh);

        if (safetyEval.newWeatherAlertEvent) {
          const wxEvt = safetyEval.newWeatherAlertEvent;
          blackboxRecorderService.recordSafetyEvent({
            category: 'WEATHER',
            type: wxEvt.hazardType,
            severity: wxEvt.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
            lat: effectiveLat,
            lon: effectiveLon,
            speedAtAlertKmh: effectiveSpeedKmh,
            speedLimitKmh: safetyEval.currentZoneSpeedLimitKmh,
            description: wxEvt.title,
            spokenText: wxEvt.spokenText,
          });
        }

        if (safetyEval.newVoiceAlertToTrigger) {
          const trig = safetyEval.newVoiceAlertToTrigger;
          if (trig.alertType !== 'WEATHER_HAZARD') {
            blackboxRecorderService.recordSafetyEvent({
              category:
                trig.alertType === 'TRAFFIC_HAZARD'
                  ? 'TRAFFIC'
                  : trig.alertType === 'BLACK_SPOT_ANSR'
                    ? 'BLACK_SPOT'
                    : 'RADAR',
              type: trig.alertType,
              severity: 'CRITICAL',
              lat: effectiveLat,
              lon: effectiveLon,
              speedAtAlertKmh: effectiveSpeedKmh,
              speedLimitKmh: trig.speedLimitKmh ?? safetyEval.currentZoneSpeedLimitKmh,
              description: trig.title,
              spokenText: trig.spokenText,
            });
          }

          intercomAudioService.enqueue({
            id: `safety_${trig.id}_${Math.floor(Date.now() / 15000)}`,
            priority: 'CRITICAL',
            alertType:
              trig.alertType === 'BLACK_SPOT_ANSR'
                ? 'BLACK_SPOT_ANSR'
                : 'RADAR_FIXED',
            spokenText: trig.spokenText,
            ttlMs: 9000,
          });
        }

        resolveRoadNameAtPosition(
          effectiveLat,
          effectiveLon,
          updatedNav.currentStep?.roadName ?? null
        );

        const activeWx = liveWeatherRef.current;
        blackboxRecorderService.pushLiveTelemetrySample({
          lat: effectiveLat,
          lon: effectiveLon,
          alt:
            typeof pos.coords.altitude === 'number' &&
            !Number.isNaN(pos.coords.altitude)
              ? pos.coords.altitude
              : null,
          speedKmh: effectiveSpeedKmh,
          heading:
            typeof pos.coords.heading === 'number' &&
            !Number.isNaN(pos.coords.heading)
              ? pos.coords.heading
              : null,
          leanAngleDeg: inertialRef.current.isReceivingData
            ? inertialRef.current.leanAngleDeg
            : leanPropRef.current,
          accelLongG: inertialRef.current.accelLongG,
          accelLatG: inertialRef.current.accelLatG,
          roadName:
            updatedNav.currentStep?.roadName ||
            liveCurrentRoadName ||
            'Via sem nome',
          speedLimitKmh: safetyEval.currentZoneSpeedLimitKmh,
          trafficLevel: safetyEval.activeTrafficLevel,
          ambientTempC: activeWx ? activeWx.ambientTempC : null,
          humidityPct: activeWx ? activeWx.humidityPct : null,
          windSpeedKmh: activeWx ? activeWx.windSpeedKmh : null,
          windGustKmh: activeWx ? activeWx.windGustKmh : null,
          precipitationMmH: activeWx ? activeWx.precipitationMmH : null,
          weatherCondition: activeWx ? activeWx.conditionLabel : null,
        });

        const markerLngLat: [number, number] = updatedNav.snappedPosition
          ? [updatedNav.snappedPosition.lon, updatedNav.snappedPosition.lat]
          : nextLngLat;

        riderMarkerRef.current?.setLngLat(markerLngLat);
        riderMarkerRef.current?.setRotation(
          orientationModeRef.current === 'NORTE' ? validHeading : 0
        );
        if (effectiveSpeedKmh >= GPS_DRIFT_MIN_SPEED_KMH || !prevAccepted) {
          mapInstanceRef.current?.easeTo({
            center: markerLngLat,
            bearing: orientationModeRef.current === 'MARCHA' ? validHeading : 0,
            padding: getViewportMapPadding(
              hudLandscapeSideRef.current,
              viewModeRef.current
            ),
            duration: 650,
          });
        }
      },
      () => {},
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 8000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, []);

  const resolveRoadNameAtPosition = useCallback(
    (lat: number, lon: number, navStepRoad?: string | null) => {
      if (navStepRoad && navStepRoad.trim().length > 0) {
        setLiveCurrentRoadName(navStepRoad.trim());
        return;
      }

      // 1. Tenta extrair o nome da via diretamente das camadas vetoriais offline do mapa (.pmtiles)
      const map = mapInstanceRef.current;
      if (map && map.isStyleLoaded()) {
        try {
          const pt = map.project([lon, lat]);
          const bbox: [maplibregl.PointLike, maplibregl.PointLike] = [
            [pt.x - 28, pt.y - 28],
            [pt.x + 28, pt.y + 28],
          ];
          const features = map.queryRenderedFeatures(bbox);
          for (let i = 0; i < features.length; i += 1) {
            const props = features[i]?.properties as Record<string, unknown> | undefined;
            if (!props) continue;
            const candidate =
              (typeof props.ref === 'string' && props.ref.trim()) ||
              (typeof props.name === 'string' && props.name.trim()) ||
              (typeof props['name:pt'] === 'string' && props['name:pt'].trim()) ||
              '';
            if (candidate && candidate.length >= 2 && candidate.length <= 60) {
              setLiveCurrentRoadName(candidate);
              return;
            }
          }
        } catch {
          // ignora se o mapa ainda estiver em transição
        }
      }

      // 2. Fallback online ligeiro (apenas se deslocou > 120m desde a última consulta)
      const prevLookup = lastRoadLookupCoordsRef.current;
      if (
        prevLookup &&
        haversineMeters(prevLookup.lat, prevLookup.lon, lat, lon) < 120
      ) {
        return;
      }
      lastRoadLookupCoordsRef.current = { lat, lon };

      fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&zoom=17`,
        { headers: { 'Accept-Language': 'pt-PT,pt' } }
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          const addr = data?.address;
          const road =
            addr?.road ||
            addr?.pedestrian ||
            addr?.highway ||
            addr?.suburb ||
            addr?.town ||
            addr?.city ||
            '';
          if (typeof road === 'string' && road.trim().length > 0) {
            setLiveCurrentRoadName(road.trim());
          }
        })
        .catch(() => {});
    },
    []
  );

  const startDefaultBlackboxRecording = async (params: {
    initialEtaSeconds?: number | null;
    plannedDistanceMeters?: number | null;
  }) => {
    if (blackboxRecorderService.getStatusSnapshot().isRecording || isRecording) {
      return;
    }
    setSyncToast(null);
    setPeakLeanLeftDeg(0);
    setPeakLeanRightDeg(0);
    await blackboxRecorderService.startRecording({
      riderProfile: localSettings.motorcycle.riderProfileMode,
      routeMode: localSettings.rider.preferredRouteProfile,
      initialEtaSeconds: params.initialEtaSeconds ?? undefined,
      plannedDistanceMeters: params.plannedDistanceMeters ?? undefined,
    });
    onToggleRecording?.(true);
  };

  const stopAndSyncBlackboxRecordingIfActive = async () => {
    const currentlyRec =
      blackboxRecorderService.getStatusSnapshot().isRecording || isRecording;
    if (!currentlyRec) return;

    onToggleRecording?.(false);
    const result = await blackboxRecorderService.stopRecordingAndSync();
    const latestSnap = blackboxRecorderService.getStatusSnapshot();

    if (result?.syncStatus === 'VERIFIED') {
      setSyncToast({
        type: 'success',
        message: 'Caixa Negra (JSON + GPX) enviada para MotoAtlas_Logs!',
      });
    } else {
      setSyncToast({
        type: 'error',
        message:
          latestSnap.lastError ||
          'Gravação encerrada. Ficheiro guardado localmente.',
      });
    }
  };

  const handleStartFreeRide = () => {
    intercomAudioService.unlockAudio();
    void inertial.requestSensorPermission();
    activeTrafficIncidentsRef.current = [];
    tacticalSafetyMonitor.resetSession();
    setIsFreeRideActive(true);

    // Enriquecimento automático de radares fixos urbanos e velocidade média num raio de 15 km (Lisboa, Porto, etc.)
    void procurarRadaresOSMEmRaio(
      currentCoordsRef.current[1],
      currentCoordsRef.current[0],
      15
    ).then((osmLocalRadars) => {
      tacticalSafetyMonitor.mergeDynamicRadars(osmLocalRadars);
    });

    const tomtomKey =
      (
        localSettings as unknown as {
          integrations?: { tomtomApiKey?: string };
        }
      )?.integrations?.tomtomApiKey ?? '';
    if (tomtomKey.trim().length > 0 && Date.now() - lastFreeRideTrafficCheckRef.current > 180000) {
      lastFreeRideTrafficCheckRef.current = Date.now();
      void consultarIncidentesEmRaio(
        tomtomKey,
        currentCoordsRef.current[1],
        currentCoordsRef.current[0],
        12
      ).then((incList) => {
        tacticalSafetyMonitor.setTrafficIncidents(incList);
      });
    }
    resolveRoadNameAtPosition(
      currentCoordsRef.current[1],
      currentCoordsRef.current[0],
      null
    );
    void startDefaultBlackboxRecording({
      initialEtaSeconds: null,
      plannedDistanceMeters: null,
    });
  };

  const handleExitFreeRide = () => {
    setIsFreeRideActive(false);
    void stopAndSyncBlackboxRecordingIfActive();
  };

  const handleStartSelectedRoute = (option: CalculatedRouteOption) => {
    spokenThresholdsRef.current.clear();
    isRecalculatingRef.current = false;
    intercomAudioService.unlockAudio();
    void inertial.requestSensorPermission();

    const destPt = option.route.geometry[option.route.geometry.length - 1];
    if (destPt) {
      activeDestinationRef.current = { lat: destPt.lat, lon: destPt.lon };
    }

    setIsFreeRideActive(false);
    const startedSnap = navigationEngine.startRoute(option.route);
    setNavSnapshot(startedSnap);
    void startDefaultBlackboxRecording({
      initialEtaSeconds: startedSnap.remainingRouteDurationSeconds,
      plannedDistanceMeters: startedSnap.remainingRouteDistanceMeters,
    });

    const routeCoords: Array<[number, number]> = option.route.geometry.map(
      (pt) => [pt.lon, pt.lat]
    );
    setInternalRouteCoords(routeCoords);

    // Enriquecimento assíncrono não bloqueante: Radares OSM + Trânsito TomTom ao longo da rota
    tacticalSafetyMonitor.resetSession();
    const latLonCoords: Array<[number, number]> = option.route.geometry.map(
      (pt) => [pt.lat, pt.lon]
    );
    void procurarRadaresOSMNaRota(latLonCoords).then((osmRadars) => {
      tacticalSafetyMonitor.mergeDynamicRadars(osmRadars);
    });
    const tomtomKey =
      (
        localSettings as unknown as {
          integrations?: { tomtomApiKey?: string };
        }
      )?.integrations?.tomtomApiKey ?? '';
    if (tomtomKey.trim().length > 0) {
      void avaliarTransitoNaRota(tomtomKey, latLonCoords).then((resumo) => {
        activeTrafficIncidentsRef.current = resumo.incidentes;
        tacticalSafetyMonitor.setTrafficIncidents(resumo.incidentes);
        if (mapInstanceRef.current && mapInstanceRef.current.isStyleLoaded()) {
          ensureEnhancedRouteCoreAndHalo(
            mapInstanceRef.current,
            routeCoords,
            resumo.incidentes
          );
        }
      });
    }

    if (mapInstanceRef.current) {
      ensureEnhancedRouteCoreAndHalo(mapInstanceRef.current, routeCoords, activeTrafficIncidentsRef.current);
      if (destPt) {
        poiMarkersRef.current.forEach((m) => m.remove());
      poiMarkersRef.current = [];
      destinationMarkerRef.current?.remove();
        const destEl = document.createElement('div');
        destEl.className =
          'w-7 h-7 rounded-full bg-emerald-400 border-2 border-white shadow-[0_0_20px_rgba(16,185,129,0.9)]';
        destinationMarkerRef.current = new maplibregl.Marker({
          element: destEl,
        })
          .setLngLat([destPt.lon, destPt.lat])
          .addTo(mapInstanceRef.current);
      }
    }

    if (startedSnap.currentStep) {
      const initialPhrase = buildWazeStyleManeuverPhrasePt({
        maneuverType: startedSnap.currentStep.maneuverType,
        distanceMeters: startedSnap.distanceToManeuverMeters,
        roadName: startedSnap.currentStep.roadName,
        roundaboutExit: startedSnap.currentStep.roundaboutExit,
      });
      intercomAudioService.enqueue({
        id: `start_${option.optionId}_${Date.now()}`,
        priority: 'MANEUVER',
        alertType: 'NAVIGATION_MANEUVER',
        spokenText: initialPhrase,
        ttlMs: 8000,
      });
    }
  };

  const clearMapPoiOverlay = () => {
    poiMarkersRef.current.forEach((m) => m.remove());
    poiMarkersRef.current = [];
    setActivePoiCategory(null);
    setMapPoiItems([]);
    setIsLoadingPois(false);
  };

  const handleActivateMapPoiCategory = async (category: MapPoiCategory) => {
    if (activePoiCategory === category) {
      clearMapPoiOverlay();
      return;
    }

    poiMarkersRef.current.forEach((m) => m.remove());
    poiMarkersRef.current = [];
    setActivePoiCategory(category);
    setIsLoadingPois(true);

    const [curLon, curLat] = currentCoordsRef.current;
    const foundPois = await searchNearbyMapPois({
      category,
      lat: curLat,
      lon: curLon,
      radiusMeters: 6500,
    });

    setMapPoiItems(foundPois);
    setIsLoadingPois(false);

    const map = mapInstanceRef.current;
    if (!map) return;

    const meta = getPoiCategoryMeta(category);
    const bounds = new maplibregl.LngLatBounds();
    bounds.extend([curLon, curLat]);

    foundPois.forEach((poi) => {
      bounds.extend([poi.lon, poi.lat]);
      const el = document.createElement('button');
      el.type = 'button';
      el.title = `${poi.name} (${poi.subtitle})`;
      el.style.cssText = `
        min-width: 40px;
        height: 40px;
        padding: 0 8px;
        border-radius: 9999px;
        background: #0A0E14;
        border: 2.5px solid ${meta.accentHex};
        color: #FFFFFF;
        font-size: 16px;
        font-weight: 900;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 16px rgba(0,0,0,0.75);
        cursor: pointer;
      `;
      el.textContent = meta.badgeText;

      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setExternalPoiDestination({
          id: poi.id,
          name: poi.name,
          subtitle: poi.subtitle,
          lat: poi.lat,
          lon: poi.lon,
        });
      });

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([poi.lon, poi.lat])
        .addTo(map);
      poiMarkersRef.current.push(marker);
    });

    if (foundPois.length > 0) {
      map.fitBounds(bounds, {
        padding: { top: 96, bottom: 260, left: 48, right: 48 },
        maxZoom: 14.5,
        duration: 550,
      });
    }
  };

  const handleStopNavigation = () => {
    routeAbortControllerRef.current?.abort();
    routeAbortControllerRef.current = null;
    isRecalculatingRef.current = false;
    activeDestinationRef.current = null;
    spokenThresholdsRef.current.clear();

    navigationEngine.stopRoute();
    setNavSnapshot(navigationEngine.getSnapshot());
    setIsFreeRideActive(false);
    setLiveSafetyBanner(null);
    setLiveZoneSpeedLimitKmh(null);
    tacticalSafetyMonitor.resetSession();
    void stopAndSyncBlackboxRecordingIfActive();
    setInternalRouteCoords(undefined);
    setPinnedMapCoords(null);
    routeSessionKeyRef.current += 1;

    destinationMarkerRef.current?.remove();
    destinationMarkerRef.current = null;

    if (mapInstanceRef.current && mapInstanceRef.current.isStyleLoaded()) {
      ensureEnhancedRouteCoreAndHalo(mapInstanceRef.current, undefined);
    }
  };

  const handleRepeatCurrentManeuverVoice = () => {
    intercomAudioService.unlockAudio();
    const step = navSnapshot.currentStep;
    if (!step) return;
    const phrase = buildWazeStyleManeuverPhrasePt({
      maneuverType: step.maneuverType,
      distanceMeters: navSnapshot.distanceToManeuverMeters,
      roadName: step.roadName,
      roundaboutExit: step.roundaboutExit,
      suppressRoadName: navSnapshot.suppressRepeatedRoadNameInVoice,
    });
    intercomAudioService.enqueue({
      id: `repeat_${Date.now()}`,
      priority: 'MANEUVER',
      alertType: 'NAVIGATION_MANEUVER',
      spokenText: phrase,
      ttlMs: 7000,
    });
  };

  const performAppExit = async () => {
    persistScreenOrientation(detectCurrentScreenOrientation());
    setIsExitConfirmOpen(false);
    routeAbortControllerRef.current?.abort();
    navigationEngine.stopRoute();
    setNavSnapshot(navigationEngine.getSnapshot());
    setIsFreeRideActive(false);

    if (blackboxRecorderService.getStatusSnapshot().isRecording || isRecording) {
      onToggleRecording?.(false);
      try {
        await blackboxRecorderService.stopRecordingAndSync();
      } catch {
        // ignora erro de rede ao sair
      }
    }

    if (onExitApp) {
      onExitApp();
      return;
    }

    setHasExitedApp(true);
    try {
      window.close();
    } catch {
      // PWA standalone em iOS/Android pode bloquear window.close()
    }
  };

  const handleExitAppClick = () => {
    if (
      effectiveRecording ||
      isRouteNavigating ||
      isFreeRideActive
    ) {
      setIsExitConfirmOpen(true);
      return;
    }
    void performAppExit();
  };

  const handleToggleAudioClick = () => {
    intercomAudioService.unlockAudio();
    const nextMuted = !localAudioMuted;
    setLocalAudioMuted(nextMuted);
    intercomAudioService.setMuted(nextMuted);
    onToggleAudio?.();
  };

  const handleSelectViewMode = (nextMode: MapViewMode) => {
    setViewMode(nextMode);
    viewModeRef.current = nextMode;
    try {
      window.localStorage.setItem(MAP_VIEW_MODE_STORAGE_KEY, nextMode);
    } catch {
      // ignora
    }

    const preset = MAP_VIEW_PRESETS[nextMode];
    mapInstanceRef.current?.easeTo({
      center: currentCoordsRef.current,
      pitch: preset.pitch,
      zoom: 14.8 + preset.zoomDelta + userZoomOffsetRef.current,
      padding: getViewportMapPadding(hudLandscapeSideRef.current, nextMode),
      duration: 420,
    });
  };

  const handleToggleDayNightTheme = async () => {
    const isCurrentlyDay =
      localSettings.cartography.mapTheme === 'DAYLIGHT_HIGH_CONTRAST';
    const nextTheme: OfflineMapTheme = isCurrentlyDay
      ? 'TACTICAL_DARK'
      : 'DAYLIGHT_HIGH_CONTRAST';

    const updated: MotoAtlasSettings = {
      ...localSettings,
      cartography: {
        ...localSettings.cartography,
        mapTheme: nextTheme,
      },
    };
    setLocalSettings(updated);
    onSettingsUpdated?.(updated);
    try {
      await saveAppSettings(updated);
    } catch {
      // ignora
    }
  };

  const handleToggleOrientation = () => {
    const nextOrientation = orientationMode === 'MARCHA' ? 'NORTE' : 'MARCHA';
    setOrientationMode(nextOrientation);
    orientationModeRef.current = nextOrientation;
    try {
      window.localStorage.setItem(
        MAP_ORIENTATION_STORAGE_KEY,
        nextOrientation
      );
    } catch {
      // ignora
    }
    mapInstanceRef.current?.easeTo({
      bearing: nextOrientation === 'MARCHA' ? lastHeadingRef.current : 0,
      duration: 380,
    });
  };

  const handleAdjustUserZoom = (deltaStep: number) => {
    const nextOffset = Math.max(
      -3.5,
      Math.min(3.5, Number((userZoomOffsetRef.current + deltaStep).toFixed(2)))
    );
    userZoomOffsetRef.current = nextOffset;
    setUserZoomOffset(nextOffset);
    persistZoomOffset(nextOffset);

    const preset = MAP_VIEW_PRESETS[viewMode];
    mapInstanceRef.current?.easeTo({
      zoom: 15.0 + preset.zoomDelta + nextOffset,
      duration: 240,
    });
  };

  const recenterOnRider = () => {
    const preset = MAP_VIEW_PRESETS[viewMode];
    mapInstanceRef.current?.easeTo({
      center: currentCoordsRef.current,
      zoom: 15.2 + preset.zoomDelta + userZoomOffsetRef.current,
      pitch: preset.pitch,
      bearing: orientationModeRef.current === 'MARCHA' ? lastHeadingRef.current : 0,
      padding: getViewportMapPadding(
        hudLandscapeSideRef.current,
        viewModeRef.current
      ),
      duration: 450,
    });
    setIsViewMenuOpen(false);
  };

  const handleToggleBlackBoxRecording = async () => {
    const nextState = !effectiveRecording;
    intercomAudioService.unlockAudio();
    void inertial.requestSensorPermission();
    setSyncToast(null);

    if (nextState) {
      setPeakLeanLeftDeg(0);
      setPeakLeanRightDeg(0);
      await blackboxRecorderService.startRecording({
        riderProfile: localSettings.motorcycle.riderProfileMode,
        routeMode: localSettings.rider.preferredRouteProfile,
        initialEtaSeconds: navSnapshot.remainingRouteDurationSeconds,
        plannedDistanceMeters: navSnapshot.remainingRouteDistanceMeters,
      });
      onToggleRecording?.(true);
      return;
    }

    onToggleRecording?.(false);
    const result = await blackboxRecorderService.stopRecordingAndSync();
    const latestSnap = blackboxRecorderService.getStatusSnapshot();

    if (result?.syncStatus === 'VERIFIED') {
      setSyncToast({
        type: 'success',
        message: 'Caixa Negra (JSON + GPX) enviada para MotoAtlas_Logs!',
      });
    } else {
      setSyncToast({
        type: 'error',
        message:
          latestSnap.lastError ||
          'Erro ao enviar para o Google Drive. Ficheiro guardado localmente.',
      });
    }
  };

  const handleResetLeanPeaks = () => {
    void inertial.requestSensorPermission();
    setPeakLeanLeftDeg(0);
    setPeakLeanRightDeg(0);
  };

  const displayedAccuracy = gpsAccuracyMeters ?? liveAccuracy;
  const activePreset = MAP_VIEW_PRESETS[viewMode];
  const isDayMode =
    localSettings.cartography.mapTheme === 'DAYLIGHT_HIGH_CONTRAST';
  const isTelemetryLive =
    inertial.isReceivingData ||
    displayedAccuracy !== null ||
    effectiveRecording;

  const defaultRoutingProfile: MotorcycleRoutingProfileId = useMemo(() => {
    const pref = localSettings.rider.preferredRouteProfile;
    const resolved: MotorcycleRoutingProfileId =
      pref === 'TOURING' ? 'TOURING' : 'FAST';
    activeProfileRef.current = resolved;
    return resolved;
  }, [localSettings.rider.preferredRouteProfile]);

  const isLeftSide = hudLandscapeSide === 'LEFT';
  const needsHighContrastHud = isDayMode || viewMode === 'CARTA_MILITAR';

  return (
    <div
      className={`relative w-full h-[100dvh] overflow-hidden text-white flex flex-col justify-between ${
        isLeftSide ? 'landscape:flex-row-reverse' : 'landscape:flex-row'
      } landscape:items-stretch ${
        needsHighContrastHud ? 'motoatlas-day-high-contrast' : ''
      }`}
      style={{
        backgroundColor: '#0A0E14',
      }}
    >
      {/* CSS de alto contraste para Modo Dia / Carta Militar: garante leitura nítida sob sol direto */}
      {needsHighContrastHud && (
        <style>{`
          .motoatlas-day-high-contrast aside > div > div,
          .motoatlas-day-high-contrast aside > div > section,
          .motoatlas-day-high-contrast aside [class*="bg-[#"],
          .motoatlas-day-high-contrast header [class*="bg-[#"],
          .motoatlas-day-high-contrast [class*="backdrop-blur"] {
            background-color: rgba(9, 13, 22, 0.96) !important;
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65) !important;
          }
        `}</style>
      )}
      {/* Canvas MapLibre GL Vetorial (.pmtiles offline) */}
      <div ref={mapContainerRef} className="absolute inset-0 w-full h-full" />

      {/* COLUNA DO MAPA (Ocupa toda a largura livre oposta ao painel lateral em Landscape) */}
      <div className="relative z-20 flex-1 flex flex-col justify-between pointer-events-none min-w-0">
        {/* HUD SUPERIOR DO MAPA */}
        <header className="p-2.5 sm:p-4 space-y-2 pointer-events-none">
          <div className="flex items-start justify-end gap-2">
            {/* Direita: Vista + Áudio + Definições + Sair */}
            <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => setIsViewMenuOpen((prev) => !prev)}
                aria-expanded={isViewMenuOpen}
                aria-label="Opções de Vista do Mapa"
                className={`min-w-[58px] min-h-[48px] px-2.5 rounded-2xl border-2 font-black text-[11px] uppercase tracking-wider active:scale-95 transition-all shadow-lg flex flex-col items-center justify-center leading-tight ${
                  isViewMenuOpen
                    ? 'bg-amber-400 border-amber-200 text-[#0A0E14]'
                    : 'bg-[#0D131D]/95 hover:bg-slate-800 border-slate-700 text-amber-300'
                }`}
              >
                <span className="text-[8px] opacity-80">VISTA</span>
                <span>{activePreset.shortLabel}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleAudioClick}
                aria-label={
                  localAudioMuted
                    ? 'Ativar áudio do copiloto'
                    : 'Silenciar copiloto'
                }
                className={`min-w-[48px] min-h-[48px] rounded-2xl border-2 flex items-center justify-center active:scale-95 transition-all shadow-lg ${
                  localAudioMuted
                    ? 'bg-[#0D131D]/95 border-slate-700 text-slate-400'
                    : 'bg-[#00E5FF]/15 border-[#00E5FF] text-[#00E5FF]'
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  {!localAudioMuted && (
                    <>
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </>
                  )}
                  {localAudioMuted && <path d="M23 9l-6 6M17 9l6 6" />}
                </svg>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Abrir Definições MotoAtlas 3"
                title="Definições"
                className="min-w-[50px] min-h-[48px] px-3 rounded-2xl bg-[#0D131D]/95 hover:bg-slate-800 border-2 border-[#00E5FF]/70 text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-[0_0_20px_rgba(0,229,255,0.2)]"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-[#00E5FF] shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.09a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                <span className="hidden md:inline text-xs font-black tracking-wider uppercase text-slate-100">
                  DEFINIÇÕES
                </span>
              </button>

              <button
                type="button"
                onClick={handleExitAppClick}
                aria-label="Sair da aplicação"
                title="Sair da aplicação"
                className="min-w-[48px] min-h-[48px] rounded-2xl bg-[#1A1016]/95 hover:bg-[#2B141E] border-2 border-[#FF2A4B]/75 text-[#FF2A4B] flex items-center justify-center active:scale-95 transition-all shadow-[0_0_18px_rgba(255,42,75,0.22)]"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </div>

          {/* Em PORTRAIT: Banner Turn-by-Turn ou Ride Free no topo do ecrã (em Landscape vai para a coluna lateral!) */}
          <div className="landscape:hidden">
            {isRouteNavigating && (
              <div className="flex flex-col items-center">
                <TurnByTurnHudBanner
                  snapshot={navSnapshot}
                  onRepeatVoice={handleRepeatCurrentManeuverVoice}
                  onStopNavigation={handleStopNavigation}
                />
                <LaneGuidanceStrip snapshot={navSnapshot} />
              </div>
            )}
            {isFreeRideActive && !isRouteNavigating && (
              <FreeRideHudBanner
                currentRoadName={liveCurrentRoadName}
                isRecording={effectiveRecording}
                onExitFreeRide={handleExitFreeRide}
              />
            )}
          </div>

          {/* Notificação explícita de sincronização Google Drive */}
          {activePoiCategory && !isCockpitActive && (
            <div className="mx-auto max-w-md pointer-events-auto px-3.5 py-2.5 rounded-2xl bg-[#0D131E]/95 border-2 border-[#00E5FF]/60 shadow-2xl flex items-center justify-between gap-2.5 backdrop-blur-md">
              <div className="min-w-0">
                <p className="text-xs font-black text-white truncate">
                  {getPoiCategoryMeta(activePoiCategory).badgeText}{' '}
                  {getPoiCategoryMeta(activePoiCategory).label}{' '}
                  {!isLoadingPois && `(${mapPoiItems.length})`}
                </p>
                <p className="text-[11px] font-semibold text-cyan-300 truncate">
                  {isLoadingPois
                    ? 'A localizar pontos no mapa...'
                    : 'Toca num ícone no mapa para traçar rota'}
                </p>
              </div>
              <button
                type="button"
                onClick={clearMapPoiOverlay}
                className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-black text-slate-100 shrink-0 active:scale-95"
              >
                Fechar ✕
              </button>
            </div>
          )}

          {syncToast && (
            <div
              className={`mx-auto max-w-md pointer-events-auto px-4 py-2.5 rounded-2xl border-2 shadow-2xl flex items-center justify-between gap-3 ${
                syncToast.type === 'success'
                  ? 'bg-emerald-950/95 border-emerald-400 text-emerald-100'
                  : 'bg-red-950/95 border-red-400 text-red-100'
              }`}
            >
              <span className="text-xs font-bold leading-snug">
                {syncToast.message}
              </span>
              <button
                type="button"
                onClick={() => setSyncToast(null)}
                className="px-2.5 py-1 rounded-lg bg-white/10 text-xs font-black uppercase"
              >
                OK
              </button>
            </div>
          )}
        </header>

        {/* BOTÕES FLUTUANTES DO MAPA (Orientação + Recentrar GPS) */}
        <div
          className={`px-3 sm:px-4 pb-2.5 landscape:pb-3 flex pointer-events-none ${
            isLeftSide ? 'justify-end' : 'justify-end landscape:justify-start'
          }`}
        >
          <div className="flex flex-col landscape:flex-row gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={handleToggleOrientation}
              aria-label="Alternar orientação do mapa"
              title={
                orientationMode === 'MARCHA'
                  ? 'Orientação: Sentido da Marcha'
                  : 'Orientação: Norte em Cima'
              }
              className="w-11 h-11 rounded-2xl bg-[#0D131D]/90 hover:bg-slate-800 border border-slate-700/90 text-[#00E5FF] flex items-center justify-center shadow-lg active:scale-95 transition-all"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <polygon points="3 11 22 2 13 21 11 13 3 11" />
              </svg>
            </button>

            <div className="flex items-center rounded-2xl bg-[#0D131D]/95 border border-slate-700/90 shadow-lg overflow-hidden">
              <button
                type="button"
                onClick={() => handleAdjustUserZoom(-0.6)}
                aria-label="Afastar zoom do mapa"
                title={`Afastar Zoom (${userZoomOffset >= 0 ? `+${userZoomOffset.toFixed(1)}` : userZoomOffset.toFixed(1)})`}
                className="w-11 h-11 hover:bg-slate-800 text-slate-100 font-black text-xl flex items-center justify-center border-r border-slate-800 active:scale-95 transition-all"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => handleAdjustUserZoom(0.6)}
                aria-label="Aproximar zoom do mapa"
                title={`Aproximar Zoom (${userZoomOffset >= 0 ? `+${userZoomOffset.toFixed(1)}` : userZoomOffset.toFixed(1)})`}
                className="w-11 h-11 hover:bg-slate-800 text-[#00E5FF] font-black text-xl flex items-center justify-center active:scale-95 transition-all"
              >
                +
              </button>
            </div>

            <button
              type="button"
              onClick={recenterOnRider}
              aria-label="Recentrar mapa na mota"
              title="Recentrar na mota"
              className="w-11 h-11 rounded-2xl bg-[#0D131D]/90 hover:bg-slate-800 border border-slate-700/90 text-slate-100 flex items-center justify-center shadow-lg active:scale-95 transition-all"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <circle cx="12" cy="12" r="3" />
                <circle cx="12" cy="12" r="8" />
                <line x1="12" y1="2" x2="12" y2="4" />
                <line x1="12" y1="20" x2="12" y2="22" />
                <line x1="2" y1="12" x2="4" y2="12" />
                <line x1="20" y1="12" x2="22" y2="12" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* PAINEL UNIFICADO: Inferior em Portrait | Coluna Lateral (Esquerda ou Direita) em Landscape */}
      <aside
        className={`relative z-20 shrink-0 pointer-events-none flex flex-col justify-end landscape:w-[310px] landscape:h-full landscape:justify-between landscape:py-1.5 ${
          isLeftSide ? 'landscape:pl-1.5 landscape:pr-0' : 'landscape:pr-1.5 landscape:pl-0'
        }`}
      >
        {/* Em LANDSCAPE: Cartão de Direções OU Via Atual (Ride Free) alojado no topo da lateral por cima do velocímetro */}
        {isCockpitActive && (
          <div className="hidden landscape:block pointer-events-auto mb-1.5">
            {isRouteNavigating ? (
              <div className="flex flex-col items-center">
                <TurnByTurnHudBanner
                  snapshot={navSnapshot}
                  onRepeatVoice={handleRepeatCurrentManeuverVoice}
                  onStopNavigation={handleStopNavigation}
                />
                <LaneGuidanceStrip snapshot={navSnapshot} />
              </div>
            ) : (
              <FreeRideHudBanner
                currentRoadName={liveCurrentRoadName}
                isRecording={effectiveRecording}
                onExitFreeRide={handleExitFreeRide}
              />
            )}
          </div>
        )}

        {/* Estado Inicial (Sem Rota nem Ride Free): Aba estilo Waze com opção Ride Free */}
        {!isCockpitActive && (
          <div className="px-2 sm:px-3 landscape:px-0 landscape:h-full pointer-events-none">
            <WazeDestinationBottomSheet
              forceExpanded={isDestinationSheetExpanded}
              onExpandedChange={(expanded) =>
                setIsDestinationSheetExpanded(expanded)
              }
              isNavigationActive={false}
              currentOrigin={{
                lat: currentCoordsRef.current[1],
                lon: currentCoordsRef.current[0],
              }}
              pinnedMapCoords={pinnedMapCoords}
              externalSelectedDestination={externalPoiDestination}
              onClearExternalSelectedDestination={() =>
                setExternalPoiDestination(null)
              }
              activePoiCategory={activePoiCategory}
              onActivateMapPoiCategory={(cat) =>
                void handleActivateMapPoiCategory(cat)
              }
              onPreviewRouteChange={() => {
                // Antevisão de rota desativada para poupar recursos GPU/memória no iOS:
                // o mapa permanece centrado na mota até carregar em "INICIAR NAVEGAÇÃO".
              }}
              defaultProfile={defaultRoutingProfile}
              riderMode={
                localSettings.motorcycle.riderProfileMode === 'TOURING'
                  ? 'TOURING'
                  : 'URBAN'
              }
              landscapeSide={hudLandscapeSide}
              onStartRoute={handleStartSelectedRoute}
              onStartFreeRide={handleStartFreeRide}
            />
          </div>
        )}

        {/* Estado Ativo (Navegação ou Ride Free): Pílula Meteorológica + Cockpit Motorsport */}
        {isCockpitActive && (
          <div className="pointer-events-auto flex flex-col gap-1.5">
            {liveWeatherSnapshot && (
              <div
                aria-label="Meteorologia e vento em tempo real"
                className={`mx-2 sm:mx-3 landscape:mx-0 px-3 py-1.5 rounded-2xl border flex items-center justify-between gap-2 shadow-[0_8px_22px_rgba(0,0,0,0.72)] ${
                  liveWeatherSnapshot.hazardSeverity === 'CRITICAL'
                    ? 'bg-rose-950/95 border-rose-400 text-rose-100'
                    : liveWeatherSnapshot.hazardSeverity === 'WARNING'
                      ? 'bg-amber-950/95 border-amber-400 text-amber-100'
                      : 'bg-[#090D16]/92 border-slate-700/90 text-slate-100'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base leading-none shrink-0" aria-hidden="true">
                    {liveWeatherSnapshot.shortIcon}
                  </span>
                  <span
                    className={`text-sm font-black tabular-nums tracking-tight ${
                      liveWeatherSnapshot.ambientTempC <= 4
                        ? 'text-cyan-300'
                        : 'text-white'
                    }`}
                  >
                    {liveWeatherSnapshot.ambientTempC.toFixed(1)}°C
                  </span>
                  <span className="text-[11px] font-bold text-slate-300 truncate">
                    {liveWeatherSnapshot.conditionLabel}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 text-[11px] font-extrabold tabular-nums">
                  <span
                    className={
                      liveWeatherSnapshot.windGustKmh >= 45
                        ? 'text-amber-300'
                        : 'text-slate-300'
                    }
                    title="Vento médio e rajadas"
                  >
                    💨 {Math.round(liveWeatherSnapshot.windSpeedKmh)}
                    {liveWeatherSnapshot.windGustKmh >
                    liveWeatherSnapshot.windSpeedKmh + 5
                      ? ` (${Math.round(liveWeatherSnapshot.windGustKmh)})`
                      : ''}{' '}
                    km/h
                  </span>
                  {liveWeatherSnapshot.precipitationMmH > 0 && (
                    <span className="text-sky-300" title="Precipitação horária">
                      💧 {liveWeatherSnapshot.precipitationMmH.toFixed(1)} mm/h
                    </span>
                  )}
                </div>
              </div>
            )}

            <MotorsportCockpitDock
              speedKmh={displayedSpeed}
              speedLimitKmh={speedLimitKmh ?? liveZoneSpeedLimitKmh}
              currentRoadName={
                navSnapshot.currentStep?.roadName || liveCurrentRoadName || null
              }
              leanAngleDeg={effectiveLeanAngle}
              maxLeanLeftDeg={peakLeanLeftDeg}
              maxLeanRightDeg={peakLeanRightDeg}
              onResetLeanPeaks={handleResetLeanPeaks}
              activeCriticalAlert={activeCriticalAlert ?? liveSafetyBanner}
              gpsAccuracyMeters={displayedAccuracy}
              isTelemetryLive={isTelemetryLive}
              isRecording={effectiveRecording}
              onToggleRecording={handleToggleBlackBoxRecording}
              landscapeSide={hudLandscapeSide}
              onQuickReportRadar={() =>
                onQuickReportRadar?.({
                  lat: currentCoordsRef.current[1],
                  lon: currentCoordsRef.current[0],
                })
              }
            />
          </div>
        )}
      </aside>

      {/* PAINEL RÁPIDO DE VISTA DO MAPA */}
      {isViewMenuOpen && (
        <div
          className={`absolute top-16 landscape:top-14 right-3 sm:right-4 ${
            isLeftSide ? 'landscape:right-4' : 'landscape:right-[322px]'
          } z-30 w-[300px] landscape:w-[315px] max-h-[calc(100dvh-74px)] landscape:max-h-[calc(100dvh-64px)] overflow-y-auto overscroll-contain rounded-3xl ${
            needsHighContrastHud
              ? 'bg-[#090D16] border-2 border-slate-600'
              : 'bg-[#111722]/96 border-2 border-slate-700/90 backdrop-blur-xl'
          } p-3.5 landscape:p-2.5 shadow-[0_20px_50px_rgba(0,0,0,0.85)] space-y-2.5 landscape:space-y-1.5`}
        >
          <button
            type="button"
            onClick={() => setIsViewMenuOpen(false)}
            className="w-full min-h-[44px] landscape:min-h-[36px] px-3.5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-300 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            <span>↙ Voltar ao Cockpit</span>
          </button>

          <div className="p-2.5 landscape:p-2 rounded-2xl bg-[#0A0E14] border border-slate-800 space-y-2 landscape:space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-extrabold text-slate-200">
                🗺️ Vista do Mapa
              </span>
              <span className="text-xs font-black text-amber-400">
                {activePreset.label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 landscape:gap-1.5">
              {(
                [
                  '2D',
                  '3D_SIMPLES',
                  'BIRD_VIEW',
                  'CARTA_MILITAR',
                ] as MapViewMode[]
              ).map((modeKey) => {
                const item = MAP_VIEW_PRESETS[modeKey];
                const selected = viewMode === modeKey;
                return (
                  <button
                    key={modeKey}
                    type="button"
                    onClick={() => handleSelectViewMode(modeKey)}
                    className={`min-h-[46px] landscape:min-h-[38px] px-2.5 rounded-xl font-black text-xs transition-all active:scale-95 border ${
                      selected
                        ? 'bg-amber-400 border-amber-200 text-[#0A0E14] shadow-[0_0_18px_rgba(251,191,36,0.4)]'
                        : 'bg-[#151d2b] border-slate-800 text-slate-200 hover:border-slate-600'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grelha compacta de 3 botões quadrados: Lado Horizontal | Dia/Noite | Orientação */}
          <div className="grid grid-cols-3 gap-2 landscape:gap-1.5">
            <button
              type="button"
              onClick={handleToggleLandscapeSide}
              title={
                isLeftSide
                  ? 'Painel na Horizontal: Esquerda'
                  : 'Painel na Horizontal: Direita'
              }
              aria-label="Alternar lado do painel na horizontal"
              className="aspect-square min-h-[64px] landscape:min-h-[56px] rounded-2xl bg-[#0A0E14] hover:bg-slate-900 border border-slate-800 hover:border-[#00E5FF]/60 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 text-[#00E5FF]"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="4" width="18" height="16" rx="2.5" />
                {isLeftSide ? (
                  <rect x="3" y="4" width="6.5" height="16" rx="1.5" fill="currentColor" />
                ) : (
                  <rect x="14.5" y="4" width="6.5" height="16" rx="1.5" fill="currentColor" />
                )}
              </svg>
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-200">
                {isLeftSide ? '◀ ESQ' : 'DIR ▶'}
              </span>
            </button>

            <button
              type="button"
              disabled={viewMode === 'CARTA_MILITAR'}
              onClick={handleToggleDayNightTheme}
              title={
                viewMode === 'CARTA_MILITAR'
                  ? 'Cores do Mapa: Topográfico'
                  : isDayMode
                    ? 'Cores do Mapa: Dia'
                    : 'Cores do Mapa: Noite'
              }
              aria-label="Alternar tema Dia ou Noite do mapa"
              className="aspect-square min-h-[64px] landscape:min-h-[56px] rounded-2xl bg-[#0A0E14] hover:bg-slate-900 disabled:opacity-45 border border-slate-800 hover:border-amber-400/60 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all"
            >
              {isDayMode ? (
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-amber-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="4" fill="currentColor" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-amber-300"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="currentColor" />
                </svg>
              )}
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                {viewMode === 'CARTA_MILITAR'
                  ? 'TOPO'
                  : isDayMode
                    ? 'DIA'
                    : 'NOITE'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleOrientation}
              title={
                orientationMode === 'MARCHA'
                  ? 'Orientação: Sentido da Marcha'
                  : 'Orientação: Norte em Cima'
              }
              aria-label="Alternar orientação do mapa"
              className="aspect-square min-h-[64px] landscape:min-h-[56px] rounded-2xl bg-[#0A0E14] hover:bg-slate-900 border border-slate-800 hover:border-[#00E5FF]/60 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all"
            >
              {orientationMode === 'MARCHA' ? (
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-[#00E5FF]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="12 3 19 20 12 16 5 20 12 3" fill="currentColor" />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-rose-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <polygon points="12 6 14.5 12 12 10.5 9.5 12 12 6" fill="currentColor" />
                  <line x1="12" y1="12" x2="12" y2="18" />
                </svg>
              )}
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-200">
                {orientationMode === 'MARCHA' ? 'MARCHA' : 'NORTE'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={recenterOnRider}
            className="w-full min-h-[48px] landscape:min-h-[40px] px-3.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border-2 border-emerald-400/60 text-emerald-300 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            <span>◎ Recentrar na Mota</span>
          </button>
        </div>
      )}
      {/* MODAL DE CONFIRMAÇÃO AO SAIR DA APLICAÇÃO COM SESSÃO/GRAVAÇÃO ATIVA */}
      {isExitConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 pointer-events-auto">
          <div className="w-full max-w-sm rounded-3xl bg-[#111722] border-2 border-slate-700 p-5 shadow-2xl space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-black uppercase tracking-wider text-[#FF2A4B]">
                SAIR DO MOTOATLAS 3
              </p>
              <h3 className="text-lg font-black text-white">
                Encerrar sessão e gravação?
              </h3>
              <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                A navegação ou gravação BlackBox em curso será encerrada e os
                ficheiros guardados antes de sair.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setIsExitConfirmOpen(false)}
                className="min-h-[50px] rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-black uppercase tracking-wider text-slate-200 active:scale-95 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void performAppExit()}
                className="min-h-[50px] rounded-2xl bg-[#FF2A4B] hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(255,42,75,0.4)] active:scale-95 transition-all"
              >
                Sair Agora
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ECRÃ DE SESSÃO ENCERRADA (Para PWA em ecrã inteiro no iOS/Android) */}
      {hasExitedApp && (
        <div className="fixed inset-0 z-50 bg-[#0A0E14] text-white flex flex-col items-center justify-center p-6 text-center space-y-5 pointer-events-auto">
          <div className="w-16 h-16 rounded-3xl bg-emerald-500/15 border-2 border-emerald-400/60 flex items-center justify-center text-emerald-300 text-2xl font-black">
            ✓
          </div>
          <div className="space-y-1.5 max-w-xs">
            <h2 className="text-xl font-black tracking-tight">
              MotoAtlas 3 Encerrado
            </h2>
            <p className="text-xs font-semibold text-slate-400 leading-relaxed">
              Telemetria parada e ecrã libertado. Podes fechar a aplicação ou
              reabrir quando quiseres.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHasExitedApp(false)}
            className="min-h-[52px] px-6 rounded-2xl bg-[#00E5FF] text-[#0A0E14] font-black text-xs uppercase tracking-wider active:scale-95 transition-all"
          >
            Reabrir Painel
          </button>
        </div>
      )}
    </div>
  );
};

export default TacticalMapHUD;
