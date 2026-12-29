/**
 * MotoAtlas 3 — Banner Superior Turn-by-Turn com Diagramas Esquemáticos Realistas (Prompt 2)
 *
 * - Representa fielmente a geometria real da interseção, bifurcação ou rotunda;
 * - Destaca o ramo/saída que o motociclista deve seguir em ciano/branco luminoso
 *   com espessura reforçada e ponta de seta nítida;
 * - Desenha as vias secundárias/alternativas que NÃO devem ser tomadas em cinzento-ardósia
 *   (`#475569`) para contexto espacial imediato;
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8 e adaptável a Portrait e Landscape.
 */

import React from 'react';
import type {
  ManeuverType,
  NavigationHudSnapshot,
  StepIntersectionGeometry,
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

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleFromNorthDeg: number
): { x: number; y: number } {
  const rad = ((angleFromNorthDeg - 90) * Math.PI) / 180;
  return {
    x: Number((cx + radius * Math.cos(rad)).toFixed(2)),
    y: Number((cy + radius * Math.sin(rad)).toFixed(2)),
  };
}

function renderArrowHead(
  tipX: number,
  tipY: number,
  angleFromNorthDeg: number,
  color: string,
  size: number = 7.5
): React.ReactNode {
  return (
    <g transform={`translate(${tipX}, ${tipY}) rotate(${angleFromNorthDeg})`}>
      <polygon
        points={`0,${-size * 0.4} ${-size * 0.85},${size * 0.95} 0,${size * 0.55} ${size * 0.85},${size * 0.95}`}
        fill={color}
        stroke="#0A0E14"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </g>
  );
}

