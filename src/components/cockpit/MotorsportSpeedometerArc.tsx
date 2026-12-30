import React from 'react';

export interface MotorsportSpeedometerArcProps {
  speedKmh: number;
  maxSpeedKmh?: number;
  speedLimitKmh?: number | null;
}

/**
 * Arco segmentado ciano (#00E5FF) estilo Motorsport (v3)
 * Renderizado em SVG puro sem filtros pesados para máxima fluidez no Safari iOS 15.8.8.
 */
export const MotorsportSpeedometerArc: React.FC<MotorsportSpeedometerArcProps> = ({
  speedKmh,
  maxSpeedKmh = 160,
  speedLimitKmh = null,
}) => {
  const safeSpeed = Number.isFinite(speedKmh) && speedKmh > 0 ? speedKmh : 0;
  const speedRatio = Math.min(1, Math.max(0, safeSpeed / maxSpeedKmh));
  const isOverLimit =
    typeof speedLimitKmh === 'number' &&
    speedLimitKmh > 0 &&
    safeSpeed > speedLimitKmh + 3;

  return (
    <svg
      viewBox="0 0 260 36"
      className="w-[210px] landscape:w-[175px] h-[26px] landscape:h-[20px] overflow-visible"
      aria-hidden="true"
    >
      <path
        d="M 18 30 Q 65 8 130 8 Q 195 8 242 30"
        fill="none"
        stroke="rgba(148,163,184,0.22)"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M 18 30 Q 65 8 130 8 Q 195 8 242 30"
        fill="none"
        stroke={isOverLimit ? '#FF2A4B' : '#00E5FF'}
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray="232"
        strokeDashoffset={232 - 232 * Math.max(0.18, speedRatio)}
      />
    </svg>
  );
};

export default MotorsportSpeedometerArc;
