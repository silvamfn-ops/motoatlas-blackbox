/**
 * MotoAtlas 3 — Bottom Sheet Expansível de Destino Inspirado no Waze (Fase 8.1)
 *
 * Correções iOS 15.8.8:
 * - Foco síncrono garantido no campo de texto ao tocar na barra de pesquisa,
 *   abrindo sempre o teclado virtual no Safari iOS 15.8.8;
 * - Pesquisa instantânea enquanto escreve (debounce 350ms) + botão Procurar;
 * - Isolamento total de eventos de toque (stopPropagation) para nunca ativar
 *   o mapa por trás nem saltar para o menu de seleção de rota por engano;
 * - Lista limpa de Favoritos e Últimos Movimentos (Recentes).
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  calculateMotorcycleRoutes,
  loadSavedDestinations,
  MOTORCYCLE_ROUTING_PROFILES,
  removeSavedDestination,
  saveFavoriteDestination,
  searchDestinations,
  type CalculatedRouteOption,
  type DestinationPlace,
  type MotorcycleRoutingProfileId,
} from '../../services/routingService';
import type { RouteCoordinate } from '../../services/navigationEngine';
import { formatHudDistance, formatRemainingDuration } from './TurnByTurnHudBanner';

const RECENT_MOVEMENTS_STORAGE_KEY = 'motoatlas3_recent_movements_v1';
const MAX_RECENT_MOVEMENTS = 15;

export interface RecentMovementPlace extends DestinationPlace {
  lastVisitedIso: string;
  visitCount: number;
}

function loadRecentMovements(): RecentMovementPlace[] {
  try {
    const raw = window.localStorage.getItem(RECENT_MOVEMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.lat === 'number' &&
        typeof item.lon === 'number'
    );
  } catch {
    return [];
  }
}

function persistRecentMovement(place: DestinationPlace): RecentMovementPlace[] {
  const existing = loadRecentMovements();
  const prevMatch = existing.find(
    (item) =>
      item.id === place.id ||
      (Math.abs(item.lat - place.lat) < 0.0004 &&
        Math.abs(item.lon - place.lon) < 0.0004)
  );

  const nextEntry: RecentMovementPlace = {
    ...place,
    lastVisitedIso: new Date().toISOString(),
    visitCount: (prevMatch?.visitCount ?? 0) + 1,
  };

  const filtered = existing.filter(
    (item) =>
      item.id !== place.id &&
      !(
        Math.abs(item.lat - place.lat) < 0.0004 &&
        Math.abs(item.lon - place.lon) < 0.0004
      )
  );

  const updated = [nextEntry, ...filtered].slice(0, MAX_RECENT_MOVEMENTS);
  try {
    window.localStorage.setItem(
      RECENT_MOVEMENTS_STORAGE_KEY,
      JSON.stringify(updated)
    );
  } catch {
    // ignora quota excedida
  }
  return updated;
}

function formatRelativeTimePt(isoString: string): string {
  try {
    const diffMs = Date.now() - new Date(isoString).getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 2) return 'Agora mesmo';
    if (diffMins < 60) return `Há ${diffMins} min`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `Há ${diffHours} h`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Ontem';
    if (diffDays < 7) return `Há ${diffDays} dias`;
    return new Date(isoString).toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: 'short',
    });
  } catch {
    return 'Recente';
  }
}

export interface WazeDestinationBottomSheetProps {
  forceExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  isNavigationActive?: boolean;
  currentOrigin: RouteCoordinate;
  pinnedMapCoords?: RouteCoordinate | null;
  defaultProfile?: MotorcycleRoutingProfileId;
  riderMode?: 'URBAN' | 'TOURING';
  landscapeSide?: 'LEFT' | 'RIGHT';
  onStartRoute: (option: CalculatedRouteOption) => void;
  onStartFreeRide?: () => void;
}

export const WazeDestinationBottomSheet: React.FC<
  WazeDestinationBottomSheetProps
> = ({
  forceExpanded = false,
  onExpandedChange,
  isNavigationActive = false,
  currentOrigin,
  defaultProfile = 'FAST',
  riderMode = 'URBAN',
  landscapeSide = 'RIGHT',
  onStartRoute,
  onStartFreeRide,
}) => {
  const originRef = useRef<RouteCoordinate>(currentOrigin);
  originRef.current = currentOrigin;

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [isExpanded, setIsExpanded] = useState<boolean>(forceExpanded);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [places, setPlaces] = useState<DestinationPlace[]>(() =>
    loadSavedDestinations()
  );
  const [recentMovements, setRecentMovements] = useState<RecentMovementPlace[]>(
    () => loadRecentMovements()
  );
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [selectedDestination, setSelectedDestination] =
    useState<DestinationPlace | null>(null);
  const [selectedProfile, setSelectedProfile] =
    useState<MotorcycleRoutingProfileId>(defaultProfile);
  const [routeOptions, setRouteOptions] = useState<CalculatedRouteOption[]>([]);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [isCalculatingRoutes, setIsCalculatingRoutes] =
    useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const setExpandedState = (next: boolean) => {
    setIsExpanded(next);
    onExpandedChange?.(next);
    if (!next) {
      setSelectedDestination(null);
      setRouteOptions([]);
      setSelectedOptionId(null);
      setIsCalculatingRoutes(false);
      setErrorMsg(null);
    }
  };

  useEffect(() => {
    if (forceExpanded) {
      setIsExpanded(true);
    }
  }, [forceExpanded]);

  // Pesquisa automática fluida enquanto o utilizador escreve (debounce 350ms)
  useEffect(() => {
    if (!isExpanded) return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setPlaces(loadSavedDestinations());
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      searchDestinations(trimmed, originRef.current)
        .then((results) => {
          if (!cancelled) setPlaces(results);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, isExpanded]);

  // Calcula alternativas sempre que um destino é escolhido ou o perfil muda
  useEffect(() => {
    if (!selectedDestination) return;
    let cancelled = false;

    setIsCalculatingRoutes(true);
    setErrorMsg(null);

    calculateMotorcycleRoutes({
      origin: originRef.current,
      destination: selectedDestination,
      selectedProfile,
      riderMode,
    })
      .then((options) => {
        if (cancelled) return;
        setRouteOptions(options);
        setSelectedOptionId(options[0]?.optionId ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg('Não foi possível calcular a rota.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsCalculatingRoutes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedDestination, selectedProfile, riderMode]);

  // Abre a aba expandida mantendo a cadeia de gesto do utilizador para o teclado iOS
  const handleExpandFromCollapsed = () => {
    setSelectedDestination(null);
    setRouteOptions([]);
    setIsExpanded(true);
    onExpandedChange?.(true);
    // Tenta foco imediato e também no próximo frame após montagem do input
    searchInputRef.current?.focus();
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  };

  const handleQuickSelectPlace = (place: DestinationPlace) => {
    setSelectedDestination(place);
    setIsExpanded(true);
    onExpandedChange?.(true);
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    searchInputRef.current?.blur();
    setIsSearching(true);
    try {
      const results = await searchDestinations(searchQuery, originRef.current);
      setPlaces(results);
    } finally {
      setIsSearching(false);
    }
  };

  const touchMoveFlagRef = useRef<boolean>(false);
  const collapsedTouchStartYRef = useRef<number | null>(null);
  const collapsedTouchStartXRef = useRef<number | null>(null);
  const [collapsedDragOffsetY, setCollapsedDragOffsetY] = useState<number>(0);

  const expandedHeaderTouchStartYRef = useRef<number | null>(null);
  const [expandedDragOffsetY, setExpandedDragOffsetY] = useState<number>(0);

  const handleSelectPlaceFromList = (place: DestinationPlace) => {
    searchInputRef.current?.blur();
    setSelectedDestination(place);
  };

  const handleToggleFavorite = (place: DestinationPlace) => {
    if (place.isFavorite) {
      const updated = removeSavedDestination(place.id);
      setPlaces(updated);
      if (selectedDestination?.id === place.id) {
        setSelectedDestination({ ...place, isFavorite: false });
      }
    } else {
      const updated = saveFavoriteDestination(place);
      setPlaces(updated);
      if (selectedDestination?.id === place.id) {
        setSelectedDestination({ ...place, isFavorite: true });
      }
    }
  };

  const favoritePlaces = places.filter((p) => p.isFavorite);
  const quickFavorites =
    favoritePlaces.length > 0 ? favoritePlaces : places.slice(0, 4);

  const activeOption =
    routeOptions.find((o) => o.optionId === selectedOptionId) ||
    routeOptions[0] ||
    null;

  if (isNavigationActive && !isExpanded) {
    return null;
  }

  // ============================================================================
  // ESTADO 1: ABA COLAPSADA ("AO ABRIR") — Inspirada no Waze
  // ============================================================================
  if (!isExpanded) {
    const firstRecent = recentMovements[0] ?? places[0] ?? null;
    const landscapeRecentList =
      recentMovements.length > 0 ? recentMovements.slice(0, 3) : places.slice(0, 2);

    const handleCollapsedTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
      e.stopPropagation();
      const touch = e.touches[0];
      if (!touch) return;
      collapsedTouchStartYRef.current = touch.clientY;
      collapsedTouchStartXRef.current = touch.clientX;
      setCollapsedDragOffsetY(0);
    };

    const handleCollapsedTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
      e.stopPropagation();
      const startY = collapsedTouchStartYRef.current;
      const startX = collapsedTouchStartXRef.current;
      const touch = e.touches[0];
      if (startY === null || startX === null || !touch) return;

      const deltaY = touch.clientY - startY;
      const deltaX = Math.abs(touch.clientX - startX);
      // Arrasto vertical para cima (deltaY < 0) com predominância vertical
      if (deltaY < -8 && Math.abs(deltaY) > deltaX) {
        setCollapsedDragOffsetY(Math.max(-90, deltaY));
      }
    };

    const handleCollapsedTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
      e.stopPropagation();
      const shouldExpand = collapsedDragOffsetY <= -28;
      collapsedTouchStartYRef.current = null;
      collapsedTouchStartXRef.current = null;
      setCollapsedDragOffsetY(0);
      if (shouldExpand) {
        handleExpandFromCollapsed();
      }
    };

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={handleCollapsedTouchStart}
        onTouchMove={handleCollapsedTouchMove}
        onTouchEnd={handleCollapsedTouchEnd}
        style={{
          transform:
            collapsedDragOffsetY < 0
              ? `translateY(${collapsedDragOffsetY}px)`
              : undefined,
          transition:
            collapsedDragOffsetY === 0 ? 'transform 180ms ease-out' : 'none',
        }}
        className={`w-full max-w-xl mx-auto rounded-t-[26px] bg-[#0D131E]/95 border-t-2 border-x border-slate-700/90 shadow-[0_-10px_32px_rgba(0,0,0,0.8)] backdrop-blur-xl px-3.5 pt-2 pb-2.5 space-y-2 pointer-events-auto overscroll-y-contain landscape:max-w-none landscape:mx-0 landscape:h-full landscape:rounded-none ${landscapeSide === 'LEFT' ? 'landscape:rounded-r-[26px] landscape:border-r-2 landscape:border-l-0' : 'landscape:rounded-l-[26px] landscape:border-l-2 landscape:border-r-0'} landscape:border-t-0 landscape:flex landscape:flex-col landscape:justify-start landscape:gap-2.5 landscape:pt-2.5 landscape:pb-2.5 landscape:overflow-y-auto landscape:touch-pan-y`}
      >
        {/* Pega visual (arrastar para cima ou tocar para expandir) */}
        <button
          type="button"
          onClick={handleExpandFromCollapsed}
          aria-label="Arrastar para cima ou tocar para expandir pesquisa de destino"
          className="w-full min-h-[26px] flex flex-col items-center justify-center py-1 landscape:hidden touch-none active:opacity-80"
        >
          <span className="w-12 h-1.5 rounded-full bg-slate-400/90" />
        </button>

        {/* 1. Barra de Pesquisa Estilo Waze ("Para onde vamos?") — Encostada ao topo em Landscape */}
        <button
          type="button"
          onClick={handleExpandFromCollapsed}
          className="w-full min-h-[52px] px-4 rounded-2xl bg-[#161F30] hover:bg-[#1C273C] border-2 border-[#00E5FF]/60 flex items-center gap-3 text-left shadow-inner active:scale-[0.99] transition-all shrink-0"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 text-[#00E5FF] shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <span className="flex-1 text-base landscape:text-sm font-black text-slate-100 truncate">
            Para onde vamos?
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-[#00E5FF]/15 text-[#00E5FF] text-[10px] font-black uppercase tracking-wider shrink-0">
            DESTINO
          </span>
        </button>

        {/* 2. Favoritos (Ride Free em 1.º lugar fixo + Favoritos guardados) */}
        {(onStartFreeRide || quickFavorites.length > 0) && (
          <div className="space-y-1.5 shrink-0">
            <div className="hidden landscape:flex items-center justify-between px-0.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300/90">
                ★ Favoritos
              </span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 landscape:flex-wrap landscape:overflow-visible">
              {onStartFreeRide && (
                <button
                  type="button"
                  onClick={() => {
                    setExpandedState(false);
                    onStartFreeRide();
                  }}
                  className="min-h-[48px] landscape:min-h-[42px] px-3.5 landscape:px-3 rounded-xl bg-[#131B2A] hover:bg-slate-800 border border-emerald-500/45 flex items-center gap-2 shrink-0 active:scale-95 transition-all"
                >
                  <span className="text-emerald-400 text-sm leading-none">🏍️</span>
                  <span className="text-xs font-black text-emerald-200 whitespace-nowrap">
                    Ride Free
                  </span>
                </button>
              )}
              {quickFavorites.map((fav) => (
                <button
                  key={fav.id}
                  type="button"
                  onClick={() => handleQuickSelectPlace(fav)}
                  className="min-h-[48px] landscape:min-h-[42px] px-3.5 landscape:px-3 rounded-xl bg-[#131B2A] hover:bg-slate-800 border border-slate-700/90 flex items-center gap-2 shrink-0 active:scale-95 transition-all"
                >
                  <span className="text-amber-400 text-sm">★</span>
                  <span className="text-xs font-black text-white whitespace-nowrap max-w-[140px] truncate">
                    {fav.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 3. Recentes: Compacto em Portrait | Lista direta logo abaixo dos Favoritos em Landscape */}
        {firstRecent && (
          <button
            type="button"
            onClick={() => handleQuickSelectPlace(firstRecent)}
            className="w-full pt-1.5 border-t border-slate-800/90 flex landscape:hidden items-center justify-between gap-2 text-left active:opacity-80"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 shrink-0">
                Recentes:
              </span>
              <span className="text-xs font-bold text-slate-200 truncate">
                {firstRecent.name}
              </span>
            </div>
            <span className="text-[11px] font-black text-[#00E5FF] shrink-0">
              Ver todos ↑
            </span>
          </button>
        )}

        {landscapeRecentList.length > 0 && (
          <div className="hidden landscape:flex landscape:flex-col landscape:gap-1.5 pt-2 border-t border-slate-800/90 flex-1 min-h-0">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                🕒 Recentes
              </span>
              <button
                type="button"
                onClick={handleExpandFromCollapsed}
                className="text-[10px] font-black text-[#00E5FF] active:opacity-80"
              >
                Ver todos ↑
              </button>
            </div>

            <div className="flex flex-col gap-1.5 overflow-y-auto touch-pan-y overscroll-y-contain">
              {landscapeRecentList.map((item) => (
                <button
                  key={`land_${item.id}`}
                  type="button"
                  onClick={() => handleQuickSelectPlace(item)}
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-[#131B2A]/90 hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-left active:scale-[0.99] transition-all"
                >
                  <span className="text-xs font-bold text-slate-100 truncate">
                    {item.name}
                  </span>
                  <span className="text-[10px] font-black text-cyan-300 shrink-0">
                    Ir →
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // ESTADO 2: ABA EXPANDIDA ("AO CLICAR") — Sobe até ao topo com teclado nativo
  // ============================================================================
  const handleExpandedHeaderTouchStart = (
    e: React.TouchEvent<HTMLDivElement>
  ) => {
    const touch = e.touches[0];
    if (!touch) return;
    expandedHeaderTouchStartYRef.current = touch.clientY;
    setExpandedDragOffsetY(0);
  };

  const handleExpandedHeaderTouchMove = (
    e: React.TouchEvent<HTMLDivElement>
  ) => {
    const startY = expandedHeaderTouchStartYRef.current;
    const touch = e.touches[0];
    if (startY === null || !touch) return;
    const deltaY = touch.clientY - startY;
    if (deltaY > 6) {
      setExpandedDragOffsetY(Math.min(180, deltaY));
    }
  };

  const handleExpandedHeaderTouchEnd = () => {
    const shouldCollapse = expandedDragOffsetY >= 52;
    expandedHeaderTouchStartYRef.current = null;
    setExpandedDragOffsetY(0);
    if (shouldCollapse) {
      searchInputRef.current?.blur();
      setExpandedState(false);
    }
  };

  return (
    <div
      style={{
        transform:
          expandedDragOffsetY > 0
            ? `translateY(${expandedDragOffsetY}px)`
            : undefined,
        transition:
          expandedDragOffsetY === 0 ? 'transform 180ms ease-out' : 'none',
        WebkitOverflowScrolling: 'touch',
      }}
      className="fixed inset-0 z-50 w-full h-[100dvh] max-h-[100dvh] bg-[#0A0E14] text-white flex flex-col overflow-y-auto overflow-x-hidden touch-pan-y overscroll-y-contain select-auto pointer-events-auto"
    >
      {/* Topo Fixo Sticky (arrastar para baixo fecha a aba): Botão Voltar ao Mapa + Campo de Escrita Direto */}
      <div
        onTouchStart={handleExpandedHeaderTouchStart}
        onTouchMove={handleExpandedHeaderTouchMove}
        onTouchEnd={handleExpandedHeaderTouchEnd}
        className="sticky top-0 z-20 px-3.5 sm:px-5 pt-2 pb-3 bg-[#111722]/98 backdrop-blur-md border-b border-slate-800 space-y-2.5 shrink-0 shadow-lg"
      >
        <div className="w-full flex justify-center pb-0.5">
          <span className="w-12 h-1.5 rounded-full bg-slate-500/80" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpandedState(false)}
            className="min-h-[48px] px-3.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5 active:scale-95 transition-all"
          >
            <span>↓ Mapa</span>
          </button>

          <span className="text-xs font-black uppercase tracking-[0.18em] text-[#00E5FF]">
            DEFINIR DESTINO
          </span>

          {selectedDestination ? (
            <button
              type="button"
              onClick={() => {
                setSelectedDestination(null);
                setRouteOptions([]);
                window.setTimeout(() => searchInputRef.current?.focus(), 60);
              }}
              className="min-h-[48px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-black uppercase tracking-wider text-amber-300 active:scale-95 transition-all"
            >
              Alterar
            </button>
          ) : (
            <div className="w-[68px]" />
          )}
        </div>

        {/* Input Nativo iOS 15.8.8 (text-[16px] evita zoom automático do Safari!) */}
        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1 flex items-center">
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-[#00E5FF] absolute left-3.5 pointer-events-none"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              ref={searchInputRef}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={searchQuery}
              onFocus={() => {
                // Se estava na prévia de rota e o utilizador tocou na caixa para escrever nova morada,
                // volta automaticamente para a lista de pesquisa/resultados!
                if (selectedDestination) {
                  setSelectedDestination(null);
                  setRouteOptions([]);
                }
              }}
              onChange={(e) => {
                if (selectedDestination) {
                  setSelectedDestination(null);
                  setRouteOptions([]);
                }
                setSearchQuery(e.target.value);
              }}
              placeholder="Escreve morada, rua ou local..."
              className="w-full min-h-[54px] pl-11 pr-10 rounded-2xl bg-[#0A0E14] border-2 border-[#00E5FF] text-[16px] font-bold text-white placeholder-slate-400 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPlaces(loadSavedDestinations());
                  searchInputRef.current?.focus();
                }}
                aria-label="Limpar pesquisa"
                className="absolute right-2.5 w-8 h-8 rounded-full bg-slate-800 text-slate-200 font-black text-xs flex items-center justify-center"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isSearching}
            className="min-w-[88px] min-h-[54px] px-4 rounded-2xl bg-[#00E5FF] hover:bg-cyan-300 text-[#0A0E14] font-black text-xs uppercase tracking-wider active:scale-95 transition-all shrink-0"
          >
            {isSearching ? '...' : 'PROCURAR'}
          </button>
        </form>
      </div>

      {/* Corpo com Scroll Vertical Nativo (Android + iOS): Resultados / Favoritos + Últimos Movimentos */}
      <div
        className="flex-1 px-3.5 sm:px-5 pt-3.5 pb-24 space-y-4"
      >
        {selectedDestination ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-[#111722] border-2 border-[#00E5FF]/60 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#00E5FF]">
                  DESTINO SELECIONADO
                </span>
                <p className="text-base font-black text-white truncate">
                  {selectedDestination.name}
                </p>
                <p className="text-xs font-semibold text-slate-400 truncate">
                  {selectedDestination.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleToggleFavorite(selectedDestination)}
                aria-label="Guardar favorito"
                className="min-w-[52px] min-h-[52px] rounded-2xl bg-[#0A0E14] border border-slate-700 text-xl text-amber-400 flex items-center justify-center active:scale-90 transition-transform"
              >
                {selectedDestination.isFavorite ? '★' : '☆'}
              </button>
            </div>

            {/* Perfis Explícitos de Motociclo */}
            <div className="space-y-2">
              <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Perfil de Trajeto
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MOTORCYCLE_ROUTING_PROFILES.map((prof) => {
                  const active = selectedProfile === prof.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => setSelectedProfile(prof.id)}
                      className={`min-h-[52px] px-3 rounded-2xl border-2 font-black text-xs transition-all active:scale-95 ${
                        active
                          ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-cyan-200'
                          : 'bg-[#111722] border-slate-800 text-slate-300'
                      }`}
                    >
                      {prof.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rotas Calculadas */}
            <div className="space-y-2">
              <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Rotas Disponíveis
              </span>

              {isCalculatingRoutes && (
                <div className="p-4 rounded-2xl bg-[#111722] border border-slate-800 text-center text-sm font-bold text-[#00E5FF]">
                  A calcular percurso otimizado para mota...
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-2xl bg-rose-950/60 border border-rose-500/60 text-xs font-bold text-rose-200">
                  {errorMsg}
                </div>
              )}

              {!isCalculatingRoutes &&
                routeOptions.map((opt) => {
                  const dist = formatHudDistance(opt.distanceMeters);
                  const eta = formatRemainingDuration(opt.durationSeconds);
                  const isChosen = activeOption?.optionId === opt.optionId;
                  return (
                    <button
                      key={opt.optionId}
                      type="button"
                      onClick={() => setSelectedOptionId(opt.optionId)}
                      className={`w-full min-h-[64px] p-3.5 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-3 ${
                        isChosen
                          ? 'bg-emerald-500/15 border-emerald-400'
                          : 'bg-[#111722] border-slate-800'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                            {opt.profileLabel}
                          </span>
                          {opt.isOfflineFallback && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-black">
                              OFFLINE
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-300 truncate mt-0.5">
                          {opt.summaryText}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-base font-black text-white tabular-nums">
                          {eta}
                        </p>
                        <p className="text-xs font-bold text-[#00E5FF] tabular-nums">
                          {dist.value} {dist.unit}
                        </p>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        ) : (
          <>
            {/* Secção 1: Resultados da Pesquisa ou Favoritos */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                  {searchQuery.trim()
                    ? `🔍 Resultados para "${searchQuery.trim()}"`
                    : '★ Favoritos'}
                </span>
                {isSearching && (
                  <span className="text-[11px] font-bold text-[#00E5FF]">
                    A procurar...
                  </span>
                )}
              </div>

              {places.length === 0 && !isSearching ? (
                <div className="p-4 rounded-2xl bg-[#111722] border border-slate-800 text-xs font-semibold text-slate-300">
                  Nenhum resultado encontrado para "{searchQuery}". Tenta outra
                  morada ou localidade.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {!searchQuery.trim() && onStartFreeRide && (
                    <div className="rounded-2xl bg-[#111722] border border-emerald-500/40 hover:border-emerald-400/70 flex items-center justify-between gap-2 overflow-hidden">
                      <button
                        type="button"
                        onTouchStart={() => {
                          touchMoveFlagRef.current = false;
                        }}
                        onTouchMove={() => {
                          touchMoveFlagRef.current = true;
                        }}
                        onTouchEnd={() => {
                          if (!touchMoveFlagRef.current) {
                            setExpandedState(false);
                            onStartFreeRide();
                          }
                        }}
                        onClick={() => {
                          setExpandedState(false);
                          onStartFreeRide();
                        }}
                        className="flex-1 min-h-[56px] px-3.5 py-2 text-left min-w-0 active:bg-slate-800/80 cursor-pointer touch-manipulation"
                      >
                        <p className="text-sm font-black text-emerald-300 truncate">
                          Ride Free
                        </p>
                        <p className="text-xs font-semibold text-slate-400 truncate">
                          Condução livre · Cockpit + BlackBox
                        </p>
                      </button>
                      <span className="min-w-[50px] min-h-[54px] flex items-center justify-center text-base text-emerald-400 select-none">
                        🏍️
                      </span>
                    </div>
                  )}
                  {places.map((place) => (
                    <div
                      key={place.id}
                      className="rounded-2xl bg-[#111722] border border-slate-800 hover:border-slate-700 flex items-center justify-between gap-2 overflow-hidden"
                    >
                      <button
                        type="button"
                        onTouchStart={() => {
                          touchMoveFlagRef.current = false;
                        }}
                        onTouchMove={() => {
                          touchMoveFlagRef.current = true;
                        }}
                        onTouchEnd={() => {
                          if (!touchMoveFlagRef.current) {
                            handleSelectPlaceFromList(place);
                          }
                        }}
                        onClick={() => handleSelectPlaceFromList(place)}
                        className="flex-1 min-h-[56px] px-3.5 py-2 text-left min-w-0 active:bg-slate-800/80 cursor-pointer touch-manipulation"
                      >
                        <p className="text-sm font-black text-white truncate">
                          {place.name}
                        </p>
                        <p className="text-xs font-semibold text-slate-400 truncate">
                          {place.subtitle}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(place)}
                        aria-label="Guardar favorito"
                        className="min-w-[50px] min-h-[54px] flex items-center justify-center text-lg text-amber-400 active:scale-90 transition-transform"
                      >
                        {place.isFavorite ? '★' : '☆'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Secção 2: Recentes / Últimos Movimentos */}
            {!searchQuery.trim() && (
              <section className="space-y-2 pt-2 border-t border-slate-800/90">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-300">
                    🕒 Recentes · Últimos Movimentos
                  </span>
                  <span className="text-[11px] font-bold text-slate-500">
                    {recentMovements.length} registos
                  </span>
                </div>

                {recentMovements.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-[#111722]/70 border border-slate-800/80 text-xs font-semibold text-slate-400">
                    Os teus últimos destinos e viagens aparecerão aqui
                    automaticamente assim que iniciares uma rota.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {recentMovements.map((recent) => (
                      <button
                        key={`${recent.id}_${recent.lastVisitedIso}`}
                        type="button"
                        onTouchStart={() => {
                          touchMoveFlagRef.current = false;
                        }}
                        onTouchMove={() => {
                          touchMoveFlagRef.current = true;
                        }}
                        onTouchEnd={() => {
                          if (!touchMoveFlagRef.current) {
                            handleSelectPlaceFromList(recent);
                          }
                        }}
                        onClick={() => handleSelectPlaceFromList(recent)}
                        className="w-full min-h-[56px] px-3.5 py-2.5 rounded-2xl bg-[#111722] hover:bg-slate-800/80 border border-slate-800 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-all cursor-pointer touch-manipulation"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-black text-white truncate">
                            {recent.name}
                          </p>
                          <p className="text-xs font-semibold text-slate-400 truncate">
                            {recent.subtitle}
                          </p>
                        </div>
                        <span className="text-[11px] font-extrabold text-cyan-300 shrink-0">
                          {formatRelativeTimePt(recent.lastVisitedIso)}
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

      {/* Rodapé Sticky de Arranque quando há destino selecionado */}
      {selectedDestination && (
        <div className="sticky bottom-0 z-20 p-3.5 sm:p-4 bg-[#111722]/98 backdrop-blur-md border-t border-slate-800 shrink-0">
          <button
            type="button"
            disabled={!activeOption || isCalculatingRoutes}
            onClick={() => {
              if (activeOption && selectedDestination) {
                const updatedRecents = persistRecentMovement(selectedDestination);
                setRecentMovements(updatedRecents);
                onStartRoute(activeOption);
                setExpandedState(false);
              }
            }}
            className="w-full min-h-[58px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-[#0A0E14] font-black text-base uppercase tracking-wider shadow-[0_0_25px_rgba(16,185,129,0.35)] active:scale-[0.99] transition-all"
          >
            🧭 ARRANCAR NAVEGAÇÃO
          </button>
        </div>
      )}
    </div>
  );
};

export default WazeDestinationBottomSheet;
