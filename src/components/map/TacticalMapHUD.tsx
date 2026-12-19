import React, { useEffect, useRef, useState } from 'react';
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
  const activeStyleKeyRef = useRef<string>('');
  const latestRouteRef = useRef<Array<[number, number]> | undefined>(activeRouteCoordinates);

  const [localSettings, setLocalSettings] = useState<MotoAtlasSettings>(
    externalSettings ?? DEFAULT_MOTOATLAS_SETTINGS
  );
  const [viewMode, setViewMode] = useState<MapViewMode>(() => loadSavedViewMode());
  const [orientationMode, setOrientationMode] = useState<'MARCHA' | 'NORTE'>(() =>
    loadSavedOrientation()
  );
  const [isViewMenuOpen, setIsViewMenuOpen] = useState<boolean>(false);
  const [currentCoords, setCurrentCoords] = useState<[number, number]>(DEFAULT_LISBON_COORDS);
  const [lastHeading, setLastHeading] = useState<number>(0);
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(gpsAccuracyMeters);

  latestRouteRef.current = activeRouteCoordinates;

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

  // Inicializa e atualiza o estilo vetorial MapLibre GL conforme a Vista e Tema ativos
  useEffect(() => {
    if (!mapContainerRef.current) return;
    let disposed = false;

    async function initOrUpdateMap() {
      await ensurePmtilesProtocol(maplibregl);
      if (disposed || !mapContainerRef.current) return;

      const resolved = resolveActiveMapStyle(localSettings, currentCoords, viewMode);
      const nextStyleKey = `${resolved.mode}:${resolved.activePmtilesFileName ?? 'none'}:${
        localSettings.cartography.mapTheme
      }:${viewMode}`;

      const preset = MAP_VIEW_PRESETS[viewMode];

      if (mapInstanceRef.current) {
        if (activeStyleKeyRef.current !== nextStyleKey) {
          activeStyleKeyRef.current = nextStyleKey;
          mapInstanceRef.current.setStyle(resolved.style);
          mapInstanceRef.current.once('style.load', () => {
            if (mapInstanceRef.current) {
              ensureCyanRouteLayers(mapInstanceRef.current, latestRouteRef.current);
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
        center: currentCoords,
        zoom: 14.8 + preset.zoomDelta,
        pitch: preset.pitch,
        bearing: 0,
        attributionControl: false,
      });

      map.on('load', () => {
        ensureCyanRouteLayers(map, latestRouteRef.current);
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
        .setLngLat(currentCoords)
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
    ensureCyanRouteLayers(map, activeRouteCoordinates);
  }, [activeRouteCoordinates]);

  useEffect(() => {
    return () => {
      riderMarkerRef.current?.remove();
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Atualização GPS leve (1 Hz) respeitando a Orientação (Marcha vs Norte)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const nextLngLat: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        setCurrentCoords(nextLngLat);
        setLiveAccuracy(Math.round(pos.coords.accuracy));

        const validHeading =
          typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
            ? pos.coords.heading
            : lastHeading;
        if (typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)) {
          setLastHeading(pos.coords.heading);
        }

        riderMarkerRef.current?.setLngLat(nextLngLat);
        mapInstanceRef.current?.easeTo({
          center: nextLngLat,
          bearing: orientationMode === 'MARCHA' ? validHeading : 0,
          duration: 650,
        });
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
  }, [orientationMode, lastHeading]);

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
    const isCurrentlyDay = localSettings.cartography.mapTheme === 'DAYLIGHT_HIGH_CONTRAST';
    const nextTheme: OfflineMapTheme = isCurrentlyDay
      ? 'TACTICAL_DARK_OLED'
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
    try {
      window.localStorage.setItem(MAP_ORIENTATION_STORAGE_KEY, nextOrientation);
    } catch {
      // ignora
    }
    mapInstanceRef.current?.easeTo({
      bearing: nextOrientation === 'MARCHA' ? lastHeading : 0,
      duration: 380,
    });
  };

  const recenterOnRider = () => {
    const preset = MAP_VIEW_PRESETS[viewMode];
    mapInstanceRef.current?.easeTo({
      center: currentCoords,
      zoom: 15.2 + preset.zoomDelta,
      pitch: preset.pitch,
      bearing: orientationMode === 'MARCHA' ? lastHeading : 0,
      duration: 450,
    });
    setIsViewMenuOpen(false);
  };

  const displayedAccuracy = gpsAccuracyMeters ?? liveAccuracy;
  const activePreset = MAP_VIEW_PRESETS[viewMode];
  const isDayMode = localSettings.cartography.mapTheme === 'DAYLIGHT_HIGH_CONTRAST';

  return (
    <div
      className="relative w-full h-screen overflow-hidden text-white select-none"
      style={{ backgroundColor: '#0A0E14' }}
    >
      {/* Canvas MapLibre GL Vetorial (.pmtiles offline) */}
      <div ref={mapContainerRef} className="absolute inset-0 w-full h-full" />

      {/* HUD SUPERIOR */}
      <div className="absolute top-0 left-0 right-0 z-20 p-3 sm:p-4 flex items-start justify-between gap-2 pointer-events-none">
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
              GPS {displayedAccuracy !== null ? `±${displayedAccuracy}M` : 'A ADQUIRIR...'}
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-amber-300">{activePreset.label}</span>
            <span className="text-slate-600">|</span>
            <span className="text-cyan-300">
              {radarsCount} Radares · {ansrCount} ANSR
            </span>
          </div>
        </div>

        {/* Centro: Alerta Crítico Estilo Waze (Radar / Ponto Negro) */}
        {activeCriticalAlert && (
          <div className="pointer-events-auto px-5 py-2.5 rounded-2xl bg-red-600 border-2 border-red-300 shadow-[0_0_32px_rgba(220,38,38,0.6)] flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-white text-red-600 font-black text-sm flex items-center justify-center shrink-0">
              !
            </span>
            <span className="text-sm sm:text-base font-black tracking-wide text-white uppercase">
              {activeCriticalAlert.title} a {Math.round(activeCriticalAlert.distanceMeters)}m
            </span>
          </div>
        )}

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
            onClick={onToggleAudio}
            aria-label={audioMuted ? 'Ativar áudio do copiloto' : 'Silenciar copiloto'}
            className={`min-w-[54px] min-h-[54px] rounded-2xl border-2 flex items-center justify-center active:scale-95 transition-all shadow-lg ${
              audioMuted
                ? 'bg-[#111722]/95 border-slate-700 text-slate-400'
                : 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
            }`}
          >
            <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              {!audioMuted && (
                <>
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </>
              )}
              {audioMuted && <path d="M23 9l-6 6M17 9l6 6" />}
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

      {/* PAINEL RÁPIDO DE VISTA DO MAPA (Estilo MotoAtlas Solo 2: 2D, 3D Simples, Bird View, Carta Militar) */}
      {isViewMenuOpen && (
        <div className="absolute top-20 right-3 sm:right-4 z-30 w-[305px] rounded-3xl bg-[#111722]/96 border-2 border-slate-700/90 backdrop-blur-xl p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.85)] space-y-2.5">
          {/* Fechar painel / Voltar ao Cockpit */}
          <button
            type="button"
            onClick={() => setIsViewMenuOpen(false)}
            className="w-full min-h-[46px] px-3.5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-300 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            <span>↙ Voltar ao Cockpit</span>
          </button>

          {/* Grelha 2x2: 2D, 3D Simples, Bird View, Carta Militar */}
          <div className="p-2.5 rounded-2xl bg-[#0A0E14] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-extrabold text-slate-200">🗺️ Vista do Mapa</span>
              <span className="text-xs font-black text-amber-400">{activePreset.label}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['2D', '3D_SIMPLES', 'BIRD_VIEW', 'CARTA_MILITAR'] as MapViewMode[]).map(
                (modeKey) => {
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
                }
              )}
            </div>
          </div>

          {/* Cores do Mapa: Noite / Dia */}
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
              {viewMode === 'CARTA_MILITAR' ? 'Topográfico' : isDayMode ? 'Dia' : 'Noite'}
            </span>
          </button>

          {/* Orientação: Marcha / Norte */}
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

          {/* Recentrar na Mota */}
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
              {Math.round(speedKmh)}
            </span>
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              KM/H
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-sm font-black text-cyan-300">
            <span>{Math.abs(Math.round(leanAngleDeg))}°</span>
            <span className="text-[10px] uppercase tracking-wider text-slate-500">
              LEAN
            </span>
          </div>
        </div>

        {/* Direita: Recentrar + Reportar Radar + Gravar Caixa Negra */}
        <div className="flex flex-col items-end gap-2.5 pointer-events-auto">
          <button
            type="button"
            onClick={recenterOnRider}
            aria-label="Recentrar mapa na mota"
            className="min-w-[54px] min-h-[54px] px-3 rounded-2xl bg-[#111722]/95 hover:bg-slate-800 border-2 border-slate-700 text-cyan-300 font-black text-xs active:scale-95 transition-all shadow-lg flex items-center justify-center"
          >
            ◎ GPS
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                onQuickReportRadar?.({
                  lat: currentCoords[1],
                  lon: currentCoords[0],
                })
              }
              className="min-h-[56px] px-4 rounded-2xl bg-[#111722]/95 hover:bg-slate-800 border-2 border-rose-500/70 text-rose-300 font-black text-sm tracking-wide active:scale-95 transition-all shadow-lg"
            >
              + RADAR
            </button>

            <button
              type="button"
              onClick={() => onToggleRecording?.(!isRecording)}
              className={`min-h-[56px] px-5 rounded-2xl border-2 font-black text-sm tracking-wider uppercase active:scale-95 transition-all shadow-lg flex items-center gap-2 ${
                isRecording
                  ? 'bg-red-600 border-red-300 text-white animate-pulse'
                  : 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-[#0A0E14]'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full ${
                  isRecording ? 'bg-white' : 'bg-[#0A0E14]'
                }`}
              />
              <span>{isRecording ? 'A GRAVAR' : 'GRAVAR'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TacticalMapHUD;
