import React from 'react';
import { useTelemetrySelector } from '../../hooks/useTelemetrySelector';
import { rideStore, useRideStore } from '../../store/rideStore';
import { ManeuverStep, ManeuverType, MapColorScheme, RideMode } from '../../types/state';

interface OledSolHudViewProps {
  colorScheme: MapColorScheme;
  rideMode: RideMode;
  nextManeuver: ManeuverStep | null;
  followingManeuver: ManeuverStep | null;
  distanceToManeuverM: number;
  remainingDistanceM: number;
  remainingDurationS: number;
  isOffRoute: boolean;
  isJoiningRoute: boolean;
  offRouteDistanceM: number;
  currentRoadName: string;
  onRepeatVoice: () => void;
}

function formatDistance(meters: number): { value: string; unit: string } {
  if (!Number.isFinite(meters) || meters <= 0) return { value: '0', unit: 'm' };
  if (meters >= 1000) {
    return { value: (meters / 1000).toFixed(1), unit: 'km' };
  }
  return { value: `${Math.round(meters / 10) * 10}`, unit: 'm' };
}

function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--';
  const totalMin = Math.round(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function renderManeuverArrow(type: ManeuverType | undefined, color: string) {
  const strokeProps = {
    stroke: color,
    strokeWidth: 7.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  switch (type) {
    case 'TURN_LEFT':
    case 'SHARP_LEFT':
      return (
        <svg viewBox="0 0 96 96" className="w-24 h-24 sm:w-28 sm:h-28">
          <path d="M58 78V44H24" {...strokeProps} />
          <path d="M38 30L22 44L38 58" {...strokeProps} />
        </svg>
      );
    case 'TURN_RIGHT':
    case 'SHARP_RIGHT':
      return (
        <svg viewBox="0 0 96 96" className="w-24 h-24 sm:w-28 sm:h-28">
          <path d="M38 78V44H72" {...strokeProps} />
          <path d="M58 30L74 44L58 58" {...strokeProps} />
        </svg>
      );
    case 'SLIGHT_LEFT':
    case 'KEEP_LEFT':
      return (
        <svg viewBox="0 0 96 96" className="w-24 h-24 sm:w-28 sm:h-28">
          <path d="M56 80L32 22" {...strokeProps} />
          <path d="M24 42L31 20L52 29" {...strokeProps} />
        </svg>
      );
    case 'SLIGHT_RIGHT':
    case 'KEEP_RIGHT':
      return (
        <svg viewBox="0 0 96 96" className="w-24 h-24 sm:w-28 sm:h-28">
          <path d="M40 80L64 22" {...strokeProps} />
          <path d="M44 29L65 20L72 42" {...strokeProps} />
        </svg>
      );
    case 'ROUNDABOUT':
      return (
        <svg viewBox="0 0 96 96" className="w-24 h-24 sm:w-28 sm:h-28">
          <circle cx="48" cy="44" r="18" {...strokeProps} />
          <path d="M48 82V62" {...strokeProps} />
          <path d="M48 26V12" {...strokeProps} />
          <path d="M38 20L48 10L58 20" {...strokeProps} />
        </svg>
      );
    case 'UTURN':
      return (
        <svg viewBox="0 0 96 96" className="w-24 h-24 sm:w-28 sm:h-28">
          <path d="M64 80V40a18 18 0 0 0-36 0v14" {...strokeProps} />
          <path d="M16 42L28 56L40 42" {...strokeProps} />
        </svg>
      );
    case 'ARRIVE':
      return (
        <svg viewBox="0 0 96 96" className="w-24 h-24 sm:w-28 sm:h-28">
          <circle cx="48" cy="48" r="22" {...strokeProps} />
          <circle cx="48" cy="48" r="7" fill={color} />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 96 96" className="w-24 h-24 sm:w-28 sm:h-28">
          <path d="M48 80V18" {...strokeProps} />
          <path d="M26 40L48 16L70 40" {...strokeProps} />
        </svg>
      );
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
  isJoiningRoute,
  offRouteDistanceM,
  currentRoadName,
  onRepeatVoice,
}) => {
  const speedKmh = useTelemetrySelector((f) => Math.round(f.speedKmh || 0), 250);
  const speedLimitKmh = useTelemetrySelector((f) => f.currentSpeedLimitKmh, 500);
  const radar = useTelemetrySelector((f) => f.activeRadarWarning, 500);
  const avgSpeedZone = useTelemetrySelector((f) => f.averageSpeedZone, 500);
  const activeSafetyAlert = useRideStore((s) => s.activeSafetyAlert);

  const isDay = colorScheme === 'DIA';
  const bg = isDay ? '#FFFFFF' : '#000000';
  const fg = isDay ? '#0A0E14' : '#FFFFFF';
  const mutedFg = isDay ? '#334155' : '#CBD5E1';
  const divider = isDay ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.16)';
  const accent = '#00E5FF';

  const effectiveLimit = avgSpeedZone?.speedLimitKmh ?? radar?.speedLimitKmh ?? speedLimitKmh ?? null;
  const isOverLimit = effectiveLimit !== null && speedKmh > effectiveLimit;

  const distNext = formatDistance(distanceToManeuverM);
  const distTotal = formatDistance(remainingDistanceM);
  const etaText = formatEta(remainingDurationS);

  const isApproach =
    rideMode === 'TURN_BY_TURN' &&
    !isOffRoute &&
    !isJoiningRoute &&
    distanceToManeuverM > 0 &&
    distanceToManeuverM <= 250;

  const corridorProgress =
    rideMode === 'TURN_BY_TURN' && remainingDistanceM > 0
      ? Math.max(0.08, Math.min(0.92, 1 - distanceToManeuverM / Math.max(distanceToManeuverM, 1200)))
      : 0.45;

  const roadBadgeText = currentRoadName || nextManeuver?.roadName || 'VIA ATUAL';

  const statusText = radar
    ? `RADAR ${radar.speedLimitKmh} KM/H`
    : avgSpeedZone
    ? `VEL. MÉDIA ${avgSpeedZone.speedLimitKmh} KM/H`
    : activeSafetyAlert?.title
    ? activeSafetyAlert.title.toUpperCase()
    : 'RADAR / TRÂNSITO';

  const secondaryRoadText =
    followingManeuver?.roadName ||
    followingManeuver?.instructionRaw ||
    roadBadgeText;

  return (
    <section
      aria-label="HUD OLED / Sol de 3 Colunas"
      style={{ backgroundColor: bg, color: fg }}
      className="fixed inset-0 z-20 flex flex-col w-full h-full overflow-hidden select-none"
    >
      {/* Grelha principal de 3 colunas conforme o esquema */}
      <div
        className="flex-1 min-h-0 w-full grid grid-cols-[31%_24%_45%] portrait:grid-cols-1 portrait:grid-rows-[42%_18%_40%]"
        style={{
          paddingTop: 'max(54px, calc(env(safe-area-inset-top) + 42px))',
          paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
          paddingLeft: 'max(10px, env(safe-area-inset-left))',
          paddingRight: 'max(10px, env(safe-area-inset-right))',
        }}
      >
        {/* Coluna 1 (Esquerda): Manobra + Distância + Seta */}
        <button
          type="button"
          onClick={onRepeatVoice}
          title="Repetir instrução de voz"
          style={{ borderColor: divider }}
          className="flex flex-col justify-between items-center text-center px-3 py-2 border-r portrait:border-r-0 portrait:border-b min-w-0 active:opacity-80"
        >
          <div className="w-full flex flex-col items-center justify-center min-h-[58px]">
            {isOffRoute ? (
              <span className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#FF2A4B]">
                FORA DE ROTA
              </span>
            ) : isJoiningRoute ? (
              <span className="text-lg sm:text-xl font-black uppercase tracking-tight text-[#00B8D9]">
                A ENTRAR NA ROTA
              </span>
            ) : rideMode === 'FREE_RIDE' ? (
              <span className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#00B8D9]">
                FREE RIDE
              </span>
            ) : isApproach ? (
              <span className="text-xl sm:text-2xl font-black uppercase tracking-wider text-amber-500">
                APROXIMAÇÃO
              </span>
            ) : (
              <div className="flex items-baseline justify-center gap-1.5 tabular-nums">
                <span className="text-4xl sm:text-5xl font-black leading-none tracking-tight">
                  {distNext.value}
                </span>
                <span style={{ color: mutedFg }} className="text-lg font-extrabold">
                  {distNext.unit}
                </span>
              </div>
            )}
          </div>

          <div className="flex-1 flex items-center justify-center min-h-0">
            {renderManeuverArrow(
              isOffRoute ? 'UTURN' : nextManeuver?.type,
              isOffRoute ? '#FF2A4B' : fg
            )}
          </div>

          <div
            style={{ color: mutedFg }}
            className="w-full text-xs sm:text-sm font-bold truncate"
          >
            {isOffRoute
              ? `Desvio de ${Math.round(offRouteDistanceM)} m`
              : nextManeuver?.instructionRaw || roadBadgeText}
          </div>
        </button>

        {/* Coluna 2 (Centro): Linha / Corredor da Rota */}
        <div
          style={{ borderColor: divider }}
          className="relative flex flex-col items-center justify-between py-3 px-2 border-r portrait:border-r-0 portrait:border-b min-w-0"
        >
          <span
            style={{ color: mutedFg }}
            className="text-[10px] font-black uppercase tracking-widest truncate max-w-full"
          >
            {roadBadgeText}
          </span>

          <div className="relative flex-1 w-full flex items-center justify-center min-h-[84px] portrait:min-h-0 portrait:h-full">
            {/* Linha vertical em landscape / horizontal em portrait */}
            <div
              style={{ backgroundColor: accent }}
              className="w-1.5 h-[82%] rounded-full portrait:w-[82%] portrait:h-1.5"
            />
            <div
              style={{
                backgroundColor: accent,
                boxShadow: `0 0 14px ${accent}`,
                top: `${Math.round((1 - corridorProgress) * 82 + 9)}%`,
              }}
              className="w-4 h-4 rounded-full absolute -translate-y-1/2 portrait:translate-y-0 portrait:-translate-x-1/2 portrait:top-auto"
            />
          </div>

          <button
            type="button"
            onClick={() => rideStore.triggerMapRecenter()}
            style={{ color: mutedFg }}
            className="text-[10px] font-extrabold uppercase tracking-wider truncate max-w-full"
          >
            CORREDOR
          </button>
        </div>

        {/* Coluna 3 (Direita): Dividida em 2 linhas — Topo (Velocidade + Limite) / Base (Radar & Via) */}
        <div className="grid grid-rows-[1.25fr_0.75fr] min-h-0 min-w-0">
          {/* Metade superior: Velocidade e sinal de limite */}
          <div
            style={{ borderColor: divider }}
            className="flex items-center justify-between gap-3 px-4 py-2 border-b min-w-0"
          >
            <div className="flex items-baseline gap-1.5 tabular-nums min-w-0">
              <span
                className={`text-5xl sm:text-6xl font-black leading-none tracking-tighter ${
                  isOverLimit ? 'text-[#FF2A4B]' : ''
                }`}
              >
                {speedKmh}
              </span>
              <span style={{ color: mutedFg }} className="text-base font-bold lowercase">
                km/h
              </span>
            </div>

            {effectiveLimit !== null && (
              <div
                style={{
                  backgroundColor: bg,
                  color: isOverLimit ? '#FF2A4B' : fg,
                }}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border-[4px] border-[#FF2A4B] flex items-center justify-center text-base sm:text-lg font-black tabular-nums shrink-0"
              >
                {effectiveLimit}
              </div>
            )}
          </div>

          {/* Metade inferior: Radar/Trânsito, via seguinte e distância/ETA */}
          <div className="flex flex-col justify-between px-4 py-2.5 min-w-0 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span
                style={{ color: radar || avgSpeedZone ? '#FF2A4B' : mutedFg }}
                className="text-xs font-black uppercase tracking-widest truncate"
              >
                {statusText}
              </span>
              {rideMode === 'TURN_BY_TURN' && (
                <span className="text-xs font-extrabold shrink-0">
                  {distTotal.value} {distTotal.unit} · {etaText}
                </span>
              )}
            </div>

            <div
              style={{ color: mutedFg }}
              className="text-xs font-bold truncate"
            >
              {secondaryRoadText}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
