import React, { useEffect, useRef, useState } from 'react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { navigationEngine } from '../core/navigation/NavigationEngine';
import { rideStore, useRideStore } from '../store/rideStore';
import {
  ActiveRouteData,
  RiderProfile,
  RoutePreference,
  SavedPlaceItem,
} from '../types/state';
import { TacticalMapView } from '../components/map/TacticalMapView';
import { calculateAllRoutePreferences } from '../services/routing/routingService';
import { telemetryBus } from '../store/telemetryBus';
import { MapQuickControls } from '../components/map/MapQuickControls';
import { PoiPickerSheet } from '../components/planning/PoiPickerSheet';
import {
  formatPoiDistance,
  MapPoiCategory,
  MapPoiItem,
  NamedPlaceSuggestion,
  searchNamedPoisAndPlaces,
  searchNearbyMapPois,
} from '../services/poiMapSearchService';

interface RoutePlanningViewProps {
  onCalculateDeterministicRoute: (
    destinationQuery: string,
    profile: RiderProfile,
    preference: RoutePreference
  ) => Promise<ActiveRouteData>;
  onImportGpxFromDrive: () => Promise<ActiveRouteData | null>;
  onStartRecordingBlackbox: (
    rideId: string,
    route: ActiveRouteData | null
  ) => Promise<void>;
}

const ROUTE_PREFERENCES: { id: RoutePreference; label: string }[] = [
  { id: 'RAPIDO', label: 'Rápido' },
  { id: 'SEM_PORTAGENS', label: 'Sem Portagens' },
  { id: 'NACIONAIS', label: 'Nacionais' },
  { id: 'TOURING', label: 'Touring' },
];

