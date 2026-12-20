import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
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
import { RouteSelectorModal } from '../navigation/RouteSelectorModal';
import { TurnByTurnHudBanner } from '../navigation/TurnByTurnHudBanner';
import {
  blackboxRecorderService,
  type RecorderStatusSnapshot,
} from '../../services/blackboxRecorderService';
import { useInertialSensors } from '../../hooks/useInertialSensors';
import { useWakeLock } from '../../hooks/useWakeLock';

export interface TacticalMapHUDProps {
  settings?: MotoAtlasSettings;
  onSettingsUpdated?: (next: MotoAtlasSettings) => void;
  onOpenSettings: () => void;
  onToggleRecording?: (nextRecording: boolean) => void;
  onQuickReportRadar?: (coords: { lat: number; lon: number }) => void;
  isRecording?: boolean;
  speedKmh?: number;
  leanAngleDeg?: number;
  gpsAccuracyMeters?: number | null;
  radarsCount?: number;
  ansrCount?: number;
  activeRouteCoordinates?: Array<[number, number]>;
  activeCriticalAlert?: {
    title: string;
    distanceMeters: number;
  } | null;
  audioMuted?: boolean;
  onToggleAudio?: () => void;
}

const DEFAULT_LISBON_COORDS: [number, number] = [-9.3389, 38.7812]; // Rinchoa / Sintra
const MAP_VIEW_MODE_STORAGE_KEY = 'motoatlas3_map_view_mode_v1';
const MAP_ORIENTATION_STORAGE_KEY = 'motoatlas3_map_orientation_v1';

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

