import React, { useEffect, useState } from 'react';
import { useTelemetrySelector } from '../../hooks/useTelemetrySelector';

/**
 * Mostrador radial de inclinação lateral (Lean Angle Esq/Dir) da v3,
 * ligado ao telemetryBus da v4 com acumulação local de picos máximos e reset por toque.
 */
export const LeanAngleGauge: React.FC = () => {
  const leanAngleDeg = useTelemetrySelector((f) => f.leanAngleDeg, 200);
  const [peaks, setPeaks] = useState<{ left: number; right: number }>({
    left: 0,
    right: 0,
  });

  const safeLean = Number.isFinite(leanAngleDeg) ? leanAngleDeg : 0;
  const clampedLean = Math.max(-60, Math.min(60, safeLean));
  const absLean = Math.abs(Math.round(clampedLean));

  useEffect(() => {
    if (clampedLean < -1) {
      const mag = Math.min(60, Math.round(Math.abs(clampedLean)));
      setPeaks((prev) => (mag > prev.left ? { ...prev, left: mag } : prev));
    } else if (clampedLean > 1) {
      const mag = Math.min(60, Math.round(clampedLean));
      setPeaks((prev) => (mag > prev.right ? { ...prev, right: mag } : prev));
    }
  }, [clampedLean]);

  const leanRatio = Math.min(1, Math.max(0, absLean / 55));

  // Calcula rotação dinâmica do ponteiro vetorial conforme inclinação esquerda/direita
  const needleAngleRad = ((-35 + clampedLean * 0.7) * Math.PI) / 180;
  const needleX = (44 + 28 * Math.sin(needleAngleRad)).toFixed(1);
  const needleY = (38 - 28 * Math.cos(needleAngleRad)).toFixed(1);

  return (
    <button
      type="button"
      onClick={() => setPeaks({ left: 0, right: 0 })}
      title="Tocar para repor picos máximos de inclinação"
      className="flex flex-col items-start justify-between py-0.5 px-0.5 rounded-2xl active:scale-95 transition-transform text-left select-none min-w-0 min-h-[56px]"
    >
      {/* Silhueta da mota inclinada conforme ângulo */}
      <svg
        viewBox="0 0 36 22"
        className="w-7 h-4 text-slate-400 mb-0.5 transition-transform duration-150"
        style={{ transform: `rotate(${Math.max(-45, Math.min(45, clampedLean))}deg)` }}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="7" cy="16" r="4" />
        <circle cx="29" cy="16" r="4" />
        <path d="M11 16h8l4-7h4M15 9l3 7M21 6h5" />
      </svg>

      {/* Arco radial + ponteiro + valor digital */}
      <div className="relative w-full h-[48px] landscape:h-[42px] flex items-end justify-center">
        <svg
          viewBox="0 0 90 64"
          className="w-[74px] landscape:w-[64px] h-[50px] landscape:h-[44px] overflow-visible"
          aria-hidden="true"
        >
          <path
            d="M 14 58 A 46 46 0 0 1 56 14"
            fill="none"
            stroke="rgba(148,163,184,0.25)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M 14 58 A 46 46 0 0 1 56 14"
            fill="none"
            stroke="#00E5FF"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray="66"
            strokeDashoffset={66 - 66 * Math.max(0.08, leanRatio)}
          />
          <line
            x1="44"
            y1="38"
            x2={needleX}
            y2={needleY}
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute bottom-0 right-0.5 text-[22px] landscape:text-[19px] font-black text-white leading-none tabular-nums">
          {absLean}°
        </span>
      </div>

      {/* Picos Máximos Esquerda / Direita */}
      <div className="w-full flex items-center justify-between gap-0.5 pt-1 text-[8px] font-extrabold text-slate-300 tabular-nums">
        <span>-{peaks.left}°</span>
        <span className="text-[7px] tracking-wider text-slate-400 uppercase truncate">
          LEAN
        </span>
        <span>+{peaks.right}°</span>
      </div>
    </button>
  );
};

export default LeanAngleGauge;
