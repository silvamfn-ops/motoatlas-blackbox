// src/screens/RoutePlanningView.tsx
import React, { useState } from 'react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { navigationEngine } from '../core/navigation/NavigationEngine';
import { rideStore, useRideSelector } from '../store/rideStore';
import { PlannedRoute, RiderProfile } from '../types/state';
import { googleDriveGpxService } from '../services/cloud/googleDriveGpxService';
import { habitLearningService } from '../services/storage/habitLearningService';
import { routingService } from '../services/routing/routingService';
import { blackboxRecorderService } from '../services/storage/blackboxRecorderService';

const RIDER_PROFILES: { id: RiderProfile; label: string; desc: string }[] = [
  { id: 'STANDARD', label: 'Standard', desc: 'Equilíbrio tempo/estrada' },
  { id: 'URBAN_RIDER', label: 'Urban Rider', desc: 'Ágil em cidade & trânsito' },
  { id: 'TOURING', label: 'Touring', desc: 'Evita autoestradas, privilegia curvas' },
];

export const RoutePlanningView: React.FC = () => {
  const riderProfile = useRideSelector((s) => s.riderProfile);
  const activeRoute = useRideSelector((s) => s.activeRoute);
  const isCalculating = useRideSelector((s) => s.isCalculatingRoute);
  const isAuthenticated = useRideSelector((s) => s.googleAuth.isAuthenticated);

  const [destinationQuery, setDestinationQuery] = useState('');
  const [driveGpxList, setDriveGpxList] = useState<{ id: string; name: string }[]>([]);
  const [showGpxModal, setShowGpxModal] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCalculateDeterministicRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destinationQuery.trim()) return;

    setErrorMsg(null);
    rideStore.setState({ isCalculatingRoute: true });

    try {
      const routes = await routingService.calculateMotorcycleRoutes(
        destinationQuery.trim(),
        riderProfile
      );

      if (!routes || routes.length === 0) {
        setErrorMsg('Não foi possível encontrar rota para esse destino.');
        rideStore.setState({ isCalculatingRoute: false });
        return;
      }

      const calibratedPrimary = habitLearningService.calibrateRouteETA(routes[0], riderProfile);

      rideStore.setState({
        activeRoute: calibratedPrimary,
        alternativeRoutes: routes.slice(1),
        isCalculatingRoute: false,
      });
    } catch {
      setErrorMsg('Erro de ligação ao motor de rotas.');
      rideStore.setState({ isCalculatingRoute: false });
    }
  };

  const handleOpenDriveGpx = async () => {
    if (!isAuthenticated) {
      setErrorMsg('Inicia sessão com a Conta Google nas Configurações para importar GPX.');
      return;
    }
    try {
      const files = await googleDriveGpxService.listGpxFiles();
      setDriveGpxList(files);
      setShowGpxModal(true);
    } catch {
      setErrorMsg('Falha ao listar ficheiros GPX no Google Drive.');
    }
  };

  const handleSelectDriveGpx = async (fileId: string) => {
    setShowGpxModal(false);
    rideStore.setState({ isCalculatingRoute: true });
    try {
      const importedRoute: PlannedRoute = await googleDriveGpxService.loadAndParseGpx(fileId);
      rideStore.setState({
        activeRoute: importedRoute,
        alternativeRoutes: [],
        isCalculatingRoute: false,
      });
    } catch {
      setErrorMsg('Ficheiro GPX inválido ou corrompido.');
      rideStore.setState({ isCalculatingRoute: false });
    }
  };

  const handleStartRide = async (mode: 'TURN_BY_TURN' | 'FREE_RIDE') => {
    intercomAudioEngine.unlockAudioSession();
    const sessionId = await blackboxRecorderService.startSession(mode, riderProfile);

    if (mode === 'TURN_BY_TURN' && activeRoute) {
      navigationEngine.setRoute(activeRoute);
    } else {
      navigationEngine.setRoute(null);
    }
    navigationEngine.start();

    rideStore.setState({
      rideMode: mode,
      currentScreen: 'ACTIVE_RIDE',
      isRecordingBlackbox: true,
      currentSessionId: sessionId,
    });
  };

  const formatDuration = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m} min`;
  };

  return (
    <div className="flex flex-col h-full bg-zinc-950 text-zinc-100 p-4 select-none">
      <header className="flex items-center justify-between mb-4">
        <div>
          <span className="text-xs font-mono uppercase tracking-widest text-amber-500">
            MOTOATLAS BLACKBOX v4.0
          </span>
          <h1 className="text-xl font-bold tracking-tight">Planeamento de Rota</h1>
        </div>
        <button
          type="button"
          onClick={() => rideStore.setState({ currentScreen: 'SETTINGS' })}
          className="h-12 px-4 rounded-xl bg-zinc-900 border border-zinc-800 active:bg-zinc-800 font-semibold text-sm"
        >
          ⚙️ Ajustes
        </button>
      </header>

      <div className="grid grid-cols-3 gap-2 mb-4">
        {RIDER_PROFILES.map((p) => {
          const active = riderProfile === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => rideStore.setState({ riderProfile: p.id })}
              className={`p-3 rounded-xl border text-left transition-colors ${
                active
                  ? 'bg-amber-500/20 border-amber-500 text-amber-400'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
              }`}
            >
              <div className="font-bold text-sm">{p.label}</div>
              <div className="text-[11px] leading-tight mt-0.5 opacity-80">{p.desc}</div>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleCalculateDeterministicRoute} className="space-y-3 mb-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={destinationQuery}
            onChange={(e) => setDestinationQuery(e.target.value)}
            placeholder="Destino, morada ou coordenadas..."
            className="flex-1 h-14 px-4 rounded-xl bg-zinc-900 border border-zinc-700 text-base text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={isCalculating}
            className="h-14 px-5 rounded-xl bg-amber-500 text-zinc-950 font-extrabold text-base active:bg-amber-400 disabled:opacity-50"
          >
            {isCalculating ? '...' : 'Ir'}
          </button>
        </div>

        <button
          type="button"
          onClick={handleOpenDriveGpx}
          className="w-full h-12 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 font-semibold text-sm flex items-center justify-center gap-2 active:bg-zinc-800"
        >
          <span>📂 Importar Rota .GPX do Google Drive</span>
        </button>
      </form>

      {errorMsg && (
        <div className="p-3 mb-3 rounded-xl bg-red-950/70 border border-red-700 text-red-200 text-sm">
          {errorMsg}
        </div>
      )}

      {activeRoute ? (
        <div className="flex-1 flex flex-col justify-between bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
          <div>
            <div className="flex items-center justify-between text-xs font-mono text-zinc-400 mb-1">
              <span>MOTOR: {activeRoute.source}</span>
              <span>ETA CALIBRADO</span>
            </div>
            <div className="flex items-baseline gap-4 my-2">
              <span className="text-3xl font-black text-amber-400">
                {formatDuration(activeRoute.estimatedDurationS)}
              </span>
              <span className="text-xl font-bold text-zinc-300">
                {(activeRoute.totalDistanceM / 1000).toFixed(1)} km
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              {activeRoute.steps.length} manobras mapeadas • Caixa Negra 1Hz pronta
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleStartRide('TURN_BY_TURN')}
            className="w-full h-16 mt-4 rounded-2xl bg-emerald-500 text-zinc-950 font-black text-lg tracking-wide active:bg-emerald-400 shadow-lg"
          >
            ▶ INICIAR NAVEGAÇÃO
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-end">
          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 mb-3">
            <p className="text-sm text-zinc-400">
              Sem destino definido? Inicia em <strong>Modo Free-Ride</strong> para gravar a telemetria na Caixa Negra e receber alertas de radares, trânsito e clima.
            </p>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => handleStartRide('FREE_RIDE')}
        className="w-full h-14 mt-3 rounded-2xl bg-zinc-800 border border-zinc-700 text-white font-bold text-base active:bg-zinc-700"
      >
        🏍️ Modo Free-Ride (Caixa Negra + Radares)
      </button>

      {showGpxModal && (
        <div className="fixed inset-0 z-50 bg-black/85 flex flex-col p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">Rotas GPX no Google Drive</h2>
            <button
              type="button"
              onClick={() => setShowGpxModal(false)}
              className="h-11 px-4 rounded-xl bg-zinc-800 font-bold"
            >
              Fechar
            </button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-2">
            {driveGpxList.length === 0 ? (
              <p className="text-zinc-400 text-sm">Nenhum ficheiro .gpx encontrado.</p>
            ) : (
              driveGpxList.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleSelectDriveGpx(f.id)}
                  className="w-full p-4 rounded-xl bg-zinc-900 border border-zinc-800 text-left font-semibold active:bg-zinc-800"
                >
                  📍 {f.name}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