export const TacticalMapHUD: React.FC<TacticalMapHUDProps> = ({
  settings: externalSettings,
  onSettingsUpdated,
  onOpenSettings,
  onToggleRecording,
  onQuickReportRadar,
  isRecording = false,
  speedKmh = 0,
  leanAngleDeg = 0,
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
  const activeStyleKeyRef = useRef<string>('');
  const latestRouteRef = useRef<Array<[number, number]> | undefined>(
    activeRouteCoordinates
  );
  const spokenThresholdsRef = useRef<Set<string>>(new Set());

  // Refs mutáveis para desacoplar o loop GPS 1Hz dos re-renders da UI
  const currentCoordsRef = useRef<[number, number]>(DEFAULT_LISBON_COORDS);
  const lastAcceptedGpsRef = useRef<{ lat: number; lon: number } | null>(null);
  const lastHeadingRef = useRef<number>(0);
  const orientationModeRef = useRef<'MARCHA' | 'NORTE'>(loadSavedOrientation());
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
  const [isRouteModalOpen, setIsRouteModalOpen] = useState<boolean>(false);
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

  const inertial = useInertialSensors({
    enabled: true,
    zeroOffsetDeg:
      localSettings.app.sensorCalibration.zeroRollOffsetDeg ??
      localSettings.app.sensorCalibration.leanAngleOffsetDeg ??
      0,
  });

  // Mantém refs sincronizadas sem reiniciar efeitos
  orientationModeRef.current = orientationMode;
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

  useWakeLock({ enabled: effectiveRecording || navSnapshot.status !== 'IDLE' });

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

  // Sincroniza configurações de pré-aquecimento Bluetooth
  useEffect(() => {
    const prewarm = normalizePrewarmMs(
      localSettings.app.bluetoothAudioPrewarm?.prewarmLeadTimeMs ??
        localSettings.app.intercomBluetoothWarmupMs
    );
    intercomAudioService.setPrewarmDurationMs(prewarm);
  }, [localSettings.app]);

  // Executa recálculo real da rota e substitui a polilinha ativa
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
              ensureCyanRouteLayers(mapInstanceRef.current, newCoords);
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

  // Subscreve atualizações do motor matemático de navegação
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

  // Dispara avisos críticos externos via copiloto Bluetooth prioritário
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

  // Inicializa e atualiza o estilo vetorial MapLibre GL apenas quando tema ou vista mudam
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
      const nextStyleKey = `${resolved.mode}:${
        resolved.activePmtilesFileName ?? 'none'
      }:${localSettings.cartography.mapTheme}:${viewMode}`;

      const preset = MAP_VIEW_PRESETS[viewMode];

      if (mapInstanceRef.current) {
        if (activeStyleKeyRef.current !== nextStyleKey) {
          activeStyleKeyRef.current = nextStyleKey;
          mapInstanceRef.current.setStyle(resolved.style);
          mapInstanceRef.current.once('style.load', () => {
            if (mapInstanceRef.current) {
              ensureCyanRouteLayers(
                mapInstanceRef.current,
                latestRouteRef.current
              );
            }
          });
        }
        mapInstanceRef.current.easeTo({
          pitch: preset.pitch,
          duration: 420,
        });
        return;
      }

      activeStyleKeyRef.current = nextStyleKey;
      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: resolved.style,
        center: currentCoordsRef.current,
        zoom: 14.8 + preset.zoomDelta,
        pitch: preset.pitch,
        bearing: 0,
        attributionControl: false,
      });

      map.on('load', () => {
        ensureCyanRouteLayers(map, latestRouteRef.current);
      });

      map.on('click', (e) => {
        setPinnedMapCoords({
          lat: e.lngLat.lat,
          lon: e.lngLat.lng,
        });
      });

      mapInstanceRef.current = map;

      const markerEl = document.createElement('div');
      markerEl.className =
        'w-11 h-11 rounded-full bg-cyan-400/20 border-2 border-cyan-300 flex items-center justify-center shadow-[0_0_26px_rgba(0,229,255,0.65)]';
      markerEl.innerHTML = `
        <svg viewBox="0 0 24 24" class="w-5 h-5 text-cyan-300" fill="currentColor">
          <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" />
        </svg>
      `;

      riderMarkerRef.current = new maplibregl.Marker({ element: markerEl })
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
    ensureCyanRouteLayers(map, effectiveRouteCoords);
  }, [effectiveRouteCoords]);

  useEffect(() => {
    return () => {
      routeAbortControllerRef.current?.abort();
      destinationMarkerRef.current?.remove();
      riderMarkerRef.current?.remove();
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Ciclo GPS 1 Hz estável (array de dependências vazio `[]` para evitar piscar da interface)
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

        // Filtro Deadband de ruído GPS parado/indoor (< 5m e < 3 km/h)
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

        // Só permite avaliação de desvio de rota quando velocidade >= 5 km/h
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
          roadName: updatedNav.currentStep?.roadName || 'Via sem nome',
          speedLimitKmh: null,
          trafficLevel: 1,
        });

        const markerLngLat: [number, number] = updatedNav.snappedPosition
          ? [updatedNav.snappedPosition.lon, updatedNav.snappedPosition.lat]
          : nextLngLat;

        riderMarkerRef.current?.setLngLat(markerLngLat);
        if (effectiveSpeedKmh >= GPS_DRIFT_MIN_SPEED_KMH || !prevAccepted) {
          mapInstanceRef.current?.easeTo({
            center: markerLngLat,
            bearing: orientationModeRef.current === 'MARCHA' ? validHeading : 0,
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

  const handleStartSelectedRoute = (option: CalculatedRouteOption) => {
    spokenThresholdsRef.current.clear();
    isRecalculatingRef.current = false;
    intercomAudioService.unlockAudio();

    const destPt = option.route.geometry[option.route.geometry.length - 1];
    if (destPt) {
      activeDestinationRef.current = { lat: destPt.lat, lon: destPt.lon };
    }

    const startedSnap = navigationEngine.startRoute(option.route);
    setNavSnapshot(startedSnap);

    const routeCoords: Array<[number, number]> = option.route.geometry.map(
      (pt) => [pt.lon, pt.lat]
    );
    setInternalRouteCoords(routeCoords);

    if (mapInstanceRef.current) {
      ensureCyanRouteLayers(mapInstanceRef.current, routeCoords);
      if (destPt) {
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

  // Reset completo de todos os estados e abort de fetches pendentes ao Sair
  const handleStopNavigation = () => {
    routeAbortControllerRef.current?.abort();
    routeAbortControllerRef.current = null;
    isRecalculatingRef.current = false;
    activeDestinationRef.current = null;
    spokenThresholdsRef.current.clear();

    navigationEngine.stopRoute();
    setNavSnapshot(navigationEngine.getSnapshot());
    setInternalRouteCoords(undefined);
    setPinnedMapCoords(null);
    routeSessionKeyRef.current += 1;

    destinationMarkerRef.current?.remove();
    destinationMarkerRef.current = null;

    if (mapInstanceRef.current && mapInstanceRef.current.isStyleLoaded()) {
      ensureCyanRouteLayers(mapInstanceRef.current, undefined);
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

  const handleToggleAudioClick = () => {
    intercomAudioService.unlockAudio();
    const nextMuted = !localAudioMuted;
    setLocalAudioMuted(nextMuted);
    intercomAudioService.setMuted(nextMuted);
    onToggleAudio?.();
  };

  const handleSelectViewMode = (nextMode: MapViewMode) => {
    setViewMode(nextMode);
    try {
      window.localStorage.setItem(MAP_VIEW_MODE_STORAGE_KEY, nextMode);
    } catch {
      // ignora
    }

    const preset = MAP_VIEW_PRESETS[nextMode];
    mapInstanceRef.current?.easeTo({
      pitch: preset.pitch,
      zoom: 14.8 + preset.zoomDelta,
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

  const recenterOnRider = () => {
    const preset = MAP_VIEW_PRESETS[viewMode];
    mapInstanceRef.current?.easeTo({
      center: currentCoordsRef.current,
      zoom: 15.2 + preset.zoomDelta,
      pitch: preset.pitch,
      bearing: orientationModeRef.current === 'MARCHA' ? lastHeadingRef.current : 0,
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

  const displayedAccuracy = gpsAccuracyMeters ?? liveAccuracy;
  const displayedSpeed = speedKmh > 0 ? speedKmh : liveGpsSpeedKmh;
  const activePreset = MAP_VIEW_PRESETS[viewMode];
  const isDayMode =
    localSettings.cartography.mapTheme === 'DAYLIGHT_HIGH_CONTRAST';

  const defaultRoutingProfile: MotorcycleRoutingProfileId = useMemo(() => {
    const pref = localSettings.rider.preferredRouteProfile;
    const resolved: MotorcycleRoutingProfileId =
      pref === 'TOURING' ? 'TOURING' : 'FAST';
    activeProfileRef.current = resolved;
    return resolved;
  }, [localSettings.rider.preferredRouteProfile]);

  return (
    <div
      className="relative w-full h-screen overflow-hidden text-white select-none"
      style={{ backgroundColor: '#0A0E14' }}
    >
      {/* Canvas MapLibre GL Vetorial (.pmtiles offline) */}
      <div ref={mapContainerRef} className="absolute inset-0 w-full h-full" />

      {/* HUD SUPERIOR */}
      <div className="absolute top-0 left-0 right-0 z-20 p-3 sm:p-4 space-y-2.5 pointer-events-none">
        <div className="flex items-start justify-between gap-2">
          {/* Esquerda: Telemetria GPS + Vista Ativa + Contadores Radares/ANSR */}
          <div className="flex flex-col gap-1.5 pointer-events-auto">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#111722]/90 border border-slate-700/90 backdrop-blur text-xs font-extrabold">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  displayedAccuracy !== null && displayedAccuracy <= 25
                    ? 'bg-emerald-400'
                    : 'bg-amber-400'
                }`}
              />
              <span className="text-slate-100">
                GPS{' '}
                {displayedAccuracy !== null
                  ? `±${displayedAccuracy}M`
                  : 'A ADQUIRIR...'}
              </span>
              <span className="text-slate-600">|</span>
              <span className="text-amber-300">{activePreset.label}</span>
              <span className="text-slate-600">|</span>
              <span className="text-cyan-300">
                {radarsCount} Radares · {ansrCount} ANSR
              </span>
            </div>
          </div>

          {/* Direita: Botão Vista do Mapa (4 Vistas), Áudio e DEFINIÇÕES */}
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => setIsViewMenuOpen((prev) => !prev)}
              aria-expanded={isViewMenuOpen}
              aria-label="Opções de Vista do Mapa"
              className={`min-w-[68px] min-h-[54px] px-3 rounded-2xl border-2 font-black text-xs uppercase tracking-wider active:scale-95 transition-all shadow-lg flex flex-col items-center justify-center leading-tight ${
                isViewMenuOpen
                  ? 'bg-amber-400 border-amber-200 text-[#0A0E14]'
                  : 'bg-[#111722]/95 hover:bg-slate-800 border-slate-700 text-amber-300'
              }`}
            >
              <span className="text-[9px] opacity-80">VISTA</span>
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
              className={`min-w-[54px] min-h-[54px] rounded-2xl border-2 flex items-center justify-center active:scale-95 transition-all shadow-lg ${
                localAudioMuted
                  ? 'bg-[#111722]/95 border-slate-700 text-slate-400'
                  : 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-6 h-6"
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

            {/* BOTÃO DE DEFINIÇÕES (56x56px de alto contraste para luvas) */}
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Abrir Definições MotoAtlas 3"
              title="Definições"
              className="min-w-[56px] min-h-[56px] px-3.5 rounded-2xl bg-[#111722]/95 hover:bg-slate-800 border-2 border-cyan-400/70 text-white flex items-center justify-center gap-2 active:scale-95 transition-all shadow-[0_0_24px_rgba(0,229,255,0.2)]"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-6 h-6 text-cyan-300 shrink-0"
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
          </div>
        </div>

        {/* Banner Turn-by-Turn Ativo (quando há destino definido) */}
        <TurnByTurnHudBanner
          snapshot={navSnapshot}
          onRepeatVoice={handleRepeatCurrentManeuverVoice}
          onStopNavigation={handleStopNavigation}
        />

        {/* Notificação explícita de sincronização Google Drive */}
        {syncToast && (
          <div
            className={`mx-auto max-w-md pointer-events-auto px-4 py-3 rounded-2xl border-2 shadow-2xl flex items-center justify-between gap-3 ${
              syncToast.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-400 text-emerald-100'
                : 'bg-red-950/95 border-red-400 text-red-100'
            }`}
          >
            <span className="text-xs sm:text-sm font-bold leading-snug">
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

        {/* Alerta Crítico Estilo Waze (Radar / Ponto Negro) */}
        {activeCriticalAlert && (
          <div className="mx-auto max-w-md pointer-events-auto px-5 py-2.5 rounded-2xl bg-red-600 border-2 border-red-300 shadow-[0_0_32px_rgba(220,38,38,0.6)] flex items-center justify-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-white text-red-600 font-black text-sm flex items-center justify-center shrink-0">
              !
            </span>
            <span className="text-sm sm:text-base font-black tracking-wide text-white uppercase">
              {activeCriticalAlert.title} a{' '}
              {Math.round(activeCriticalAlert.distanceMeters)}m
            </span>
          </div>
        )}
      </div>

      {/* PAINEL RÁPIDO DE VISTA DO MAPA (4 Vistas: 2D, 3D Simples, Bird View, Carta Militar) */}
      {isViewMenuOpen && (
        <div className="absolute top-20 right-3 sm:right-4 z-30 w-[305px] rounded-3xl bg-[#111722]/96 border-2 border-slate-700/90 backdrop-blur-xl p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.85)] space-y-2.5">
          <button
            type="button"
            onClick={() => setIsViewMenuOpen(false)}
            className="w-full min-h-[46px] px-3.5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-300 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            <span>↙ Voltar ao Cockpit</span>
          </button>

          <div className="p-2.5 rounded-2xl bg-[#0A0E14] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-extrabold text-slate-200">
                🗺️ Vista do Mapa
              </span>
              <span className="text-xs font-black text-amber-400">
                {activePreset.label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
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
                    className={`min-h-[48px] px-2.5 rounded-xl font-black text-xs transition-all active:scale-95 border ${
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

          <button
            type="button"
            disabled={viewMode === 'CARTA_MILITAR'}
            onClick={handleToggleDayNightTheme}
            className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#0A0E14] hover:bg-slate-900 disabled:opacity-50 border border-slate-800 flex items-center justify-between text-xs font-extrabold active:scale-[0.99] transition-all"
          >
            <span className="text-slate-200">
              {isDayMode ? '☀️ Cores do Mapa' : '🌙 Cores do Mapa'}
            </span>
            <span className="font-black text-amber-400">
              {viewMode === 'CARTA_MILITAR'
                ? 'Topográfico'
                : isDayMode
                  ? 'Dia'
                  : 'Noite'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleOrientation}
            className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#0A0E14] hover:bg-slate-900 border border-slate-800 flex items-center justify-between text-xs font-extrabold active:scale-[0.99] transition-all"
          >
            <span className="text-slate-200">🧭 Orientação</span>
            <span className="font-black text-cyan-300">
              {orientationMode === 'MARCHA' ? 'Marcha' : 'Norte'}
            </span>
          </button>

          <button
            type="button"
            onClick={recenterOnRider}
            className="w-full min-h-[50px] px-3.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border-2 border-emerald-400/60 text-emerald-300 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            <span>◎ Recentrar na Mota</span>
          </button>
        </div>
      )}

      {/* HUD INFERIOR */}
      <div className="absolute bottom-0 left-0 right-0 z-20 p-3 sm:p-4 flex items-end justify-between gap-3 pointer-events-none">
        {/* Esquerda: Velocímetro e Ângulo de Inclinação Sobredimensionados (+30%) */}
        <div className="pointer-events-auto px-4 py-3 rounded-2xl bg-[#111722]/95 border-2 border-slate-800 shadow-2xl backdrop-blur">
          <div className="flex items-baseline gap-1.5">
            <span className="text-5xl sm:text-6xl font-black tracking-tight text-white leading-none">
              {Math.round(displayedSpeed)}
            </span>
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              KM/H
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-sm font-black text-cyan-300">
            <span>{Math.abs(Math.round(effectiveLeanAngle))}°</span>
            <span className="text-[10px] uppercase tracking-wider text-slate-500">
              LEAN
            </span>
          </div>
        </div>

        {/* Direita: Recentrar + Destino/Rota + Reportar Radar + Gravar Caixa Negra */}
        <div className="flex flex-col items-end gap-2.5 pointer-events-auto">
          <button
            type="button"
            onClick={recenterOnRider}
            aria-label="Recentrar mapa na mota"
            className="min-w-[54px] min-h-[54px] px-3 rounded-2xl bg-[#111722]/95 hover:bg-slate-800 border-2 border-slate-700 text-cyan-300 font-black text-xs active:scale-95 transition-all shadow-lg flex items-center justify-center"
          >
            ◎ GPS
          </button>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* BOTÃO DEFINIR DESTINO / ESCOLHER ROTA */}
            <button
              type="button"
              onClick={() => {
                intercomAudioService.unlockAudio();
                setIsRouteModalOpen(true);
              }}
              className={`min-h-[56px] px-4 rounded-2xl border-2 font-black text-sm tracking-wide uppercase active:scale-95 transition-all shadow-lg flex items-center gap-2 ${
                navSnapshot.status !== 'IDLE'
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : 'bg-[#111722]/95 hover:bg-slate-800 border-cyan-400/80 text-cyan-300'
              }`}
            >
              <span>🧭</span>
              <span>{navSnapshot.status !== 'IDLE' ? 'ROTA' : 'DESTINO'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onQuickReportRadar?.({
                  lat: currentCoordsRef.current[1],
                  lon: currentCoordsRef.current[0],
                })
              }
              className="min-h-[56px] px-3.5 rounded-2xl bg-[#111722]/95 hover:bg-slate-800 border-2 border-rose-500/70 text-rose-300 font-black text-sm tracking-wide active:scale-95 transition-all shadow-lg"
            >
              + RADAR
            </button>

            <button
              type="button"
              onClick={() => void handleToggleBlackBoxRecording()}
              className={`min-h-[56px] px-4 rounded-2xl border-2 font-black text-sm tracking-wider uppercase active:scale-95 transition-all shadow-lg flex items-center gap-2 ${
                effectiveRecording
                  ? 'bg-red-600 border-red-300 text-white animate-pulse'
                  : 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-[#0A0E14]'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full ${
                  effectiveRecording ? 'bg-white' : 'bg-[#0A0E14]'
                }`}
              />
              <span>{effectiveRecording ? 'A GRAVAR' : 'GRAVAR'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Modal Tátil de Seleção de Destino e Escolha de Rota (key força reset limpo após Sair) */}
      <RouteSelectorModal
        key={routeSessionKeyRef.current}
        isOpen={isRouteModalOpen}
        onClose={() => setIsRouteModalOpen(false)}
        currentOrigin={{
          lat: currentCoordsRef.current[1],
          lon: currentCoordsRef.current[0],
        }}
        pinnedMapCoords={pinnedMapCoords}
        defaultProfile={defaultRoutingProfile}
        riderMode={
          localSettings.motorcycle.riderProfileMode === 'TOURING'
            ? 'TOURING'
            : 'URBAN'
        }
        onStartRoute={handleStartSelectedRoute}
      />
    </div>
  );
};

export default TacticalMapHUD;
