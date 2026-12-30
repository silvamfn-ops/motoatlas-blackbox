import React, { useState } from 'react';
import { ManeuverStep } from '../../types/state';
import { useTelemetrySelector } from '../../hooks/useTelemetrySelector';
import { rideStore, useRideStore } from '../../store/rideStore';
import {
  DynamicManeuverArrowSvg,
  formatRemainingDuration,
} from './TurnByTurnHudBanner';

export interface OledSolHudViewProps {
  colorScheme: 'NOITE' | 'DIA';
  rideMode: 'TURN_BY_TURN' | 'FREE_RIDE';
  nextManeuver: ManeuverStep | null;
  followingManeuver: ManeuverStep | null;
  distanceToManeuverM: number;
  remainingDistanceM: number;
  remainingDurationS: number;
  isOffRoute?: boolean;
  offRouteDistanceM?: number;
  currentRoadName: string;
  onRepeatVoice: () => void;
  onExitMode: () => void;
}

export function formatNaturalDistance(distanceMeters: number): {
  primary: string;
  secondary?: string;
} {
  const d = Math.max(0, Math.round(distanceMeters));
  if (d < 1000) {
    const rounded = d <= 50 ? d : Math.round(d / 10) * 10;
    return { primary: `${rounded} m` };
  }
  const km = Math.floor(d / 1000);
  const remMeters = Math.round((d % 1000) / 10) * 10;
  if (remMeters >= 1000) {
    return { primary: `${km + 1} km` };
  }
  return {
    primary: `${km} km`,
    secondary: remMeters > 0 ? `${remMeters} m` : undefined,
  };
}

interface LaneItem {
  direction?: string;
  active?: boolean;
}

const LaneGuidanceBar: React.FC<{
  lanes: LaneItem[];
  isSunLcd: boolean;
}> = ({ lanes, isSunLcd }) => {
  if (!lanes || lanes.length <= 1) return null;

  return (
    <div
      className={`w-full rounded-2xl border-2 px-3 py-1.5 flex items-center justify-center gap-2 ${
        isSunLcd
          ? 'bg-[#dfe4db] border-zinc-900'
          : 'bg-zinc-950 border-zinc-700'
      }`}
    >
      {lanes.map((lane, idx) => {
        const active = Boolean(lane.active);
        return (
          <div
            key={idx}
            className={`min-w-[42px] px-2.5 py-1 rounded-xl border-2 text-xs font-black uppercase tracking-wider flex items-center justify-center ${
              active
                ? isSunLcd
                  ? 'bg-zinc-950 text-[#e7ebe4] border-zinc-950 scale-105'
                  : 'bg-white text-black border-white scale-105'
                : isSunLcd
                ? 'bg-[#e7ebe4] text-zinc-500 border-zinc-400'
                : 'bg-black text-zinc-500 border-zinc-800'
            }`}
          >
            {lane.direction || '↑'}
          </div>
        );
      })}
    </div>
  );
};

