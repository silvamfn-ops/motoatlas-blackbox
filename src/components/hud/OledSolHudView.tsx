import React from 'react';
import { ManeuverStep, MapColorScheme, RideMode } from '../../types/state';
import { useTelemetrySelector } from '../../hooks/useTelemetrySelector';
import {
  DynamicManeuverArrowSvg,
  formatHudDistance,
  formatRemainingDuration,
} from './TurnByTurnHudBanner';

interface OledSolHudViewProps {
  colorScheme: MapColorScheme;
  rideMode: RideMode;
  nextManeuver: ManeuverStep | null;
  followingManeuver: ManeuverStep | null;
  distanceToManeuverM: number;
  remainingDistanceM: number;
  remainingDurationS: number;
  isOffRoute: boolean;
  isJoiningRoute?: boolean;
  offRouteDistanceM: number;
  currentRoadName: string;
  mapSlot?: React.ReactNode;
  onRepeatVoice: () => void;
}

type LaneDirection = 'LEFT' | 'STRAIGHT' | 'RIGHT';

function resolveLaneHighlight(maneuver: ManeuverStep | null): {
  lanes: LaneDirection[];
  activeIndex: number;
} | null {
  if (!maneuver) return null;
  switch (maneuver.type) {
    case 'TURN_LEFT':
    case 'SHARP_LEFT':
    case 'SLIGHT_LEFT':
    case 'KEEP_LEFT':
      return { lanes: ['LEFT', 'STRAIGHT', 'STRAIGHT'], activeIndex: 0 };
    case 'TURN_RIGHT':
    case 'SHARP_RIGHT':
    case 'SLIGHT_RIGHT':
    case 'KEEP_RIGHT':
    case 'EXIT':
      return { lanes: ['STRAIGHT', 'STRAIGHT', 'RIGHT'], activeIndex: 2 };
    case 'MERGE':
      return { lanes: ['LEFT', 'STRAIGHT', 'RIGHT'], activeIndex: 1 };
    default:
      return null;
  }
}

