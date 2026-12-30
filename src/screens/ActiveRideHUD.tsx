import React, { useState } from 'react';
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  RotateCcw,
  ArrowUpLeft,
  ArrowUpRight,
  X,
} from 'lucide-react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { useTelemetrySelector } from '../hooks/useTelemetrySelector';
import { rideStore, useRideStore } from '../store/rideStore';
import { ManeuverType } from '../types/state';
import { MapQuickControls } from '../components/map/MapQuickControls';
import { MotorsportCockpitDock } from '../components/cockpit/MotorsportCockpitDock';

interface ActiveRideHUDProps {
  MapSlot: React.ReactNode;
  onStopAndSyncRide: () => Promise<void>;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  if (meters >= 100) return `${Math.round(meters / 10) * 10} m`;
  return `${Math.max(0, Math.round(meters))} m`;
}

function ManeuverArrowIcon({ type, className = 'w-11 h-11' }: { type: ManeuverType; className?: string }) {
  switch (type) {
    case 'TURN_LEFT':
    case 'SHARP_LEFT':
      return <CornerUpLeft className={className} />;
    case 'TURN_RIGHT':
    case 'SHARP_RIGHT':
      return <CornerUpRight className={className} />;
    case 'SLIGHT_LEFT':
    case 'KEEP_LEFT':
      return <ArrowUpLeft className={className} />;
    case 'SLIGHT_RIGHT':
    case 'KEEP_RIGHT':
    case 'EXIT':
      return <ArrowUpRight className={className} />;
    case 'UTURN':
    case 'ROUNDABOUT':
      return <RotateCcw className={className} />;
    case 'ARRIVE':
      return <Flag className={className} />;
    default:
      return <ArrowUp className={className} />;
  }
}

