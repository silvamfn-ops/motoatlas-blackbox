import React from 'react';

export interface LeanAngleGaugeProps {
  /** Ângulo instantâneo em graus: negativo = Esquerda, positivo = Direita */
  leanAngleDeg: number;
  /** Pico máximo acumulado para a esquerda (valor absoluto em graus) */
  maxLeanLeftDeg: number;
  /** Pico máximo acumulado para a direita (valor absoluto em graus) */
  maxLeanRightDeg: number;
  /** Botão opcional de reset rápido dos picos */
  onResetPeaks?: () => void;
}

/**
 * Mostrador radial graduado de inclinação lateral (Lean Angle Esq/Dir)
 * com ponteiro dinâmico e registo contínuo dos picos máximos Esquerda / Direita.
 */
export const LeanAngleGauge: React.FC<LeanAngleGaugeProps> = ({
  leanAngleDeg,
  maxLeanLeftDeg,
  maxLeanRightDeg,
  onResetPeaks,
}) => {
  const safeLean = Number.isFinite(leanAngleDeg) ? leanAngleDeg : 0;
  const clampedLean = Math.max(-60, Math.min(60, safeLean));
  const absLean = Math.abs(Math.round(clampedLean));

  const safeMaxLeft = Math.min(60, Math.max(0, Math.round(maxLeanLeftDeg || 0)));
  const safeMaxRight = Math.min(
    60,
    Math.max(0, Math.round(maxLeanRightDeg || 0))
  );

  // Semicírculo superior: -90° (topo = 0° inclinação), -150° (Esq -60°), -30° (Dir +60°)
  const cx = 64;
  const cy = 54;
  const radius = 44;

  const angleToPoint = (leanDeg: number, r: number) => {
    const svgAngleRad = ((-90 + leanDeg) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(svgAngleRad),
      y: cy + r * Math.sin(svgAngleRad),
    };
  };

  const describeLeanArc = (fromDeg: number, toDeg: number) => {
    const startDeg = Math.min(fromDeg, toDeg);
    const endDeg = Math.max(fromDeg, toDeg);
    if (endDeg - startDeg < 0.8) return '';
    const p1 = angleToPoint(startDeg, radius);
    const p2 = angleToPoint(endDeg, radius);
    return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${radius} ${radius} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  };

  const baseTrack = describeLeanArc(-58, 58);
  const activeSweep = describeLeanArc(0, clampedLean);
  const needleTip = angleToPoint(clampedLean, radius + 3);
  const leftPeakMarker =
    safeMaxLeft > 1 ? angleToPoint(-safeMaxLeft, radius) : null;
  const rightPeakMarker =
    safeMaxRight > 1 ? angleToPoint(safeMaxRight, radius) : null;

  return (
    <button
      type="button"
      onClick={onResetPeaks}
      title="Tocar para repor picos máximos de inclinação"
      className="flex flex-col items-center justify-between px-2 py-1.5 rounded-2xl bg-[#0D131D]/90 border border-slate-800/90 active:scale-95 transition-transform min-h-[78px] w-full text-center select-none"
    >
      <div className="relative w-full flex items-center justify-center">
        <svg
          viewBox="0 0 128 60"
          className="w-[116px] sm:w-[126px] h-[54px] overflow-visible"
          aria-hidden="true"
        >
          {/* Arco base */}
          <path
            d={baseTrack}
            fill="none"
            stroke="rgba(148, 163, 184, 0.25)"
            strokeWidth="5"
            strokeLinecap="round"
          />

          {/* Marca central 0° */}
          <line
            x1={cx}
            y1={cy - radius - 4}
            x2={cx}
            y2={cy - radius + 5}
            stroke="rgba(226, 232, 240, 0.6)"
            strokeWidth="2"
          />

          {/* Arco ciano da inclinação atual */}
          {activeSweep && (
            <path
              d={activeSweep}
              fill="none"
              stroke="#00E5FF"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
          )}

          {/* Marcador de pico máximo Esquerda */}
          {leftPeakMarker && (
            <circle
              cx={leftPeakMarker.x.toFixed(1)}
              cy={leftPeakMarker.y.toFixed(1)}
              r="3"
              fill="#38BDF8"
            />
          )}

          {/* Marcador de pico máximo Direita */}
          {rightPeakMarker && (
            <circle
              cx={rightPeakMarker.x.toFixed(1)}
              cy={rightPeakMarker.y.toFixed(1)}
              r="3"
              fill="#38BDF8"
            />
          )}

          {/* Ponteiro radial de inclinação */}
          <line
            x1={cx}
            y1={cy - 12}
            x2={needleTip.x.toFixed(1)}
            y2={needleTip.y.toFixed(1)}
            stroke="#FFFFFF"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>

        {/* Valor central em graus */}
        <span className="absolute bottom-0.5 text-xl sm:text-2xl font-black text-white tabular-nums leading-none">
          {absLean}°
        </span>
      </div>

      {/* Picos Máximos Esquerda e Direita */}
      <div className="w-full flex items-center justify-between px-1.5 text-[11px] font-extrabold text-slate-400 tabular-nums">
        <span title="Máximo Esquerda">E {safeMaxLeft}°</span>
        <span className="text-[9px] uppercase tracking-wider text-slate-500">
          LEAN
        </span>
        <span title="Máximo Direita">D {safeMaxRight}°</span>
      </div>
    </button>
  );
};

export default LeanAngleGauge;