export const RoutePlanningView: React.FC<RoutePlanningViewProps> = ({
  onCalculateDeterministicRoute,
  onImportGpxFromDrive,
  onStartRecordingBlackbox,
}) => {
  const riderProfile = useRideStore((s) => s.riderProfile);
  const routePreference = useRideStore((s) => s.routePreference);
  const favorites = useRideStore((s) => s.favorites);
  const recents = useRideStore((s) => s.recents);
  const lastTouchedMapCoord = useRideStore((s) => s.lastTouchedMapCoord);
  const panelSide = useRideStore((s) => s.mapUi.panelSide);

  const [isExpanded, setIsExpanded] = useState(false);
  const [isFavoritesManagerOpen, setIsFavoritesManagerOpen] = useState(false);
  const [isCompactRoutePreview, setIsCompactRoutePreview] = useState(false);
  const [isMapMenuOpen, setIsMapMenuOpen] = useState(false);
  const [poiPickerCategory, setPoiPickerCategory] = useState<MapPoiCategory | null>(null);
  const [poiItems, setPoiItems] = useState<MapPoiItem[]>([]);
  const [isLoadingPois, setIsLoadingPois] = useState(false);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [searchSuggestions, setSearchSuggestions] = useState<NamedPlaceSuggestion[]>([]);
  const [isSearchingSuggestions, setIsSearchingSuggestions] = useState(false);
  const [isPortraitSheetMinimized, setIsPortraitSheetMinimized] = useState(false);

  const [destination, setDestination] = useState('');
  const [selectedLabel, setSelectedLabel] = useState('');
  const [previewRoute, setPreviewRoute] = useState<ActiveRouteData | null>(null);
  const [routesByPref, setRoutesByPref] = useState<
    Partial<Record<RoutePreference, ActiveRouteData>>
  >({});
  const [isCalculating, setIsCalculating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newFavLabel, setNewFavLabel] = useState('');
  const [newFavQuery, setNewFavQuery] = useState('');

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isExpanded || isFavoritesManagerOpen) {
      setSearchSuggestions([]);
      setIsSearchingSuggestions(false);
      return;
    }
    const q = destination.trim();
    if (q.length < 3 || previewRoute) {
      setSearchSuggestions([]);
      setIsSearchingSuggestions(false);
      return;
    }

    const controller = new AbortController();
    setIsSearchingSuggestions(true);
    const timer = window.setTimeout(() => {
      const latest = telemetryBus.getLatest();
      const hasGps = Math.abs(latest.lat) > 0.001 || Math.abs(latest.lon) > 0.001;
      const origin = hasGps
        ? { lat: latest.lat, lon: latest.lon }
        : { lat: 37.7167, lon: -8.7833 };

      void searchNamedPoisAndPlaces({
        query: q,
        originLat: origin.lat,
        originLon: origin.lon,
        signal: controller.signal,
      })
        .then((results) => {
          if (!controller.signal.aborted) {
            setSearchSuggestions(results);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearchingSuggestions(false);
          }
        });
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [destination, isExpanded, isFavoritesManagerOpen, previewRoute]);

  // Limita a tira rápida a no máximo 2 favoritos (Casa e Trabalho), mantendo a gestão completa no gestor.
  const quickFavorites = favorites.slice(0, 2);

  const openExpandedSheet = (openFavs = false) => {
    setIsCompactRoutePreview(false);
    setIsPortraitSheetMinimized(false);
    setIsFavoritesManagerOpen(openFavs);
    setIsExpanded(true);
    if (!openFavs) {
      window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  };

  const runRouteCalculation = async (
    query: string,
    displayLabel?: string,
    prefOverride?: RoutePreference,
    keepCompactPreview = false
  ) => {
    const cleanQuery = query.trim();
    if (!cleanQuery || isCalculating) return;

    const activePref = prefOverride ?? routePreference;
    setIsCalculating(true);
    setErrorMsg(null);
    setDestination(cleanQuery);
    setSelectedLabel(displayLabel || cleanQuery);

    if (keepCompactPreview) {
      setIsExpanded(false);
      setIsFavoritesManagerOpen(false);
      setIsCompactRoutePreview(true);
    }

    try {
      const latest = telemetryBus.getLatest();
      const hasGps = Math.abs(latest.lat) > 0.001 || Math.abs(latest.lon) > 0.001;
      const origin = hasGps
        ? { lat: latest.lat, lon: latest.lon }
        : { lat: 37.7167, lon: -8.7833 };
      const { routesByPref: allRoutes, primaryRoute } = await calculateAllRoutePreferences(
        origin,
        cleanQuery,
        riderProfile,
        activePref
      );
      setRoutesByPref(allRoutes);
      setPreviewRoute(primaryRoute);
      if (!displayLabel || displayLabel.includes('Próximo')) {
        setSelectedLabel(primaryRoute.destinationLabel);
      }
      rideStore.addRecent({
        label: displayLabel || primaryRoute.destinationLabel,
        query: cleanQuery,
        icon: 'STAR',
      });
    } catch {
      setErrorMsg(
        'Não foi possível calcular o trajeto. Verifica o destino ou a ligação.'
      );
    } finally {
      setIsCalculating(false);
    }
  };

  const handleSelectSuggestion = (item: NamedPlaceSuggestion) => {
    setSearchSuggestions([]);
    const coordQuery = `${item.lat.toFixed(6)}, ${item.lon.toFixed(6)}`;
    void runRouteCalculation(coordQuery, item.name, undefined, true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = destination.trim();
    if (!clean || isCalculating) return;

    if (searchSuggestions.length > 0) {
      handleSelectSuggestion(searchSuggestions[0]);
      return;
    }

    setIsSearchingSuggestions(true);
    try {
      const latest = telemetryBus.getLatest();
      const hasGps = Math.abs(latest.lat) > 0.001 || Math.abs(latest.lon) > 0.001;
      const origin = hasGps
        ? { lat: latest.lat, lon: latest.lon }
        : { lat: 37.7167, lon: -8.7833 };
      const matches = await searchNamedPoisAndPlaces({
        query: clean,
        originLat: origin.lat,
        originLon: origin.lon,
      });
      if (matches.length > 0) {
        handleSelectSuggestion(matches[0]);
        return;
      }
    } finally {
      setIsSearchingSuggestions(false);
    }

    void runRouteCalculation(clean, undefined, undefined, true);
  };

  const handleSelectPreference = (pref: RoutePreference) => {
    rideStore.setRoutePreference(pref);
    const cached = routesByPref[pref];
    if (cached) {
      setPreviewRoute(cached);
      return;
    }
    if (destination.trim()) {
      void runRouteCalculation(
        destination,
        selectedLabel || destination,
        pref,
        isCompactRoutePreview
      );
    }
  };

  const handleUseLastTouchedPoint = () => {
    if (!lastTouchedMapCoord) return;
    const coordStr = `${lastTouchedMapCoord.lat.toFixed(5)}, ${lastTouchedMapCoord.lon.toFixed(5)}`;
    void runRouteCalculation(coordStr, `Ponto no Mapa (${coordStr})`, undefined, true);
  };

  const handleLoadDriveGpx = async () => {
    setIsCalculating(true);
    setErrorMsg(null);
    try {
      const route = await onImportGpxFromDrive();
      if (route) {
        setPreviewRoute(route);
        setSelectedLabel(route.destinationLabel);
        setDestination(route.destinationLabel);
        setIsExpanded(false);
        setIsFavoritesManagerOpen(false);
        setIsCompactRoutePreview(true);
      }
    } catch {
      setErrorMsg('Erro ao importar GPX.');
    } finally {
      setIsCalculating(false);
    }
  };

  const handleBeginNavigation = async () => {
    if (!previewRoute) return;
    intercomAudioEngine.unlockAudioSession();

    const rideId = `ride_${Date.now()}`;
    navigationEngine.resetForNewRoute();
    await onStartRecordingBlackbox(rideId, previewRoute);
    rideStore.startTurnByTurnRide(previewRoute, rideId);

    intercomAudioEngine.enqueue({
      id: `start_${rideId}`,
      priority: 4,
      text: `Rota iniciada para ${previewRoute.destinationLabel}. Boa viagem.`,
      expiresAt: Date.now() + 6000,
    });
  };

  const handleBeginFreeRide = async () => {
    intercomAudioEngine.unlockAudioSession();

    const rideId = `freeride_${Date.now()}`;
    navigationEngine.resetForNewRoute();
    await onStartRecordingBlackbox(rideId, null);
    rideStore.startFreeRide(rideId);

    intercomAudioEngine.enqueue({
      id: `freeride_${rideId}`,
      priority: 4,
      text: 'Caixa negra ativa em condução livre. Radares monitorizados.',
      expiresAt: Date.now() + 6000,
    });
  };

  const handlePoiQuickSearch = (label: string, query: string) => {
    const category: MapPoiCategory = query.toLowerCase().includes('estacion') || query.toLowerCase().includes('parque')
      ? 'PARKING'
      : query.toLowerCase().includes('oficina')
      ? 'MOTORCYCLE_SERVICE'
      : 'FUEL';

    const latest = telemetryBus.getLatest();
    const hasGps = Math.abs(latest.lat) > 0.001 || Math.abs(latest.lon) > 0.001;
    const origin = hasGps
      ? { lat: latest.lat, lon: latest.lon }
      : { lat: 37.7167, lon: -8.7833 };

    setSelectedPoiId(null);
    setPoiPickerCategory(category);
    setPoiItems([]);
    setIsLoadingPois(true);
    setIsExpanded(false);
    setErrorMsg(null);

    void searchNearbyMapPois({
      category,
      lat: origin.lat,
      lon: origin.lon,
      radiusMeters: 15000,
    })
      .then((results) => {
        setPoiItems(results);
      })
      .catch(() => {
        void runRouteCalculation(query, label, undefined, true);
        setPoiPickerCategory(null);
      })
      .finally(() => {
        setIsLoadingPois(false);
      });
  };

  const handleSelectPoiFromSheet = (poi: MapPoiItem) => {
    setPoiPickerCategory(null);
    const coordQuery = `${poi.lat.toFixed(6)}, ${poi.lon.toFixed(6)}`;
    void runRouteCalculation(coordQuery, poi.name, undefined, true);
  };

  const isCurrentFavorite = favorites.some(
    (f) =>
      f.label.toLowerCase() === (selectedLabel || destination).trim().toLowerCase()
  );

  const isLeftSide = panelSide === 'ESQUERDA';

  const getFavEmoji = (fav: SavedPlaceItem) => {
    if (fav.icon === 'HOME' || fav.label.toLowerCase().includes('casa')) return '🏠';
    if (fav.icon === 'WORK' || fav.label.toLowerCase().includes('trabalho'))
      return '💼';
    return '★';
  };

  const renderHorizontalFavoritesStrip = () => (
    <div className="space-y-1.5 shrink-0">
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
          ★ Os Nossos Favoritos
        </span>
        <button
          type="button"
          onClick={() => openExpandedSheet(true)}
          className="text-[10px] font-black text-slate-300 hover:text-amber-300 active:opacity-80"
        >
          Gerir ›
        </button>
      </div>

      <div
        className="flex items-stretch gap-2 overflow-x-auto pb-1 touch-pan-x"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <button
          type="button"
          onClick={() => void handleBeginFreeRide()}
          className="min-w-[100px] min-h-[56px] px-3 py-1.5 rounded-2xl bg-[#0F2A22] hover:bg-[#14372D] border-2 border-emerald-400 flex flex-col items-start justify-between shrink-0 active:scale-95 transition-all text-left shadow-md"
        >
          <span className="text-base leading-none">🏍️</span>
          <span className="text-xs font-black text-emerald-200 whitespace-nowrap">
            Ride Free
          </span>
        </button>

        {quickFavorites.map((fav) => {
          const emoji = getFavEmoji(fav);
          const borderClass =
            emoji === '🏠'
              ? 'border-cyan-400/55'
              : emoji === '💼'
              ? 'border-indigo-400/55'
              : 'border-slate-700';
          return (
            <button
              key={fav.id}
              type="button"
              onClick={() =>
                void runRouteCalculation(fav.query, fav.label, undefined, true)
              }
              className={`flex-1 min-w-[110px] max-w-[175px] min-h-[56px] px-3 py-1.5 rounded-2xl bg-[#131B2A] hover:bg-slate-800 border ${borderClass} flex flex-col items-start justify-between shrink-0 active:scale-95 transition-all text-left`}
            >
              <span className="text-sm leading-none text-amber-400">{emoji}</span>
              <span className="text-xs font-black text-white w-full truncate">
                {fav.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderCategoryActionButtons = () => (
    <div className="grid grid-cols-5 gap-1.5 pt-0.5 shrink-0">
      <button
        type="button"
        onClick={() => setIsFavoritesManagerOpen(true)}
        className="min-h-[56px] py-2 px-1 rounded-2xl bg-[#161F30] hover:bg-[#1E293B] border border-amber-400/55 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all"
      >
        <span className="text-base leading-none text-amber-400">★</span>
        <span className="text-[10px] sm:text-[11px] font-black text-slate-100 truncate max-w-full">
          Favoritos
        </span>
      </button>

      <button
        type="button"
        onClick={() => void handleLoadDriveGpx()}
        className="min-h-[56px] py-2 px-1 rounded-2xl bg-[#161F30] hover:bg-[#1E293B] border border-[#00E5FF]/60 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all text-cyan-200"
      >
        <span className="text-base leading-none text-[#00E5FF]">🗺️</span>
        <span className="text-[10px] sm:text-[11px] font-black text-cyan-100 truncate max-w-full">
          Importar GPX
        </span>
      </button>

      <button
        type="button"
        onClick={() =>
          handlePoiQuickSearch('Posto de Combustível Próximo', 'Posto de Combustível')
        }
        className="min-h-[56px] py-2 px-1 rounded-2xl bg-[#161F30] hover:bg-[#1E293B] border border-emerald-500/45 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all text-slate-100"
      >
        <span className="text-base leading-none">⛽</span>
        <span className="text-[10px] sm:text-[11px] font-black truncate max-w-full">
          Combustível
        </span>
      </button>

      <button
        type="button"
        onClick={() =>
          handlePoiQuickSearch('Parque de Estacionamento', 'Parque Estacionamento Motos')
        }
        className="min-h-[56px] py-2 px-1 rounded-2xl bg-[#161F30] hover:bg-[#1E293B] border border-sky-400/45 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all text-slate-100"
      >
        <span className="text-base leading-none">🅿️</span>
        <span className="text-[10px] sm:text-[11px] font-black truncate max-w-full">
          Parques
        </span>
      </button>

      <button
        type="button"
        onClick={() =>
          handlePoiQuickSearch('Oficina de Motos Próxima', 'Oficina Motos')
        }
        className="min-h-[56px] py-2 px-1 rounded-2xl bg-[#161F30] hover:bg-[#1E293B] border border-slate-700 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all text-slate-100"
      >
        <span className="text-base leading-none">🔧</span>
        <span className="text-[10px] sm:text-[11px] font-black truncate max-w-full">
          Oficinas
        </span>
      </button>
    </div>
  );

  return (
    <div
      style={{
        paddingTop: 'max(4px, env(safe-area-inset-top))',
        paddingBottom: 'max(4px, env(safe-area-inset-bottom))',
      }}
      className="relative h-[100dvh] min-h-screen w-full bg-[#0A0E14] text-white overflow-hidden select-none"
    >
      {/* Mapa Vetorial Interativo */}
      <div className="absolute inset-0 z-0">
        <TacticalMapView
          previewRoute={previewRoute}
          alternativeRoutes={Object.values(routesByPref).filter(
            (r): r is ActiveRouteData => Boolean(r)
          )}
          onSelectAlternativeRoute={(route) => {
            if (route.preference) {
              rideStore.setRoutePreference(route.preference);
            }
            setPreviewRoute(route);
          }}
          interactiveTouchSelect={true}
          poiPins={poiPickerCategory ? poiItems : []}
          selectedPoiId={selectedPoiId}
          onSelectPoiPin={(poi) => {
            setSelectedPoiId(poi.id);
            handleSelectPoiFromSheet(poi);
          }}
        />
      </div>

      {poiPickerCategory && (
        <PoiPickerSheet
          category={poiPickerCategory}
          items={poiItems}
          selectedPoiId={selectedPoiId}
          isLoading={isLoadingPois}
          onFocusPoi={(poi) => setSelectedPoiId(poi.id)}
          onSelectPoi={handleSelectPoiFromSheet}
          onClose={() => {
            setPoiPickerCategory(null);
            setSelectedPoiId(null);
          }}
        />
      )}

      {/* Controlos Superiores e Laterais do Mapa */}
      {!isExpanded && (
        <MapQuickControls
          hideSideRail={false}
          isMenuOpen={isMapMenuOpen}
          onToggleMenu={() => setIsMapMenuOpen((v) => !v)}
          showPanelSideOption={true}
          contextLabel="Voltar ao Mapa"
        />
      )}

      {/* ESTADO 1: PAINEL COLAPSADO / PRÉ-VISUALIZAÇÃO COMPACTA */}
      {!isExpanded && !poiPickerCategory && (
        <aside
          className={`relative z-10 h-full w-full flex flex-col justify-end pointer-events-none px-2 sm:px-3 landscape:px-0 landscape:w-[315px] landscape:py-1.5 ${
            isLeftSide
              ? 'mr-auto landscape:pl-1.5 landscape:pr-0'
              : 'ml-auto landscape:pr-1.5 landscape:pl-0'
          }`}
        >
          {isCompactRoutePreview && (selectedLabel || previewRoute) ? (
            <div
              className={`w-full max-w-xl mx-auto rounded-t-[26px] bg-[#0D131E] border-t-2 border-x border-[#00E5FF]/70 shadow-[0_-12px_36px_rgba(0,0,0,0.92)] px-3.5 pt-2.5 pb-3 space-y-2 pointer-events-auto landscape:max-w-none landscape:mx-0 landscape:h-full landscape:rounded-none ${
                isLeftSide
                  ? 'landscape:rounded-r-[26px] landscape:border-r-2 landscape:border-l-0'
                  : 'landscape:rounded-l-[26px] landscape:border-l-2 landscape:border-r-0'
              } landscape:border-t-0 landscape:flex landscape:flex-col landscape:justify-between landscape:py-3 landscape:overflow-y-auto`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#00E5FF]">
                    ROTA PRONTA
                  </span>
                  <p className="text-base landscape:text-sm font-black text-white truncate">
                    {selectedLabel || previewRoute?.destinationLabel}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-400 truncate">
                    {previewRoute?.roadSummary || destination}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsCompactRoutePreview(false);
                    setPreviewRoute(null);
                  }}
                  aria-label="Cancelar pré-visualização"
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-[#161F30] hover:bg-slate-800 border border-slate-700 text-xs font-black text-slate-200 flex items-center justify-center shrink-0 active:scale-95"
                >
                  ✕
                </button>
              </div>

              {!isPortraitSheetMinimized && (
                <>
                  <div className="grid grid-cols-4 gap-1.5">
                    {ROUTE_PREFERENCES.map((pref) => {
                      const active = routePreference === pref.id;
                      return (
                        <button
                          key={pref.id}
                          type="button"
                          onClick={() => handleSelectPreference(pref.id)}
                          className={`min-h-[40px] px-1.5 rounded-xl border font-black text-[11px] truncate transition-all active:scale-95 ${
                            active
                              ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-cyan-200'
                              : 'bg-[#131B2A] border-slate-800 text-slate-300'
                          }`}
                        >
                          {pref.label}
                        </button>
                      );
                    })}
                  </div>

                  {isCalculating ? (
                    <div className="min-h-[52px] px-3.5 py-2 rounded-2xl bg-[#131B2A] border border-slate-800 flex items-center justify-center text-xs font-bold text-[#00E5FF]">
                      A traçar rota no mapa...
                    </div>
                  ) : errorMsg ? (
                    <div className="p-3 rounded-2xl bg-[#2B0C14] border border-[#FF2A4B] text-xs font-bold text-rose-200">
                      {errorMsg}
                    </div>
                  ) : (
                    previewRoute && (
                      <div className="w-full min-h-[54px] px-3.5 py-2 rounded-2xl bg-[#0F2A22] border-2 border-emerald-400 flex items-center justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-black uppercase tracking-wider text-emerald-300 truncate">
                            PERCURSO OTIMIZADO ({previewRoute.source})
                          </p>
                          <p className="text-xs font-semibold text-slate-200 truncate">
                            {previewRoute.roadSummary || previewRoute.destinationLabel}
                          </p>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <p className="text-sm font-black text-white">
                            {Math.max(1, Math.round(previewRoute.calibratedEtaS / 60))} min
                          </p>
                          <p className="text-[11px] font-bold text-[#00E5FF]">
                            {(previewRoute.totalDistanceM / 1000).toFixed(1)} km
                          </p>
                        </div>
                      </div>
                    )
                  )}
                </>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPortraitSheetMinimized((v) => !v)}
                  className="landscape:hidden min-h-[52px] px-3 rounded-2xl bg-[#161F30] border border-slate-700 text-xs font-black text-slate-200 shrink-0"
                >
                  {isPortraitSheetMinimized ? '▲' : '▼'}
                </button>
                <button
                  type="button"
                  disabled={!previewRoute || isCalculating}
                  onClick={() => void handleBeginNavigation()}
                  className="flex-1 min-h-[52px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0A0E14] font-black text-sm sm:text-base tracking-wide shadow-[0_0_24px_rgba(16,185,129,0.4)] active:scale-[0.98] transition-all shrink-0"
                >
                  INICIAR NAVEGAÇÃO →
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`w-full max-w-xl mx-auto rounded-t-[26px] bg-[#0D131E] border-t-2 border-x border-slate-700/95 shadow-[0_-10px_32px_rgba(0,0,0,0.88)] px-3.5 pt-2 pb-3 space-y-2 pointer-events-auto landscape:max-w-none landscape:mx-0 landscape:h-full landscape:rounded-none ${
                isLeftSide
                  ? 'landscape:rounded-r-[26px] landscape:border-r-2 landscape:border-l-0'
                  : 'landscape:rounded-l-[26px] landscape:border-l-2 landscape:border-r-0'
              } landscape:border-t-0 landscape:flex landscape:flex-col landscape:justify-start landscape:gap-2.5 landscape:pt-2.5 landscape:pb-2.5 landscape:overflow-y-auto`}
            >
              <button
                type="button"
                onClick={() => setIsPortraitSheetMinimized((v) => !v)}
                aria-label="Alternar altura do painel de destino"
                className="w-full min-h-[22px] flex items-center justify-center gap-2 py-0.5 landscape:hidden"
              >
                <span className="w-12 h-1.5 rounded-full bg-slate-500/90" />
                <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                  {isPortraitSheetMinimized ? '▲ Expandir' : '▼ Mapa'}
                </span>
              </button>

              {/* 1. Campo "Destino?" */}
              <button
                type="button"
                onClick={() => openExpandedSheet(false)}
                className="w-full min-h-[50px] px-4 rounded-2xl bg-[#161F30] hover:bg-[#1C273C] border-2 border-[#00E5FF] flex items-center gap-3 text-left shadow-inner active:scale-[0.99] transition-all shrink-0"
              >
                <span className="w-9 h-9 rounded-xl bg-[#00E5FF]/15 border border-[#00E5FF]/50 flex items-center justify-center shrink-0">
                  <svg
                    viewBox="0 0 24 24"
                    className="w-5 h-5 text-[#00E5FF]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                </span>
                <span className="flex-1 text-base landscape:text-sm font-black text-slate-100 truncate">
                  Destino?
                </span>
              </button>

              {!isPortraitSheetMinimized && (
                <>
                  {/* 2. ★ OS NOSSOS FAVORITOS (Casa e Trabalho) */}
                  {renderHorizontalFavoritesStrip()}

                  {/* 3. RECENTES */}
                  <div className="pt-1.5 border-t border-slate-800 space-y-1.5 flex-1 min-h-0">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                        🕒 Recentes
                      </span>
                      <button
                        type="button"
                        onClick={() => openExpandedSheet(false)}
                        className="text-[11px] font-black text-[#00E5FF] active:opacity-80"
                      >
                        Ver todos / Editar ↑
                      </button>
                    </div>

                    <div className="flex flex-col gap-1.5 overflow-y-auto">
                      {recents.slice(0, 2).map((rec) => (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() =>
                            void runRouteCalculation(
                              rec.query,
                              rec.label,
                              undefined,
                              true
                            )
                          }
                          className="w-full min-h-[40px] px-3 py-1 rounded-xl bg-[#131B2A] hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-left active:scale-[0.99] transition-all"
                        >
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {rec.label}
                          </span>
                          <span className="text-[10px] font-black text-cyan-300 shrink-0">
                            Ir →
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {lastTouchedMapCoord && (
                <div className="w-full min-h-[42px] rounded-xl bg-[#261D0D] border border-amber-400/80 flex items-center justify-between overflow-hidden shrink-0">
                  <button
                    type="button"
                    onClick={handleUseLastTouchedPoint}
                    className="flex-1 min-h-[42px] px-2.5 text-left flex items-center justify-between gap-1.5 text-amber-300 font-black text-[11px] active:bg-amber-500/15"
                  >
                    <span className="truncate">📍 Ponto no Mapa</span>
                    <span className="tabular-nums text-[10px] text-amber-200 shrink-0">
                      {lastTouchedMapCoord.lat.toFixed(4)}, {lastTouchedMapCoord.lon.toFixed(4)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => rideStore.setLastTouchedMapCoord(null)}
                    aria-label="Cancelar ponto no mapa"
                    title="Remover ponto do mapa"
                    className="min-w-[42px] min-h-[42px] border-l border-amber-400/40 text-amber-200 hover:bg-amber-500/20 font-black text-xs flex items-center justify-center shrink-0 active:scale-95"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          )}
        </aside>
      )}

      {/* ESTADO 2: MODAL COMPLETO "DESTINO?" & GESTOR DE FAVORITOS */}
      {isExpanded && (
        <div
          className="fixed inset-0 z-50 w-full h-[100dvh] bg-[#0D131E] flex flex-col overflow-y-auto overflow-x-hidden pointer-events-auto"
          style={{
            WebkitOverflowScrolling: 'touch',
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
        >
          <div className="sticky top-0 z-20 px-3.5 sm:px-5 pt-2.5 pb-3 border-b border-slate-800 space-y-2.5 bg-[#0D131E] shrink-0">
            <div className="w-full flex justify-center py-0.5">
              <span className="w-12 h-1.5 rounded-full bg-slate-500/80" />
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isFavoritesManagerOpen) {
                    setIsFavoritesManagerOpen(false);
                  } else {
                    setIsExpanded(false);
                  }
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#161F30] hover:bg-slate-800 border border-slate-700 text-xs font-black text-slate-200 active:scale-95"
              >
                {isFavoritesManagerOpen ? '← VOLTAR' : '↓ MAPA'}
              </button>

              <span className="text-xs font-black uppercase tracking-widest text-[#00E5FF]">
                {isFavoritesManagerOpen
                  ? '★ GERIR FAVORITOS'
                  : previewRoute
                  ? 'ESCOLHER PERCURSO'
                  : 'DESTINO?'}
              </span>

              {previewRoute ? (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewRoute(null);
                    setDestination('');
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-[#161F30] border border-slate-700 text-xs font-black text-slate-200 active:scale-95"
                >
                  Alterar
                </button>
              ) : (
                <div className="w-[68px]" />
              )}
            </div>

            {!isFavoritesManagerOpen && (
              <form onSubmit={handleFormSubmit} className="relative flex items-center">
                <button
                  type="submit"
                  disabled={isCalculating}
                  aria-label="Pesquisar destino"
                  className="absolute left-2 w-10 h-10 rounded-xl bg-[#00E5FF]/15 hover:bg-[#00E5FF]/25 border border-[#00E5FF]/50 text-[#00E5FF] flex items-center justify-center active:scale-90 transition-all z-10"
                >
                  {isCalculating ? (
                    <span className="text-xs font-black animate-pulse">...</span>
                  ) : (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  )}
                </button>

                <input
                  ref={searchInputRef}
                  type="search"
                  inputMode="search"
                  enterKeyHint="search"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Destino? Rua, café, restaurante, loja ou local..."
                  className="w-full min-h-[54px] pl-14 pr-11 rounded-2xl bg-[#0A0E14] border-2 border-[#00E5FF] text-[16px] font-bold text-white placeholder-slate-400 outline-none"
                />

                {destination && (
                  <button
                    type="button"
                    onClick={() => {
                      setDestination('');
                      setPreviewRoute(null);
                      setSearchSuggestions([]);
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Limpar pesquisa"
                    className="absolute right-2.5 w-8 h-8 rounded-full bg-slate-800 text-slate-200 font-black text-xs flex items-center justify-center"
                  >
                    ✕
                  </button>
                )}
              </form>
            )}
          </div>

          <div className="flex-1 w-full max-w-3xl mx-auto px-3.5 sm:px-5 pt-3.5 pb-28 space-y-4">
            {isFavoritesManagerOpen ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-[#111722] border border-slate-800 space-y-2.5">
                  <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                    + Adicionar Novo Favorito
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newFavLabel}
                      onChange={(e) => setNewFavLabel(e.target.value)}
                      placeholder="Etiqueta (ex: Casa, Trabalho)"
                      className="min-h-[46px] px-3 rounded-xl bg-[#0A0E14] border border-slate-700 text-sm font-bold text-white outline-none focus:border-[#00E5FF]"
                    />
                    <input
                      type="text"
                      value={newFavQuery}
                      onChange={(e) => setNewFavQuery(e.target.value)}
                      placeholder="Morada ou Coordenadas"
                      className="min-h-[46px] px-3 rounded-xl bg-[#0A0E14] border border-slate-700 text-sm font-bold text-white outline-none focus:border-[#00E5FF]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newFavLabel.trim() || !newFavQuery.trim()) return;
                      rideStore.toggleFavorite({
                        label: newFavLabel.trim(),
                        query: newFavQuery.trim(),
                        icon: 'STAR',
                      });
                      setNewFavLabel('');
                      setNewFavQuery('');
                    }}
                    className="w-full min-h-[46px] rounded-xl bg-emerald-500 text-[#0A0E14] font-black text-xs uppercase tracking-wider"
                  >
                    Guardar Favorito
                  </button>
                </div>

                <div className="space-y-2">
                  {favorites.map((fav) => (
                    <div
                      key={fav.id}
                      className="p-3 rounded-2xl bg-[#111722] border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void runRouteCalculation(
                            fav.query,
                            fav.label,
                            undefined,
                            true
                          )
                        }
                        className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                      >
                        <span className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-base shrink-0">
                          {getFavEmoji(fav)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-black text-white truncate">
                            {fav.label}
                          </p>
                          <p className="text-xs font-semibold text-slate-400 truncate">
                            {fav.query}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          rideStore.toggleFavorite({
                            label: fav.label,
                            query: fav.query,
                            icon: fav.icon,
                          })
                        }
                        className="min-h-[40px] px-3 rounded-xl bg-[#2B0C14] border border-[#FF2A4B]/50 text-xs font-black text-rose-300"
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {(isSearchingSuggestions || searchSuggestions.length > 0) && !previewRoute && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-[#00E5FF]">
                        📍 Pontos de Interesse & Locais
                      </span>
                      {isSearchingSuggestions && (
                        <span className="text-[11px] font-bold text-slate-400 animate-pulse">
                          A pesquisar...
                        </span>
                      )}
                    </div>

                    {searchSuggestions.length > 0 && (
                      <div className="rounded-2xl bg-[#111722] border border-[#00E5FF]/50 divide-y divide-slate-800/90 overflow-hidden">
                        {searchSuggestions.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectSuggestion(item)}
                            className="w-full min-h-[58px] px-3.5 py-2.5 hover:bg-slate-800/70 active:bg-slate-800 flex items-center justify-between gap-3 text-left transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-black text-white truncate">
                                  {item.name}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-[#00E5FF]/15 text-[#00E5FF] text-[10px] font-black shrink-0">
                                  {item.categoryLabel}
                                </span>
                              </div>
                              <p className="text-xs font-semibold text-slate-400 truncate mt-0.5">
                                {item.address}
                              </p>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <span className="block text-sm font-black text-[#00E5FF]">
                                {formatPoiDistance(item.distanceMeters)}
                              </span>
                              <span className="block text-[10px] font-black uppercase tracking-wider text-emerald-300">
                                Rota →
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {lastTouchedMapCoord && (
                  <div className="w-full min-h-[50px] rounded-2xl bg-[#261D0D] border border-amber-400/75 flex items-center justify-between overflow-hidden">
                    <button
                      type="button"
                      onClick={handleUseLastTouchedPoint}
                      className="flex-1 min-h-[50px] px-4 flex items-center justify-between text-amber-300 font-black text-xs uppercase tracking-wider"
                    >
                      <span>📍 Traçar Rota para Ponto no Mapa</span>
                      <span className="tabular-nums text-[11px] text-amber-200">
                        {lastTouchedMapCoord.lat.toFixed(4)}, {lastTouchedMapCoord.lon.toFixed(4)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => rideStore.setLastTouchedMapCoord(null)}
                      aria-label="Remover ponto tocado no mapa"
                      className="min-w-[50px] min-h-[50px] border-l border-amber-400/40 text-amber-200 font-black text-sm flex items-center justify-center"
                    >
                      ✕
                    </button>
                  </div>
                )}

                {renderCategoryActionButtons()}
                {renderHorizontalFavoritesStrip()}

                {errorMsg && (
                  <div className="p-3.5 rounded-2xl bg-[#2B0C14] border border-[#FF2A4B] text-xs font-bold text-rose-200">
                    {errorMsg}
                  </div>
                )}

                {previewRoute && (
                  <div className="space-y-3 pt-2 border-t border-slate-800">
                    <div className="p-3.5 rounded-2xl bg-[#111722] border-2 border-[#00E5FF]/60 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#00E5FF]">
                          DESTINO SELECIONADO
                        </span>
                        <p className="text-base font-black text-white truncate">
                          {selectedLabel || previewRoute.destinationLabel}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const label = (
                            selectedLabel || previewRoute.destinationLabel
                          ).trim();
                          if (!label) return;
                          rideStore.toggleFavorite({
                            label,
                            query: destination || label,
                            icon: 'STAR',
                          });
                        }}
                        className="min-w-[48px] min-h-[48px] rounded-2xl bg-[#0A0E14] border border-slate-700 text-xl text-amber-400 flex items-center justify-center"
                      >
                        {isCurrentFavorite ? '★' : '☆'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {ROUTE_PREFERENCES.map((pref) => {
                        const active = routePreference === pref.id;
                        return (
                          <button
                            key={pref.id}
                            type="button"
                            onClick={() => handleSelectPreference(pref.id)}
                            className={`min-h-[48px] px-3 rounded-2xl border-2 font-black text-xs transition-all ${
                              active
                                ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-cyan-200'
                                : 'bg-[#111722] border-slate-800 text-slate-300'
                            }`}
                          >
                            {pref.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#0F2A22] border-2 border-emerald-400 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                          PERCURSO OTIMIZADO ({previewRoute.source})
                        </span>
                        <p className="text-xs font-semibold text-slate-200 truncate mt-0.5">
                          {previewRoute.roadSummary || previewRoute.destinationLabel}
                        </p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-base font-black text-white">
                          {Math.max(1, Math.round(previewRoute.calibratedEtaS / 60))}{' '}
                          min
                        </p>
                        <p className="text-xs font-bold text-[#00E5FF]">
                          {(previewRoute.totalDistanceM / 1000).toFixed(1)} km
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {!previewRoute && (
                  <section className="space-y-2 pt-2 border-t border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-300">
                        🕒 Recentes
                      </span>
                      <span className="text-[11px] font-bold text-slate-400">
                        {recents.length} registos
                      </span>
                    </div>

                    {recents.length === 0 ? (
                      <div className="p-4 rounded-2xl bg-[#111722] border border-slate-800 text-xs font-semibold text-slate-400">
                        Os teus últimos destinos aparecerão aqui automaticamente assim que iniciares uma rota.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {recents.map((rec) => (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() =>
                              void runRouteCalculation(rec.query, rec.label)
                            }
                            className="w-full min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-[#111722] hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-left"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-black text-white truncate">
                                {rec.label}
                              </p>
                              <p className="text-xs font-semibold text-slate-400 truncate">
                                {rec.query}
                              </p>
                            </div>
                            <span className="text-xs font-black text-[#00E5FF] shrink-0">
                              Ir →
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </div>

          {previewRoute && !isFavoritesManagerOpen && (
            <div className="sticky bottom-0 z-20 p-3.5 sm:px-5 border-t border-slate-800 bg-[#0A0E14] shrink-0">
              <button
                type="button"
                disabled={isCalculating}
                onClick={() => void handleBeginNavigation()}
                className="w-full min-h-[58px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0A0E14] font-black text-base tracking-wide shadow-[0_0_24px_rgba(16,185,129,0.4)] active:scale-[0.98] transition-all"
              >
                INICIAR NAVEGAÇÃO →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