export const DynamicManeuverArrowSvg: React.FC<{
  maneuverType: ManeuverType;
  roundaboutExit?: number;
  intersectionContext?: StepIntersectionGeometry;
  className?: string;
}> = ({
  maneuverType,
  roundaboutExit,
  intersectionContext,
  className = 'w-16 h-16',
}) => {
  const ACTIVE_CORE = '#22D3EE';
  const ACTIVE_HIGHLIGHT = '#F0F9FF';
  const INACTIVE_ROAD = '#475569';

  if (maneuverType === 'ARRIVE') {
    return (
      <svg
        viewBox="0 0 64 64"
        className={className}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="32" y1="58" x2="32" y2="38" stroke={ACTIVE_CORE} strokeWidth="5.5" />
        <path
          d="M32 42s14-12 14-23a14 14 0 1 0-28 0c0 11 14 23 14 23z"
          fill="#10B981"
          fillOpacity="0.22"
          stroke="#34D399"
          strokeWidth="3.6"
        />
        <circle cx="32" cy="19" r="5" fill="#F0FDF4" />
      </svg>
    );
  }

  if (maneuverType === 'UTURN') {
    return (
      <svg
        viewBox="0 0 64 64"
        className={className}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="42" y1="22" x2="42" y2="9" stroke={INACTIVE_ROAD} strokeWidth="4.2" />
        <path
          d="M42 56V22a11 11 0 0 0-22 0v23"
          stroke={ACTIVE_CORE}
          strokeWidth="6.2"
        />
        <path
          d="M42 56V22a11 11 0 0 0-22 0v23"
          stroke={ACTIVE_HIGHLIGHT}
          strokeWidth="2.2"
        />
        {renderArrowHead(20, 48, 180, ACTIVE_HIGHLIGHT, 8)}
      </svg>
    );
  }

  if (maneuverType === 'ROUNDABOUT') {
    const cx = 32;
    const cy = 29;
    const ringR = 13.5;
    const exitNum =
      intersectionContext?.selectedRoundaboutExit ?? roundaboutExit ?? 1;
    const exitAngle =
      intersectionContext?.roundaboutExitAngleDeg ??
      (exitNum === 1 ? 85 : exitNum === 2 ? 0 : exitNum === 3 ? -85 : -140);

    const branches =
      intersectionContext?.branches && intersectionContext.branches.length > 0
        ? intersectionContext.branches
        : [90, 0, -90].map((ang, idx) => ({
            relativeAngleDeg: ang,
            isSelectedRoute: idx === exitNum - 1,
          }));

    const startPt = polarToCartesian(cx, cy, ringR, 180);
    const exitRingPt = polarToCartesian(cx, cy, ringR, exitAngle);
    const ccwSweepDeg = (180 - exitAngle + 360) % 360;
    const largeArcFlag = ccwSweepDeg > 180 ? 1 : 0;

    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <svg
          viewBox="0 0 64 64"
          className="w-full h-full"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle
            cx={cx}
            cy={cy}
            r={ringR}
            stroke={INACTIVE_ROAD}
            strokeWidth="4.6"
          />

          {branches
            .filter((b) => !b.isSelectedRoute)
            .map((b, idx) => {
              const p1 = polarToCartesian(cx, cy, ringR + 1, b.relativeAngleDeg);
              const p2 = polarToCartesian(cx, cy, ringR + 11.5, b.relativeAngleDeg);
              return (
                <line
                  key={`rb_inactive_${idx}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={INACTIVE_ROAD}
                  strokeWidth="4.4"
                />
              );
            })}

          <line
            x1={cx}
            y1="59"
            x2={cx}
            y2={cy + ringR}
            stroke={ACTIVE_CORE}
            strokeWidth="6"
          />

          {ccwSweepDeg > 5 && (
            <path
              d={`M ${startPt.x} ${startPt.y} A ${ringR} ${ringR} 0 ${largeArcFlag} 0 ${exitRingPt.x} ${exitRingPt.y}`}
              stroke={ACTIVE_CORE}
              strokeWidth="6"
            />
          )}

          {(() => {
            const outStart = polarToCartesian(cx, cy, ringR, exitAngle);
            const outEnd = polarToCartesian(cx, cy, ringR + 13.5, exitAngle);
            return (
              <>
                <line
                  x1={outStart.x}
                  y1={outStart.y}
                  x2={outEnd.x}
                  y2={outEnd.y}
                  stroke={ACTIVE_CORE}
                  strokeWidth="6.2"
                />
                <line
                  x1={outStart.x}
                  y1={outStart.y}
                  x2={outEnd.x}
                  y2={outEnd.y}
                  stroke={ACTIVE_HIGHLIGHT}
                  strokeWidth="2.2"
                />
                {renderArrowHead(outEnd.x, outEnd.y, exitAngle, ACTIVE_HIGHLIGHT, 8)}
              </>
            );
          })()}
        </svg>

        <span
          style={{ top: '29px', left: '32px', transform: 'translate(-50%, -50%)' }}
          className="absolute text-[13px] font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
        >
          {exitNum}
        </span>
      </div>
    );
  }

  const fallbackAngleByType: Record<string, number> = {
    DEPART: 0,
    STRAIGHT: 0,
    MERGE: 16,
    SLIGHT_RIGHT: 38,
    EXIT_RIGHT: 45,
    TURN_RIGHT: 90,
    SHARP_RIGHT: 130,
    SLIGHT_LEFT: -38,
    EXIT_LEFT: -45,
    TURN_LEFT: -90,
    SHARP_LEFT: -130,
  };

  const selectedBranch = intersectionContext?.branches?.find(
    (b) => b.isSelectedRoute
  );
  const targetAngle =
    selectedBranch?.relativeAngleDeg ??
    intersectionContext?.turnAngleDeg ??
    fallbackAngleByType[maneuverType] ??
    0;

  const inactiveBranches = (intersectionContext?.branches || []).filter(
    (b) => !b.isSelectedRoute
  );

  const jx = 32;
  const jy = 36;
  const armLength = 24;
  const selectedEnd = polarToCartesian(jx, jy, armLength, targetAngle);

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {inactiveBranches.map((branch, idx) => {
        const endPt = polarToCartesian(
          jx,
          jy,
          armLength - 2,
          branch.relativeAngleDeg
        );
        return (
          <line
            key={`branch_inactive_${idx}`}
            x1={jx}
            y1={jy}
            x2={endPt.x}
            y2={endPt.y}
            stroke={INACTIVE_ROAD}
            strokeWidth="4.6"
          />
        );
      })}

      <path
        d={`M ${jx} 59 L ${jx} ${jy} L ${selectedEnd.x} ${selectedEnd.y}`}
        stroke={ACTIVE_CORE}
        strokeWidth="6.8"
      />
      <path
        d={`M ${jx} 59 L ${jx} ${jy} L ${selectedEnd.x} ${selectedEnd.y}`}
        stroke={ACTIVE_HIGHLIGHT}
        strokeWidth="2.3"
      />

      {renderArrowHead(
        selectedEnd.x,
        selectedEnd.y,
        targetAngle,
        ACTIVE_HIGHLIGHT,
        8.5
      )}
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
      <div className="p-3 sm:p-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onRepeatVoice}
          title="Tocar para repetir instrução de voz"
          className="flex-1 min-w-0 flex items-center gap-3.5 text-left active:opacity-80 transition-opacity"
        >
          <div
            className={`w-[72px] h-[72px] sm:w-[84px] sm:h-[84px] rounded-2xl border-2 flex items-center justify-center shrink-0 ${
              isOffRoute
                ? 'bg-amber-500/20 border-amber-400'
                : isArrived
                  ? 'bg-emerald-500/20 border-emerald-400'
                  : 'bg-[#080C12] border-cyan-400/60 shadow-[inset_0_0_14px_rgba(34,211,238,0.16)]'
            }`}
          >
            <DynamicManeuverArrowSvg
              maneuverType={snapshot.activeArrowType}
              roundaboutExit={snapshot.currentStep?.roundaboutExit}
              intersectionContext={snapshot.currentStep?.intersectionContext}
              className="w-14 h-14 sm:w-16 sm:h-16"
            />
          </div>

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
