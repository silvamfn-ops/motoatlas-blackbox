import React, { useState } from 'react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { navigationEngine } from '../core/navigation/NavigationEngine';
import { rideStore, useRideStore } from '../store/rideStore';
import { ActiveRouteData, RiderProfile } from '../types/state';

interface RoutePlanningViewProps {
  onCalculateDeterministicRoute: (
    destinationQuery: string,
    profile: RiderProfile
  ) => Promise<ActiveRouteData>;
  onImportGpxFromDrive: () => Promise<ActiveRouteData | null>;
  onStartRecordingBlackbox: (rideId: string, route: ActiveRouteData | null) => Promise<void>;
}

const PROFILES: { id: RiderProfile; label: string; desc: string }[] = [
  { id: 'URBAN_RIDER', label: 'Urban Rider', desc: 'Agilidade urbana & filtragem' },
  { id: 'STANDARD', label: 'Standard', desc: 'Equilíbrio diário' },
  { id: 'TOURING', label: 'Touring', desc: 'Estradas nacionais & serra' },
];

export const RoutePlanningView: React.FC<RoutePlanningViewProps> = ({
  onCalculateDeterministicRoute,
  onImportGpxFromDrive,
  onStartRecordingBlackbox,
}) => {
  const riderProfile = useRideStore((s) => s.riderProfile);
  const googleAuth = useRideStore((s) => s.googleAuth);

  const [destination, setDestination] = useState('');
  const [previewRoute, setPreviewRoute] = useState<ActiveRouteData | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSearchRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination.trim() || isCalculating) return;

    setIsCalculating(true);
    setErrorMsg(null);
    try {
      const route = await onCalculateDeterministicRoute(destination.trim(), riderProfile);
      setPreviewRoute(route);
    } catch {
      setErrorMsg('Não foi possível calcular a rota. Verifica a ligação ou o destino.');
    } finally {
      setIsCalculating(false);
    }
  };

  const handleLoadDriveGpx = async () => {
    setIsCalculating(true);
    setErrorMsg(null);
    try {
      const route = await onImportGpxFromDrive();
      if (route) setPreviewRoute(route);
    } catch {
      setErrorMsg('Erro ao importar GPX do Google Drive.');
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
      text: 'Caixa negra ativa em condução livre. Radares e alertas monitorizados.',
      expiresAt: Date.now() + 6000,
    });
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#090D16] text-slate-100 p-4 select-none overflow-y-auto">
      <header className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-black tracking-wider text-cyan-400">
            MOTOATLAS <span className="text-white">BLACKBOX</span>
          </h1>
          <p className="text-xs text-slate-400">
            {googleAuth.isAuthenticated
              ? `Google Sync: ${googleAuth.userEmail}`
              : 'Modo Local (Offline-Ready)'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => rideStore.setScreen('SETTINGS')}
          className="h-12 px-4 rounded-xl bg-slate-800 border border-slate-700 active:bg-slate-700 font-semibold text-sm flex items-center gap-2"
        >
          <span>Configurações</span>
          {googleAuth.pendingSyncCount > 0 && (
            <span className="px-2 py-0.5 text-xs rounded-full bg-amber-500 text-slate-950 font-bold">
              {googleAuth.pendingSyncCount}
            </span>
          )}
        </button>
      </header>

      <section className="mb-4">
        <label className="block text-xs uppercase tracking-wider text-slate-400 font-bold mb-2">
          Perfil de Mota
        </label>
        <div className="grid grid-cols-3 gap-2">
          {PROFILES.map((p) => {
            const active = riderProfile === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => rideStore.setRiderProfile(p.id)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-cyan-950/70 border-cyan-400 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                <div className="font-bold text-sm">{p.label}</div>
                <div className="text-[11px] opacity-80 leading-tight mt-0.5">{p.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      <form onSubmit={handleSearchRoute} className="mb-4 space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Para onde vamos? (Ex: Milfontes, IC19...)"
            className="flex-1 h-14 px-4 rounded-xl bg-slate-900 border border-slate-700 text-white placeholder-slate-500 text-base focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={isCalculating}
            className="h-14 px-5 rounded-xl bg-cyan-500 active:bg-cyan-400 text-slate-950 font-black text-base disabled:opacity-50"
          >
            {isCalculating ? '...' : 'IR'}
          </button>
        </div>

        <button
          type="button"
          onClick={handleLoadDriveGpx}
          disabled={isCalculating}
          className="w-full h-12 rounded-xl bg-slate-900 border border-slate-700 active:bg-slate-800 text-slate-200 font-semibold text-sm"
        >
          Importar Trajeto GPX do Google Drive
        </button>
      </form>

      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-red-950/80 border border-red-500 text-red-200 text-sm">
          {errorMsg}
        </div>
      )}

      {previewRoute && (
        <section className="mb-4 p-4 rounded-2xl bg-slate-900 border border-cyan-500/50 space-y-3">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-cyan-400 font-bold">
                Rota Pronta ({previewRoute.source})
              </span>
              <h2 className="text-lg font-bold text-white">{previewRoute.destinationLabel}</h2>
            </div>
            <div className="text-right">
              <div className="text-2xl font-black text-emerald-400">
                {Math.round(previewRoute.calibratedEtaS / 60)} min
              </div>
              <div className="text-xs text-slate-400">
                {(previewRoute.totalDistanceM / 1000).toFixed(1)} km
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleBeginNavigation}
            className="w-full h-16 rounded-2xl bg-emerald-500 active:bg-emerald-400 text-slate-950 font-black text-lg tracking-wide shadow-lg"
          >
            INICIAR NAVEGAÇÃO + CAIXA NEGRA
          </button>
        </section>
      )}

      <div className="mt-auto pt-2">
        <button
          type="button"
          onClick={handleBeginFreeRide}
          className="w-full h-16 rounded-2xl bg-slate-800 border-2 border-amber-500/70 active:bg-slate-700 text-amber-400 font-black text-base tracking-wide"
        >
          MODO FREE-RIDE (GRAVAR CAIXA NEGRA + RADARES)
        </button>
      </div>
    </div>
  );
};
