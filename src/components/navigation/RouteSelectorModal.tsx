/**
 * MotoAtlas 3 — Modal Tátil de Seleção de Destino e Escolha de Rota (Fase 5B)
 *
 * - Alvos táteis >= 52px operáveis com luvas;
 * - Reset determinístico ao fechar/reabrir para evitar botão "Arrancar" bloqueado;
 * - Desacoplado de re-renders do GPS durante o cálculo de alternativas de rota.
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

export interface RouteSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentOrigin: RouteCoordinate;
  pinnedMapCoords?: RouteCoordinate | null;
  defaultProfile?: MotorcycleRoutingProfileId;
  riderMode?: 'URBAN' | 'TOURING';
  onStartRoute: (option: CalculatedRouteOption) => void;
}

export const RouteSelectorModal: React.FC<RouteSelectorModalProps> = ({
  isOpen,
  onClose,
  currentOrigin,
  pinnedMapCoords = null,
  defaultProfile = 'FAST',
  riderMode = 'URBAN',
  onStartRoute,
}) => {
  const originRef = useRef<RouteCoordinate>(currentOrigin);
  originRef.current = currentOrigin;

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [places, setPlaces] = useState<DestinationPlace[]>(() =>
    loadSavedDestinations()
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

  // Reset limpo sempre que o modal fecha (evita estado preso após Sair da navegação)
  useEffect(() => {
    if (!isOpen) {
      setSelectedDestination(null);
      setRouteOptions([]);
      setSelectedOptionId(null);
      setIsCalculatingRoutes(false);
      setErrorMsg(null);
      return;
    }

    setErrorMsg(null);
    if (pinnedMapCoords && !selectedDestination) {
      const pinPlace: DestinationPlace = {
        id: `pin_${pinnedMapCoords.lat.toFixed(5)}_${pinnedMapCoords.lon.toFixed(5)}`,
        name: `Ponto no Mapa (${pinnedMapCoords.lat.toFixed(4)}, ${pinnedMapCoords.lon.toFixed(4)})`,
        subtitle: 'Localização selecionada no ecrã',
        lat: pinnedMapCoords.lat,
        lon: pinnedMapCoords.lon,
        category: 'MAP_PIN',
      };
      setSelectedDestination(pinPlace);
    }
  }, [isOpen, pinnedMapCoords]);

  // Calcula alternativas apenas quando o destino ou perfil muda (não a cada tick GPS)
  useEffect(() => {
    if (!isOpen || !selectedDestination) return;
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
  }, [isOpen, selectedDestination, selectedProfile, riderMode]);

  if (!isOpen) return null;

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSearching(true);
    try {
      const results = await searchDestinations(searchQuery, originRef.current);
      setPlaces(results);
    } finally {
      setIsSearching(false);
    }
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

  const activeOption =
    routeOptions.find((o) => o.optionId === selectedOptionId) ||
    routeOptions[0] ||
    null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-2 sm:p-4 text-white">
      <div className="w-full max-w-xl max-h-[92vh] rounded-3xl bg-[#111722] border-2 border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-4 py-3.5 bg-[#0A0E14] border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-cyan-400">
              NAVEGAÇÃO TURN-BY-TURN
            </span>
            <h2 className="text-lg sm:text-xl font-black text-white">
              Selecionar Destino &amp; Rota
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[52px] min-h-[52px] px-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-600 font-black text-xs uppercase tracking-wider active:scale-95 transition-all"
          >
            FECHAR
          </button>
        </div>

        {/* Corpo com Scroll */}
        <div className="p-4 overflow-y-auto space-y-4">
          {/* Barra de Pesquisa */}
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar morada, localidade ou lat, lon..."
              className="flex-1 min-h-[52px] px-4 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-cyan-400 text-sm sm:text-base font-bold text-white outline-none"
            />
            <button
              type="submit"
              disabled={isSearching}
              className="min-w-[88px] min-h-[52px] px-4 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-[#0A0E14] font-black text-xs uppercase tracking-wider active:scale-95 transition-all"
            >
              {isSearching ? '...' : 'PROCURAR'}
            </button>
          </form>

          {/* Atalho se o utilizador tocou num ponto no mapa */}
          {pinnedMapCoords && (
            <button
              type="button"
              onClick={() =>
                setSelectedDestination({
                  id: `pin_${pinnedMapCoords.lat.toFixed(5)}_${pinnedMapCoords.lon.toFixed(5)}`,
                  name: `Ponto Selecionado no Mapa`,
                  subtitle: `${pinnedMapCoords.lat.toFixed(5)}, ${pinnedMapCoords.lon.toFixed(5)}`,
                  lat: pinnedMapCoords.lat,
                  lon: pinnedMapCoords.lon,
                  category: 'MAP_PIN',
                })
              }
              className="w-full min-h-[50px] px-4 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/60 text-amber-300 font-black text-xs uppercase tracking-wider flex items-center justify-between active:scale-[0.99] transition-all"
            >
              <span>📍 Usar Último Ponto Tocado no Mapa</span>
              <span className="font-mono text-[11px]">
                {pinnedMapCoords.lat.toFixed(4)}, {pinnedMapCoords.lon.toFixed(4)}
              </span>
            </button>
          )}

          {/* Lista de Destinos (Favoritos + Resultados) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Destinos &amp; Favoritos
              </span>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setPlaces(loadSavedDestinations());
                  }}
                  className="text-xs font-bold text-cyan-300"
                >
                  Limpar filtro
                </button>
              )}
            </div>

            <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
              {places.map((place) => {
                const isSelected = selectedDestination?.id === place.id;
                return (
                  <div
                    key={place.id}
                    className={`rounded-2xl border-2 transition-all flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-cyan-500/15 border-cyan-400'
                        : 'bg-[#0A0E14] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDestination(place)}
                      className="flex-1 min-h-[52px] px-3.5 py-2 text-left min-w-0"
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
                      className="min-w-[48px] min-h-[48px] mr-1 rounded-xl flex items-center justify-center text-lg active:scale-90 transition-transform"
                    >
                      {place.isFavorite ? '★' : '☆'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Perfis Explícitos de Rota de Motociclo */}
          <div className="space-y-2 pt-1 border-t border-slate-800">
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
                    className={`min-h-[48px] px-2.5 rounded-xl border-2 font-black text-xs transition-all active:scale-95 ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-[#0A0E14] border-slate-800 text-slate-300'
                    }`}
                  >
                    {prof.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Alternativas Calculadas */}
          {selectedDestination && (
            <div className="space-y-2 pt-1 border-t border-slate-800">
              <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Rotas Disponíveis para {selectedDestination.name}
              </span>

              {isCalculatingRoutes && (
                <div className="p-4 rounded-2xl bg-[#0A0E14] border border-slate-800 text-center text-sm font-bold text-cyan-300">
                  A calcular percurso otimizado para mota...
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/60 text-xs font-bold text-rose-200">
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
                      className={`w-full p-3.5 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-3 ${
                        isChosen
                          ? 'bg-emerald-500/15 border-emerald-400'
                          : 'bg-[#0A0E14] border-slate-800'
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
                        <p className="text-base font-black text-white">
                          {eta}
                        </p>
                        <p className="text-xs font-bold text-cyan-300">
                          {dist.value} {dist.unit}
                        </p>
                      </div>
                    </button>
                  );
                })}
            </div>
          )}
        </div>

        {/* Rodapé: Botão de Arranque Imediato */}
        <div className="p-4 bg-[#0A0E14] border-t border-slate-800">
          <button
            type="button"
            disabled={!activeOption || isCalculatingRoutes}
            onClick={() => {
              if (activeOption) {
                onStartRoute(activeOption);
                setSelectedDestination(null);
                setRouteOptions([]);
                setSelectedOptionId(null);
                onClose();
              }
            }}
            className="w-full min-h-[56px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-[#0A0E14] font-black text-base uppercase tracking-wider shadow-[0_0_25px_rgba(16,185,129,0.35)] active:scale-[0.99] transition-all"
          >
            🧭 ARRANCAR NAVEGAÇÃO
          </button>
        </div>
      </div>
    </div>
  );
};

export default RouteSelectorModal;