export const ActiveRideHUD: React.FC<ActiveRideHUDProps> = ({
  MapSlot,
  onStopAndSyncRide,
}) => {
  const [isMapMenuOpen, setIsMapMenuOpen] = useState(false);

  const rideMode = useRideStore((s) => s.rideMode);
  const nextManeuver = useRideStore((s) => s.nextManeuver);
  const followingManeuver = useRideStore((s) => s.followingManeuver);
  const activeSafetyAlert = useRideStore((s) => s.activeSafetyAlert);
  const isRecordingBlackbox = useRideStore((s) => s.isRecordingBlackbox);
  const panelSide = useRideStore((s) => s.mapUi.panelSide);

  const distToNextM = useTelemetrySelector((f) => f.distanceToNextManeuverM, 250);
  const distRemainingM = useTelemetrySelector((f) => f.distanceRemainingM, 1000);
  const etaRemainingS = useTelemetrySelector((f) => f.etaSecondsRemaining, 1000);
  const avgSpeedZone = useTelemetrySelector((f) => f.averageSpeedZone, 500);

  const handleEndRide = async () => {
    intercomAudioEngine.clearAll();
    await onStopAndSyncRide();
    rideStore.endRide();
  };

  const isLeft = panelSide === 'ESQUERDA';

  return (
    <div className="relative h-full w-full bg-[#090D16] text-white overflow-hidden select-none">
      {/* Mapa de ecrã inteiro */}
      <div className="absolute inset-0 z-0">{MapSlot}</div>

      {/* Controlos superiores rápidos e Menu Flutuante de Vista do Mapa */}
      <MapQuickControls
        isMenuOpen={isMapMenuOpen}
        onToggleMenu={() => setIsMapMenuOpen((v) => !v)}
        onCloseOrBack={handleEndRide}
        showPanelSideOption={true}
      />

      {/* Coluna do Cockpit Tático (Esquerda ou Direita na horizontal, ou distribuída em retrato) */}
      <div
        className={`relative z-10 h-full w-full sm:w-[360px] md:w-[385px] p-2.5 flex flex-col justify-between pointer-events-none ${
          isLeft ? 'mr-auto' : 'ml-auto'
        }`}
      >
        {/* Bloco Superior: Cartão de Manobra (Foto 1) */}
        <div className="space-y-2 pointer-events-auto">
          {rideMode === 'TURN_BY_TURN' && nextManeuver ? (
            <div className="rounded-2xl bg-[#0b1322]/95 border border-cyan-400/70 shadow-[0_0_24px_rgba(34,211,238,0.18)] overflow-hidden">
              <div className="p-3 flex items-center gap-3">
                {/* Seta de direção */}
                <div className="h-14 w-14 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 flex items-center justify-center shrink-0">
                  <ManeuverArrowIcon type={nextManeuver.type} className="w-9 h-9" />
                </div>

                {/* Distância e nome da via */}
                <div className="flex-1 min-w-0">
                  <div className="text-3xl font-black text-white leading-none tabular-nums">
                    {formatDistance(distToNextM)}
                  </div>
                  <div className="text-xs font-semibold text-slate-300 truncate mt-1">
                    {nextManeuver.roadName || nextManeuver.instructionRaw}
                  </div>
                </div>

                {/* Botão compacto ✕ SAIR */}
                <button
                  type="button"
                  onClick={handleEndRide}
                  className="h-10 px-2.5 rounded-xl bg-rose-950/90 border border-rose-500/70 active:bg-rose-800 text-rose-300 font-black text-[11px] flex items-center gap-1 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>SAIR</span>
                </button>
              </div>

              {/* Rodapé: Next + Distância Restante + ETA */}
              <div className="bg-[#080e1a] px-3.5 py-2 border-t border-slate-800 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-slate-300 truncate">
                  <span className="text-slate-400 font-semibold">Next:</span>
                  {followingManeuver ? (
                    <>
                      <ManeuverArrowIcon
                        type={followingManeuver.type}
                        className="w-3.5 h-3.5 text-cyan-400 shrink-0"
                      />
                      <span className="truncate max-w-[110px] text-slate-300">
                        {followingManeuver.roadName || followingManeuver.type.replace('_', ' ')}
                      </span>
                    </>
                  ) : (
                    <span className="text-emerald-400 font-bold">Destino</span>
                  )}
                </div>

                <div className="font-bold text-slate-200 tabular-nums shrink-0">
                  {formatDistance(distRemainingM)} •{' '}
                  <span className="text-cyan-400">
                    {Math.max(1, Math.round(etaRemainingS / 60))} min
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#0b1322]/95 border border-cyan-400/70 px-3.5 py-2.5 flex items-center justify-between shadow-xl">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <div>
                  <div className="font-black text-xs tracking-wider text-cyan-300">
                    FREE-RIDE • BLACKBOX ATIVA
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Radares & Copiloto IA em monitorização
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleEndRide}
                className="h-9 px-2.5 rounded-xl bg-rose-950/90 border border-rose-500/70 active:bg-rose-800 text-rose-300 font-black text-[11px] flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>SAIR</span>
              </button>
            </div>
          )}

          {/* Alerta de Troço de Velocidade Média */}
          {avgSpeedZone && (
            <div
              className={`rounded-xl px-3.5 py-2 border flex items-center justify-between font-bold text-xs ${
                avgSpeedZone.isExceedingThreshold
                  ? 'bg-red-950/95 border-red-500 text-red-200'
                  : 'bg-[#0b1322]/95 border-amber-400 text-amber-300'
              }`}
            >
              <span>VEL. MÉDIA (LIM. {avgSpeedZone.speedLimitKmh})</span>
              <span className="text-sm font-black tabular-nums">
                {Math.round(avgSpeedZone.currentAvgKmh)} km/h
              </span>
            </div>
          )}

          {/* Alerta Crítico / Copiloto / Radar */}
          {activeSafetyAlert && (
            <div
              className={`rounded-2xl p-3 border shadow-xl ${
                activeSafetyAlert.severity === 'CRITICAL'
                  ? 'bg-red-950/95 border-red-500 text-white'
                  : activeSafetyAlert.severity === 'WARNING'
                  ? 'bg-amber-950/95 border-amber-400 text-amber-100'
                  : 'bg-[#0b1322]/95 border-cyan-400 text-cyan-100'
              }`}
            >
              <div className="text-[11px] font-black tracking-wider uppercase opacity-90">
                {activeSafetyAlert.title}
              </div>
              <div className="text-sm font-bold mt-0.5 leading-snug">
                {activeSafetyAlert.subtitle}
              </div>
            </div>
          )}
        </div>

        {/* Bloco Inferior: Instrumentação Principal (Foto 1) */}
        <div className="pointer-events-auto">
          <MotorsportCockpitDock
            isRecording={isRecordingBlackbox}
            onStopBlackbox={handleEndRide}
          />
        </div>
      </div>
    </div>
  );
};