export const OledSolHudView: React.FC<OledSolHudViewProps> = ({
  colorScheme,
  rideMode,
  nextManeuver,
  followingManeuver,
  distanceToManeuverM,
  remainingDistanceM,
  remainingDurationS,
  isOffRoute,
  isJoiningRoute = false,
  offRouteDistanceM,
  currentRoadName,
  mapSlot,
  onRepeatVoice,
}) => {
  const speedKmh = useTelemetrySelector((f) => Math.round(f.speedKmh), 250);
  const radar = useTelemetrySelector((f) => f.activeRadarWarning, 250);
  const roadLimit = useTelemetrySelector((f) => f.currentSpeedLimitKmh, 500);
  const avgSpeedZone = useTelemetrySelector((f) => f.averageSpeedZone, 500);

  const isSol = colorScheme === 'DIA';

  const distMain = formatHudDistance(distanceToManeuverM);
  const distTotal = formatHudDistance(remainingDistanceM);
  const etaText = formatRemainingDuration(remainingDurationS);

  const effectiveLimit =
    typeof radar?.speedLimitKmh === 'number' && radar.speedLimitKmh > 0
      ? radar.speedLimitKmh
      : typeof roadLimit === 'number' && roadLimit > 0
      ? roadLimit
      : null;

  const isOverLimit =
    effectiveLimit !== null && speedKmh > effectiveLimit + 3;

  const totalDistSafe = Math.max(remainingDistanceM, distanceToManeuverM, 1);
  const progressRatio =
    rideMode === 'TURN_BY_TURN'
      ? Math.max(0.08, Math.min(0.92, 1 - distanceToManeuverM / totalDistSafe))
      : 0.5;

  const radarDistFormatted = radar
    ? formatHudDistance(radar.distanceM)
    : null;

  const laneConfig =
    rideMode === 'TURN_BY_TURN' && !isOffRoute && !isJoiningRoute
      ? resolveLaneHighlight(nextManeuver)
      : null;

  const roadBadgeText =
    currentRoadName && currentRoadName.trim().length > 0
      ? currentRoadName.trim()
      : rideMode === 'FREE_RIDE'
      ? 'FREE-RIDE'
      : 'EN 120';

  const fg = isSol ? '#000000' : '#FFFFFF';
  const bg = isSol ? '#FFFFFF' : '#000000';
  const mutedFg = isSol ? '#475569' : '#94A3B8';
  const railColor = isSol ? '#CBD5E1' : '#334155';
  const dividerColor = isSol ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)';

  const pillActive = isSol
    ? 'bg-black text-white'
    : 'bg-white text-black';
  const pillIdle = isSol
    ? 'text-black/75 hover:text-black'
    : 'text-white/75 hover:text-white';

  return (
    <div
      style={{ backgroundColor: bg, color: fg }}
      className="relative z-20 h-full w-full flex flex-col px-3 sm:px-5 pt-14 pb-5 select-none overflow-hidden"
    >


      {/* 3 colunas abertas, sem caixas nem bordas */}
      <div
        style={{ borderColor: dividerColor }}
        className="flex-1 min-h-0 grid grid-cols-1 landscape:grid-cols-[minmax(0,1.05fr)_minmax(0,0.9fr)_minmax(0,1fr)] items-stretch border-t"
      >
        {/* Coluna 1: Distância + Faixas / Seta */}
        <button
          type="button"
          onClick={onRepeatVoice}
          style={{ borderColor: dividerColor }}
          className="flex flex-col justify-between py-4 px-2 sm:px-4 text-left landscape:border-r active:opacity-75 transition-opacity min-w-0"
        >
          <div className="tabular-nums">
            {isOffRoute ? (
              <div className="text-3xl sm:text-4xl font-black uppercase tracking-tight text-amber-400">
                FORA DE ROTA
              </div>
            ) : isJoiningRoute ? (
              <div className="text-3xl sm:text-4xl font-black uppercase tracking-tight text-amber-400">
                APROXIMAÇÃO
              </div>
            ) : rideMode === 'TURN_BY_TURN' && nextManeuver ? (
              <div className="flex items-baseline gap-2">
                <span className="text-6xl sm:text-7xl font-black leading-none tracking-tighter">
                  {distMain.value}
                </span>
                <span
                  style={{ color: mutedFg }}
                  className="text-2xl font-bold lowercase"
                >
                  {distMain.unit}
                </span>
              </div>
            ) : (
              <div className="text-4xl font-black uppercase tracking-tight">
                FREE-RIDE
              </div>
            )}
          </div>

          <div className="flex-1 flex items-center justify-center my-2 min-h-[84px]">
            {laneConfig ? (
              <div className="w-full max-w-[270px] grid grid-cols-3 gap-3 items-end h-36 px-2">
                {laneConfig.lanes.map((dir, idx) => {
                  const active = idx === laneConfig.activeIndex;
                  const stroke = active ? '#00E5FF' : mutedFg;
                  return (
                    <div
                      key={`${dir}-${idx}`}
                      className="flex flex-col items-center justify-end h-full"
                    >
                      <svg
                        viewBox="0 0 36 68"
                        className="w-12 h-32"
                        fill="none"
                        stroke={stroke}
                        strokeWidth={active ? '5.5' : '3.8'}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {dir === 'LEFT' ? (
                          <path d="M24 64V36C24 23 18 17 7 17M15 9L7 17L15 25" />
                        ) : dir === 'RIGHT' ? (
                          <path d="M12 64V36C12 23 18 17 29 17M21 9L29 17L21 25" />
                        ) : (
                          <path d="M18 64V10M9 19L18 10L27 19" />
                        )}
                      </svg>
                    </div>
                  );
                })}
              </div>
            ) : rideMode === 'TURN_BY_TURN' && nextManeuver ? (
              <DynamicManeuverArrowSvg
                maneuverType={nextManeuver.type}
                roundaboutExit={nextManeuver.exitNumber}
                className={`w-36 h-36 sm:w-44 sm:h-44 ${isSol ? '!text-black' : '!text-[#00E5FF]'}`}
              />
            ) : null}
          </div>

          <div
            style={{ color: mutedFg }}
            className="text-sm font-bold truncate text-center landscape:text-left"
          >
            {isOffRoute
              ? `Desvio ${Math.round(offRouteDistanceM)} m`
              : isJoiningRoute
              ? `Via a ${formatHudDistance(offRouteDistanceM).value} ${formatHudDistance(offRouteDistanceM).unit}`
              : rideMode === 'TURN_BY_TURN' && nextManeuver
              ? nextManeuver.roadName || nextManeuver.instructionRaw
              : roadBadgeText}
          </div>
        </button>

        {/* Coluna 2: Mapa central adaptado (reutiliza o mapa ativo sem duplicar MapLibre) */}
        <div
          style={{ borderColor: dividerColor }}
          className="relative flex flex-col items-center justify-between py-3 px-3 landscape:border-r min-w-0 min-h-0"
        >
          <div className="h-7 flex items-center justify-center shrink-0">
            {radar ? (
              <span className="text-xs font-black tracking-wider text-[#FF2A4B] tabular-nums">
                RADAR {radar.speedLimitKmh}
                {radarDistFormatted ? ` · ${radarDistFormatted.value} ${radarDistFormatted.unit}` : ''}
              </span>
            ) : (
              <span
                style={{ color: mutedFg }}
                className="text-[11px] font-extrabold uppercase tracking-widest"
              >
                BIRD VIEW · OLED
              </span>
            )}
          </div>

          <div
            style={{
              borderColor: isSol ? 'rgba(0,0,0,0.22)' : 'rgba(0,229,255,0.35)',
              backgroundColor: isSol ? '#F8FAFC' : '#05080F',
            }}
            className="relative flex-1 w-full min-h-[140px] my-1.5 rounded-2xl border overflow-hidden shadow-inner"
          >
            {mapSlot ? (
              <div className="absolute inset-0">
                {mapSlot}
                <div
                  aria-hidden="true"
                  style={{
                    background: isSol
                      ? 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 24%, rgba(255,255,255,0) 76%, rgba(255,255,255,0.35) 100%)'
                      : 'linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.08) 26%, rgba(0,0,0,0.08) 74%, rgba(0,0,0,0.55) 100%)',
                  }}
                  className="pointer-events-none absolute inset-0"
                />
              </div>
            ) : (
              <div className="h-full w-full flex items-center justify-center">
                <div
                  style={{ backgroundColor: railColor }}
                  className="relative w-1.5 h-3/4 rounded-full"
                >
                  <div
                    style={{
                      height: `${Math.round(progressRatio * 100)}%`,
                      backgroundColor: '#00E5FF',
                    }}
                    className="absolute bottom-0 inset-x-0 rounded-full"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="text-sm font-black tracking-widest uppercase truncate max-w-full shrink-0">
            {roadBadgeText}
          </div>
        </div>

        {/* Coluna 3: Velocidade, Limite e Radar/Trânsito */}
        <div className="flex flex-col justify-between py-3 px-2 sm:px-5 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span
                className={`text-5xl sm:text-6xl font-black leading-none tracking-tighter ${
                  isOverLimit ? 'text-[#FF2A4B]' : ''
                }`}
              >
                {speedKmh}
              </span>
              <span
                style={{ color: mutedFg }}
                className="text-base font-bold lowercase"
              >
                km/h
              </span>
            </div>

            {effectiveLimit !== null && (
              <div
                style={{
                  backgroundColor: bg,
                  color: isOverLimit ? '#FF2A4B' : fg,
                }}
                className="w-11 h-11 rounded-full border-[4px] border-[#FF2A4B] flex items-center justify-center text-sm font-black tabular-nums shrink-0"
              >
                {effectiveLimit}
              </div>
            )}
          </div>

          <div className="space-y-1.5 tabular-nums">
            <div
              style={{ color: mutedFg }}
              className="text-[11px] font-extrabold uppercase tracking-widest"
            >
              {radar
                ? `RADAR ${radar.speedLimitKmh} KM/H`
                : avgSpeedZone
                ? `VEL. MÉDIA ${avgSpeedZone.speedLimitKmh} KM/H`
                : 'RADAR / TRÂNSITO'}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] font-bold leading-tight">
              <span style={{ color: mutedFg }} className="truncate">
                {followingManeuver?.roadName ||
                  followingManeuver?.instructionRaw ||
                  roadBadgeText}
              </span>
              {rideMode === 'TURN_BY_TURN' && (
                <span className="shrink-0">
                  {distTotal.value} {distTotal.unit} · {etaText}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
