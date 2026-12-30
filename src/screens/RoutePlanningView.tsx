import React, { useEffect, useState } from 'react';
import {
  addFavoriteDestination,
  loadPlanningShortcuts,
  removeFavoriteDestination,
  removeRecentDestination,
  saveRecentDestination,
  SavedDestinationItem,
} from '../core/navigation/planningShortcutsStore';
import { loadExtendedConfig } from '../core/settings/appConfigStore';
import {
  AutocompleteSuggestion,
  fetchDestinationSuggestions,
  geocodeDestinationQuery,
} from '../services/routing/geocodingService';
import { rideStore, useRideStore } from '../store/rideStore';
import { telemetryBus } from '../store/telemetryBus';
import {
  ActiveRouteData,
  MapColorScheme,
  MapViewMode,
  RiderProfile,
  RoutePreference,
} from '../types/state';
import { TacticalMapView } from '../components/map/TacticalMapView';

interface RoutePlanningViewProps {
  onCalculateDeterministicRoute: (
    destinationQuery: string,
    profile: RiderProfile,
    preference: RoutePreference
  ) => Promise<ActiveRouteData>;
  onImportGpxFromDrive: () => Promise<ActiveRouteData | null>;
  onStartRecordingBlackbox: (rideId: string, route: ActiveRouteData | null) => Promise<void>;
}

const PREFERENCE_OPTIONS: { id: RoutePreference; label: string }[] = [
  { id: 'RAPIDO', label: 'Rápido' },
  { id: 'SEM_PORTAGENS', label: 'Sem Portagens' },
  { id: 'NACIONAIS_CURVAS', label: 'Nacionais / Curvas' },
];

const PROFILE_OPTIONS: { id: RiderProfile; label: string }[] = [
  { id: 'STANDARD', label: 'Standard' },
  { id: 'URBAN_RIDER', label: 'Urban Rider' },
  { id: 'TOURING', label: 'Touring' },
];

const VIEW_MODE_CYCLE: { id: MapViewMode; label: string }[] = [
  { id: '3D_SIMPLES', label: '3D' },
  { id: 'BIRD_VIEW', label: 'BIRD' },
  { id: '2D', label: '2D' },
  { id: 'CARTA_MILITAR', label: 'CARTA' },
];

