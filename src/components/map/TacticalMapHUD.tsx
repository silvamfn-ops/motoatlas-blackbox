import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { getAppSettings } from '../../db/localDatabase';
import {
  DEFAULT_MOTOATLAS_SETTINGS,
  type MotoAtlasSettings,
} from '../../types/settings';
import {
  ensureCyanRouteLayers,
  ensurePmtilesProtocol,
  resolveActiveMapStyle,
} from '../../services/offlineMapStyleService';

export interface TacticalMapHUDProps {
  settings?: MotoAtlasSettings;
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

export const TacticalMapHUD: React.FC<TacticalMapHUDProps> = ({
  settings: externalSettings,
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
  const [is3D, setIs3D] = useState<boolean>(false);
  const [currentCoords, setCurrentCoords] = useState<[number, number]>(DEFAULT_LISBON_COORDS);
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(gpsAccuracyMeters);

  latestRouteRef.current = activeRouteCoordinates;

  // Sincroniza settings recebidas por props ou diretamente do IndexedDB (`localDatabase.ts`)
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

  // Inicializa o mapa MapLibre GL com o protocolo `.pmtiles` do MotoAtlas Solo 2
  useEffect(() => {
    if (!mapContainerRef.current) return;
    let disposed = false;

    async function initOrUpdateMap() {
      await ensurePmtilesProtocol(maplibregl);
      if (disposed || !mapContainerRef.current) return;

      const resolved = resolveActiveMapStyle(localSettings, currentCoords, is3D);
      const nextStyleKey = `${resolved.mode}:${resolved.activePmtilesFileName ?? 'none'}:${
        localSettings.cartography.mapTheme
      }:${is3D}`;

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
        return;
      }

      activeStyleKeyRef.current = nextStyleKey;
      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: resolved.style,
        center: currentCoords,
        zoom: 14.5,
        pitch: is3D ? 55 : 0,
        bearing: 0,
        attributionControl: false,
      });

      map.on('load', () => {
        ensureCyanRouteLayers(map, latestRouteRef.current);
      });

      mapInstanceRef.current = map;

      // Marcador tático do motociclo com aura ciano (#00E5FF)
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
  }, [localSettings, is3D]);

  // Atualiza polilinha da rota ativa em ciano luminoso sempre que a rota muda
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !map.isStyleLoaded()) return;
    ensureCyanRouteLayers(map, activeRouteCoordinates);
  }, [activeRouteCoordinates]);

  // Limpeza ao desmontar
  useEffect(() => {
    return () => {
      riderMarkerRef.current?.remove();
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Atualização GPS leve (1 Hz) desacoplada de re-renders pesados
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const nextLngLat: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        setCurrentCoords(nextLngLat);
        setLiveAccuracy(Math.round(pos.coords.accuracy));

        riderMarkerRef.current?.setLngLat(nextLngLat);
        mapInstanceRef.current?.easeTo({
          center: nextLngLat,
          bearing:
            typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
              ? pos.coords.heading
              : mapInstanceRef.current.getBearing(),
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
  }, []);

  const togglePerspective = () => {
    const next3D = !is3D;
    setIs3D(next3D);
    mapInstanceRef.current?.easeTo({
      pitch: next3D ? 55 : 0,
      duration: 400,
    });
  };

  const recenterOnRider = () => {
    mapInstanceRef.current?.easeTo({
      center: currentCoords,
      zoom: 15.5,
      pitch: is3D ? 55 : 0,
      duration: 450,
    });
  };

  const displayedAccuracy = gpsAccuracyMeters ?? liveAccuracy;

  return (
    <div
      className="relative w-full h-screen overflow-hidden text-white select-none"
      style={{ backgroundColor: '#0A0E14' }}
    >
      {/* Canvas MapLibre GL Vetorial Tactical Dark (.pmtiles offline) */}
      <div ref={mapContainerRef} className="absolute inset-0 w-full h-full" />

      {/* HUD SUPERIOR (Limpo, sem banner técnico de fallback) */}
      <div className="absolute top-0 left-0 right-0 z-20 p-3 sm:p-4 flex items-start justify-between gap-2 pointer-events-none">
        {/* Esquerda: Telemetria GPS + Contadores Radares/ANSR */}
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

        {/* Direita: Controlos Rápidos para Luvas (2D/3D, Áudio, DEFINIÇÕES) */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={togglePerspective}
            aria-label="Alternar perspetiva 2D e 3D"
            className="min-w-[54px] min-h-[54px] px-3 rounded-2xl bg-[#111722]/95 hover:bg-slate-800 border-2 border-slate-700 font-black text-sm text-cyan-300 active:scale-95 transition-all shadow-lg"
          >
            {is3D ? '3D' : '2D'}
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

          {/* BOTÃO DE DEFINIÇÕES (Engrenagem 56x56px de alto contraste para luvas) */}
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
