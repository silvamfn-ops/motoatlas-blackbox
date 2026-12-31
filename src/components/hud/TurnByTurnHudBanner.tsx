import React from 'react';
import { ManeuverStep, ManeuverType } from '../../types/state';

export interface TurnByTurnHudBannerProps {
  nextManeuver: ManeuverStep;
  followingManeuver: ManeuverStep | null;
  distanceToManeuverM: number;
  remainingDistanceM: number;
  remainingDurationS: number;
  isOffRoute?: boolean;
  isJoiningRoute?: boolean;
  offRouteDistanceM?: number;
  onRepeatVoice: () => void;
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
}> = ({ maneuverType, roundaboutExit, className = 'w-12 h-12' }) => {
  if (maneuverType === 'ROUNDABOUT') {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <svg
          viewBox="0 0 48 48"
          className="w-full h-full text-[#00E5FF]"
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
    CONTINUE: 0,
    MERGE: 15,
    SLIGHT_RIGHT: 38,
    KEEP_RIGHT: 35,
    EXIT: 45,
    TURN_RIGHT: 90,
    SHARP_RIGHT: 130,
    SLIGHT_LEFT: -38,
    KEEP_LEFT: -35,
    TURN_LEFT: -90,
    SHARP_LEFT: -130,
  };

  const angle = rotationByType[maneuverType] ?? 0;

  return (
    <svg
      viewBox="0 0 48 48"
      className={`${className} text-[#00E5FF]`}
      fill="none"
      stroke="currentColor"
      strokeWidth="4.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M24 43V25" />
      <g transform={`rotate(${angle} 24 25)`}>
        <path d="M24 25V7" />
        <polyline points="14 17 24 7 34 17" />
      </g>
    </svg>
  );
};

export const TurnByTurnHudBanner: React.FC<TurnByTurnHudBannerProps> = ({
  nextManeuver,
  followingManeuver,
  distanceToManeuverM,
  remainingDistanceM,
  remainingDurationS,
  isOffRoute = false,
  isJoiningRoute = false,
  offRouteDistanceM = 0,
  onRepeatVoice,
  onStopNavigation,
}) => {
  const formattedDist = formatHudDistance(distanceToManeuverM);
  const formattedTotalDist = formatHudDistance(remainingDistanceM);
  const formattedEta = formatRemainingDuration(remainingDurationS);

  return (
    <div
      style={{ backgroundColor: 'rgba(13, 19, 29, 0.85)' }}
      className="w-full max-h-[34dvh] landscape:max-h-[44dvh] rounded-3xl bg-[#0D131D]/85 backdrop-blur-md border-2 border-[#00E5FF]/75 shadow-[0_18px_45px_rgba(0,0,0,0.82)] overflow-hidden pointer-events-auto flex flex-col justify-between"
    >
      <div className="p-3 sm:p-3.5 max-h-[26dvh] flex items-center justify-between gap-2.5 min-h-0">
        <button
          type="button"
          onClick={onRepeatVoice}
          title="Tocar para repetir instrução de voz"
          className="flex-1 min-w-0 flex items-center gap-2.5 text-left active:opacity-80 transition-opacity"
        >
          <div
            style={{
              backgroundColor:
                isOffRoute || isJoiningRoute
                  ? 'rgba(41, 29, 10, 0.88)'
                  : 'rgba(10, 14, 20, 0.86)',
            }}
            className={`w-16 h-16 max-[380px]:w-14 max-[380px]:h-14 rounded-2xl border-2 flex items-center justify-center shrink-0 ${
              isOffRoute || isJoiningRoute
                ? 'bg-[#291D0A]/90 border-amber-400'
                : nextManeuver.type === 'ARRIVE'
                  ? 'bg-[#0C261E]/90 border-emerald-400'
                  : 'bg-[#0A0E14]/85 border-[#00E5FF]/65'
            }`}
          >
            <DynamicManeuverArrowSvg
              maneuverType={nextManeuver.type}
              roundaboutExit={nextManeuver.exitNumber}
              className="w-11 h-11 max-[380px]:w-10 max-[380px]:h-10"
            />
          </div>

          <div className="min-w-0 flex-1">
            {isOffRoute ? (
              <>
                <p className="text-base font-black text-amber-300 uppercase tracking-wide leading-tight">
                  Fora de Rota
                </p>
                <p className="text-xs font-bold text-slate-200 truncate mt-0.5 tabular-nums">
                  Desvio lateral: {Math.round(offRouteDistanceM)} m
                </p>
              </>
            ) : isJoiningRoute ? (
              <>
                <p className="text-base font-black text-amber-300 uppercase tracking-wide leading-tight">
                  Aproximação à Via
                </p>
                <p className="text-xs font-bold text-slate-200 truncate mt-0.5 tabular-nums">
                  Siga para a estrada · {formatHudDistance(offRouteDistanceM).value}{' '}
                  {formatHudDistance(offRouteDistanceM).unit}
                </p>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-[28px] sm:text-[34px] max-[380px]:text-2xl font-black tracking-tight text-[#00E5FF] leading-none">
                    {formattedDist.value}
                  </span>
                  <span className="text-sm sm:text-base font-black text-cyan-200">
                    {formattedDist.unit}
                  </span>
                </div>
                <p className="text-[13px] sm:text-[15px] font-black text-white truncate mt-1 leading-tight">
                  {nextManeuver.roadName || nextManeuver.instructionRaw}
                </p>
              </>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={onStopNavigation}
          aria-label="Terminar navegação"
          style={{ backgroundColor: '#2A1017' }}
          className="min-w-[48px] min-h-[48px] px-2 rounded-2xl bg-[#2A1017] active:bg-[#3A141E] border-2 border-[#FF2A4B]/85 text-rose-100 font-black text-xs uppercase tracking-wider active:scale-95 transition-all shrink-0 flex flex-col items-center justify-center leading-tight"
        >
          <span className="text-[#FF2A4B] text-xs leading-none">✕</span>
          <span className="text-[9px] mt-1">SAIR</span>
        </button>
      </div>

      {/* Barra Secundária: Depois + Restante Total + ETA */}
      <div
        style={{ backgroundColor: 'rgba(9, 13, 22, 0.86)' }}
        className="px-3 py-1.5 bg-[#090D16]/85 border-t border-slate-800/90 flex items-center justify-between gap-2 text-[11px] font-extrabold shrink-0"
      >
        <div className="flex items-center gap-1.5 text-slate-200 truncate">
          <span className="text-slate-400">Depois:</span>
          {followingManeuver ? (
            <>
              <DynamicManeuverArrowSvg
                maneuverType={followingManeuver.type}
                roundaboutExit={followingManeuver.exitNumber}
                className="w-3.5 h-3.5 shrink-0"
              />
              <span className="truncate">
                {followingManeuver.roadName || followingManeuver.instructionRaw}
              </span>
            </>
          ) : (
            <span className="text-emerald-400">Destino final à frente</span>
          )}
        </div>
        <span className="text-emerald-300 shrink-0 tabular-nums">
          {formattedTotalDist.value} {formattedTotalDist.unit} · {formattedEta}
        </span>
      </div>
    </div>
  );
};
