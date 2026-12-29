import React from 'react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { useTelemetrySelector } from '../hooks/useTelemetrySelector';
import { rideStore, useRideStore } from '../store/rideStore';

interface ActiveRideHUDProps {
  MapSlot: React.ReactNode;
  CockpitDockSlot: React.ReactNode;
  onStopAndSyncRide: () => Promise<void>;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  if (meters >= 100) return `${Math.round(meters / 10) * 10} m`;
  return `${Math.max(0, Math.round(meters))} m`;
}

export const ActiveRideHUD: React.FC<ActiveRideHUDProps> = ({
  MapSlot,
  CockpitDockSlot,
  onStopAndSyncRide,
}) => {
  const rideMode = useRideStore((s) => s.rideMode);
  const nextManeuver = useRideStore((s) => s.nextManeuver);
  const followingManeuver = useRideStore((s) => s.followingManeuver);
  const activeSafetyAlert = useRideStore((s) => s.activeSafetyAlert);
  const muted = useRideStore((s) => s.audioSettings.muted);

  const distToNextM = useTelemetrySelector((f) => f.distanceToNextManeuverM, 250);
  const distRemainingM = useTelemetrySelector((f) => f.distanceRemainingM, 1000);
  const etaRemainingS = useTelemetrySelector((f) => f.etaSecondsRemaining, 1000);
  const avgSpeedZone = useTelemetrySelector((f) => f.averageSpeedZone, 500);

  const handleEndRide = async () => {
    intercomAudioEngine.clearAll();
    await onStopAndSyncRide();
    rideStore.endRide();
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    rideStore.updateAudioSettings({ muted: nextMuted });
    if (nextMuted) intercomAudioEngine.clearAll();
  };

  return (
    <div className="relative h-full w-full bg-[#090D16] text-white overflow-hidden select-none">
      <div className="absolute inset-0 z-0">{MapSlot}</div>

      <div className="relative z-10 p-3 space-y-2 pointer-events-none">
        {rideMode === 'TURN_BY_TURN' && nextManeuver ? (
          <div className="rounded-2xl bg-slate-950/95 border-2 border-cyan-400 shadow-2xl overflow-hidden pointer-events-auto">
            <div className="flex items-center p-3.5 gap-4">
              <div className="min-w-[92px] text-center bg-cyan-500 text-slate-950 rounded-xl py-2 px-2.5">
                <div className="text-2xl font-black leading-none">
                  {formatDistance(distToNextM)}
                </div>
                <div className="text-[10px] font-extrabold uppercase mt-1">
                  {nextManeuver.type.replace('_', ' ')}
                </div>
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-xl font-black text-white truncate">
                  {nextManeuver.roadName || nextManeuver.instructionRaw}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Restam {formatDistance(distRemainingM)} •{' '}
                  {Math.max(1, Math.round(etaRemainingS / 60))} min
                </div>
              </div>
            </div>

            {followingManeuver && (
              <div className="bg-slate-900 px-4 py-1.5 border-t border-slate-800 flex items-center justify-between text-xs text-slate-300">
                <span>Depois: {followingManeuver.type.replace('_', ' ')}</span>
                <span className="truncate max-w-[180px] text-slate-400">
                  {followingManeuver.roadName}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-950/90 border border-amber-500/60 px-4 py-3 flex items-center justify-between pointer-events-auto">
            <div className="flex items-center gap-2.5">
              <span className="h-3 w-3 rounded-full bg-red-500" />
              <span className="font-black text-sm tracking-wider text-amber-400">
                FREE-RIDE • CAIXA NEGRA ATIVA
              </span>
            </div>
            <span className="text-xs text-slate-400">Radares & IA Ativos</span>
          </div>
        )}

        {avgSpeedZone && (
          <div
            className={`rounded-xl px-4 py-2 border flex items-center justify-between font-bold text-sm pointer-events-auto ${
              avgSpeedZone.isExceedingThreshold
                ? 'bg-red-950/95 border-red-500 text-red-200'
                : 'bg-slate-900/95 border-amber-400 text-amber-300'
            }`}
          >
            <span>TROÇO VEL. MÉDIA (LIMITE {avgSpeedZone.speedLimitKmh})</span>
            <span className="text-lg font-black">
              MÉDIA: {Math.round(avgSpeedZone.currentAvgKmh)} km/h
            </span>
          </div>
        )}

        {activeSafetyAlert && (
          <div
            className={`rounded-2xl p-3.5 border-2 shadow-xl pointer-events-auto ${
              activeSafetyAlert.severity === 'CRITICAL'
                ? 'bg-red-950/95 border-red-500 text-white'
                : activeSafetyAlert.severity === 'WARNING'
                ? 'bg-amber-950/95 border-amber-400 text-amber-100'
                : 'bg-slate-900/95 border-cyan-400 text-cyan-100'
            }`}
          >
            <div className="text-xs font-black tracking-wider uppercase opacity-90">
              {activeSafetyAlert.title}
            </div>
            <div className="text-base font-bold mt-0.5 leading-snug">
              {activeSafetyAlert.subtitle}
            </div>
          </div>
        )}
      </div>

      <div className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-3">
        <button
          type="button"
          onClick={toggleMute}
          className={`h-14 w-14 rounded-2xl border-2 font-black text-xs flex items-center justify-center shadow-lg ${
            muted
              ? 'bg-red-950 border-red-500 text-red-300'
              : 'bg-slate-900/90 border-slate-700 text-cyan-400'
          }`}
        >
          {muted ? 'MUDO' : 'VOZ ON'}
        </button>

        <button
          type="button"
          onClick={handleEndRide}
          className="h-14 w-14 rounded-2xl bg-red-600 active:bg-red-500 border-2 border-red-300 text-white font-black text-xs flex items-center justify-center shadow-lg"
        >
          PARAR
        </button>
      </div>

      <div className="absolute bottom-0 inset-x-0 z-10 pointer-events-auto">
        {CockpitDockSlot}
      </div>
    </div>
  );
};
