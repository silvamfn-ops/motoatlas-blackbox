/**
 * MotoAtlas 3 — Menu Otimizado de Busca de Destino Inspirado no Waze (Fase 8.2)
 *
 * Funcionalidades:
 * - Campo de pesquisa com lupa clicável para executar a pesquisa (sem botão "PROCURAR");
 * - Botões rápidos por baixo da pesquisa:
 *     1. Favoritos (abre gestor completo com edição de nome/etiqueta e eliminação);
 *     2. Importar GPX (importa rotas .gpx criadas no Google My Maps, Kurviger, Calimoto, etc.);
 *     3. Combustível (abre o mapa com postos assinalados para clicar e traçar rota);
 *     4. Parques (abre o mapa com parques de estacionamento assinalados);
 *     5. Oficinas (abre o mapa com oficinas/serviços de mota assinalados);
 * - Carrossel horizontal "Os Nossos Favoritos":
 *     - Primeiro item fixo: Ride Free;
 *     - Seguintes ordenados pelos mais usados (Casa, Trabalho e maior frequência de utilização);
 * - Lista de Recentes com menu de opções por item para editar nome/etiqueta,
 *   adicionar/remover dos Favoritos ou eliminar dos Recentes;
 * - Totalmente compatível com Safari iOS 15.8.8 e Chrome Android PWA (Portrait e Landscape).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import type { MapPoiCategory } from '../../services/poiMapSearchService';
import { importGpxFileAsRouteOption } from '../../services/gpxImportService';
import { formatHudDistance, formatRemainingDuration } from './TurnByTurnHudBanner';

const RECENT_MOVEMENTS_STORAGE_KEY = 'motoatlas3_recent_movements_v1';
const FAVORITE_META_STORAGE_KEY = 'motoatlas3_favorite_meta_v1';
const MAX_RECENT_MOVEMENTS = 18;

export type FavoritePresetTag = 'CASA' | 'TRABALHO' | 'FAVORITO';

export interface FavoritePlaceMeta {
  tag?: FavoritePresetTag;
  customLabel?: string;
  usageCount?: number;
}

export interface RecentMovementPlace extends DestinationPlace {
  lastVisitedIso: string;
  visitCount: number;
}

function loadFavoriteMetaMap(): Record<string, FavoritePlaceMeta> {
  try {
    const raw = window.localStorage.getItem(FAVORITE_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveFavoriteMetaMap(map: Record<string, FavoritePlaceMeta>): void {
  try {
    window.localStorage.setItem(FAVORITE_META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignora quota excedida
  }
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
    if (diffMins < 2) return 'Agora';
    if (diffMins < 60) return `Há ${diffMins}m`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `Há ${diffHours}h`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Ontem';
    if (diffDays < 7) return `Há ${diffDays}d`;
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
  externalSelectedDestination?: DestinationPlace | null;
  onClearExternalSelectedDestination?: () => void;
  activePoiCategory?: MapPoiCategory | null;
  onActivateMapPoiCategory?: (category: MapPoiCategory) => void;
  onPreviewRouteChange?: (option: CalculatedRouteOption | null) => void;
  defaultProfile?: MotorcycleRoutingProfileId;
  riderMode?: 'URBAN' | 'TOURING';
  landscapeSide?: 'LEFT' | 'RIGHT';
  onStartRoute: (option: CalculatedRouteOption) => void;
  onStartFreeRide?: () => void;
  onImportGpxRoute?: (option: CalculatedRouteOption) => void;
}

export const WazeDestinationBottomSheet: React.FC<
  WazeDestinationBottomSheetProps
> = ({
  forceExpanded = false,
  onExpandedChange,
  isNavigationActive = false,
  currentOrigin,
  externalSelectedDestination = null,
  onClearExternalSelectedDestination,
  activePoiCategory = null,
  onActivateMapPoiCategory,
  onPreviewRouteChange,
  defaultProfile = 'FAST',
  riderMode = 'URBAN',
  landscapeSide = 'RIGHT',
  onStartRoute,
  onStartFreeRide,
  onImportGpxRoute,
}) => {
  const originRef = useRef<RouteCoordinate>(currentOrigin);
  originRef.current = currentOrigin;

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const gpxFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isImportingGpx, setIsImportingGpx] = useState<boolean>(false);
  const [gpxImportError, setGpxImportError] = useState<string | null>(null);

  const [isExpanded, setIsExpanded] = useState<boolean>(forceExpanded);
  const [isCompactRoutePreview, setIsCompactRoutePreview] =
    useState<boolean>(false);
  const [isFavoritesManagerOpen, setIsFavoritesManagerOpen] =
    useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [places, setPlaces] = useState<DestinationPlace[]>(() =>
    loadSavedDestinations()
  );
  const [favoriteMetaMap, setFavoriteMetaMap] = useState<
    Record<string, FavoritePlaceMeta>
  >(() => loadFavoriteMetaMap());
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

  // Estado para edição inline de Favorito ou Recente
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingNameDraft, setEditingNameDraft] = useState<string>('');
  const [editingTagDraft, setEditingTagDraft] =
    useState<FavoritePresetTag>('FAVORITO');
  const [openRecentMenuId, setOpenRecentMenuId] = useState<string | null>(null);

  const closeCompactRoutePreview = () => {
    setIsCompactRoutePreview(false);
    setSelectedDestination(null);
    setRouteOptions([]);
    setSelectedOptionId(null);
    setIsCalculatingRoutes(false);
    setErrorMsg(null);
    onClearExternalSelectedDestination?.();
    onPreviewRouteChange?.(null);
  };

  const setExpandedState = (next: boolean) => {
    setIsExpanded(next);
    onExpandedChange?.(next);
    if (next) {
      setIsCompactRoutePreview(false);
    } else {
      setIsCompactRoutePreview(false);
      setIsFavoritesManagerOpen(false);
      setSelectedDestination(null);
      setRouteOptions([]);
      setSelectedOptionId(null);
      setIsCalculatingRoutes(false);
      setErrorMsg(null);
      setEditingItemId(null);
      setOpenRecentMenuId(null);
      onClearExternalSelectedDestination?.();
      onPreviewRouteChange?.(null);
    }
  };

  useEffect(() => {
    if (forceExpanded) {
      setIsExpanded(true);
    }
  }, [forceExpanded]);

  // Recebe destino clicado diretamente no mapa (ex.: Posto de Combustível ou Parque)
  useEffect(() => {
    if (!externalSelectedDestination) return;
    setSelectedDestination(externalSelectedDestination);
    setIsFavoritesManagerOpen(false);
    setIsExpanded(false);
    onExpandedChange?.(false);
    setIsCompactRoutePreview(true);
  }, [externalSelectedDestination, onExpandedChange]);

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
    if (selectedDestination.id.startsWith('gpx_import_')) return;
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

  useEffect(() => {
    if (!selectedDestination) {
      onPreviewRouteChange?.(null);
      return;
    }
    const chosen =
      routeOptions.find((o) => o.optionId === selectedOptionId) ||
      routeOptions[0] ||
      null;
    onPreviewRouteChange?.(chosen);
  }, [selectedDestination, routeOptions, selectedOptionId, onPreviewRouteChange]);

  const handleExpandFromCollapsed = (openFavoritesDirectly = false) => {
    setIsCompactRoutePreview(false);
    setSelectedDestination(null);
    setRouteOptions([]);
    onPreviewRouteChange?.(null);
    setIsFavoritesManagerOpen(openFavoritesDirectly);
    setIsExpanded(true);
    onExpandedChange?.(true);
    if (!openFavoritesDirectly) {
      searchInputRef.current?.focus();
      window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  };

  const handleQuickSelectPlace = (place: DestinationPlace) => {
    const meta = favoriteMetaMap[place.id];
    const resolvedPlace: DestinationPlace = meta?.customLabel
      ? { ...place, name: meta.customLabel }
      : place;

    const nextMeta: Record<string, FavoritePlaceMeta> = {
      ...favoriteMetaMap,
      [place.id]: {
        ...meta,
        usageCount: (meta?.usageCount ?? 0) + 1,
      },
    };
    setFavoriteMetaMap(nextMeta);
    saveFavoriteMetaMap(nextMeta);

    setSelectedDestination(resolvedPlace);
    setIsFavoritesManagerOpen(false);
    setIsExpanded(false);
    onExpandedChange?.(false);
    setIsCompactRoutePreview(true);
  };

  const executeExplicitSearch = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setIsExpanded(true);
      onExpandedChange?.(true);
      searchInputRef.current?.focus();
      return;
    }
    searchInputRef.current?.blur();
    setSelectedDestination(null);
    setIsFavoritesManagerOpen(false);
    setIsSearching(true);
    try {
      const results = await searchDestinations(trimmed, originRef.current);
      setPlaces(results);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeExplicitSearch();
  };

  const touchMoveFlagRef = useRef<boolean>(false);
  const collapsedTouchStartYRef = useRef<number | null>(null);
  const collapsedTouchStartXRef = useRef<number | null>(null);
  const [collapsedDragOffsetY, setCollapsedDragOffsetY] = useState<number>(0);

  const expandedHeaderTouchStartYRef = useRef<number | null>(null);
  const [expandedDragOffsetY, setExpandedDragOffsetY] = useState<number>(0);

  const handleSelectPlaceFromList = (place: DestinationPlace) => {
    searchInputRef.current?.blur();
    const meta = favoriteMetaMap[place.id];
    const resolvedPlace: DestinationPlace = meta?.customLabel
      ? { ...place, name: meta.customLabel }
      : place;

    const nextMeta: Record<string, FavoritePlaceMeta> = {
      ...favoriteMetaMap,
      [place.id]: {
        ...meta,
        usageCount: (meta?.usageCount ?? 0) + 1,
      },
    };
    setFavoriteMetaMap(nextMeta);
    saveFavoriteMetaMap(nextMeta);

    setSelectedDestination(resolvedPlace);
  };

  const handleToggleFavorite = (
    place: DestinationPlace,
    presetTag?: FavoritePresetTag
  ) => {
    const currentlyFav =
      places.some((p) => p.id === place.id && p.isFavorite) ||
      Boolean(place.isFavorite);
    if (currentlyFav && !presetTag) {
      const updated = removeSavedDestination(place.id);
      setPlaces(updated);
      const nextMeta = { ...favoriteMetaMap };
      delete nextMeta[place.id];
      setFavoriteMetaMap(nextMeta);
      saveFavoriteMetaMap(nextMeta);
      if (selectedDestination?.id === place.id) {
        setSelectedDestination({ ...place, isFavorite: false });
      }
    } else {
      const label =
        presetTag === 'CASA'
          ? 'Casa'
          : presetTag === 'TRABALHO'
            ? 'Trabalho'
            : place.name;
      const placeToSave: DestinationPlace = {
        ...place,
        name: label,
        isFavorite: true,
      };
      const updated = saveFavoriteDestination(placeToSave);
      setPlaces(updated);

      const nextMeta: Record<string, FavoritePlaceMeta> = {
        ...favoriteMetaMap,
        [place.id]: {
          ...favoriteMetaMap[place.id],
          tag: presetTag ?? favoriteMetaMap[place.id]?.tag ?? 'FAVORITO',
          customLabel: label,
          usageCount: (favoriteMetaMap[place.id]?.usageCount ?? 0) + 1,
        },
      };
      setFavoriteMetaMap(nextMeta);
      saveFavoriteMetaMap(nextMeta);

      if (selectedDestination?.id === place.id) {
        setSelectedDestination(placeToSave);
      }
    }
  };

  const handleStartEditPlace = (place: DestinationPlace) => {
    const meta = favoriteMetaMap[place.id];
    setEditingItemId(place.id);
    setEditingNameDraft(meta?.customLabel || place.name);
    setEditingTagDraft(
      meta?.tag ||
        (place.name.toLowerCase() === 'casa'
          ? 'CASA'
          : place.name.toLowerCase() === 'trabalho'
            ? 'TRABALHO'
            : 'FAVORITO')
    );
    setOpenRecentMenuId(null);
  };

  const handleSaveEditedPlace = (place: DestinationPlace) => {
    const cleanName = editingNameDraft.trim() || place.name;
    const finalName =
      editingTagDraft === 'CASA' && cleanName === place.name
        ? 'Casa'
        : editingTagDraft === 'TRABALHO' && cleanName === place.name
          ? 'Trabalho'
          : cleanName;

    const updatedPlace: DestinationPlace = {
      ...place,
      name: finalName,
      isFavorite: true,
    };

    removeSavedDestination(place.id);
    const updatedList = saveFavoriteDestination(updatedPlace);
    setPlaces(updatedList);

    const nextMeta: Record<string, FavoritePlaceMeta> = {
      ...favoriteMetaMap,
      [place.id]: {
        ...favoriteMetaMap[place.id],
        tag: editingTagDraft,
        customLabel: finalName,
      },
    };
    setFavoriteMetaMap(nextMeta);
    saveFavoriteMetaMap(nextMeta);

    const updatedRecents = recentMovements.map((r) =>
      r.id === place.id ? { ...r, name: finalName, isFavorite: true } : r
    );
    setRecentMovements(updatedRecents);
    try {
      window.localStorage.setItem(
        RECENT_MOVEMENTS_STORAGE_KEY,
        JSON.stringify(updatedRecents)
      );
    } catch {
      // ignora
    }

    setEditingItemId(null);
  };

  const handleDeleteFavoritePlace = (placeId: string) => {
    const updated = removeSavedDestination(placeId);
    setPlaces(updated);
    const nextMeta = { ...favoriteMetaMap };
    delete nextMeta[placeId];
    setFavoriteMetaMap(nextMeta);
    saveFavoriteMetaMap(nextMeta);
    if (editingItemId === placeId) setEditingItemId(null);
  };

  const handleRemoveRecentItem = (recentId: string) => {
    const updated = recentMovements.filter((r) => r.id !== recentId);
    setRecentMovements(updated);
    try {
      window.localStorage.setItem(
        RECENT_MOVEMENTS_STORAGE_KEY,
        JSON.stringify(updated)
      );
    } catch {
      // ignora
    }
    setOpenRecentMenuId(null);
  };

  // Ordena Favoritos por prioridade: Casa -> Trabalho -> Mais usados (usageCount / visitCount)
  const orderedFavorites = useMemo(() => {
    const baseFavs = places.filter((p) => p.isFavorite);
    const sourceList = baseFavs.length > 0 ? baseFavs : places.slice(0, 4);

    return sourceList
      .map((item) => {
        const meta = favoriteMetaMap[item.id];
        const recentMatch = recentMovements.find((r) => r.id === item.id);
        const displayName = meta?.customLabel || item.name;
        const lower = displayName.toLowerCase();
        const inferredTag: FavoritePresetTag =
          meta?.tag ||
          (lower.includes('casa')
            ? 'CASA'
            : lower.includes('trabalho')
              ? 'TRABALHO'
              : 'FAVORITO');
        const usageScore =
          (meta?.usageCount ?? 0) + (recentMatch?.visitCount ?? 0);

        return {
          ...item,
          name: displayName,
          tag: inferredTag,
          usageScore,
        };
      })
      .sort((a, b) => {
        const rank = (t: FavoritePresetTag) =>
          t === 'CASA' ? 0 : t === 'TRABALHO' ? 1 : 2;
        const rDiff = rank(a.tag) - rank(b.tag);
        if (rDiff !== 0) return rDiff;
        return b.usageScore - a.usageScore;
      });
  }, [places, favoriteMetaMap, recentMovements]);

  const activeOption =
    routeOptions.find((o) => o.optionId === selectedOptionId) ||
    routeOptions[0] ||
    null;

  const renderHiddenGpxInput = () => (
    <input
      ref={gpxFileInputRef}
      type="file"
      accept=".gpx,application/gpx+xml,text/xml"
      onChange={(e) => void handleGpxFileSelected(e)}
      className="hidden"
    />
  );

  if (isNavigationActive && !isExpanded) {
    return null;
  }

  const handleTriggerGpxPicker = () => {
    setGpxImportError(null);
    if (gpxFileInputRef.current) {
      gpxFileInputRef.current.value = '';
      gpxFileInputRef.current.click();
    }
  };

  const handleGpxFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImportingGpx(true);
    setGpxImportError(null);
    setErrorMsg(null);

    try {
      const gpxOption = await importGpxFileAsRouteOption(file);
      const lastCoord =
        gpxOption.route.geometry[gpxOption.route.geometry.length - 1];
      const gpxDestinationPlace: DestinationPlace = {
        id: gpxOption.optionId,
        name: gpxOption.profileLabel.replace(/^GPX\s*·\s*/, ''),
        subtitle: gpxOption.summaryText,
        lat: lastCoord?.lat ?? originRef.current.lat,
        lon: lastCoord?.lon ?? originRef.current.lon,
        category: 'MAP_PIN',
      };

      setSelectedDestination(gpxDestinationPlace);
      setRouteOptions([gpxOption]);
      setSelectedOptionId(gpxOption.optionId);
      setIsFavoritesManagerOpen(false);
      setIsExpanded(false);
      onExpandedChange?.(false);
      setIsCompactRoutePreview(true);
      onPreviewRouteChange?.(gpxOption);
      onImportGpxRoute?.(gpxOption);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Erro ao importar o ficheiro GPX.';
      setGpxImportError(msg);
    } finally {
      setIsImportingGpx(false);
    }
  };

  // Botões de Ação Rápida: Favoritos | Importar GPX | Combustível | Parques | Oficinas
  const renderCategoryActionButtons = (compact = false) => (
    <div className="space-y-1.5 shrink-0">
      <div
        className={`grid grid-cols-5 gap-1 sm:gap-1.5 ${
          compact ? '' : 'pt-0.5'
        }`}
      >
        <button
          type="button"
          onClick={() => handleExpandFromCollapsed(true)}
          className={`${
            compact ? 'min-h-[54px] py-1.5 px-0.5' : 'min-h-[60px] py-2 px-1'
          } rounded-2xl bg-[#161F30] hover:bg-[#1E293B] border border-amber-400/45 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all`}
        >
          <span className="text-base leading-none text-amber-400">★</span>
          <span className="text-[10px] sm:text-[11px] font-black text-slate-100 truncate max-w-full">
            Favoritos
          </span>
        </button>

        <button
          type="button"
          disabled={isImportingGpx}
          onClick={handleTriggerGpxPicker}
          title="Importar rota .GPX (Google My Maps, Kurviger, Calimoto)"
          className={`${
            compact ? 'min-h-[54px] py-1.5 px-0.5' : 'min-h-[60px] py-2 px-1'
          } rounded-2xl bg-[#161F30] hover:bg-[#1E293B] border border-[#00E5FF]/55 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all text-cyan-200`}
        >
          <span className="text-base leading-none text-[#00E5FF]">🗺️</span>
          <span className="text-[10px] sm:text-[11px] font-black text-cyan-100 truncate max-w-full">
            {isImportingGpx ? 'A ler...' : 'Importar GPX'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setExpandedState(false);
            onActivateMapPoiCategory?.('FUEL');
          }}
          className={`${
            compact ? 'min-h-[54px] py-1.5 px-0.5' : 'min-h-[60px] py-2 px-1'
          } rounded-2xl border flex flex-col items-center justify-center gap-1 active:scale-95 transition-all ${
            activePoiCategory === 'FUEL'
              ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
              : 'bg-[#161F30] hover:bg-[#1E293B] border-emerald-500/40 text-slate-100'
          }`}
        >
          <span className="text-base leading-none">⛽</span>
          <span className="text-[10px] sm:text-[11px] font-black truncate max-w-full">
            Combustível
          </span>
        </button>

      <button
        type="button"
        onClick={() => {
          setExpandedState(false);
          onActivateMapPoiCategory?.('PARKING');
        }}
        className={`${
          compact ? 'min-h-[54px] py-1.5 px-1' : 'min-h-[60px] py-2 px-1.5'
        } rounded-2xl border flex flex-col items-center justify-center gap-1 active:scale-95 transition-all ${
          activePoiCategory === 'PARKING'
            ? 'bg-sky-500/25 border-sky-400 text-sky-200'
            : 'bg-[#161F30] hover:bg-[#1E293B] border-sky-400/40 text-slate-100'
        }`}
      >
        <span className="text-base leading-none">🅿️</span>
        <span className="text-[11px] font-black truncate max-w-full">
          Parques
        </span>
      </button>

        <button
          type="button"
          onClick={() => {
            setExpandedState(false);
            onActivateMapPoiCategory?.('MOTORCYCLE_SERVICE');
          }}
          className={`${
            compact ? 'min-h-[54px] py-1.5 px-0.5' : 'min-h-[60px] py-2 px-1'
          } rounded-2xl border flex flex-col items-center justify-center gap-1 active:scale-95 transition-all ${
            activePoiCategory === 'MOTORCYCLE_SERVICE'
              ? 'bg-amber-500/25 border-amber-400 text-amber-200'
              : 'bg-[#161F30] hover:bg-[#1E293B] border-slate-700/90 text-slate-100'
          }`}
        >
          <span className="text-base leading-none">🔧</span>
          <span className="text-[10px] sm:text-[11px] font-black truncate max-w-full">
            Oficinas
          </span>
        </button>
      </div>

      {gpxImportError && (
        <div className="px-3 py-2 rounded-xl bg-rose-950/75 border border-rose-500/60 text-[11px] font-bold text-rose-200">
          {gpxImportError}
        </div>
      )}
    </div>
  );

  // Carrossel Horizontal "Os Nossos Favoritos" (Ride Free 1.º + Casa/Trabalho/Mais Usados)
  const renderHorizontalFavoritesStrip = () => (
    <div className="space-y-1.5 shrink-0">
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[10px] font-black uppercase tracking-wider text-amber-300/90">
          ★ Os Nossos Favoritos
        </span>
        <button
          type="button"
          onClick={() => handleExpandFromCollapsed(true)}
          className="text-[10px] font-black text-slate-400 hover:text-amber-300 active:opacity-80"
        >
          Gerir ›
        </button>
      </div>

      <div
        className="flex items-stretch gap-2 overflow-x-auto pb-1 touch-pan-x"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {onStartFreeRide && (
          <button
            type="button"
            onClick={() => {
              setExpandedState(false);
              onStartFreeRide();
            }}
            className="min-w-[104px] min-h-[62px] px-3 py-2 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border-2 border-emerald-400/70 flex flex-col items-start justify-between shrink-0 active:scale-95 transition-all text-left"
          >
            <span className="text-base leading-none">🏍️</span>
            <span className="text-xs font-black text-emerald-200 whitespace-nowrap">
              Ride Free
            </span>
          </button>
        )}

        {orderedFavorites.map((fav) => {
          const icon =
            fav.tag === 'CASA' ? '🏠' : fav.tag === 'TRABALHO' ? '💼' : '★';
          const borderClass =
            fav.tag === 'CASA'
              ? 'border-cyan-400/45'
              : fav.tag === 'TRABALHO'
                ? 'border-indigo-400/45'
                : 'border-slate-700/90';
          return (
            <button
              key={fav.id}
              type="button"
              onClick={() => handleQuickSelectPlace(fav)}
              className={`min-w-[112px] max-w-[156px] min-h-[62px] px-3 py-2 rounded-2xl bg-[#131B2A] hover:bg-slate-800 border ${borderClass} flex flex-col items-start justify-between shrink-0 active:scale-95 transition-all text-left`}
            >
              <span className="text-sm leading-none text-amber-400">{icon}</span>
              <span className="text-xs font-black text-white w-full truncate">
                {fav.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  // ============================================================================
  // ESTADO 1B: PRÉ-VISUALIZAÇÃO COMPACTA DE ROTA NO MAPA (Atalhos / Recentes)
  // ============================================================================
  if (!isExpanded && isCompactRoutePreview && selectedDestination) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-xl mx-auto rounded-t-[26px] bg-[#0D131E]/95 border-t-2 border-x border-[#00E5FF]/60 shadow-[0_-12px_36px_rgba(0,0,0,0.88)] backdrop-blur-xl px-3.5 pt-3 pb-3.5 space-y-2.5 pointer-events-auto landscape:max-w-none landscape:mx-0 landscape:h-full landscape:rounded-none ${landscapeSide === 'LEFT' ? 'landscape:rounded-r-[26px] landscape:border-r-2 landscape:border-l-0' : 'landscape:rounded-l-[26px] landscape:border-l-2 landscape:border-r-0'} landscape:border-t-0 landscape:flex landscape:flex-col landscape:justify-between landscape:py-3 landscape:overflow-y-auto`}
      >
        {renderHiddenGpxInput()}
        {/* Cabeçalho do Destino Selecionado + Botão Fechar/Voltar */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-[#00E5FF]">
                ROTA PRONTA
              </span>
              {activeOption?.isOfflineFallback && (
                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px] font-black">
                  OFFLINE
                </span>
              )}
            </div>
            <p className="text-base landscape:text-sm font-black text-white truncate">
              {selectedDestination.name}
            </p>
            <p className="text-[11px] font-semibold text-slate-400 truncate">
              {selectedDestination.subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={closeCompactRoutePreview}
            aria-label="Cancelar pré-visualização de rota"
            className="min-w-[42px] min-h-[42px] rounded-xl bg-[#161F30] hover:bg-slate-800 border border-slate-700 text-xs font-black text-slate-200 flex items-center justify-center shrink-0 active:scale-95"
          >
            ✕
          </button>
        </div>

        {/* Seletor Rápido de Perfil de Trajeto (oculto em rotas GPX importadas) */}
        {!selectedDestination.id.startsWith('gpx_import_') && (
        <div className="grid grid-cols-4 gap-1.5">
          {MOTORCYCLE_ROUTING_PROFILES.map((prof) => {
            const active = selectedProfile === prof.id;
            return (
              <button
                key={prof.id}
                type="button"
                onClick={() => setSelectedProfile(prof.id)}
                className={`min-h-[40px] px-1.5 rounded-xl border font-black text-[11px] truncate transition-all active:scale-95 ${
                  active
                    ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-cyan-200'
                    : 'bg-[#131B2A] border-slate-800 text-slate-300'
                }`}
              >
                {prof.shortLabel}
              </button>
            );
          })}
        </div>
        )}

        {/* Resumo da Rota Calculada (ETA + Distância + Via Principal) */}
        {isCalculatingRoutes ? (
          <div className="min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-[#131B2A] border border-slate-800 flex items-center justify-center text-xs font-bold text-[#00E5FF]">
            A traçar rota no mapa...
          </div>
        ) : errorMsg ? (
          <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/60 text-xs font-bold text-rose-200">
            {errorMsg}
          </div>
        ) : (
          activeOption && (
            <div className="space-y-1.5">
              {routeOptions.slice(0, 2).map((opt) => {
                const dist = formatHudDistance(opt.distanceMeters);
                const eta = formatRemainingDuration(opt.durationSeconds);
                const isChosen = activeOption.optionId === opt.optionId;
                return (
                  <button
                    key={opt.optionId}
                    type="button"
                    onClick={() => setSelectedOptionId(opt.optionId)}
                    className={`w-full min-h-[52px] px-3.5 py-2 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-2.5 ${
                      isChosen
                        ? 'bg-emerald-500/15 border-emerald-400'
                        : 'bg-[#131B2A] border-slate-800'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-black uppercase tracking-wider text-emerald-300 truncate">
                        {opt.profileLabel}
                      </p>
                      <p className="text-xs font-semibold text-slate-300 truncate">
                        {opt.summaryText}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-black text-white tabular-nums">
                        {eta}
                      </p>
                      <p className="text-[11px] font-bold text-[#00E5FF] tabular-nums">
                        {dist.value} {dist.unit}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        )}

        {/* Botão de Arranque Imediato */}
        <button
          type="button"
          disabled={!activeOption || isCalculatingRoutes}
          onClick={() => {
            if (!activeOption) return;
            const updatedRecents = persistRecentMovement(selectedDestination);
            setRecentMovements(updatedRecents);
            setIsCompactRoutePreview(false);
            setSelectedDestination(null);
            onPreviewRouteChange?.(null);
            onStartRoute(activeOption);
          }}
          className="w-full min-h-[54px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0A0E14] font-black text-sm sm:text-base tracking-wide shadow-[0_0_24px_rgba(16,185,129,0.4)] active:scale-[0.98] transition-all shrink-0"
        >
          INICIAR NAVEGAÇÃO →
        </button>
      </div>
    );
  }

  // ============================================================================
  // ESTADO 1: ABA COLAPSADA ("AO ABRIR")
  // ============================================================================
  if (!isExpanded) {
    const visibleRecents =
      recentMovements.length > 0 ? recentMovements.slice(0, 4) : places.slice(0, 3);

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
        handleExpandFromCollapsed(false);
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
        className={`w-full max-w-xl mx-auto rounded-t-[26px] bg-[#0D131E]/95 border-t-2 border-x border-slate-700/90 shadow-[0_-10px_32px_rgba(0,0,0,0.8)] backdrop-blur-xl px-3.5 pt-2 pb-3 space-y-2.5 pointer-events-auto overscroll-y-contain landscape:max-w-none landscape:mx-0 landscape:h-full landscape:rounded-none ${landscapeSide === 'LEFT' ? 'landscape:rounded-r-[26px] landscape:border-r-2 landscape:border-l-0' : 'landscape:rounded-l-[26px] landscape:border-l-2 landscape:border-r-0'} landscape:border-t-0 landscape:flex landscape:flex-col landscape:justify-start landscape:gap-2.5 landscape:pt-2.5 landscape:pb-2.5 landscape:overflow-y-auto landscape:touch-pan-y`}
      >
        {renderHiddenGpxInput()}
        {/* Pega visual superior */}
        <button
          type="button"
          onClick={() => handleExpandFromCollapsed(false)}
          aria-label="Arrastar para cima ou tocar para expandir pesquisa de destino"
          className="w-full min-h-[22px] flex flex-col items-center justify-center py-0.5 landscape:hidden touch-none active:opacity-80"
        >
          <span className="w-12 h-1.5 rounded-full bg-slate-400/90" />
        </button>

        {/* 1. Campo de Pesquisa com Lupa Clicável (Sem botão PROCURAR) */}
        <button
          type="button"
          onClick={() => handleExpandFromCollapsed(false)}
          className="w-full min-h-[52px] px-4 rounded-2xl bg-[#161F30] hover:bg-[#1C273C] border-2 border-[#00E5FF]/65 flex items-center gap-3 text-left shadow-inner active:scale-[0.99] transition-all shrink-0"
        >
          <span className="w-9 h-9 rounded-xl bg-[#00E5FF]/15 border border-[#00E5FF]/40 flex items-center justify-center shrink-0">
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

        {/* 2. Os Nossos Favoritos (Scroll Horizontal: Ride Free 1.º + Casa/Trabalho/Mais Usados) */}
        {renderHorizontalFavoritesStrip()}

        {/* 4. Recentes */}
        {visibleRecents.length > 0 && (
          <div className="pt-2 border-t border-slate-800/90 space-y-1.5 flex-1 min-h-0">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                🕒 Recentes
              </span>
              <button
                type="button"
                onClick={() => handleExpandFromCollapsed(false)}
                className="text-[11px] font-black text-[#00E5FF] active:opacity-80"
              >
                Ver todos / Editar ↑
              </button>
            </div>

            <div className="flex flex-col gap-1.5 landscape:hidden">
              {visibleRecents.slice(0, 2).map((item) => (
                <button
                  key={`port_rec_${item.id}`}
                  type="button"
                  onClick={() => handleQuickSelectPlace(item)}
                  className="w-full min-h-[44px] px-3 py-1.5 rounded-xl bg-[#131B2A]/90 hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-left active:scale-[0.99] transition-all"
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

            <div className="hidden landscape:flex landscape:flex-col landscape:gap-1.5 overflow-y-auto touch-pan-y overscroll-y-contain">
              {visibleRecents.map((item) => (
                <button
                  key={`land_rec_${item.id}`}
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
  // ESTADO 2: ABA EXPANDIDA (Pesquisa, Gestor de Favoritos, Recentes Editáveis e Rotas)
  // ============================================================================
  const handleExpandedHeaderTouchStart = (
    e: React.TouchEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    const touch = e.touches[0];
    if (!touch) return;
    expandedHeaderTouchStartYRef.current = touch.clientY;
    setExpandedDragOffsetY(0);
  };

  const handleExpandedHeaderTouchMove = (
    e: React.TouchEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    const startY = expandedHeaderTouchStartYRef.current;
    const touch = e.touches[0];
    if (startY === null || !touch) return;
    const deltaY = touch.clientY - startY;
    if (deltaY > 0) {
      setExpandedDragOffsetY(Math.min(180, deltaY));
    }
  };

  const handleExpandedHeaderTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const shouldCollapse = expandedDragOffsetY >= 64;
    expandedHeaderTouchStartYRef.current = null;
    setExpandedDragOffsetY(0);
    if (shouldCollapse) {
      setExpandedState(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        transform:
          expandedDragOffsetY > 0
            ? `translateY(${expandedDragOffsetY}px)`
            : undefined,
        transition:
          expandedDragOffsetY === 0 ? 'transform 180ms ease-out' : 'none',
        WebkitOverflowScrolling: 'touch',
      }}
      className="fixed inset-0 z-50 w-full h-full bg-[#0D131E] flex flex-col overflow-y-auto overflow-x-hidden touch-pan-y overscroll-y-contain pointer-events-auto"
    >
      {renderHiddenGpxInput()}
      {/* Cabeçalho Sticky */}
      <div
        onTouchStart={handleExpandedHeaderTouchStart}
        onTouchMove={handleExpandedHeaderTouchMove}
        onTouchEnd={handleExpandedHeaderTouchEnd}
        className="sticky top-0 z-20 px-3.5 sm:px-5 pt-[max(env(safe-area-inset-top),10px)] pb-3 border-b border-slate-800 space-y-2.5 bg-[#0D131E]/95 backdrop-blur-md shrink-0"
      >
        <div className="w-full flex justify-center py-0.5 touch-none">
          <span className="w-12 h-1.5 rounded-full bg-slate-500/80" />
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              if (isFavoritesManagerOpen) {
                setIsFavoritesManagerOpen(false);
              } else {
                setExpandedState(false);
              }
            }}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#161F30] hover:bg-slate-800 border border-slate-700 text-xs font-black text-slate-200 active:scale-95"
          >
            {isFavoritesManagerOpen ? '← VOLTAR' : '↓ MAPA'}
          </button>

          <span className="text-xs font-black uppercase tracking-widest text-[#00E5FF]">
            {isFavoritesManagerOpen
              ? '★ GERIR FAVORITOS'
              : selectedDestination
                ? 'ESCOLHER PERCURSO'
                : 'DESTINO?'}
          </span>

          {selectedDestination ? (
            <button
              type="button"
              onClick={() => {
                setSelectedDestination(null);
                setRouteOptions([]);
              }}
              className="min-h-[42px] px-3 rounded-xl bg-[#161F30] border border-slate-700 text-xs font-black text-slate-200 active:scale-95"
            >
              Alterar
            </button>
          ) : (
            <div className="w-[68px]" />
          )}
        </div>

        {/* Campo de Pesquisa com Lupa Clicável (Sem botão "PROCURAR") */}
        {!isFavoritesManagerOpen && (
          <form onSubmit={handleSearchSubmit} className="relative flex items-center">
            <button
              type="button"
              onClick={() => void executeExplicitSearch()}
              disabled={isSearching}
              aria-label="Pesquisar destino"
              title="Pesquisar"
              className="absolute left-2 w-10 h-10 rounded-xl bg-[#00E5FF]/15 hover:bg-[#00E5FF]/25 border border-[#00E5FF]/50 text-[#00E5FF] flex items-center justify-center active:scale-90 transition-all z-10"
            >
              {isSearching ? (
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
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={searchQuery}
              onFocus={() => {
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
              placeholder="Destino? Escreve morada, rua ou local..."
              className="w-full min-h-[54px] pl-14 pr-11 rounded-2xl bg-[#0A0E14] border-2 border-[#00E5FF] text-[16px] font-bold text-white placeholder-slate-400 outline-none"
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
          </form>
        )}
      </div>

      {/* Corpo com Scroll Vertical Nativo */}
      <div className="flex-1 w-full max-w-3xl mx-auto px-3.5 sm:px-5 pt-3.5 pb-28 space-y-4">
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
                {places.some((p) => p.id === selectedDestination.id && p.isFavorite)
                  ? '★'
                  : '☆'}
              </button>
            </div>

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
        ) : isFavoritesManagerOpen ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                ★ Destinos Favoritos ({orderedFavorites.length})
              </span>
              <span className="text-[11px] font-semibold text-slate-400">
                Edita etiquetas (Casa/Trabalho) ou elimina
              </span>
            </div>

            {orderedFavorites.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#111722] border border-slate-800 text-xs font-semibold text-slate-300">
                Ainda não tens destinos marcados como favoritos. Pesquisa uma morada ou adiciona a partir dos Recentes.
              </div>
            ) : (
              <div className="space-y-2.5">
                {orderedFavorites.map((fav) => {
                  const isEditing = editingItemId === fav.id;
                  const badgeIcon =
                    fav.tag === 'CASA'
                      ? '🏠'
                      : fav.tag === 'TRABALHO'
                        ? '💼'
                        : '★';

                  return (
                    <div
                      key={fav.id}
                      className="rounded-2xl bg-[#111722] border border-slate-800 p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectPlaceFromList(fav)}
                          className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                        >
                          <span className="w-9 h-9 rounded-xl bg-slate-800/90 flex items-center justify-center text-base shrink-0">
                            {badgeIcon}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-black text-white truncate">
                              {fav.name}
                            </p>
                            <p className="text-xs font-semibold text-slate-400 truncate">
                              {fav.subtitle}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              isEditing
                                ? setEditingItemId(null)
                                : handleStartEditPlace(fav)
                            }
                            aria-label="Editar favorito"
                            className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black text-cyan-300 active:scale-95"
                          >
                            {isEditing ? 'Cancelar' : 'Editar'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteFavoritePlace(fav.id)}
                            aria-label="Eliminar favorito"
                            className="min-h-[42px] px-3 rounded-xl bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/40 text-xs font-black text-rose-300 active:scale-95"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="pt-2.5 border-t border-slate-800 space-y-2.5">
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { id: 'CASA', label: '🏠 Casa' },
                                { id: 'TRABALHO', label: '💼 Trabalho' },
                                { id: 'FAVORITO', label: '★ Favorito' },
                              ] as Array<{ id: FavoritePresetTag; label: string }>
                            ).map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => {
                                  setEditingTagDraft(t.id);
                                  if (t.id === 'CASA') setEditingNameDraft('Casa');
                                  else if (t.id === 'TRABALHO')
                                    setEditingNameDraft('Trabalho');
                                }}
                                className={`min-h-[40px] rounded-xl border text-xs font-black ${
                                  editingTagDraft === t.id
                                    ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-cyan-200'
                                    : 'bg-[#0A0E14] border-slate-700 text-slate-300'
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={editingNameDraft}
                              onChange={(e) => setEditingNameDraft(e.target.value)}
                              placeholder="Nome personalizado..."
                              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#0A0E14] border border-slate-700 text-sm font-bold text-white outline-none focus:border-[#00E5FF]"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEditedPlace(fav)}
                              className="min-h-[44px] px-4 rounded-xl bg-emerald-500 text-[#0A0E14] font-black text-xs uppercase active:scale-95"
                            >
                              Guardar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            {!searchQuery.trim() && (
              <>
                {renderCategoryActionButtons(false)}
                {renderHorizontalFavoritesStrip()}
              </>
            )}

            {searchQuery.trim() && (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                    🔍 Resultados para "{searchQuery.trim()}"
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
                  <div className="space-y-2">
                    {places.map((place) => {
                      const isFav = Boolean(place.isFavorite);
                      return (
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
                            {isFav ? '★' : '☆'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {!searchQuery.trim() && (
              <section className="space-y-2 pt-2 border-t border-slate-800/90">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-300">
                    🕒 Recentes
                  </span>
                  <span className="text-[11px] font-bold text-slate-500">
                    {recentMovements.length} registos
                  </span>
                </div>

                {recentMovements.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-[#111722]/70 border border-slate-800/80 text-xs font-semibold text-slate-400">
                    Os teus últimos destinos aparecerão aqui automaticamente assim que iniciares uma rota.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {recentMovements.map((recent) => {
                      const isFav = places.some(
                        (p) => p.id === recent.id && p.isFavorite
                      );
                      const isMenuOpen = openRecentMenuId === recent.id;
                      const isEditing = editingItemId === recent.id;

                      return (
                        <div
                          key={`${recent.id}_${recent.lastVisitedIso}`}
                          className="rounded-2xl bg-[#111722] border border-slate-800 overflow-hidden"
                        >
                          <div className="flex items-center justify-between gap-2">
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
                                  handleSelectPlaceFromList(recent);
                                }
                              }}
                              onClick={() => handleSelectPlaceFromList(recent)}
                              className="flex-1 min-h-[56px] px-3.5 py-2.5 text-left min-w-0 active:bg-slate-800/80 cursor-pointer touch-manipulation"
                            >
                              <div className="flex items-center gap-1.5">
                                {isFav && (
                                  <span className="text-amber-400 text-xs shrink-0">
                                    ★
                                  </span>
                                )}
                                <p className="text-sm font-black text-white truncate">
                                  {recent.name}
                                </p>
                              </div>
                              <p className="text-xs font-semibold text-slate-400 truncate">
                                {recent.subtitle} ·{' '}
                                <span className="text-cyan-300">
                                  {formatRelativeTimePt(recent.lastVisitedIso)}
                                </span>
                              </p>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setOpenRecentMenuId(isMenuOpen ? null : recent.id)
                              }
                              aria-label="Opções do destino recente"
                              className={`min-w-[52px] min-h-[56px] px-2 flex flex-col items-center justify-center gap-0.5 border-l border-slate-800 transition-colors ${
                                isMenuOpen
                                  ? 'bg-[#00E5FF] text-[#0A0E14]'
                                  : 'bg-[#161F30]/70 text-cyan-300 hover:bg-slate-800'
                              }`}
                            >
                              <span className="text-base font-black leading-none">
                                ⋮
                              </span>
                              <span className="text-[9px] font-black uppercase">
                                Opções
                              </span>
                            </button>
                          </div>

                          {isMenuOpen && (
                            <div className="px-3 py-2.5 bg-[#0A0E14] border-t border-slate-800 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  handleToggleFavorite(recent);
                                  setOpenRecentMenuId(null);
                                }}
                                className="min-h-[40px] px-3 rounded-xl bg-amber-500/20 border border-amber-400/50 text-xs font-black text-amber-200 active:scale-95"
                              >
                                {isFav
                                  ? '★ Remover dos Favoritos'
                                  : '★ Juntar aos Favoritos'}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  handleToggleFavorite(recent, 'CASA');
                                  setOpenRecentMenuId(null);
                                }}
                                className="min-h-[40px] px-3 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-xs font-black text-cyan-200 active:scale-95"
                              >
                                🏠 Definir Casa
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  handleToggleFavorite(recent, 'TRABALHO');
                                  setOpenRecentMenuId(null);
                                }}
                                className="min-h-[40px] px-3 rounded-xl bg-indigo-500/15 border border-indigo-400/40 text-xs font-black text-indigo-200 active:scale-95"
                              >
                                💼 Definir Trabalho
                              </button>

                              <button
                                type="button"
                                onClick={() => handleStartEditPlace(recent)}
                                className="min-h-[40px] px-3 rounded-xl bg-slate-800 text-xs font-black text-white active:scale-95"
                              >
                                ✏️ Editar Nome
                              </button>

                              <button
                                type="button"
                                onClick={() => handleRemoveRecentItem(recent.id)}
                                className="min-h-[40px] px-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs font-black text-rose-300 active:scale-95"
                              >
                                Apagar
                              </button>
                            </div>
                          )}

                          {isEditing && (
                            <div className="px-3 py-2.5 bg-[#0A0E14] border-t border-slate-800 space-y-2">
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={editingNameDraft}
                                  onChange={(e) =>
                                    setEditingNameDraft(e.target.value)
                                  }
                                  placeholder="Novo nome para este destino..."
                                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#111722] border border-slate-700 text-sm font-bold text-white outline-none focus:border-[#00E5FF]"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditedPlace(recent)}
                                  className="min-h-[42px] px-4 rounded-xl bg-emerald-500 text-[#0A0E14] font-black text-xs uppercase active:scale-95"
                                >
                                  Guardar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {/* Rodapé Sticky de Arranque quando há destino selecionado */}
      {selectedDestination && (
        <div className="sticky bottom-0 z-20 p-3.5 sm:px-5 border-t border-slate-800 bg-[#0A0E14]/95 backdrop-blur-md shrink-0">
          <button
            type="button"
            disabled={!activeOption || isCalculatingRoutes}
            onClick={() => {
              if (!activeOption) return;
              const updatedRecents = persistRecentMovement(selectedDestination);
              setRecentMovements(updatedRecents);
              setExpandedState(false);
              onStartRoute(activeOption);
            }}
            className="w-full min-h-[58px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0A0E14] font-black text-base tracking-wide shadow-[0_0_24px_rgba(16,185,129,0.4)] active:scale-[0.98] transition-all"
          >
            INICIAR NAVEGAÇÃO →
          </button>
        </div>
      )}
    </div>
  );
};

export default WazeDestinationBottomSheet;
