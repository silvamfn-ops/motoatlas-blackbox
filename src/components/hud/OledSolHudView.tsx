import React from 'react';
import { ManeuverStep, MapColorScheme, RideMode } from '../../types/state';
import { useTelemetrySelector } from '../../hooks/useTelemetrySelector';
import { rideStore } from '../../store/rideStore';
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
  onRepeatVoice: () => void;
  onExitMode: () => void;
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
  onRepeatVoice,
  onExitMode,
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
      : 'EM ROTA';

  const surfaceStyle: React.CSSProperties = isSol
    ? { backgroundColor: '#FFFFFF', color: '#000000' }
    : { backgroundColor: '#000000', color: '#FFFFFF' };

  const panelStyle: React.CSSProperties = isSol
    ? { backgroundColor: '#FFFFFF', borderColor: '#000000' }
    : { backgroundColor: '#05080D', borderColor: '#FFFFFF' };

  const corridorStyle: React.CSSProperties = isSol
    ? { backgroundColor: '#F8FAFC', borderColor: '#000000' }
    : { backgroundColor: '#0D131D', borderColor: '#334155' };

  const pillActiveClass = isSol
    ? 'bg-black text-white border-black'
    : 'bg-white text-black border-white';
  const pillIdleClass = isSol
    ? 'bg-white text-black border-black/40'
    : 'bg-[#0D131D] text-white border-white/40';
  const mutedTextClass = isSol ? 'text-neutral-700' : 'text-neutral-300';

  return (
    <div
      style={surfaceStyle}
      className="relative z-20 h-full w-full flex flex-col justify-between px-2.5 sm:px-3 pt-14 pb-2.5 gap-2 select-none overflow-hidden"
    >
      {/* Barra superior compacta de alternância OLED / Sol / Mapa 3D */}
      <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => rideStore.updateMapUi({ colorScheme: 'NOITE' })}
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-black uppercase tracking-wider active:scale-95 transition-all ${
              !isSol ? pillActiveClass : pillIdleClass
            }`}
          >
            OLED PRETO
          </button>
          <button
            type="button"
            onClick={() => rideStore.updateMapUi({ colorScheme: 'DIA' })}
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-black uppercase tracking-wider active:scale-95 transition-all ${
              isSol ? pillActiveClass : pillIdleClass
            }`}
          >
            SOL / LCD
          </button>
          <button
            type="button"
            onClick={onExitMode}
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-black uppercase tracking-wider active:scale-95 transition-all ${pillIdleClass}`}
          >
            MAPA 3D
          </button>
        </div>

        <button
          type="button"
          onClick={onRepeatVoice}
          className={`min-h-[40px] px-3 rounded-xl border text-[11px] font-black uppercase tracking-widest active:scale-95 transition-all ${pillIdleClass}`}
        >
          TOQUE = VOZ
        </button>
      </div>

      {/* Layout principal em 3 colunas (landscape: 3 colunas; portrait: empilhamento limpo sem overflow) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 landscape:grid-cols-[minmax(0,1.05fr)_minmax(0,0.85fr)_minmax(0,1fr)] gap-2.5 overflow-y-auto landscape:overflow-hidden">
        {/* Coluna Esquerda: Manobra + Faixas / Direção */}
        <button
          type="button"
          onClick={onRepeatVoice}
          style={panelStyle}
          className="min-h-[180px] landscape:h-full w-full rounded-[24px] border-2 p-3.5 flex flex-col justify-between text-left active:opacity-85 transition-opacity min-w-0"
        >
          <div className="flex items-baseline justify-between gap-2 tabular-nums">
            {isOffRoute ? (
              <span className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-amber-400">
                FORA DE ROTA
              </span>
            ) : isJoiningRoute ? (
              <span className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-amber-400">
                APROXIMAÇÃO
              </span>
            ) : rideMode === 'TURN_BY_TURN' && nextManeuver ? (
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl sm:text-5xl font-black leading-none tracking-tight">
                  {distMain.value}
                </span>
                <span className="text-lg font-black">{distMain.unit}</span>
              </div>
            ) : (
              <span className="text-2xl font-black uppercase tracking-tight">
                FREE-RIDE
              </span>
            )}
            <span className={`text-[10px] font-extrabold uppercase tracking-widest ${mutedTextClass}`}>
              {isSol ? 'SOL' : 'OLED'}
            </span>
          </div>

          <div className="flex-1 min-h-[76px] flex items-center justify-center my-1">
            {laneConfig ? (
              <div className="w-full max-w-[220px] grid grid-cols-3 gap-2 items-end h-20 px-2">
                {laneConfig.lanes.map((dir, idx) => {
                  const active = idx === laneConfig.activeIndex;
                  const strokeColor = active
                    ? '#00E5FF'
                    : isSol
                    ? '#94A3B8'
                    : '#64748B';
                  return (
                    <div
                      key={`${dir}-${idx}`}
                      className="flex flex-col items-center justify-end h-full border-r last:border-r-0 border-dashed border-slate-600/60 pb-1"
                    >
                      <svg
                        viewBox="0 0 36 56"
                        className="w-8 h-12"
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={active ? '4.5' : '3'}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {dir === 'LEFT' ? (
                          <path d="M24 52V28C24 18 18 13 8 13M15 6L8 13L15 20" />
                        ) : dir === 'RIGHT' ? (
                          <path d="M12 52V28C12 18 18 13 28 13M21 6L28 13L21 20" />
                        ) : (
                          <path d="M18 52V8M10 16L18 8L26 16" />
                        )}
                      </svg>
                    </div>
                  );
                })}
              </div>
            ) : rideMode === 'TURN_BY_TURN' && nextManeuver ? (
              <div
                className={`w-20 h-20 rounded-2xl border-2 flex items-center justify-center ${
                  isSol ? 'border-black' : 'border-white'
                }`}
              >
                <DynamicManeuverArrowSvg
                  maneuverType={nextManeuver.type}
                  roundaboutExit={nextManeuver.exitNumber}
                  className={`w-14 h-14 ${isSol ? '!text-black' : '!text-[#00E5FF]'}`}
                />
              </div>
            ) : (
              <div
                className={`px-4 py-2 rounded-2xl border-2 text-sm font-black uppercase tracking-widest ${
                  isSol ? 'border-black' : 'border-white'
                }`}
              >
                CONDUÇÃO LIVRE
              </div>
            )}
          </div>

          <p className="text-sm sm:text-base font-black truncate">
            {isOffRoute
              ? `Desvio lateral: ${Math.round(offRouteDistanceM)} m`
              : isJoiningRoute
              ? `Siga para a via · ${formatHudDistance(offRouteDistanceM).value} ${formatHudDistance(offRouteDistanceM).unit}`
              : rideMode === 'TURN_BY_TURN' && nextManeuver
              ? nextManeuver.roadName || nextManeuver.instructionRaw
              : roadBadgeText}
          </p>
        </button>

        {/* Coluna Central: Corredor Tático / Progresso de Rota */}
        <div
          style={corridorStyle}
          className="min-h-[160px] landscape:h-full w-full rounded-[24px] border-2 p-3 flex flex-col items-center justify-between min-w-0"
        >
          <div className="w-full flex items-center justify-center min-h-[28px]">
            {radar ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#2B0C14] border-2 border-[#FF2A4B] text-[#FF2A4B] text-[11px] font-black uppercase tabular-nums">
                <span>RADAR</span>
                <span>{radar.speedLimitKmh}</span>
                {radarDistFormatted && (
                  <span>
                    · {radarDistFormatted.value} {radarDistFormatted.unit}
                  </span>
                )}
              </span>
            ) : (
              <span className={`text-[10px] font-black uppercase tracking-widest ${mutedTextClass}`}>
                CORREDOR
              </span>
            )}
          </div>

          <div className="relative flex-1 w-full flex items-center justify-center py-2 min-h-[72px]">
            <div
              className={`relative w-3 h-full rounded-full overflow-visible ${
                isSol ? 'bg-black/15' : 'bg-white/15'
              }`}
            >
              <div
                style={{
                  height: `${Math.round(progressRatio * 100)}%`,
                  backgroundColor: '#00E5FF',
                }}
                className="absolute bottom-0 inset-x-0 rounded-full"
              />
              <div
                style={{ bottom: `calc(${Math.round(progressRatio * 100)}% - 10px)` }}
                className="absolute left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-[#00E5FF] border-[3px] border-black shadow-[0_0_12px_#00E5FF]"
              />
            </div>
          </div>

          <div
            className={`px-3 py-1 rounded-xl border text-xs font-black uppercase tracking-wider truncate max-w-full ${
              isSol
                ? 'bg-black text-white border-black'
                : 'bg-[#05080D] text-white border-white'
            }`}
          >
            {roadBadgeText}
          </div>
        </div>

        {/* Coluna Direita: Telemetria, Limite e Radares */}
        <div className="min-h-[180px] landscape:h-full w-full flex flex-col gap-2 min-w-0">
          <div
            style={panelStyle}
            className="flex-1 min-h-[96px] rounded-[24px] border-2 px-4 py-2.5 flex items-center justify-between gap-2"
          >
            <div className="flex items-baseline gap-2 tabular-nums">
              <span
                className={`text-5xl sm:text-6xl font-black leading-none tracking-tight ${
                  isOverLimit ? 'text-[#FF2A4B]' : ''
                }`}
              >
                {speedKmh}
              </span>
              <span className={`text-xs font-black uppercase ${mutedTextClass}`}>
                km/h
              </span>
            </div>

            {effectiveLimit !== null && (
              <div
                className={`w-11 h-11 rounded-full border-[4px] flex items-center justify-center text-sm font-black tabular-nums shrink-0 ${
                  isOverLimit
                    ? 'border-[#FF2A4B] bg-[#2B0C14] text-white'
                    : isSol
                    ? 'border-[#FF2A4B] bg-white text-black'
                    : 'border-[#FF2A4B] bg-black text-white'
                }`}
              >
                {effectiveLimit}
              </div>
            )}
          </div>

          <div
            style={panelStyle}
            className="rounded-2xl border border-dashed px-3 py-2 text-center text-[11px] font-black uppercase tracking-wider shrink-0"
          >
            {radar
              ? `RADAR ${radar.speedLimitKmh} KM/H · ${radarDistFormatted?.value ?? ''} ${radarDistFormatted?.unit ?? ''}`
              : avgSpeedZone
              ? `VEL. MÉDIA LIM. ${avgSpeedZone.speedLimitKmh} KM/H`
              : 'RADAR / TRÂNSITO OK'}
          </div>

          <div
            style={panelStyle}
            className="rounded-2xl border-2 px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-black shrink-0"
          >
            <span className="truncate">
              <span className={mutedTextClass}>Depois: </span>
              {followingManeuver?.roadName ||
                followingManeuver?.instructionRaw ||
                roadBadgeText}
            </span>
            <span className="shrink-0 tabular-nums">
              {rideMode === 'TURN_BY_TURN'
                ? `${distTotal.value} ${distTotal.unit} · ${etaText}`
                : 'LIVE'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
