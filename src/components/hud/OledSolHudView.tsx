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

function resolveLaneGuidance(maneuver: ManeuverStep | null): {
  lanes: LaneDirection[];
  activeIndex: number;
  isRoundabout: boolean;
  exitNumber: number;
} | null {
  if (!maneuver) return null;
  const typeStr = String(maneuver.type || '');
  const isRoundabout = typeStr.includes('ROUNDABOUT') || typeStr.includes('ROTARY');
  const exitNumber =
    typeof maneuver.exitNumber === 'number' && maneuver.exitNumber > 0
      ? maneuver.exitNumber
      : 2;

  if (isRoundabout) {
    return {
      lanes: ['STRAIGHT', 'RIGHT'],
      activeIndex: exitNumber >= 3 ? 0 : 1,
      isRoundabout: true,
      exitNumber,
    };
  }

  switch (maneuver.type) {
    case 'TURN_LEFT':
    case 'SHARP_LEFT':
    case 'SLIGHT_LEFT':
    case 'KEEP_LEFT':
      return { lanes: ['STRAIGHT', 'STRAIGHT', 'LEFT'], activeIndex: 2, isRoundabout: false, exitNumber };
    case 'TURN_RIGHT':
    case 'SHARP_RIGHT':
    case 'SLIGHT_RIGHT':
    case 'KEEP_RIGHT':
    case 'EXIT':
      return { lanes: ['STRAIGHT', 'STRAIGHT', 'RIGHT'], activeIndex: 2, isRoundabout: false, exitNumber };
    case 'MERGE':
      return { lanes: ['LEFT', 'STRAIGHT', 'RIGHT'], activeIndex: 1, isRoundabout: false, exitNumber };
    default:
      return { lanes: ['STRAIGHT', 'STRAIGHT', 'STRAIGHT'], activeIndex: 1, isRoundabout: false, exitNumber };
  }
}

