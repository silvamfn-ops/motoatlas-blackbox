import React from 'react';

export interface MotorsportSpeedometerArcProps {
  speedKmh: number;
  maxSpeedKmh?: number;
  speedLimitKmh?: number | null;
}

/**
 * Velocímetro digital gigante centrado (`tabular-nums`, +30% legibilidade)
 * encimado por arco de progresso ciano (#00E5FF) estilo Motorsport,
 * totalmente renderizado em SVG puro compatível com Safari iOS 15.8.8.
 */
export const MotorsportSpeedometerArc: React.FC<MotorsportSpeedometerArcProps> = ({
  speedKmh,
  maxSpeedKmh = 180,
  speedLimitKmh = null,
}) => {
  const safeSpeed = Number.isFinite(speedKmh) && speedKmh > 0 ? speedKmh : 0;
  const clampedRatio = Math.min(1, Math.max(0, safeSpeed / maxSpeedKmh));
  const isOverLimit =
    typeof speedLimitKmh === 'number' &&
    speedLimitKmh > 0 &&
    safeSpeed > speedLimitKmh + 3;

  // Arco superior de 150° a 390° (240° de varrimento)
  const cx = 130;
  const cy = 96;
  const radius = 84;
  const startAngleDeg = 195;
  const sweepAngleDeg = 150;

  const polarToCartesian = (angleDeg: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  };

  const describeArc = (startDeg: number, endDeg: number) => {
    const start = polarToCartesian(startDeg);
    const end = polarToCartesian(endDeg);
    const largeArcFlag = endDeg - startDeg <= 180 ? '0' : '1';
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  };

  const trackPath = describeArc(startAngleDeg, startAngleDeg + sweepAngleDeg);
  const activeEndDeg = startAngleDeg + sweepAngleDeg * clampedRatio;
  const activePath =
    clampedRatio > 0.005 ? describeArc(startAngleDeg, activeEndDeg) : '';

  const strokeColor = isOverLimit ? '#FF2A4B' : '#00E5FF';

  return (
    <div className="relative flex flex-col items-center justify-center w-full select-none">
      {/* Arco SVG Ciano (#00E5FF) */}
      <svg
        viewBox="0 0 260 112"
        className="w-full max-w-[260px] h-[94px] sm:h-[104px] overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <filter id="motoCyanGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Pista de fundo do arco */}
        <path
          d={trackPath}
          fill="none"
          stroke="rgba(148, 163, 184, 0.24)"
          strokeWidth="10"
          strokeLinecap="round"
        />

        {/* Marcas subtis de escala Motorsport */}
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const deg = startAngleDeg + sweepAngleDeg * tick;
          const rad = (deg * Math.PI) / 180;
          const x1 = cx + (radius - 10) * Math.cos(rad);
          const y1 = cy + (radius - 10) * Math.sin(rad);
          const x2 = cx + (radius - 5) * Math.cos(rad);
          const y2 = cy + (radius - 5) * Math.sin(rad);
          return (
            <line
              key={tick}
              x1={x1.toFixed(1)}
              y1={y1.toFixed(1)}
              x2={x2.toFixed(1)}
              y2={y2.toFixed(1)}
              stroke="rgba(226, 232, 240, 0.35)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          );
        })}

        {/* Arco ativo ciano luminoso */}
        {activePath && (
          <path
            d={activePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="10"
            strokeLinecap="round"
            filter="url(#motoCyanGlow)"
          />
        )}
      </svg>

      {/* Leitura Digital Gigante Centrada (+30% legibilidade, tabular-nums) */}
      <div className="-mt-12 sm:-mt-14 flex items-baseline justify-center gap-1.5">
        <span
          className={`font-black tracking-tight leading-none tabular-nums ${
            isOverLimit ? 'text-[#FF2A4B]' : 'text-white'
          } text-[64px] sm:text-[74px] landscape:text-[56px]`}
          style={{
            textShadow: isOverLimit
              ? '0 0 24px rgba(255,42,75,0.45)'
              : '0 2px 18px rgba(0,229,255,0.22)',
          }}
        >
          {Math.round(safeSpeed)}
        </span>
        <span className="text-sm sm:text-base font-extrabold tracking-wide text-slate-300 lowercase">
          km/h
        </span>
      </div>
    </div>
  );
};

export default MotorsportSpeedometerArc;
