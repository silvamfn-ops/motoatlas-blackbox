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
    if (icon === 'HOME') return <Home className="w-4 h-4 text-[#00E5FF]" />;
    if (icon === 'WORK') return <Briefcase className="w-4 h-4 text-amber-400" />;
    return <Star className="w-4 h-4 text-[#00E5FF]" />;
  };

  const isLeft = panelSide === 'ESQUERDA';

  return (
    <div className="relative h-full w-full bg-[#0A0E14] text-white overflow-hidden select-none">
      {/* Mapa tático interativo de fundo */}
      <div className="absolute inset-0 z-0">
        <TacticalMapView previewRoute={previewRoute} interactiveTouchSelect={true} />
      </div>

      {/* Controlos superiores do mapa */}
      {!sheetOpen && (
        <MapQuickControls
          isMenuOpen={isMapMenuOpen}
          onToggleMenu={() => setIsMapMenuOpen((v) => !v)}
          showPanelSideOption={true}
        />
      )}

      {/* Painel Flutuante de Destino, Favoritos e Recentes (Grafismo v3) */}
      {!sheetOpen && (
        <div
          className={`relative z-10 h-full w-full sm:w-[375px] md:w-[400px] p-2.5 flex flex-col justify-center pointer-events-none ${
            isLeft ? 'mr-auto' : 'ml-auto'
          }`}
        >
          <div className="rounded-3xl bg-[#111722]/96 border-2 border-[#00E5FF]/55 shadow-[0_18px_45px_rgba(0,0,0,0.8)] p-3.5 space-y-3.5 pointer-events-auto max-h-full overflow-y-auto">
            {/* Barra de abertura rápida "Destino?" */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="flex-1 min-h-[52px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 active:border-[#00E5FF] flex items-center gap-2.5 text-left"
              >
                <Search className="w-4 h-4 text-[#00E5FF] shrink-0" />
                <span className="text-sm font-bold text-slate-300 truncate">
                  {destination || 'Selecionar Destino...'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleLoadDriveGpx}
                title="Importar GPX"
                className="min-h-[52px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 active:border-[#00E5FF] text-[#00E5FF] font-black text-xs flex items-center gap-1.5 shrink-0"
              >
                <FolderOpen className="w-4 h-4" />
                <span>GPX</span>
              </button>
            </div>

            {/* OS NOSSOS FAVORITOS */}
            <div>
              <div className="text-[10px] font-extrabold tracking-[0.18em] text-slate-400 uppercase mb-2">
                ACESSO RÁPIDO &amp; FAVORITOS
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={handleBeginFreeRide}
                  className="min-w-[86px] h-16 px-2.5 rounded-2xl bg-emerald-500/20 border-2 border-emerald-400 active:bg-emerald-500/30 flex flex-col items-center justify-center gap-1 shrink-0 shadow"
                >
                  <Navigation className="w-4 h-4 text-emerald-300 rotate-45" />
                  <span className="text-xs font-black text-emerald-200 leading-none">
                    Ride Free
                  </span>
                </button>

                {favorites.map((fav) => (
                  <button
                    key={fav.id}
                    type="button"
                    onClick={() => runRouteCalculation(fav.query, fav.label)}
                    className="min-w-[82px] h-16 px-2.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-800 active:border-[#00E5FF] flex flex-col items-center justify-center gap-1 shrink-0"
                  >
                    {renderFavIcon(fav.icon)}
                    <span className="text-xs font-black text-slate-200 truncate max-w-[74px] leading-none">
                      {fav.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* RECENTES */}
            <div>
              <div className="text-[10px] font-extrabold tracking-[0.18em] text-slate-400 uppercase mb-2">
                DESTINOS RECENTES
              </div>
              <div className="space-y-1.5">
                {recents.slice(0, 4).map((rec) => (
                  <div
                    key={rec.id}
                    className="min-h-[52px] px-3 rounded-2xl bg-[#0A0E14] border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => runRouteCalculation(rec.query, rec.label)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-sm font-bold text-slate-200 truncate">
                        {rec.label}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => runRouteCalculation(rec.query, rec.label)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#00E5FF]/15 border border-[#00E5FF]/60 active:bg-[#00E5FF] active:text-[#0A0E14] text-[#00E5FF] font-black text-xs flex items-center gap-1 shrink-0"
                    >
                      <span>IR</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {lastTouchedMapCoord && (
              <button
                type="button"
                onClick={handleUseLastTouchedPoint}
                className="w-full min-h-[48px] px-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/70 text-amber-300 font-black text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-amber-400" />
                  Ponto Tocado no Mapa
                </span>
                <span className="tabular-nums text-[11px]">
                  {lastTouchedMapCoord.lat.toFixed(4)}, {lastTouchedMapCoord.lon.toFixed(4)}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Modal Tátil de Seleção de Destino & Rota (Grafismo RouteSelectorModal da v3) */}
      {sheetOpen && (
        <div className="relative z-30 h-full w-full bg-[#0A0E14]/98 flex flex-col justify-between p-3.5 overflow-y-auto">
          <div className="max-w-xl w-full mx-auto space-y-3.5">
            <header className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="min-h-[48px] px-3.5 rounded-2xl bg-[#111722] border border-slate-700 active:border-[#00E5FF] text-slate-200 font-black text-xs uppercase tracking-wider flex items-center gap-1"
              >
                <ChevronDown className="w-4 h-4 text-[#00E5FF]" />
                <span>MAPA</span>
              </button>

              <div className="text-center">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#00E5FF]">
                  NAVEGAÇÃO TURN-BY-TURN
                </span>
                <h1 className="text-base sm:text-lg font-black text-white">
                  Selecionar Destino &amp; Rota
                </h1>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDestination('');
                  setPreviewRoute(null);
                }}
                className="min-h-[48px] px-3.5 rounded-2xl bg-[#111722] border border-slate-700 text-slate-300 font-black text-xs uppercase tracking-wider"
              >
                LIMPAR
              </button>
            </header>

            <form onSubmit={handleFormSubmit} className="flex gap-2">
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Pesquisar morada, localidade ou lat, lon..."
                className="flex-1 min-h-[52px] px-4 rounded-2xl bg-[#111722] border-2 border-slate-700 focus:border-[#00E5FF] text-sm sm:text-base font-bold text-white outline-none"
              />

              <button
                type="submit"
                disabled={isCalculating || !destination.trim()}
                className="min-w-[92px] min-h-[52px] px-4 rounded-2xl bg-[#00E5FF] active:bg-cyan-300 text-[#0A0E14] font-black text-xs uppercase tracking-wider disabled:opacity-50 shrink-0"
              >
                {isCalculating ? '...' : 'PROCURAR'}
              </button>
            </form>

            {lastTouchedMapCoord && (
              <button
                type="button"
                onClick={handleUseLastTouchedPoint}
                className="w-full min-h-[50px] px-4 rounded-2xl bg-amber-500/15 border border-amber-400/60 text-amber-300 font-black text-xs uppercase tracking-wider flex items-center justify-between"
              >
                <span>📍 Usar Último Ponto Tocado no Mapa</span>
                <span className="tabular-nums text-[11px]">
                  {lastTouchedMapCoord.lat.toFixed(4)}, {lastTouchedMapCoord.lon.toFixed(4)}
                </span>
              </button>
            )}

            {errorMsg && (
              <div className="p-3 rounded-2xl bg-[#2B0C14] border border-[#FF2A4B] text-rose-200 text-xs font-bold">
                {errorMsg}
              </div>
            )}

            {(selectedLabel || previewRoute) && (
              <div className="p-3.5 rounded-2xl bg-[#111722] border-2 border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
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
                  aria-label="Guardar favorito"
                  className={`min-w-[48px] min-h-[48px] rounded-xl border-2 flex items-center justify-center text-lg shrink-0 ${
                    isCurrentFavorite
                      ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                      : 'bg-[#0A0E14] border-slate-700 text-slate-400'
                  }`}
                >
                  {isCurrentFavorite ? '★' : '☆'}
                </button>
              </div>
            )}

            {/* Perfis de Trajeto e Condução */}
            <div className="space-y-2 pt-1 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                  Perfil de Trajeto
                </span>
                <div className="flex items-center gap-1">
                  {(['URBAN_RIDER', 'STANDARD', 'TOURING'] as RiderProfile[]).map((rp) => (
                    <button
                      key={rp}
                      type="button"
                      onClick={() => rideStore.setRiderProfile(rp)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black border ${
                        riderProfile === rp
                          ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-cyan-200'
                          : 'bg-[#111722] border-slate-800 text-slate-400'
                      }`}
                    >
                      {rp === 'URBAN_RIDER' ? 'URBAN' : rp === 'STANDARD' ? 'STD' : 'TOUR'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ROUTE_PREFERENCES.map((pref) => {
                  const active = routePreference === pref.id;
                  return (
                    <button
                      key={pref.id}
                      type="button"
                      onClick={() => handleSelectPreference(pref.id)}
                      className={`min-h-[48px] px-2.5 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 transition-all ${
                        active
                          ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-cyan-200'
                          : 'bg-[#111722] border-slate-800 text-slate-300'
                      }`}
                    >
                      {pref.id === 'RAPIDO' && <Zap className="w-3.5 h-3.5" />}
                      <span>{pref.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rota Calculada */}
            {previewRoute && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/15 border-2 border-emerald-400 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                      ROTA OTIMIZADA ({previewRoute.source})
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-200 truncate mt-0.5">
                    {previewRoute.roadSummary || previewRoute.destinationLabel}
                  </p>
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-base font-black text-white">
                    {Math.max(1, Math.round(previewRoute.calibratedEtaS / 60))} min
                  </p>
                  <p className="text-xs font-bold text-[#00E5FF]">
                    {(previewRoute.totalDistanceM / 1000).toFixed(1)} km
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="max-w-xl w-full mx-auto pt-3">
            <button
              type="button"
              disabled={!previewRoute || isCalculating}
              onClick={handleBeginNavigation}
              className="w-full min-h-[56px] rounded-2xl bg-emerald-500 active:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-[#0A0E14] font-black text-base uppercase tracking-wider shadow-[0_0_25px_rgba(16,185,129,0.35)] flex items-center justify-center gap-2"
            >
              <span>🧭 ARRANCAR NAVEGAÇÃO</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