function RoundaboutGuidanceSvg({
  exitNumber,
  accentColor,
  mutedColor,
}: {
  exitNumber: number;
  accentColor: string;
  mutedColor: string;
}) {
  // Ângulo da saída escolhida em relação à entrada inferior (0° = baixo, 90° = direita, 180° = topo, 270° = esquerda)
  const exitAngles = [0, 75, 180, 265, 315];
  const exitDeg = exitAngles[Math.min(Math.max(exitNumber, 1), exitAngles.length - 1)];
  const rad = ((exitDeg - 90) * Math.PI) / 180;
  const cx = 100;
  const cy = 96;
  const r = 42;
  const ex = cx + Math.cos(rad) * (r + 36);
  const ey = cy + Math.sin(rad) * (r + 36);

  return (
    <svg viewBox="0 0 200 196" className="w-40 h-40 sm:w-44 sm:h-44" fill="none">
      {/* Anel completo da rotunda em cinzento claro */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        stroke={mutedColor}
        strokeWidth="12"
        strokeOpacity="0.45"
      />
      {/* Saídas secundárias em cinzento claro */}
      <path d="M100 54V16" stroke={mutedColor} strokeWidth="9" strokeLinecap="round" strokeOpacity="0.4" />
      <path d="M142 96H178" stroke={mutedColor} strokeWidth="9" strokeLinecap="round" strokeOpacity="0.4" />
      <path d="M58 96H22" stroke={mutedColor} strokeWidth="9" strokeLinecap="round" strokeOpacity="0.4" />

      {/* Aproximação inferior (via a seguir) */}
      <path
        d="M100 184V138"
        stroke={accentColor}
        strokeWidth="12"
        strokeLinecap="round"
      />
      {/* Arco percorrido na rotunda até à saída */}
      <path
        d={
          exitDeg <= 90
            ? 'M100 138 A42 42 0 0 0 142 96'
            : exitDeg <= 180
            ? 'M100 138 A42 42 0 0 0 100 54'
            : 'M100 138 A42 42 0 1 1 58 96'
        }
        stroke={accentColor}
        strokeWidth="12"
        strokeLinecap="round"
      />
      {/* Saída ativa destacada */}
      <line
        x1={cx + Math.cos(rad) * r}
        y1={cy + Math.sin(rad) * r}
        x2={ex}
        y2={ey}
        stroke={accentColor}
        strokeWidth="12"
        strokeLinecap="round"
      />
      <circle cx={ex} cy={ey} r="8" fill={accentColor} />
      <text
        x={cx}
        y={cy + 8}
        textAnchor="middle"
        fill={accentColor}
        fontSize="24"
        fontWeight="900"
      >
        {exitNumber}ª
      </text>
    </svg>
  );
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

  const isOverLimit = effectiveLimit !== null && speedKmh > effectiveLimit + 3;

  const totalDistSafe = Math.max(remainingDistanceM, distanceToManeuverM, 1);
  const progressRatio =
    rideMode === 'TURN_BY_TURN'
      ? Math.max(0.08, Math.min(0.92, 1 - distanceToManeuverM / totalDistSafe))
      : 0.5;

  const radarDistFormatted = radar ? formatHudDistance(radar.distanceM) : null;

  const laneGuidance =
    rideMode === 'TURN_BY_TURN' && !isOffRoute && !isJoiningRoute
      ? resolveLaneGuidance(nextManeuver)
      : null;

  const roadBadgeText =
    currentRoadName && currentRoadName.trim().length > 0
      ? currentRoadName.trim()
      : rideMode === 'FREE_RIDE'
      ? 'FREE-RIDE'
      : 'EN 120';

  const fg = isSol ? '#000000' : '#FFFFFF';
  const bg = isSol ? '#FFFFFF' : '#000000';
  const mutedFg = isSol ? '#64748B' : '#CBD5E1';
  const dividerColor = isSol ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.14)';
  const accentColor = isSol ? '#0284C7' : '#00E5FF';

  return (
    <div
      style={{ backgroundColor: bg, color: fg }}
      className="relative z-20 h-full w-full grid grid-cols-[minmax(156px,26vw)_1fr_214px] sm:grid-cols-[minmax(170px,26vw)_1fr_230px] select-none overflow-hidden"
    >
      {/* Coluna 1: Distância gigante + Seta / Vias / Rotunda */}
      <button
        type="button"
        onClick={onRepeatVoice}
        style={{ borderColor: dividerColor }}
        className="h-full flex flex-col justify-between px-4 pt-14 pb-4 border-r text-left active:opacity-80 transition-opacity min-w-0"
      >
        <div className="tabular-nums leading-none">
          {isOffRoute ? (
            <div className="text-2xl sm:text-3xl font-black uppercase text-amber-400">
              FORA DE ROTA
            </div>
          ) : isJoiningRoute ? (
            <div className="text-2xl sm:text-3xl font-black uppercase text-amber-400">
              APROXIMAÇÃO
            </div>
          ) : rideMode === 'TURN_BY_TURN' && nextManeuver ? (
            <div className="flex flex-col">
              <span className="text-6xl sm:text-7xl font-black tracking-tighter">
                {distMain.value}
              </span>
              <span style={{ color: mutedFg }} className="text-xl font-bold lowercase">
                {distMain.unit}
              </span>
            </div>
          ) : (
            <div className="text-3xl font-black uppercase">FREE-RIDE</div>
          )}
        </div>

        <div className="flex-1 flex items-center justify-center min-h-0 my-1">
          {laneGuidance?.isRoundabout ? (
            <RoundaboutGuidanceSvg
              exitNumber={laneGuidance.exitNumber}
              accentColor={accentColor}
              mutedColor={mutedFg}
            />
          ) : laneGuidance ? (
            <div className="w-full h-full max-h-[190px] grid grid-cols-3 gap-2 items-end px-1">
              {laneGuidance.lanes.map((dir, idx) => {
                const active = idx === laneGuidance.activeIndex;
                const stroke = active ? accentColor : mutedFg;
                return (
                  <div
                    key={`${dir}-${idx}`}
                    className="relative flex flex-col items-center justify-end h-full"
                  >
                    {idx < laneGuidance.lanes.length - 1 && (
                      <div
                        style={{ borderColor: dividerColor }}
                        className="absolute right-[-5px] top-2 bottom-0 border-r-2 border-dashed"
                      />
                    )}
                    <svg
                      viewBox="0 0 44 110"
                      className="w-12 h-28 sm:w-14 sm:h-36"
                      fill="none"
                      stroke={stroke}
                      strokeWidth={active ? '7' : '4.5'}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={active ? 1 : 0.55}
                    >
                      {dir === 'LEFT' ? (
                        <path d="M28 104V58C28 38 20 28 8 28M17 17L8 28L17 39" />
                      ) : dir === 'RIGHT' ? (
                        <path d="M16 104V58C16 38 24 28 36 28M27 17L36 28L27 39" />
                      ) : (
                        <path d="M22 104V14M11 26L22 14L33 26" />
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
          className="text-xs font-extrabold truncate"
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

      {/* Coluna 2: Mapa central a preencher toda a altura (sem molduras/barras azuis) */}
      <div
        style={{ borderColor: dividerColor }}
        className="relative h-full w-full border-r overflow-hidden min-w-0"
      >
        {mapSlot ? (
          <div className="absolute inset-0 h-full w-full pointer-events-none">{mapSlot}</div>
        ) : null}

        {/* Eixo discreto de progresso/radar na margem direita do mapa */}
        <div className="pointer-events-none absolute right-2.5 top-14 bottom-12 w-1.5 rounded-full bg-white/15 overflow-hidden">
          <div
            style={{
              height: `${Math.round(progressRatio * 100)}%`,
              backgroundColor: radar ? '#FF2A4B' : '#00E5FF',
            }}
            className="absolute bottom-0 inset-x-0 rounded-full"
          />
        </div>

        {/* Etiqueta da estrada atual em baixo ao centro */}
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/75 border border-white/15 text-xs font-black tracking-widest uppercase text-white whitespace-nowrap">
          {roadBadgeText}
        </div>
      </div>

      {/* Coluna 3: Velocidade, Sinal de Limite, Radar/Trânsito e ETA */}
      <div className="h-full flex flex-col justify-between px-4 pt-14 pb-4 min-w-0">
        <div className="flex items-start justify-between gap-2 tabular-nums">
          <div className="flex flex-col leading-none">
            <span
              className={`text-6xl sm:text-7xl font-black tracking-tighter ${
                isOverLimit ? 'text-[#FF2A4B]' : ''
              }`}
            >
              {speedKmh}
            </span>
            <span style={{ color: mutedFg }} className="text-sm font-bold lowercase mt-1">
              km/h
            </span>
          </div>

          {effectiveLimit !== null && (
            <div
              style={{
                backgroundColor: isSol ? '#FFFFFF' : '#0A0E14',
                color: isOverLimit ? '#FF2A4B' : isSol ? '#000000' : '#FFFFFF',
              }}
              className="w-14 h-14 rounded-full border-[5px] border-[#FF2A4B] flex items-center justify-center text-xl font-black tabular-nums shrink-0 shadow-lg"
            >
              {effectiveLimit}
            </div>
          )}
        </div>

        <div className="space-y-1.5 tabular-nums border-t pt-2.5" style={{ borderColor: dividerColor }}>
          <div
            style={{ color: radar ? '#FF2A4B' : mutedFg }}
            className="text-[11px] font-black uppercase tracking-widest truncate"
          >
            {radar
              ? `RADAR ${radar.speedLimitKmh}${
                  radarDistFormatted ? ` · ${radarDistFormatted.value} ${radarDistFormatted.unit}` : ''
                }`
              : avgSpeedZone
              ? `VEL. MÉDIA ${avgSpeedZone.speedLimitKmh} KM/H`
              : 'RADAR / TRÂNSITO'}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
            <span style={{ color: mutedFg }} className="truncate">
              {followingManeuver?.roadName || roadBadgeText}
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
  );
};
