/**
 * MotoAtlas 3 — Banner Superior Turn-by-Turn de Alto Contraste (Fase 5B)
 *
 * - Tipografia sobredimensionada (+30%) para leitura instantânea no guiador;
 * - Seta vetorial dinâmica sincronizada com `NavigationHudSnapshot`;
 * - Subtítulo de antecipação ("Next: IC19 / Sintra");
 * - Toque no cartão repete imediatamente a instrução de voz via `intercomAudioService`;
 * - Botão tátil grande (>= 52px) para terminar a rota e regressar ao modo Free-Ride.
 */

import React from 'react';
import type {
  ManeuverType,
  NavigationHudSnapshot,
} from '../../services/navigationEngine';

export interface TurnByTurnHudBannerProps {
  snapshot: NavigationHudSnapshot;
  onRepeatVoice?: () => void;
  onStopNavigation: () => void;
}

export function formatHudDistance(distanceMeters: number): {
  value: string;
  unit: string;
} {
  const d = Math.max(0, Math.round(distanceMeters));
  if (d < 1000) {
    const rounded = d <= 50 ? d : Math.round(d / 10) * 10;
    return { value: `${rounded}`, unit: 'm' };
  }
  return {
    value: (d / 1000).toFixed(1).replace('.0', ''),
    unit: 'km',
  };
}

export function formatRemainingDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

export const DynamicManeuverArrowSvg: React.FC<{
  maneuverType: ManeuverType;
  roundaboutExit?: number;
  className?: string;
}> = ({ maneuverType, roundaboutExit, className = 'w-14 h-14' }) => {
  if (maneuverType === 'ROUNDABOUT') {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <svg
          viewBox="0 0 48 48"
          className="w-full h-full text-cyan-300"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M24 44V34" />
          <circle cx="24" cy="22" r="10" />
          <path d="M31 15L41 7" />
          <polyline points="33 7 41 7 41 15" />
        </svg>
        {roundaboutExit && (
          <span className="absolute text-sm font-black text-white">
            {roundaboutExit}
          </span>
        )}
      </div>
    );
  }

  if (maneuverType === 'ARRIVE') {
    return (
      <svg
        viewBox="0 0 48 48"
        className={`${className} text-emerald-400`}
        fill="none"
        stroke="currentColor"
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M24 42s13-11.2 13-22a13 13 0 1 0-26 0c0 10.8 13 22 13 22z" />
        <circle cx="24" cy="20" r="4.5" fill="currentColor" />
      </svg>
    );
  }

  if (maneuverType === 'UTURN') {
    return (
      <svg
        viewBox="0 0 48 48"
        className={`${className} text-amber-300`}
        fill="none"
        stroke="currentColor"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M32 42V18a8 8 0 0 0-16 0v18" />
        <polyline points="9 29 16 36 23 29" />
      </svg>
    );
  }

  const rotationByType: Record<string, number> = {
    DEPART: 0,
    STRAIGHT: 0,
    MERGE: 15,
    SLIGHT_RIGHT: 38,
    EXIT_RIGHT: 45,
    TURN_RIGHT: 90,
    SHARP_RIGHT: 130,
    SLIGHT_LEFT: -38,
    EXIT_LEFT: -45,
    TURN_LEFT: -90,
    SHARP_LEFT: -130,
  };

  const angle = rotationByType[maneuverType] ?? 0;

  return (
    <svg
      viewBox="0 0 48 48"
      className={`${className} text-cyan-300`}
      fill="none"
      stroke="currentColor"
      strokeWidth="4.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Haste de aproximação */}
      <path d="M24 43V25" />
      {/* Seta orientada dinamicamente pelo ângulo da manobra */}
      <g transform={`rotate(${angle} 24 25)`}>
        <path d="M24 25V7" />
        <polyline points="14 17 24 7 34 17" />
      </g>
    </svg>
  );
};