export const OledSolHudView: React.FC<OledSolHudViewProps> = ({
  colorScheme,
  rideMode,
  nextManeuver,
  followingManeuver,
  distanceToManeuverM,
  remainingDistanceM,
  remainingDurationS,
  isOffRoute = false,
  offRouteDistanceM = 0,
  currentRoadName,
  onRepeatVoice,
  onExitMode,
}) => {
  const [alertsExpanded, setAlertsExpanded] = useState(true);

  const activeSafetyAlert = useRideStore((s) => s.activeSafetyAlert);
  const avgSpeedZone = useTelemetrySelector((f) => f.averageSpeedZone, 500);
  const speedKmh = useTelemetrySelector((f) => f.speedKmh, 250);
  const speedLimitKmh = useTelemetrySelector(
    (f) => (f as unknown as { speedLimitKmh?: number }).speedLimitKmh,
    500
  );
  const trafficLevel = useTelemetrySelector(
    (f) => (f as unknown as { trafficLevel?: number }).trafficLevel,
    1000
  );

  const isSunLcd = colorScheme === 'DIA';
  const speedRounded = Math.max(0, Math.round(speedKmh || 0));
  const hasLimit = typeof speedLimitKmh === 'number' && speedLimitKmh > 0;
  const isOverLimit = hasLimit && speedRounded > speedLimitKmh;

  const naturalDist = formatNaturalDistance(distanceToManeuverM);
  const remainingDist = formatNaturalDistance(remainingDistanceM);
  const etaText = formatRemainingDuration(remainingDurationS);

  const lanes =
    (nextManeuver as unknown as { lanes?: LaneItem[] })?.lanes ?? [];

  const handleToggleSolarMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    rideStore.updateMapUi({
      colorScheme: isSunLcd ? 'NOITE' : 'DIA',
    });
  };

  const surfaceBg = isSunLcd ? '#e7ebe4' : '#000000';
  const cardBg = isSunLcd ? '#dfe4db' : '#050505';
  const inkColor = isSunLcd ? '#09090b' : '#f4f4f5';
  const mutedInkCls = isSunLcd ? 'text-zinc-700' : 'text-zinc-400';
  const borderCls = isSunLcd ? 'border-zinc-900' : 'border-zinc-700';
  const routeBorderCls = isOffRoute
    ? 'border-amber-600'
    : isSunLcd
    ? 'border-zinc-900'
    : 'border-zinc-200';

  const hasTrafficAlert = typeof trafficLevel === 'number' && trafficLevel >= 2;

  const alertItems: {
    id: string;
    tag: string;
    title: string;
    detail?: string;
    critical: boolean;
  }[] = [];

  if (avgSpeedZone) {
    alertItems.push({
      id: 'avg_speed',
      tag: 'RADAR MÉDIO',
      title: `Lim. ${avgSpeedZone.speedLimitKmh} km/h · Média ${Math.round(
        avgSpeedZone.currentAvgKmh
      )} km/h`,
      critical: Boolean(avgSpeedZone.isExceedingThreshold),
    });
  }

  if (activeSafetyAlert) {
    const isCritical = activeSafetyAlert.severity === 'CRITICAL';
    const rawTitle = activeSafetyAlert.title || 'Alerta';
    const tag = /radar/i.test(rawTitle)
      ? 'RADAR'
      : /ponto\s*negro|ansr/i.test(rawTitle)
      ? 'PONTO NEGRO'
      : /tr[aâ]nsito|congestion/i.test(rawTitle)
      ? 'TRÂNSITO'
      : isCritical
      ? 'CRÍTICO'
      : 'AVISO';
    alertItems.push({
      id: 'safety_alert',
      tag,
      title: rawTitle,
      detail: activeSafetyAlert.subtitle,
      critical: isCritical,
    });
  }

  if (hasTrafficAlert) {
    alertItems.push({
      id: 'traffic',
      tag: 'TRÂNSITO',
      title:
        trafficLevel >= 3
          ? 'Congestionamento intenso à frente'
          : 'Trânsito moderado na via',
      critical: trafficLevel >= 3,
    });
  }

  const renderLeftRouteColumn = (compactLandscape = false) => (
    <button
      type="button"
      onClick={onRepeatVoice}
      style={{ backgroundColor: cardBg }}
      className={`w-full h-full rounded-3xl border-[3px] ${routeBorderCls} ${
        compactLandscape ? 'p-4' : 'p-4'
      } flex flex-col items-center justify-center text-center gap-3 active:scale-[0.99] transition-transform`}
    >
      <div className="w-full flex items-center justify-between text-[11px] font-black uppercase tracking-widest">
        <span className={mutedInkCls}>
          {isSunLcd ? 'LCD · ' : 'OLED · '}
          {rideMode === 'TURN_BY_TURN' ? 'TRAJETO' : 'CONDUÇÃO LIVRE'}
        </span>
        <span className={isOffRoute ? 'text-amber-500' : mutedInkCls}>
          {isOffRoute ? 'DESVIO' : 'TOQUE = VOZ'}
        </span>
      </div>

      {/* Seta gigante monocromática (sem ciano) */}
      <div
        className={`${
          compactLandscape ? 'w-32 h-32' : 'w-32 h-32 sm:w-40 sm:h-40'
        } rounded-3xl border-[3px] ${routeBorderCls} flex items-center justify-center shrink-0 p-3 ${
          isSunLcd ? 'bg-[#e7ebe4] text-zinc-950' : 'bg-black text-white'
        }`}
      >
        {rideMode === 'TURN_BY_TURN' && nextManeuver ? (
          <div
            style={{ color: inkColor }}
            className="w-full h-full flex items-center justify-center [&_svg]:!text-current"
          >
            <DynamicManeuverArrowSvg
              maneuverType={nextManeuver.type}
              roundaboutExit={nextManeuver.exitNumber}
              className="w-full h-full"
            />
          </div>
        ) : (
          <span
            style={{ color: inkColor }}
            className="text-3xl font-black tracking-wider"
          >
            FREE
          </span>
        )}
      </div>

      {isOffRoute ? (
        <div className="space-y-1 w-full">
          <div className="text-3xl sm:text-4xl font-black uppercase text-amber-500 leading-none">
            Fora de Rota
          </div>
          <div
            style={{ color: inkColor }}
            className="text-lg font-black tabular-nums"
          >
            Desvio lateral: {Math.round(offRouteDistanceM)} m
          </div>
          {currentRoadName && (
            <div className={`text-xs font-extrabold truncate ${mutedInkCls}`}>
              {currentRoadName}
            </div>
          )}
        </div>
      ) : rideMode === 'TURN_BY_TURN' && nextManeuver ? (
        <div className="space-y-1 w-full">
          <div className="flex items-baseline justify-center gap-2 tabular-nums">
            <span
              style={{ color: inkColor }}
              className={`${
                compactLandscape ? 'text-5xl' : 'text-5xl sm:text-6xl'
              } font-black tracking-tight leading-none`}
            >
              {naturalDist.primary}
            </span>
            {naturalDist.secondary && (
              <span
                style={{ color: inkColor }}
                className="text-2xl font-black opacity-80"
              >
                {naturalDist.secondary}
              </span>
            )}
          </div>
          <div
            style={{ color: inkColor }}
            className={`${
              compactLandscape ? 'text-xl' : 'text-xl sm:text-2xl'
            } font-black leading-tight truncate`}
          >
            {nextManeuver.roadName || nextManeuver.instructionRaw}
          </div>
        </div>
      ) : (
        <div className="space-y-1 w-full">
          <div className={`text-xs font-black uppercase tracking-widest ${mutedInkCls}`}>
            Via Atual
          </div>
          <div
            style={{ color: inkColor }}
            className="text-2xl font-black truncate"
          >
            {currentRoadName || 'A localizar via...'}
          </div>
        </div>
      )}

      {rideMode === 'TURN_BY_TURN' && (
        <LaneGuidanceBar lanes={lanes} isSunLcd={isSunLcd} />
      )}
    </button>
  );

  const renderRightTelemetryAndAlerts = () => (
    <div
      style={{ backgroundColor: cardBg }}
      className={`rounded-3xl border-[3px] ${
        isOverLimit ? 'border-[#ff1e38]' : borderCls
      } p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 h-full min-h-0`}
    >
      {/* Topo Direito: Velocidade real + Limite da via */}
      <div className="flex items-center justify-between gap-2.5 shrink-0">
        <div
          className={`flex-1 flex items-baseline justify-between gap-2 px-3.5 py-2 rounded-2xl border-[3px] ${
            isOverLimit
              ? 'border-[#ff1e38] bg-[#ff1e38] text-white'
              : `${borderCls} ${isSunLcd ? 'bg-[#e7ebe4] text-zinc-950' : 'bg-black text-white'}`
          }`}
        >
          <span className="text-5xl sm:text-7xl font-black tracking-tighter leading-none tabular-nums">
            {speedRounded}
          </span>
          <span
            className={`text-xs font-black uppercase ${
              isOverLimit ? 'text-white/90' : mutedInkCls
            }`}
          >
            km/h
          </span>
        </div>

        {hasLimit && (
          <div
            className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex flex-col items-center justify-center shrink-0 border-[6px] ${
              isOverLimit
                ? 'bg-[#ff1e38] border-[#ff1e38] text-white animate-pulse'
                : 'bg-white border-zinc-950 text-zinc-950'
            }`}
          >
            <span className="text-[9px] font-black uppercase leading-none opacity-80">
              LIM
            </span>
            <span className="text-xl sm:text-2xl font-black leading-none tabular-nums mt-0.5">
              {speedLimitKmh}
            </span>
          </div>
        )}
      </div>

      {/* Centro Direito: Alertas ativos ou estado compacto em repouso */}
      <div className="flex-1 min-h-0 flex flex-col justify-center gap-2 overflow-y-auto">
        {alertsExpanded && alertItems.length > 0 ? (
          alertItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAlertsExpanded(false);
              }}
              className={`w-full rounded-2xl border-2 px-3.5 py-2 text-left flex items-center justify-between gap-2 ${
                item.critical
                  ? 'bg-[#ff1e38] border-[#ff1e38] text-white'
                  : isSunLcd
                  ? 'bg-[#e7ebe4] border-zinc-900 text-zinc-950'
                  : 'bg-black border-zinc-700 text-zinc-100'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-widest opacity-80">
                  {item.tag}
                </div>
                <div className="text-sm font-black truncate">{item.title}</div>
                {item.detail && (
                  <div className="text-xs font-bold truncate opacity-90">
                    {item.detail}
                  </div>
                )}
              </div>
              <span className="text-xs font-black shrink-0">✕</span>
            </button>
          ))
        ) : (
          <button
            type="button"
            onClick={() => setAlertsExpanded(true)}
            className={`w-full rounded-2xl border-2 border-dashed ${borderCls} px-3 py-2 flex items-center justify-center text-center`}
          >
            <span className={`text-[11px] font-black uppercase tracking-wider ${mutedInkCls}`}>
              {alertItems.length > 0
                ? `${alertItems.length} alerta(s) · Toque para ver`
                : 'Radares / Trânsito OK'}
            </span>
          </button>
        )}
      </div>

      {/* Rodapé Direito: Próxima manobra + Restante + ETA */}
      <div
        className={`shrink-0 rounded-2xl border-2 ${borderCls} px-3 py-2 flex items-center justify-between gap-2 text-xs sm:text-sm font-black min-w-0 ${
          isSunLcd ? 'bg-[#e7ebe4] text-zinc-950' : 'bg-black text-zinc-100'
        }`}
      >
        <span className="truncate min-w-0 flex-1">
          Depois:{' '}
          {followingManeuver?.roadName ||
            followingManeuver?.instructionRaw ||
            'Destino final'}
        </span>
        <span className={`shrink-0 tabular-nums whitespace-nowrap ${mutedInkCls}`}>
          {remainingDist.primary}
          {remainingDist.secondary ? ` ${remainingDist.secondary}` : ''} · {etaText}
        </span>
      </div>
    </div>
  );

  return (
    <div
      style={{
        backgroundColor: surfaceBg,
        paddingTop: 'max(10px, env(safe-area-inset-top))',
        paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
      }}
      className={`fixed inset-0 z-10 flex flex-col justify-between px-3 sm:px-4 pointer-events-auto select-none ${
        isSunLcd ? 'text-zinc-950' : 'text-white'
      }`}
    >
      {/* Barra Superior apenas em paisagem (em retrato o MapQuickControls já ocupa a faixa superior sem sobreposição) */}
      <div className="hidden landscape:flex items-center justify-between gap-2 pt-1 pb-2 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`px-3 py-1.5 rounded-xl border-2 text-xs font-black uppercase tracking-wider ${borderCls}`}
            style={{ backgroundColor: cardBg, color: inkColor }}
          >
            {isSunLcd ? 'LCD SOLAR' : 'OLED PRETO'}
          </span>

          <button
            type="button"
            onClick={handleToggleSolarMode}
            className={`inline-flex items-center h-9 px-3 rounded-xl border-2 text-xs font-black uppercase tracking-wider active:scale-95 transition-transform ${
              isSunLcd
                ? 'bg-zinc-950 border-zinc-950 text-[#e7ebe4]'
                : 'bg-white border-white text-black'
            }`}
          >
            {isSunLcd ? 'Noite OLED' : 'Sol / LCD'}
          </button>

          <button
            type="button"
            onClick={onExitMode}
            className={`inline-flex items-center h-9 px-3 rounded-xl border-2 text-xs font-black uppercase tracking-wider active:scale-95 transition-transform ${borderCls}`}
            style={{ backgroundColor: cardBg, color: inkColor }}
          >
            Mapa 3D
          </button>
        </div>
      </div>

      {/* Retrato (vertical): reserva espaço superior para o MapQuickControls */}
      <div className="flex-1 min-h-0 flex flex-col gap-2.5 pt-14 landscape:hidden">
        <div className="flex-1 min-h-0">{renderLeftRouteColumn(false)}</div>
        <div className="shrink-0">{renderRightTelemetryAndAlerts()}</div>
      </div>

      {/* Paisagem (horizontal): Esquerda = trajeto/setas | Direita = velocidade, limite e alertas */}
      <div className="hidden landscape:grid landscape:grid-cols-2 landscape:gap-3 flex-1 min-h-0">
        <div className="flex flex-col min-h-0">{renderLeftRouteColumn(true)}</div>
        <div className="flex flex-col min-h-0">{renderRightTelemetryAndAlerts()}</div>
      </div>
    </div>
  );
};
