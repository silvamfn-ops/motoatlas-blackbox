import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Clock,
  FolderOpen,
  Home,
  MapPin,
  Navigation,
  Search,
  Star,
  Briefcase,
  Zap,
} from 'lucide-react';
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
import { MapQuickControls } from '../components/map/MapQuickControls';

interface RoutePlanningViewProps {
  onCalculateDeterministicRoute: (
    destinationQuery: string,
    profile: RiderProfile,
    preference: RoutePreference
  ) => Promise<ActiveRouteData>;
  onImportGpxFromDrive: () => Promise<ActiveRouteData | null>;
  onStartRecordingBlackbox: (rideId: string, route: ActiveRouteData | null) => Promise<void>;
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

  const [sheetOpen, setSheetOpen] = useState(false);
  const [isMapMenuOpen, setIsMapMenuOpen] = useState(false);
  const [destination, setDestination] = useState('');
  const [selectedLabel, setSelectedLabel] = useState('');
  const [previewRoute, setPreviewRoute] = useState<ActiveRouteData | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runRouteCalculation = async (
    query: string,
    displayLabel?: string,
    prefOverride?: RoutePreference
  ) => {
    const cleanQuery = query.trim();
    if (!cleanQuery || isCalculating) return;

    const activePref = prefOverride ?? routePreference;
    setIsCalculating(true);
    setErrorMsg(null);
    setSheetOpen(true);
    setDestination(cleanQuery);
    setSelectedLabel(displayLabel || cleanQuery);

    try {
      const route = await onCalculateDeterministicRoute(cleanQuery, riderProfile, activePref);
      setPreviewRoute(route);
      if (!displayLabel) {
        setSelectedLabel(route.destinationLabel);
      }
      rideStore.addRecent({
        label: displayLabel || route.destinationLabel,
        query: cleanQuery,
        icon: 'STAR',
      });
    } catch {
      setErrorMsg('Não foi possível calcular o trajeto. Verifica o destino ou a ligação.');
    } finally {
      setIsCalculating(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runRouteCalculation(destination);
  };

  const handleSelectPreference = (pref: RoutePreference) => {
    rideStore.setRoutePreference(pref);
    if (destination.trim()) {
      runRouteCalculation(destination, selectedLabel || destination, pref);
    }
  };

  const handleUseLastTouchedPoint = () => {
    if (!lastTouchedMapCoord) return;
    const coordStr = `${lastTouchedMapCoord.lat.toFixed(5)}, ${lastTouchedMapCoord.lon.toFixed(5)}`;
    runRouteCalculation(coordStr, `Ponto no Mapa (${coordStr})`);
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
        setSheetOpen(true);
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

  const isCurrentFavorite = favorites.some(
    (f) => f.label.toLowerCase() === (selectedLabel || destination).trim().toLowerCase()
  );

  const renderFavIcon = (icon: SavedPlaceItem['icon']) => {
    if (icon === 'HOME') return <Home className="w-4 h-4 text-cyan-400" />;
    if (icon === 'WORK') return <Briefcase className="w-4 h-4 text-amber-400" />;
    return <Star className="w-4 h-4 text-cyan-400" />;
  };

  const isLeft = panelSide === 'ESQUERDA';

  return (
    <div className="relative h-full w-full bg-[#090D16] text-slate-100 overflow-hidden select-none">
      {/* Mapa tático interativo de fundo */}
      <div className="absolute inset-0 z-0">
        <TacticalMapView previewRoute={previewRoute} interactiveTouchSelect={true} />
      </div>

      {/* Controlos superiores do mapa (quando o sheet completo está fechado) */}
      {!sheetOpen && (
        <MapQuickControls
          isMenuOpen={isMapMenuOpen}
          onToggleMenu={() => setIsMapMenuOpen((v) => !v)}
          showPanelSideOption={true}
        />
      )}

      {/* ECRÃ 2 (Foto 3): Painel Flutuante de Destino, Favoritos e Recentes sobre o Mapa */}
      {!sheetOpen && (
        <div
          className={`relative z-10 h-full w-full sm:w-[375px] md:w-[400px] p-2.5 flex flex-col justify-center pointer-events-none ${
            isLeft ? 'mr-auto' : 'ml-auto'
          }`}
        >
          <div className="rounded-2xl bg-[#0b1322]/95 border border-cyan-400/50 shadow-[0_0_28px_rgba(0,0,0,0.65)] p-3.5 space-y-3.5 pointer-events-auto max-h-full overflow-y-auto">
            {/* Barra de abertura rápida "Destino?" */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="flex-1 h-12 px-3.5 rounded-xl bg-slate-900/95 border border-slate-700 active:border-cyan-400 flex items-center gap-2.5 text-left"
              >
                <Search className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="text-sm font-semibold text-slate-400 truncate">
                  {destination || 'Destino?'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleLoadDriveGpx}
                title="Importar GPX"
                className="h-12 px-3 rounded-xl bg-slate-900/95 border border-slate-700 active:border-cyan-400 text-cyan-400 font-black text-xs flex items-center gap-1 shrink-0"
              >
                <FolderOpen className="w-4 h-4" />
                <span>GPX</span>
              </button>
            </div>

            {/* OS NOSSOS FAVORITOS */}
            <div>
              <div className="text-[10px] font-black tracking-widest text-slate-400 uppercase mb-2">
                OS NOSSOS FAVORITOS
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {/* Cartão Verde "Ride Free" (igual à Foto 3) */}
                <button
                  type="button"
                  onClick={handleBeginFreeRide}
                  className="min-w-[82px] h-16 px-2.5 rounded-xl bg-emerald-950/90 border border-emerald-400/80 active:bg-emerald-900 flex flex-col items-center justify-center gap-1 shrink-0 shadow"
                >
                  <Navigation className="w-4 h-4 text-emerald-400 rotate-45" />
                  <span className="text-xs font-black text-emerald-300 leading-none">
                    Ride Free
                  </span>
                </button>

                {/* Favoritos guardados (Casa, Trabalho, etc.) */}
                {favorites.map((fav) => (
                  <button
                    key={fav.id}
                    type="button"
                    onClick={() => runRouteCalculation(fav.query, fav.label)}
                    className="min-w-[78px] h-16 px-2.5 rounded-xl bg-slate-900/95 border border-slate-800 active:border-cyan-400 flex flex-col items-center justify-center gap-1 shrink-0"
                  >
                    {renderFavIcon(fav.icon)}
                    <span className="text-xs font-bold text-slate-200 truncate max-w-[72px] leading-none">
                      {fav.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* RECENTES */}
            <div>
              <div className="text-[10px] font-black tracking-widest text-slate-400 uppercase mb-2">
                RECENTES
              </div>
              <div className="space-y-1.5">
                {recents.slice(0, 4).map((rec) => (
                  <div
                    key={rec.id}
                    className="h-12 px-3 rounded-xl bg-slate-900/90 border border-slate-800/90 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => runRouteCalculation(rec.query, rec.label)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-sm font-semibold text-slate-200 truncate">
                        {rec.label}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => runRouteCalculation(rec.query, rec.label)}
                      className="h-9 px-3 rounded-lg bg-cyan-500/15 border border-cyan-400/50 active:bg-cyan-500 active:text-slate-950 text-cyan-300 font-black text-xs flex items-center gap-1 shrink-0"
                    >
                      <span>Ir</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Dica de toque no mapa */}
            {lastTouchedMapCoord && (
              <button
                type="button"
                onClick={handleUseLastTouchedPoint}
                className="w-full h-11 px-3 rounded-xl bg-amber-950/80 border border-amber-400/70 text-amber-300 font-bold text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-amber-400" />
                  Ir para ponto tocado no mapa
                </span>
                <span className="font-mono text-[11px]">
                  {lastTouchedMapCoord.lat.toFixed(3)}, {lastTouchedMapCoord.lon.toFixed(3)}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ECRÃ 3 (Fotos 4 e 5): Sheet Completo "DEFINIR DESTINO" & "PERFIL DE TRAJETO" */}
      {sheetOpen && (
        <div className="relative z-30 h-full w-full bg-[#090D16]/98 flex flex-col justify-between p-3.5 overflow-y-auto">
          <div className="max-w-2xl w-full mx-auto space-y-3.5">
            {/* Cabeçalho: ↓ MAPA | DEFINIR DESTINO | ALTERAR */}
            <header className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 active:border-cyan-400 text-slate-200 font-black text-xs flex items-center gap-1"
              >
                <ChevronDown className="w-4 h-4 text-cyan-400" />
                <span>MAPA</span>
              </button>

              <h1 className="text-sm font-black tracking-widest text-white uppercase">
                DEFINIR DESTINO
              </h1>

              <button
                type="button"
                onClick={() => {
                  setDestination('');
                  setPreviewRoute(null);
                }}
                className="h-10 px-3 rounded-xl bg-slate-900 border border-cyan-500/40 active:bg-slate-800 text-cyan-400 font-black text-xs"
              >
                LIMPAR
              </button>
            </header>

            {/* Barra de Pesquisa + Botão Ciano PROCURAR */}
            <form onSubmit={handleFormSubmit} className="flex gap-2">
              <div className="flex-1 h-12 px-3.5 rounded-xl bg-slate-900 border border-slate-700 focus-within:border-cyan-400 flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Morada, localidade ou coordenadas..."
                  className="w-full bg-transparent text-white placeholder-slate-500 text-sm font-semibold focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isCalculating || !destination.trim()}
                className="h-12 px-4 rounded-xl bg-cyan-400 active:bg-cyan-300 text-slate-950 font-black text-xs tracking-wider disabled:opacity-50 shrink-0"
              >
                {isCalculating ? 'A CALCULAR...' : 'PROCURAR'}
              </button>
            </form>

            {/* Faixa Dourada: USAR ÚLTIMO PONTO TOCADO NO MAPA (Foto 4) */}
            {lastTouchedMapCoord && (
              <button
                type="button"
                onClick={handleUseLastTouchedPoint}
                className="w-full px-3.5 py-2.5 rounded-xl bg-amber-950/70 border border-amber-400/70 active:bg-amber-900/70 flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-2.5">
                  <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <div className="text-[11px] font-black tracking-wider text-amber-300 uppercase">
                      USAR ÚLTIMO PONTO TOCADO NO MAPA
                    </div>
                    <div className="text-xs font-mono text-amber-100/90">
                      {lastTouchedMapCoord.lat.toFixed(5)}, {lastTouchedMapCoord.lon.toFixed(5)}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-amber-400" />
              </button>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-950/90 border border-red-500 text-red-200 text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            {/* Cartão DESTINO SELECIONADO com estrela de Favorito (Fotos 4 e 5) */}
            {(selectedLabel || previewRoute) && (
              <div className="p-3.5 rounded-2xl bg-slate-900/95 border border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-black tracking-widest text-slate-400 uppercase">
                    DESTINO SELECIONADO
                  </div>
                  <div className="text-base font-black text-white truncate mt-0.5">
                    {selectedLabel || previewRoute?.destinationLabel}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const label = (selectedLabel || previewRoute?.destinationLabel || '').trim();
                    if (!label) return;
                    rideStore.toggleFavorite({
                      label,
                      query: destination || label,
                      icon: 'STAR',
                    });
                  }}
                  aria-label="Guardar nos Favoritos"
                  className={`h-11 w-11 rounded-xl border flex items-center justify-center shrink-0 ${
                    isCurrentFavorite
                      ? 'bg-amber-400/20 border-amber-400 text-amber-400'
                      : 'bg-slate-950 border-slate-700 text-slate-400'
                  }`}
                >
                  <Star className={`w-5 h-5 ${isCurrentFavorite ? 'fill-current' : ''}`} />
                </button>
              </div>
            )}

            {/* Grelha 2x2: PERFIL DE TRAJETO (Fotos 4 e 5) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black tracking-widest text-slate-400 uppercase">
                  PERFIL DE TRAJETO
                </span>
                <div className="flex items-center gap-1">
                  {(['URBAN_RIDER', 'STANDARD', 'TOURING'] as RiderProfile[]).map((rp) => (
                    <button
                      key={rp}
                      type="button"
                      onClick={() => rideStore.setRiderProfile(rp)}
                      className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                        riderProfile === rp
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                          : 'bg-slate-900 border-slate-800 text-slate-500'
                      }`}
                    >
                      {rp === 'URBAN_RIDER' ? 'URBAN' : rp === 'STANDARD' ? 'STD' : 'TOUR'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {ROUTE_PREFERENCES.map((pref) => {
                  const active = routePreference === pref.id;
                  return (
                    <button
                      key={pref.id}
                      type="button"
                      onClick={() => handleSelectPreference(pref.id)}
                      className={`h-12 px-3 rounded-xl border font-black text-xs flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-cyan-950/90 border-cyan-400 text-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                          : 'bg-slate-900/90 border-slate-800 text-slate-400 active:border-slate-600'
                      }`}
                    >
                      {pref.id === 'RAPIDO' && <Zap className="w-3.5 h-3.5" />}
                      <span>{pref.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ROTAS DISPONÍVEIS (Foto 5) */}
            {previewRoute && (
              <div>
                <div className="text-[10px] font-black tracking-widest text-slate-400 uppercase mb-2">
                  ROTAS DISPONÍVEIS
                </div>
                <div className="p-3.5 rounded-2xl bg-cyan-950/40 border border-cyan-400/80 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-base font-black text-cyan-300">
                      {Math.max(1, Math.round(previewRoute.calibratedEtaS / 60))} min •{' '}
                      {(previewRoute.totalDistanceM / 1000).toFixed(1)} km
                    </div>
                    <div className="text-xs text-slate-300 truncate mt-0.5">
                      {previewRoute.roadSummary || previewRoute.destinationLabel}
                    </div>
                  </div>

                  <span className="px-2.5 py-1 rounded-lg bg-cyan-400/15 border border-cyan-400/40 text-[10px] font-black text-cyan-300 shrink-0">
                    {previewRoute.source}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Botão Inferior Verde de Largura Total: ARRANCAR NAVEGAÇÃO (Fotos 4 e 5) */}
          <div className="max-w-2xl w-full mx-auto pt-3">
            <button
              type="button"
              disabled={!previewRoute || isCalculating}
              onClick={handleBeginNavigation}
              className="w-full h-14 rounded-2xl bg-emerald-500 active:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-black text-base tracking-wider flex items-center justify-center gap-2 shadow-lg"
            >
              <Navigation className="w-5 h-5 fill-current rotate-45" />
              <span>ARRANCAR NAVEGAÇÃO</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