export const TurnByTurnHudBanner: React.FC<TurnByTurnHudBannerProps> = ({
  snapshot,
  onRepeatVoice,
  onStopNavigation,
}) => {
  if (snapshot.status === 'IDLE') return null;

  const formattedDist = formatHudDistance(snapshot.distanceToManeuverMeters);
  const formattedTotalDist = formatHudDistance(
    snapshot.remainingRouteDistanceMeters
  );
  const formattedEta = formatRemainingDuration(
    snapshot.remainingRouteDurationSeconds
  );

  const isOffRoute = snapshot.status === 'OFF_ROUTE';
  const isArrived = snapshot.status === 'ARRIVED';

  return (
    <div className="w-full max-w-xl mx-auto rounded-3xl bg-[#111824]/96 border-2 border-cyan-400/65 shadow-[0_18px_45px_rgba(0,0,0,0.85)] backdrop-blur-xl overflow-hidden pointer-events-auto">
      {/* Corpo Principal da Manobra (Toque repete voz no intercomunicador) */}
      <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onRepeatVoice}
          title="Tocar para repetir instrução de voz"
          className="flex-1 min-w-0 flex items-center gap-3.5 text-left active:opacity-80 transition-opacity"
        >
          {/* Caixa da Seta Dinâmica */}
          <div
            className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 flex items-center justify-center shrink-0 ${
              isOffRoute
                ? 'bg-amber-500/20 border-amber-400'
                : isArrived
                  ? 'bg-emerald-500/20 border-emerald-400'
                  : 'bg-[#0A0E14] border-cyan-400/50'
            }`}
          >
            <DynamicManeuverArrowSvg
              maneuverType={snapshot.activeArrowType}
              roundaboutExit={snapshot.currentStep?.roundaboutExit}
              className="w-12 h-12 sm:w-14 sm:h-14"
            />
          </div>

          {/* Distância Sobredimensionada + Nome da Via */}
          <div className="min-w-0 flex-1">
            {isOffRoute ? (
              <>
                <p className="text-xl sm:text-2xl font-black text-amber-300 uppercase tracking-wide leading-tight">
                  Fora de Rota
                </p>
                <p className="text-xs sm:text-sm font-bold text-slate-200 truncate mt-0.5">
                  Desvio lateral: {Math.round(snapshot.crossTrackErrorMeters)} m
                </p>
              </>
            ) : isArrived ? (
              <>
                <p className="text-2xl sm:text-3xl font-black text-emerald-300 leading-tight">
                  Destino Alcançado
                </p>
                <p className="text-xs sm:text-sm font-bold text-slate-200 truncate mt-0.5">
                  {snapshot.displayRoadName || 'Chegada concluída'}
                </p>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl sm:text-4xl font-black tracking-tight text-cyan-300 leading-none">
                    {formattedDist.value}
                  </span>
                  <span className="text-lg sm:text-xl font-black text-cyan-200">
                    {formattedDist.unit}
                  </span>
                </div>
                <p className="text-base sm:text-lg font-black text-white truncate mt-1 leading-tight">
                  {snapshot.displayRoadName ||
                    snapshot.currentStep?.destinationLabel ||
                    'Seguir percurso'}
                </p>
              </>
            )}
          </div>
        </button>

        {/* Botão Tátil Terminar Rota */}
        <button
          type="button"
          onClick={onStopNavigation}
          aria-label="Terminar navegação"
          className="min-w-[54px] min-h-[54px] px-3 rounded-2xl bg-rose-600/20 hover:bg-rose-600/35 border-2 border-rose-400/70 text-rose-200 font-black text-xs uppercase tracking-wider active:scale-95 transition-all shrink-0 flex flex-col items-center justify-center leading-tight"
        >
          <span>✕</span>
          <span className="text-[10px] mt-0.5">SAIR</span>
        </button>
      </div>

      {/* Barra Secundária: Next Step + Restante Total + ETA */}
      <div className="px-4 py-2 bg-[#0A0E14]/90 border-t border-slate-800 flex items-center justify-between gap-2 text-xs sm:text-sm font-extrabold">
        <span className="text-slate-200 truncate">
          {snapshot.nextStepBannerText || 'Destino final à frente'}
        </span>
        <span className="text-emerald-300 shrink-0 font-mono">
          {formattedTotalDist.value} {formattedTotalDist.unit} · {formattedEta}
        </span>
      </div>
    </div>
  );
};

export default TurnByTurnHudBanner;
