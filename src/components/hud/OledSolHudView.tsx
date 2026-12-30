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
      className={`w-full rounded-2xl border-2 px-3 py-2 flex items-center justify-center gap-2 ${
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
            className={`min-w-[44px] px-3 py-1.5 rounded-xl border-2 text-xs font-black uppercase tracking-wider flex items-center justify-center ${
              active
                ? isSunLcd
                  ? 'bg-zinc-950 text-amber-300 border-zinc-950 scale-105'
                  : 'bg-amber-400 text-black border-amber-200 scale-105'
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
  const cardBg = isSunLcd ? '#dfe4db' : '#09090b';
  const borderCls = isSunLcd ? 'border-zinc-900' : 'border-zinc-700';
  const accentTextCls = isSunLcd ? 'text-zinc-950' : 'text-amber-300';
  const accentBorderCls = isSunLcd ? 'border-zinc-900' : 'border-amber-400';

  const renderAlertsBanner = () => {
    if (!alertsExpanded) return null;
    if (!activeSafetyAlert && !avgSpeedZone) return null;

    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          setAlertsExpanded(false);
        }}
        className="space-y-1.5 cursor-pointer z-20"
      >
        {avgSpeedZone && (
          <div
            className={`border-2 rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-black ${
              avgSpeedZone.isExceedingThreshold
                ? isSunLcd
                  ? 'bg-rose-100 border-rose-700 text-zinc-950'
                  : 'bg-rose-950/95 border-rose-500 text-white'
                : isSunLcd
                ? 'bg-amber-100 border-amber-700 text-zinc-950'
                : 'bg-amber-950/95 border-amber-400 text-amber-200'
            }`}
          >
            <span>
              VEL. MÉDIA (LIM. {avgSpeedZone.speedLimitKmh}) ·{' '}
              {Math.round(avgSpeedZone.currentAvgKmh)} km/h
            </span>
            <span>✕</span>
          </div>
        )}

        {activeSafetyAlert && (
          <div
            className={`border-2 rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 ${
              activeSafetyAlert.severity === 'CRITICAL'
                ? isSunLcd
                  ? 'bg-rose-100 border-rose-700 text-zinc-950'
                  : 'bg-rose-950/95 border-rose-500 text-white'
                : isSunLcd
                ? 'bg-amber-100 border-amber-700 text-zinc-950'
                : 'bg-amber-950/95 border-amber-400 text-amber-100'
            }`}
          >
            <div className="min-w-0">
              <div className="text-xs font-black uppercase truncate">
                {activeSafetyAlert.title}
              </div>
              <div className="text-[11px] font-bold truncate">
                {activeSafetyAlert.subtitle}
              </div>
            </div>
            <span className="text-xs font-black shrink-0">✕</span>
          </div>
        )}
      </div>
    );
  };

  const renderManeuverCore = (compactLandscape = false) => (
    <button
      type="button"
      onClick={onRepeatVoice}
      style={{ backgroundColor: cardBg }}
      className={`w-full rounded-3xl border-[3px] ${
        isOffRoute ? 'border-amber-500' : accentBorderCls
      } ${
        compactLandscape ? 'p-4 flex-1 flex flex-col items-center justify-center text-center gap-2' : 'p-5 flex flex-col items-center justify-center text-center gap-2.5'
      } active:scale-[0.99] transition-transform`}
    >
      <div
        className={`${
          compactLandscape ? 'w-28 h-28' : 'w-36 h-36 sm:w-44 sm:h-44'
        } rounded-3xl border-[3px] ${accentBorderCls} flex items-center justify-center shrink-0 p-3 ${
          isSunLcd ? 'bg-[#e7ebe4]' : 'bg-black'
        }`}
      >
        {rideMode === 'TURN_BY_TURN' && nextManeuver ? (
          <DynamicManeuverArrowSvg
            maneuverType={nextManeuver.type}
            roundaboutExit={nextManeuver.exitNumber}
            className="w-full h-full"
          />
        ) : (
          <span className={`text-3xl font-black ${accentTextCls}`}>FREE</span>
        )}
      </div>

      {isOffRoute ? (
        <div className="space-y-1">
          <div className="text-3xl sm:text-4xl font-black uppercase text-amber-500 leading-none">
            Fora de Rota
          </div>
          <div
            className={`text-lg font-black tabular-nums ${
              isSunLcd ? 'text-zinc-900' : 'text-zinc-200'
            }`}
          >
            Desvio lateral: {Math.round(offRouteDistanceM)} m
          </div>
        </div>
      ) : rideMode === 'TURN_BY_TURN' && nextManeuver ? (
        <div className="space-y-1 max-w-xl w-full">
          <div className="flex items-baseline justify-center gap-2 tabular-nums">
            <span
              className={`${
                compactLandscape ? 'text-5xl' : 'text-6xl'
              } font-black tracking-tight leading-none ${
                isSunLcd ? 'text-zinc-950' : 'text-white'
              }`}
            >
              {naturalDist.primary}
            </span>
            {naturalDist.secondary && (
              <span className={`text-2xl font-black ${accentTextCls}`}>
                {naturalDist.secondary}
              </span>
            )}
          </div>
          <div
            className={`${
              compactLandscape ? 'text-xl' : 'text-2xl'
            } font-black leading-tight truncate ${
              isSunLcd ? 'text-zinc-950' : 'text-white'
            }`}
          >
            {nextManeuver.roadName || nextManeuver.instructionRaw}
          </div>
        </div>
      ) : (
        <div className="space-y-1 max-w-xl w-full">
          <div className={`text-xs font-black uppercase tracking-widest ${accentTextCls}`}>
            Condução Livre · Via Atual
          </div>
          <div
            className={`text-2xl font-black truncate ${
              isSunLcd ? 'text-zinc-950' : 'text-white'
            }`}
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

  const renderTelemetryColumn = () => (
    <div
      style={{ backgroundColor: cardBg }}
      className={`rounded-3xl border-[3px] ${borderCls} p-4 flex flex-col justify-between gap-3 h-full`}
    >
      <div className="flex items-center justify-between gap-3">
        <div
          className={`flex items-baseline gap-2 px-4 py-2 rounded-2xl border-[3px] ${
            isOverLimit
              ? isSunLcd
                ? 'border-rose-700 bg-rose-200 text-rose-950 animate-pulse'
                : 'border-rose-500 bg-rose-950/70 text-rose-400 animate-pulse'
              : borderCls
          }`}
        >
          <span className="text-6xl font-black tracking-tighter leading-none tabular-nums">
            {speedRounded}
          </span>
          <span
            className={`text-xs font-black uppercase ${
              isSunLcd ? 'text-zinc-700' : 'text-zinc-400'
            }`}
          >
            km/h
          </span>
        </div>

        {hasLimit && (
          <div className="w-16 h-16 rounded-full bg-white border-[5px] border-rose-600 flex items-center justify-center shadow-lg shrink-0">
            <span className="text-2xl font-black text-black leading-none tabular-nums">
              {speedLimitKmh}
            </span>
          </div>
        )}
      </div>

      <div
        className={`rounded-2xl border-2 ${borderCls} px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm font-black ${
          isSunLcd ? 'text-zinc-900' : 'text-zinc-200'
        }`}
      >
        <span className="truncate">
          Depois:{' '}
          {followingManeuver?.roadName ||
            followingManeuver?.instructionRaw ||
            'Destino final'}
        </span>
        <span className={`shrink-0 tabular-nums ${accentTextCls}`}>
          {remainingDist.primary}
          {remainingDist.secondary ? ` ${remainingDist.secondary}` : ''} · {etaText}
        </span>
      </div>

      {!alertsExpanded && (activeSafetyAlert || avgSpeedZone) && (
        <button
          type="button"
          onClick={() => setAlertsExpanded(true)}
          className={`w-full py-2 px-3 rounded-2xl border-2 text-xs font-black uppercase ${accentBorderCls} ${accentTextCls}`}
        >
          Mostrar Alertas Ativos
        </button>
      )}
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
      {/* Barra Superior OLED / LCD (deixa espaço para os controlos rápidos do mapa no lado oposto) */}
      <div className="flex items-center justify-between gap-2 pt-1 pb-2 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`px-3 py-1.5 rounded-xl border-2 text-xs font-black uppercase tracking-wider ${accentBorderCls} ${accentTextCls}`}
            style={{ backgroundColor: cardBg }}
          >
            {isSunLcd ? '☀️ SOL / LCD' : '⬛ OLED PRETO'}
          </span>

          <button
            type="button"
            onClick={handleToggleSolarMode}
            className={`h-9 px-3 rounded-xl border-2 text-xs font-black uppercase tracking-wider active:scale-95 transition-transform ${
              isSunLcd
                ? 'bg-zinc-950 border-zinc-950 text-amber-300'
                : 'bg-zinc-900 border-amber-400/80 text-amber-300'
            }`}
          >
            {isSunLcd ? 'Noite OLED' : 'Sol / LCD'}
          </button>

          <button
            type="button"
            onClick={onExitMode}
            className={`h-9 px-3 rounded-xl border-2 text-xs font-black uppercase tracking-wider active:scale-95 transition-transform ${
              isSunLcd
                ? 'bg-[#dfe4db] border-zinc-900 text-zinc-950'
                : 'bg-zinc-900 border-zinc-600 text-zinc-200'
            }`}
          >
            Mapa 3D
          </button>
        </div>
      </div>

      {/* Alertas expandidos (Radar / Ponto Negro / Incidente / Vel. Média) */}
      <div className="shrink-0 mb-2">{renderAlertsBanner()}</div>

      {/* Retrato (vertical) */}
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 landscape:hidden">
        {renderManeuverCore(false)}
        <div className="shrink-0">{renderTelemetryColumn()}</div>
      </div>

      {/* Paisagem (horizontal): 2 metades como no ECRÃ 4A do MotoAtlas Solo */}
      <div className="hidden landscape:grid landscape:grid-cols-2 landscape:gap-3 flex-1 min-h-0">
        <div className="flex flex-col min-h-0">{renderManeuverCore(true)}</div>
        <div className="flex flex-col min-h-0">{renderTelemetryColumn()}</div>
      </div>
    </div>
  );
};
