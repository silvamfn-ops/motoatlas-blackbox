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

type LaneDir = 'LEFT' | 'STRAIGHT' | 'RIGHT';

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

function getLaneConfiguration(type: ManeuverType | undefined): {
  lanes: LaneDir[];
  activeIdx: number;
} | null {
  switch (type) {
    case 'TURN_LEFT':
    case 'SHARP_LEFT':
    case 'SLIGHT_LEFT':
    case 'KEEP_LEFT':
      return { lanes: ['LEFT', 'STRAIGHT', 'STRAIGHT'], activeIdx: 0 };
    case 'TURN_RIGHT':
    case 'SHARP_RIGHT':
    case 'SLIGHT_RIGHT':
    case 'KEEP_RIGHT':
    case 'EXIT':
      return { lanes: ['STRAIGHT', 'STRAIGHT', 'RIGHT'], activeIdx: 2 };
    default:
      return null;
  }
}

function renderSingleManeuverArrow(type: ManeuverType | undefined, color: string) {
  const strokeProps = {
    stroke: color,
    strokeWidth: 8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  switch (type) {
    case 'ROUNDABOUT':
      return (
        <svg viewBox="0 0 96 96" className="w-28 h-28 sm:w-32 sm:h-32">
          <circle cx="48" cy="44" r="18" {...strokeProps} />
          <path d="M48 82V62" {...strokeProps} />
          <path d="M48 26V12" {...strokeProps} />
          <path d="M38 20L48 10L58 20" {...strokeProps} />
        </svg>
      );
    case 'UTURN':
      return (
        <svg viewBox="0 0 96 96" className="w-28 h-28 sm:w-32 sm:h-32">
          <path d="M64 80V40a18 18 0 0 0-36 0v14" {...strokeProps} />
          <path d="M16 42L28 56L40 42" {...strokeProps} />
        </svg>
      );
    case 'ARRIVE':
      return (
        <svg viewBox="0 0 96 96" className="w-28 h-28 sm:w-32 sm:h-32">
          <circle cx="48" cy="48" r="22" {...strokeProps} />
          <circle cx="48" cy="48" r="8" fill={color} />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 96 96" className="w-28 h-28 sm:w-32 sm:h-32">
          <path d="M48 82V16" {...strokeProps} />
          <path d="M25 39L48 14L71 39" {...strokeProps} />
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
  const mutedFg = isDay ? '#475569' : '#94A3B8';
  const inactiveLaneColor = isDay ? '#94A3B8' : '#64748B';
  const divider = isDay ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.14)';
  const accent = '#00E5FF';

  const effectiveLimit =
    avgSpeedZone?.speedLimitKmh ?? radar?.speedLimitKmh ?? speedLimitKmh ?? null;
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
      ? Math.max(0.1, Math.min(0.9, 1 - distanceToManeuverM / Math.max(distanceToManeuverM, 1200)))
      : 0.35;

  const roadBadgeText = currentRoadName || nextManeuver?.roadName || 'VIA ATUAL';

  const laneConfig =
    rideMode === 'TURN_BY_TURN' && !isOffRoute && !isJoiningRoute
      ? getLaneConfiguration(nextManeuver?.type)
      : null;

  const statusText = radar
    ? `RADAR ${radar.speedLimitKmh}`
    : avgSpeedZone
    ? `MÉDIA ${avgSpeedZone.speedLimitKmh}`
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
      {/* Proporção ajustada: 30% Manobra | 34% Corredor Central | 36% Velocidade & Radares */}
      <div
        className="flex-1 min-h-0 w-full grid grid-cols-[30%_34%_36%] portrait:grid-cols-1 portrait:grid-rows-[42%_20%_38%]"
        style={{
          paddingTop: 'max(54px, calc(env(safe-area-inset-top) + 42px))',
          paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
          paddingLeft: 'max(10px, env(safe-area-inset-left))',
          paddingRight: 'max(10px, env(safe-area-inset-right))',
        }}
      >
        {/* Coluna 1 (Esquerda - 30%): Distância / Estado + Faixas ou Seta Grande */}
        <button
          type="button"
          onClick={onRepeatVoice}
          title="Repetir instrução de voz"
          style={{ borderColor: divider }}
          className="flex flex-col justify-between items-start text-left px-3 py-2 border-r portrait:border-r-0 portrait:border-b min-w-0 active:opacity-80"
        >
          <div className="w-full flex flex-col items-start justify-center min-h-[64px]">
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
            ) : (
              <div className="flex flex-col items-start tabular-nums">
                <span className="text-5xl sm:text-6xl font-black leading-none tracking-tight">
                  {distNext.value}
                </span>
                <span
                  style={{ color: isApproach ? '#F59E0B' : mutedFg }}
                  className="text-base sm:text-lg font-extrabold mt-0.5"
                >
                  {distNext.unit}
                  {isApproach ? ' · APROX.' : ''}
                </span>
              </div>
            )}
          </div>

          {/* Área central da Coluna 1: Setas de faixas (como na ref. 4) ou seta única */}
          <div className="flex-1 w-full flex items-center justify-center min-h-0 my-1">
            {laneConfig ? (
              <div className="w-full max-w-[210px] grid grid-cols-3 gap-1.5 items-end h-32 sm:h-36">
                {laneConfig.lanes.map((dir, idx) => {
                  const isActive = idx === laneConfig.activeIdx;
                  const strokeColor = isActive ? accent : inactiveLaneColor;
                  return (
                    <div
                      key={`${dir}-${idx}`}
                      style={{
                        borderColor: idx < 2 ? divider : 'transparent',
                      }}
                      className="h-full flex items-end justify-center border-r border-dashed pb-1"
                    >
                      <svg
                        viewBox="0 0 44 88"
                        className="w-10 h-28 sm:w-11 sm:h-32"
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isActive ? '6.5' : '4.5'}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {dir === 'LEFT' ? (
                          <path d="M30 82V46C30 29 22 21 8 21M18 11L7 21L18 31" />
                        ) : dir === 'RIGHT' ? (
                          <path d="M14 82V46C14 29 22 21 36 21M26 11L37 21L26 31" />
                        ) : (
                          <path d="M22 82V12M11 23L22 11L33 23" />
                        )}
                      </svg>
                    </div>
                  );
                })}
              </div>
            ) : (
              renderSingleManeuverArrow(
                isOffRoute ? 'UTURN' : nextManeuver?.type,
                isOffRoute ? '#FF2A4B' : isDay ? '#0A0E14' : accent
              )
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

        {/* Coluna 2 (Centro - 34%, alargada): Corredor Tático + Radar no topo + Badge da Via */}
        <div
          style={{ borderColor: divider }}
          className="relative flex flex-col items-center justify-between py-2.5 px-3 border-r portrait:border-r-0 portrait:border-b min-w-0"
        >
          {/* Topo do corredor: Alerta de radar se existir, caso contrário etiqueta discreta */}
          <div className="min-h-[26px] flex items-center justify-center">
            {radar ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border-2 border-[#FF2A4B] bg-[#2B0C14] text-[#FF2A4B] text-[11px] font-black uppercase tabular-nums">
                <span>RADAR</span>
                <span>{radar.speedLimitKmh}</span>
              </span>
            ) : (
              <span
                style={{ color: mutedFg }}
                className="text-[10px] font-black uppercase tracking-widest"
              >
                CORREDOR
              </span>
            )}
          </div>

          {/* Traçado estilizado + barra vertical de progresso */}
          <div className="relative flex-1 w-full flex items-center justify-center min-h-[96px] portrait:min-h-0 portrait:h-full">
            {/* Fundo cartográfico fantasma (malha viária muito discreta, sem montar 2.º WebGL) */}
            <svg
              viewBox="0 0 180 220"
              className="w-full h-full max-w-[200px] pointer-events-none"
              fill="none"
            >
              <g
                stroke={isDay ? 'rgba(15,23,42,0.08)' : 'rgba(148,163,184,0.12)'}
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M0 44 L180 58" />
                <path d="M0 118 L180 102" />
                <path d="M0 176 L180 188" />
                <path d="M36 0 L24 220" />
                <path d="M148 0 L162 220" />
                <path d="M16 112 Q64 84 96 112 T172 78" strokeWidth="4" />
                <circle cx="96" cy="112" r="14" strokeWidth="2.5" />
              </g>
              {/* Curva tática subtil em SVG no fundo da coluna central (sem mapa pesado) */}
              <path
                d="M90 212 C90 165, 86 140, 96 112 C108 82, 128 74, 114 44 C102 20, 82 14, 86 4"
                stroke={isDay ? 'rgba(14,165,233,0.22)' : 'rgba(0,229,255,0.22)'}
                strokeWidth="12"
                strokeLinecap="round"
              />
              <path
                d="M90 212 C90 165, 86 140, 96 112 C108 82, 128 74, 114 44 C102 20, 82 14, 86 4"
                stroke={accent}
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              {/* Seta/cursor da mota na base do corredor */}
              <path
                d="M90 174 L103 202 L90 195 L77 202 Z"
                fill="#2563EB"
                stroke="#FFFFFF"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </svg>

            {/* Régua vertical de progresso na lateral direita da coluna central */}
            <div
              style={{
                backgroundColor: isDay ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.14)',
              }}
              className="absolute right-2 top-2 bottom-2 w-2 rounded-full portrait:hidden"
            >
              <div
                style={{
                  backgroundColor: accent,
                  height: `${Math.round(corridorProgress * 100)}%`,
                }}
                className="absolute bottom-0 inset-x-0 rounded-full"
              />
              <div
                style={{
                  backgroundColor: isDay ? '#0F172A' : '#FFFFFF',
                  borderColor: accent,
                  bottom: `calc(${Math.round(corridorProgress * 100)}% - 7px)`,
                }}
                className="w-3.5 h-3.5 rounded-full border-2 absolute left-1/2 -translate-x-1/2"
              />
            </div>
          </div>

          {/* Badge inferior da estrada atual (estilo EN 120 da ref. 4) */}
          <button
            type="button"
            onClick={() => rideStore.triggerMapRecenter()}
            style={{
              backgroundColor: isDay ? '#F1F5F9' : '#0D131D',
              borderColor: isDay ? '#CBD5E1' : '#334155',
              color: fg,
            }}
            className="px-3 py-1 rounded-lg border text-xs font-black uppercase tracking-wider truncate max-w-full active:scale-95 transition-transform"
          >
            {roadBadgeText}
          </button>
        </div>

        {/* Coluna 3 (Direita - 36%, mais estreita): Dividida em 2 linhas */}
        <div className="grid grid-rows-[1.28fr_0.72fr] min-h-0 min-w-0">
          {/* Topo: Velocidade + Sinal de Limite */}
          <div
            style={{ borderColor: divider }}
            className="flex items-center justify-between gap-2 px-3 py-2 border-b min-w-0"
          >
            <div className="flex items-baseline gap-1 tabular-nums min-w-0">
              <span
                className={`text-5xl sm:text-6xl font-black leading-none tracking-tighter ${
                  isOverLimit ? 'text-[#FF2A4B]' : ''
                }`}
              >
                {speedKmh}
              </span>
              <span style={{ color: mutedFg }} className="text-sm font-bold lowercase">
                km/h
              </span>
            </div>

            {effectiveLimit !== null && (
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  color: isOverLimit ? '#DC2626' : '#0A0E14',
                }}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border-[5px] border-[#FF2A4B] flex items-center justify-center text-base sm:text-lg font-black tabular-nums shrink-0 shadow-sm"
              >
                {effectiveLimit}
              </div>
            )}
          </div>

          {/* Base: Ícones e estado Radar/Trânsito + Resumo */}
          <div className="flex flex-col justify-between px-3 py-2 min-w-0 tabular-nums">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 shrink-0"
                  fill="none"
                  stroke={radar || avgSpeedZone ? '#FF2A4B' : mutedFg}
                  strokeWidth="2.2"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49" />
                </svg>
                <span
                  style={{ color: radar || avgSpeedZone ? '#FF2A4B' : mutedFg }}
                  className="text-[11px] font-black uppercase tracking-wider truncate"
                >
                  {statusText}
                </span>
              </div>

              {rideMode === 'TURN_BY_TURN' && (
                <span className="text-[11px] font-extrabold shrink-0">
                  {distTotal.value} {distTotal.unit}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-1.5 text-[11px] font-bold">
              <span style={{ color: mutedFg }} className="truncate">
                {secondaryRoadText}
              </span>
              {rideMode === 'TURN_BY_TURN' && (
                <span style={{ color: mutedFg }} className="shrink-0">
                  {etaText}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