export const RoutePlanningView: React.FC<RoutePlanningViewProps> = ({
  onCalculateDeterministicRoute,
  onImportGpxFromDrive,
  onStartRecordingBlackbox,
}) => {
  const [destination, setDestination] = useState('');
  const [destinationSubtitle, setDestinationSubtitle] = useState('');
  const [preference, setPreference] = useState<RoutePreference>('RAPIDO');
  const [previewRoute, setPreviewRoute] = useState<ActiveRouteData | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Recolher/expandir painel inferior em modo vertical (iPhone antigo & Android moderno)
  const [isSheetCollapsed, setIsSheetCollapsed] = useState(false);

  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [shortcuts, setShortcuts] = useState(() => loadPlanningShortcuts());
  const [isManagingFavorites, setIsManagingFavorites] = useState(false);
  const [newFavLabel, setNewFavLabel] = useState('');
  const [newFavQuery, setNewFavQuery] = useState('');

  const riderProfile = useRideStore((s) => s.riderProfile);
  const mapUi = useRideStore((s) => s.mapUi);
  const lastTouchedMapCoord = useRideStore((s) => s.lastTouchedMapCoord);
  const isSidebarLeft = mapUi.panelSide === 'ESQUERDA';

  const currentViewLabel =
    VIEW_MODE_CYCLE.find((m) => m.id === mapUi.viewMode)?.label ?? '3D';

  useEffect(() => {
    const trimmed = destination.trim();
    if (trimmed.length < 2 || trimmed.startsWith('Ponto no Mapa')) {
      setSuggestions([]);
      setIsSearchingPlaces(false);
      return;
    }

    let cancelled = false;
    setIsSearchingPlaces(true);
    const timer = window.setTimeout(async () => {
      const latest = telemetryBus.getLatest();
      const results = await fetchDestinationSuggestions(trimmed, {
        lat: latest.snappedLat || latest.lat,
        lon: latest.snappedLon || latest.lon,
      });
      if (!cancelled) {
        setSuggestions(results);
        setIsSearchingPlaces(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [destination]);

  const cycleViewMode = () => {
    const idx = VIEW_MODE_CYCLE.findIndex((m) => m.id === mapUi.viewMode);
    const next = VIEW_MODE_CYCLE[(idx + 1) % VIEW_MODE_CYCLE.length];
    rideStore.setMapUi({ viewMode: next.id });
  };

  const toggleColorScheme = () => {
    const next: MapColorScheme = mapUi.colorScheme === 'NOITE' ? 'DIA' : 'NOITE';
    rideStore.setMapUi({ colorScheme: next });
  };

  const adjustZoom = (delta: number) => {
    const prevOffset =
      typeof (mapUi as unknown as { zoomOffset?: number }).zoomOffset === 'number'
        ? (mapUi as unknown as { zoomOffset: number }).zoomOffset
        : 0;
    const nextOffset = Math.max(-4, Math.min(3.5, prevOffset + delta));
    rideStore.setMapUi({ zoomOffset: nextOffset } as Partial<typeof mapUi>);
  };

  const calculateRouteForQuery = async (
    queryText: string,
    displayTitle?: string,
    displaySub?: string,
    overridePref?: RoutePreference,
    overrideProf?: RiderProfile
  ) => {
    const effectivePref = overridePref ?? preference;
    const effectiveProf = overrideProf ?? riderProfile;
    const cleaned = queryText.trim();
    if (!cleaned) return;

    setErrorMsg(null);
    setSuggestions([]);
    setIsCalculating(true);

    try {
      const route = await onCalculateDeterministicRoute(
        cleaned,
        effectiveProf,
        effectivePref
      );
      const finalName = displayTitle || route.destinationName || cleaned;
      const finalSub = displaySub || route.destinationSubtitle || '';

      const enrichedRoute: ActiveRouteData = {
        ...route,
        destinationName: finalName,
        destinationSubtitle: finalSub,
      };

      setPreviewRoute(enrichedRoute);
      setDestination(finalName);
      setDestinationSubtitle(finalSub);
      rideStore.setActiveRoute(enrichedRoute);

      if (!cleaned.startsWith('Ponto no Mapa')) {
        const updated = saveRecentDestination({
          label: finalName,
          subtitle: finalSub,
          query: cleaned,
          lat: enrichedRoute.destination.lat,
          lon: enrichedRoute.destination.lon,
        });
        setShortcuts(updated);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao calcular rota.');
    } finally {
      setIsCalculating(false);
    }
  };

  const handleSelectSuggestion = (item: AutocompleteSuggestion) => {
    setDestination(item.title);
    setDestinationSubtitle(item.subtitle);
    setSuggestions([]);
    calculateRouteForQuery(
      `${item.lat.toFixed(5)},${item.lon.toFixed(5)}`,
      item.title,
      item.subtitle
    );
  };

  const handleSelectSavedItem = (item: SavedDestinationItem) => {
    setDestination(item.label);
    setDestinationSubtitle(item.subtitle || '');
    const targetQuery =
      typeof item.lat === 'number' && typeof item.lon === 'number'
        ? `${item.lat.toFixed(5)},${item.lon.toFixed(5)}`
        : item.query;
    calculateRouteForQuery(targetQuery, item.label, item.subtitle || '');
  };

  const handleSelectMapPin = () => {
    if (!lastTouchedMapCoord) return;
    const coordStr = `${lastTouchedMapCoord.lat.toFixed(5)},${lastTouchedMapCoord.lon.toFixed(5)}`;
    const title = `Ponto no Mapa (${lastTouchedMapCoord.lat.toFixed(4)}, ${lastTouchedMapCoord.lon.toFixed(4)})`;
    setDestination(title);
    setDestinationSubtitle('Coordenada selecionada diretamente no mapa');
    calculateRouteForQuery(coordStr, title, 'Coordenada selecionada no mapa');
  };

  const handleImportGpx = async () => {
    setErrorMsg(null);
    setIsCalculating(true);
    try {
      const route = await onImportGpxFromDrive();
      if (route) {
        setPreviewRoute(route);
        setDestination(route.destinationName);
        setDestinationSubtitle('Traçado GPX importado');
        rideStore.setActiveRoute(route);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao importar GPX.');
    } finally {
      setIsCalculating(false);
    }
  };

  const handleStartRide = async () => {
    if (isStarting) return;
    setIsStarting(true);
    setErrorMsg(null);
    try {
      let routeToStart = previewRoute;
      if (!routeToStart && destination.trim().length > 0) {
        routeToStart = await onCalculateDeterministicRoute(
          destination.trim(),
          riderProfile,
          preference
        );
        setPreviewRoute(routeToStart);
        rideStore.setActiveRoute(routeToStart);
      }

      const cfg = loadExtendedConfig();
      const safeCallsign =
        cfg.pilot.callsign.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Piloto';
      const nowIso = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      const rideId = `MotoAtlas_${safeCallsign}_${nowIso}`;

      await onStartRecordingBlackbox(rideId, routeToStart);
      rideStore.setScreen('ACTIVE_RIDE');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao iniciar viagem.');
    } finally {
      setIsStarting(false);
    }
  };

  const handleAddFavorite = async () => {
    if (!newFavLabel.trim() || !newFavQuery.trim()) return;
    const latest = telemetryBus.getLatest();
    const geo = await geocodeDestinationQuery(newFavQuery.trim(), {
      lat: latest.snappedLat || latest.lat,
      lon: latest.snappedLon || latest.lon,
    });
    const updated = addFavoriteDestination({
      label: newFavLabel.trim(),
      subtitle: geo?.subtitle || newFavQuery.trim(),
      query: newFavQuery.trim(),
      lat: geo?.coord.lat,
      lon: geo?.coord.lon,
    });
    setShortcuts(updated);
    setNewFavLabel('');
    setNewFavQuery('');
  };

  const clearSelectedRoute = () => {
    setPreviewRoute(null);
    setDestination('');
    setDestinationSubtitle('');
    setSuggestions([]);
    setIsSheetCollapsed(false);
    rideStore.setActiveRoute(null);
  };

  return (
    <div className="relative h-[100dvh] min-h-screen w-screen overflow-hidden bg-[#0A0E14] text-white select-none">
      {/* 1. MAPA INTERATIVO FULL-SCREEN */}
      <div className="absolute inset-0 z-0">
        <TacticalMapView previewRoute={previewRoute} interactiveTouchSelect={true} />
      </div>

      {/* 2. CONTROLOS FLUTUANTES SUPERIORES (Respeitam safe-area-inset-top em iOS & Android) */}
      <div
        style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}
        className={`absolute top-0 z-20 px-3 flex items-center gap-2 ${
          isSidebarLeft ? 'right-0' : 'left-0'
        }`}
      >
        <button
          type="button"
          onClick={cycleViewMode}
          style={{ backgroundColor: '#0E141D' }}
          className="min-h-[46px] px-3 rounded-2xl bg-[#0E141D] border border-slate-700 flex flex-col items-center justify-center shadow-lg active:scale-95"
        >
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
            VISTA
          </span>
          <span className="text-xs font-black text-amber-300">{currentViewLabel}</span>
        </button>

        <button
          type="button"
          onClick={toggleColorScheme}
          style={{ backgroundColor: '#0E141D' }}
          className="min-h-[46px] px-3 rounded-2xl bg-[#0E141D] border border-slate-700 flex flex-col items-center justify-center shadow-lg active:scale-95"
        >
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
            TEMA
          </span>
          <span className="text-xs font-black text-slate-100">
            {mapUi.colorScheme === 'NOITE' ? 'NOITE' : 'DIA'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => rideStore.setMapUi({ voiceMuted: !mapUi.voiceMuted })}
          style={{ backgroundColor: '#0E141D' }}
          className={`min-h-[46px] w-12 rounded-2xl bg-[#0E141D] border flex items-center justify-center shadow-lg active:scale-95 ${
            mapUi.voiceMuted
              ? 'border-rose-500/70 text-rose-400'
              : 'border-[#00E5FF]/60 text-[#00E5FF]'
          }`}
          aria-label="Alternar Voz"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path
              d="M11 5L6 9H2V15H6L11 19V5Z"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {mapUi.voiceMuted ? (
              <path
                d="M22 9L16 15M16 9L22 15"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M15.5 8.5C16.8 9.8 16.8 14.2 15.5 15.5"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            )}
          </svg>
        </button>

        <button
          type="button"
          onClick={() => rideStore.setScreen('SETTINGS')}
          style={{ backgroundColor: '#0E141D' }}
          className="min-h-[46px] w-12 rounded-2xl bg-[#0E141D] border border-slate-700 text-slate-200 flex items-center justify-center shadow-lg active:scale-95"
          aria-label="Definições MotoAtlas"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="2.2" />
            <path
              d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
              stroke="currentColor"
              strokeWidth="1.8"
            />
          </svg>
        </button>
      </div>

      {/* 3. PAINEL DE DESTINO & ATALHOS (Recolhível em Retrato + Safe-Area Bottom) */}
      <aside
        style={{
          backgroundColor: 'rgba(13, 18, 26, 0.96)',
          paddingBottom: 'max(14px, env(safe-area-inset-bottom))',
        }}
        className={`absolute z-20 flex flex-col bg-[#0D121A]/96 backdrop-blur-md border-[#00E5FF]/40 shadow-[0_0_32px_rgba(0,0,0,0.88)] transition-all duration-200 ${
          isSidebarLeft
            ? 'bottom-0 left-0 right-0 max-h-[60%] rounded-t-3xl border-t-2 landscape:top-0 landscape:bottom-0 landscape:right-auto landscape:w-[44%] landscape:max-w-[330px] landscape:max-h-none landscape:rounded-none landscape:rounded-r-3xl landscape:border-t-0 landscape:border-r-2'
            : 'bottom-0 left-0 right-0 max-h-[60%] rounded-t-3xl border-t-2 landscape:top-0 landscape:bottom-0 landscape:left-auto landscape:w-[44%] landscape:max-w-[330px] landscape:max-h-none landscape:rounded-none landscape:rounded-l-3xl landscape:border-t-0 landscape:border-l-2'
        }`}
      >
        {/* Pega superior interativa em Retrato para recolher/expandir e ver o mapa */}
        <button
          type="button"
          onClick={() => setIsSheetCollapsed((v) => !v)}
          className="landscape:hidden w-full pt-2.5 pb-1 flex flex-col items-center justify-center gap-1"
          aria-label={isSheetCollapsed ? 'Expandir painel de destino' : 'Recolher painel para ver mapa'}
        >
          <div className="w-11 h-1.5 rounded-full bg-slate-600" />
          <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
            {isSheetCollapsed ? '▲ EXPANDIR DESTINO' : '▼ VER MAPA COMPLETO'}
          </span>
        </button>

        {/* Barra de Controlos Rápidos do Mapa integrada no topo do painel em Retrato (sem sobrepor o home indicator) */}
        <div className="landscape:hidden px-3.5 pb-2 flex items-center justify-between gap-1.5">
          {lastTouchedMapCoord ? (
            <button
              type="button"
              onClick={handleSelectMapPin}
              style={{ backgroundColor: '#241B08' }}
              className="flex-1 min-h-[40px] px-2.5 rounded-xl bg-[#241B08] border border-amber-400/80 text-amber-200 font-black text-[11px] flex items-center justify-between gap-1.5 truncate"
            >
              <span className="truncate">📍 Ponto no Mapa</span>
              <span className="text-amber-300 shrink-0">Ir →</span>
            </button>
          ) : (
            <span className="text-[10px] font-bold text-slate-400 truncate">
              Toca no mapa para marcar ponto
            </span>
          )}

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                rideStore.setMapUi({
                  orientation: mapUi.orientation === 'MARCHA' ? 'NORTE' : 'MARCHA',
                })
              }
              style={{ backgroundColor: '#121923' }}
              className="w-10 h-10 rounded-xl bg-[#121923] border border-slate-700 text-xs font-black text-[#00E5FF]"
              aria-label="Alternar Orientação"
            >
              {mapUi.orientation === 'MARCHA' ? '🧭' : 'N'}
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(-0.7)}
              style={{ backgroundColor: '#121923' }}
              className="w-10 h-10 rounded-xl bg-[#121923] border border-slate-700 text-base font-black text-white"
              aria-label="Reduzir Zoom"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(+0.7)}
              style={{ backgroundColor: '#121923' }}
              className="w-10 h-10 rounded-xl bg-[#121923] border border-slate-700 text-base font-black text-[#00E5FF]"
              aria-label="Aumentar Zoom"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => rideStore.triggerMapRecenter()}
              style={{ backgroundColor: '#121923' }}
              className="w-10 h-10 rounded-xl bg-[#121923] border border-[#00E5FF]/60 text-xs font-black text-white"
              aria-label="Recentrar na Mota"
            >
              ◎
            </button>
          </div>
        </div>

        {/* Conteúdo Scrollável (quando recolhido em retrato, mostra apenas a barra Destino? ou Rota Pronta) */}
        <div className="flex-1 overflow-y-auto px-3.5 pb-2 space-y-2.5 landscape:pt-4">
          {previewRoute ? (
            <div
              style={{ backgroundColor: '#121923' }}
              className="p-3 rounded-2xl bg-[#121923] border-2 border-[#00E5FF]/60 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-widest text-[#00E5FF]">
                    ROTA PRONTA
                  </div>
                  <div className="text-base font-black text-white truncate">
                    {previewRoute.destinationName}
                  </div>
                  {destinationSubtitle && (
                    <div className="text-[11px] font-bold text-slate-400 truncate">
                      {destinationSubtitle}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={clearSelectedRoute}
                  style={{ backgroundColor: '#0A0E14' }}
                  className="min-h-[42px] px-3 rounded-xl bg-[#0A0E14] border border-slate-700 text-xs font-black text-slate-300 shrink-0"
                >
                  ✕
                </button>
              </div>

              {!isSheetCollapsed && (
                <>
                  <div className="grid grid-cols-4 gap-1.5">
                    {PREFERENCE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setPreference(opt.id);
                          calculateRouteForQuery(
                            `${previewRoute.destination.lat.toFixed(5)},${previewRoute.destination.lon.toFixed(5)}`,
                            previewRoute.destinationName,
                            destinationSubtitle,
                            opt.id,
                            riderProfile
                          );
                        }}
                        style={{
                          backgroundColor: preference === opt.id ? '#00E5FF' : '#0A0E14',
                        }}
                        className={`min-h-[40px] px-1 rounded-xl font-black text-[10px] truncate transition-all ${
                          preference === opt.id
                            ? 'bg-[#00E5FF] text-[#0A0E14]'
                            : 'bg-[#0A0E14] text-slate-300 border border-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const idx = PROFILE_OPTIONS.findIndex((p) => p.id === riderProfile);
                        const next = PROFILE_OPTIONS[(idx + 1) % PROFILE_OPTIONS.length];
                        rideStore.setRiderProfile(next.id);
                        calculateRouteForQuery(
                          `${previewRoute.destination.lat.toFixed(5)},${previewRoute.destination.lon.toFixed(5)}`,
                          previewRoute.destinationName,
                          destinationSubtitle,
                          preference,
                          next.id
                        );
                      }}
                      style={{ backgroundColor: '#0A0E14' }}
                      className="min-h-[40px] px-1 rounded-xl bg-[#0A0E14] border border-[#00E5FF]/50 text-[10px] font-black text-[#00E5FF] truncate"
                    >
                      {PROFILE_OPTIONS.find((p) => p.id === riderProfile)?.label}
                    </button>
                  </div>

                  <div
                    style={{ backgroundColor: '#0A0E14' }}
                    className="p-2.5 rounded-xl bg-[#0A0E14] border border-emerald-500/40 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-black uppercase tracking-wider text-emerald-400 truncate">
                        {previewRoute.routeSummary || 'PERCURSO OTIMIZADO'}
                      </div>
                      <div className="text-xs font-bold text-slate-300 truncate">
                        {previewRoute.viaSummary || 'Traçado calculado'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-black text-white tabular-nums leading-tight">
                        {Math.max(1, Math.round(previewRoute.totalDurationSeconds / 60))} min
                      </div>
                      <div className="text-xs font-bold text-[#00E5FF] tabular-nums">
                        {(previewRoute.totalDistanceMeters / 1000).toFixed(1)} km
                      </div>
                    </div>
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={handleStartRide}
                disabled={isStarting}
                className="w-full min-h-[52px] rounded-2xl bg-emerald-400 active:bg-emerald-300 text-[#0A0E14] font-black text-sm uppercase tracking-wider shadow-[0_0_24px_rgba(52,211,153,0.45)] disabled:opacity-50"
              >
                {isStarting ? 'A ARRANCAR...' : 'INICIAR NAVEGAÇÃO →'}
              </button>
            </div>
          ) : (
            <>
              <div className="relative">
                <div
                  style={{ backgroundColor: '#121923' }}
                  className="flex items-center gap-2.5 min-h-[52px] px-3.5 rounded-2xl bg-[#121923] border-2 border-[#00E5FF]/80 focus-within:border-[#00E5FF]"
                >
                  <span className="text-[#00E5FF] text-lg font-black shrink-0">⌕</span>
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => {
                      setDestination(e.target.value);
                      if (isSheetCollapsed) setIsSheetCollapsed(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && destination.trim()) {
                        calculateRouteForQuery(destination);
                      }
                    }}
                    placeholder="Destino?"
                    className="flex-1 min-w-0 bg-transparent outline-none text-base font-black text-white placeholder:text-slate-400"
                  />
                  {destination && (
                    <button
                      type="button"
                      onClick={clearSelectedRoute}
                      className="text-xs font-black text-slate-400 px-2 py-1"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {(suggestions.length > 0 || isSearchingPlaces) && (
                  <div
                    style={{ backgroundColor: '#0E141D' }}
                    className="mt-1.5 rounded-2xl bg-[#0E141D] border-2 border-[#00E5FF]/60 shadow-2xl overflow-hidden divide-y divide-slate-800"
                  >
                    {isSearchingPlaces && suggestions.length === 0 ? (
                      <div className="p-3 text-xs font-bold text-[#00E5FF]">
                        A procurar moradas e locais...
                      </div>
                    ) : (
                      suggestions.map((sug) => (
                        <button
                          key={sug.id}
                          type="button"
                          onClick={() => handleSelectSuggestion(sug)}
                          className="w-full text-left px-3.5 py-2.5 active:bg-[#162232] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white truncate">
                              {sug.title}
                            </div>
                            <div className="text-[11px] font-bold text-slate-400 truncate">
                              {sug.subtitle}
                            </div>
                          </div>
                          {typeof sug.distanceKm === 'number' && (
                            <span className="text-[11px] font-black text-[#00E5FF] shrink-0">
                              {sug.distanceKm < 1
                                ? `${Math.round(sug.distanceKm * 1000)} m`
                                : `${sug.distanceKm.toFixed(1)} km`}
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {!isSheetCollapsed && (
                <>
                  {/* OS NOSSOS FAVORITOS */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                        ★ OS NOSSOS FAVORITOS
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsManagingFavorites((v) => !v)}
                        className="text-[10px] font-black text-slate-400"
                      >
                        {isManagingFavorites ? 'Fechar' : 'Gerir ›'}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={handleStartRide}
                        disabled={isStarting}
                        style={{ backgroundColor: '#102620' }}
                        className="min-h-[58px] p-2 rounded-2xl bg-[#102620] border-2 border-emerald-400/70 text-left flex flex-col justify-between active:scale-95"
                      >
                        <span className="text-base">🏍️</span>
                        <span className="text-xs font-black text-emerald-300 truncate">
                          Ride Free
                        </span>
                      </button>

                      {shortcuts.favorites.slice(0, 2).map((fav) => (
                        <button
                          key={fav.id}
                          type="button"
                          onClick={() => handleSelectSavedItem(fav)}
                          style={{ backgroundColor: '#121923' }}
                          className="min-h-[58px] p-2 rounded-2xl bg-[#121923] border border-slate-700 text-left flex flex-col justify-between active:scale-95"
                        >
                          <span className="text-base">{fav.icon || '★'}</span>
                          <span className="text-xs font-black text-white truncate">
                            {fav.label}
                          </span>
                        </button>
                      ))}
                    </div>

                    {isManagingFavorites && (
                      <div
                        style={{ backgroundColor: '#121923' }}
                        className="p-2.5 rounded-2xl bg-[#121923] border border-slate-700 space-y-2"
                      >
                        <div className="text-[10px] font-black uppercase text-slate-300">
                          Guardar Favorito
                        </div>
                        <input
                          type="text"
                          value={newFavLabel}
                          onChange={(e) => setNewFavLabel(e.target.value)}
                          placeholder="Nome (ex.: Casa, Trabalho)"
                          style={{ backgroundColor: '#0A0E14' }}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-[#0A0E14] border border-slate-700 text-xs font-bold text-white"
                        />
                        <input
                          type="text"
                          value={newFavQuery}
                          onChange={(e) => setNewFavQuery(e.target.value)}
                          placeholder="Morada ou Coordenadas"
                          style={{ backgroundColor: '#0A0E14' }}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-[#0A0E14] border border-slate-700 text-xs font-bold text-white"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleAddFavorite}
                            className="flex-1 min-h-[40px] rounded-xl bg-[#00E5FF] text-[#0A0E14] font-black text-xs uppercase"
                          >
                            + Adicionar
                          </button>
                          <button
                            type="button"
                            onClick={handleImportGpx}
                            style={{ backgroundColor: '#0A0E14' }}
                            className="min-h-[40px] px-3 rounded-xl bg-[#0A0E14] border border-slate-700 text-xs font-black text-slate-200"
                          >
                            GPX
                          </button>
                        </div>
                        {shortcuts.favorites.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-slate-800">
                            {shortcuts.favorites.map((fav) => (
                              <div
                                key={fav.id}
                                className="flex items-center justify-between text-xs py-1"
                              >
                                <span className="font-bold text-slate-200 truncate">
                                  {fav.label}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShortcuts(removeFavoriteDestination(fav.id))
                                  }
                                  className="text-rose-400 font-black px-2"
                                >
                                  Apagar
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* RECENTES */}
                  {shortcuts.recents.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                          🕒 RECENTES
                        </span>
                        <span className="text-[10px] font-bold text-slate-500">
                          {shortcuts.recents.length}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {shortcuts.recents.slice(0, 3).map((rec) => (
                          <div
                            key={rec.id}
                            style={{ backgroundColor: '#121923' }}
                            className="flex items-center justify-between gap-2 min-h-[44px] px-3 rounded-xl bg-[#121923] border border-slate-800"
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectSavedItem(rec)}
                              className="flex-1 min-w-0 text-left py-1.5 flex items-center justify-between gap-2"
                            >
                              <span className="text-xs font-bold text-white truncate">
                                {rec.label}
                              </span>
                              <span className="text-[11px] font-black text-[#00E5FF] shrink-0">
                                Ir →
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setShortcuts(removeRecentDestination(rec.id))
                              }
                              className="text-xs font-black text-slate-500 px-1.5"
                              aria-label="Remover recente"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-[#2B0C14] border border-[#FF2A4B] text-[11px] font-bold text-rose-100">
              {errorMsg}
            </div>
          )}

          {isCalculating && (
            <div className="text-center text-xs font-black text-[#00E5FF] py-1">
              A traçar itinerário...
            </div>
          )}
        </div>
      </aside>

      {/* 4. CONTROLOS FLUTUANTES DO MAPA EM PAISAGEM */}
      <div
        className={`hidden landscape:flex absolute bottom-4 z-20 flex-col items-end gap-2 ${
          isSidebarLeft ? 'right-4' : 'left-4'
        }`}
      >
        {lastTouchedMapCoord && (
          <button
            type="button"
            onClick={handleSelectMapPin}
            style={{ backgroundColor: '#241B08' }}
            className="min-h-[44px] px-3.5 rounded-2xl bg-[#241B08] border-2 border-amber-400 text-amber-200 font-black text-xs shadow-xl"
          >
            📍 Ponto no Mapa — Ir →
          </button>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              rideStore.setMapUi({
                orientation: mapUi.orientation === 'MARCHA' ? 'NORTE' : 'MARCHA',
              })
            }
            style={{ backgroundColor: '#0E141D' }}
            className="w-11 h-11 rounded-2xl bg-[#0E141D] border border-slate-700 text-sm font-black text-[#00E5FF] shadow-lg"
          >
            {mapUi.orientation === 'MARCHA' ? '🧭' : 'N'}
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(-0.7)}
            style={{ backgroundColor: '#0E141D' }}
            className="w-11 h-11 rounded-2xl bg-[#0E141D] border border-slate-700 text-lg font-black text-white shadow-lg"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(+0.7)}
            style={{ backgroundColor: '#0E141D' }}
            className="w-11 h-11 rounded-2xl bg-[#0E141D] border border-slate-700 text-lg font-black text-[#00E5FF] shadow-lg"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => rideStore.triggerMapRecenter()}
            style={{ backgroundColor: '#0E141D' }}
            className="w-11 h-11 rounded-2xl bg-[#0E141D] border border-[#00E5FF]/60 text-sm font-black text-white shadow-lg"
          >
            ◎
          </button>
        </div>
      </div>
    </div>
  );
};
