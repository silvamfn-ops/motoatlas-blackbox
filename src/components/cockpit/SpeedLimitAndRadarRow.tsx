import React from 'react';
import { LeanAngleGauge } from './LeanAngleGauge';

export interface CriticalRadarBannerData {
  title: string;
  distanceMeters: number;
  speedLimitKmh?: number | null;
}

export interface SpeedLimitAndRadarRowProps {
  leanAngleDeg: number;
  maxLeanLeftDeg: number;
  maxLeanRightDeg: number;
  onResetLeanPeaks?: () => void;
  speedLimitKmh?: number | null;
  currentSpeedKmh: number;
  activeCriticalAlert?: CriticalRadarBannerData | null;
  onQuickReportRadar?: () => void;
}

/**
 * Linha horizontal inferior do painel de instrumentação Motorsport:
 * [1] Arco graduado de inclinação (Lean Angle Esq/Dir) à esquerda;
 * [2] Sinal circular regulamentar de limite de velocidade ao centro;
 * [3] Cartão vermelho dinâmico de alerta de radar (#FF2A4B) à direita.
 */
export const SpeedLimitAndRadarRow: React.FC<SpeedLimitAndRadarRowProps> = ({
  leanAngleDeg,
  maxLeanLeftDeg,
  maxLeanRightDeg,
  onResetLeanPeaks,
  speedLimitKmh = null,
  currentSpeedKmh,
  activeCriticalAlert = null,
  onQuickReportRadar,
}) => {
  const effectiveLimit =
    activeCriticalAlert?.speedLimitKmh ?? speedLimitKmh ?? 80;
  const isSpeeding =
    typeof effectiveLimit === 'number' &&
    effectiveLimit > 0 &&
    currentSpeedKmh > effectiveLimit + 3;

  const formattedRadarDistance = activeCriticalAlert
    ? activeCriticalAlert.distanceMeters >= 1000
      ? `${(activeCriticalAlert.distanceMeters / 1000).toFixed(1)}km`
      : `${Math.max(10, Math.round(activeCriticalAlert.distanceMeters))}m`
    : null;

  return (
    <div className="grid grid-cols-3 items-stretch gap-2 sm:gap-3 w-full">
      {/* 1. Esquerda: Arco graduado Lean Angle */}
      <LeanAngleGauge
        leanAngleDeg={leanAngleDeg}
        maxLeanLeftDeg={maxLeanLeftDeg}
        maxLeanRightDeg={maxLeanRightDeg}
        onResetPeaks={onResetLeanPeaks}
      />

      {/* 2. Centro: Sinal circular de limite de velocidade */}
      <div className="flex items-center justify-center">
        <div
          aria-label={`Limite de velocidade ${effectiveLimit} km/h`}
          className={`w-[70px] h-[70px] sm:w-[76px] sm:h-[76px] rounded-full bg-white border-[7px] border-[#E11D48] flex flex-col items-center justify-center shadow-[0_6px_22px_rgba(0,0,0,0.65)] transition-transform ${
            isSpeeding ? 'scale-105 ring-4 ring-[#FF2A4B]/50' : ''
          }`}
        >
          <span className="text-2xl sm:text-[28px] font-black text-[#0A0E14] leading-none tabular-nums tracking-tight">
            {effectiveLimit}
          </span>
        </div>
      </div>

      {/* 3. Direita: Cartão vermelho dinâmico de alerta de radar (#FF2A4B) */}
      {activeCriticalAlert ? (
        <div
          role="alert"
          style={{ backgroundColor: '#FF2A4B' }}
          className="px-2.5 py-2 rounded-2xl border-2 border-rose-200/80 shadow-[0_0_26px_rgba(255,42,75,0.55)] flex items-center justify-center gap-2 text-white min-h-[78px]"
        >
          {/* Ícone Câmara Radar */}
          <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-white"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="2" y="7" width="13" height="10" rx="2" />
              <circle cx="8.5" cy="12" r="2.5" />
              <path d="M18 9a5 5 0 0 1 0 6" />
              <path d="M20.5 6.5a8.5 8.5 0 0 1 0 11" />
            </svg>
          </div>

          <div className="flex flex-col justify-center min-w-0 leading-tight">
            <span className="text-xs sm:text-sm font-black tracking-tight text-white truncate">
              {activeCriticalAlert.title || 'Radar'}
            </span>
            <span className="text-base sm:text-lg font-black text-white tabular-nums">
              {formattedRadarDistance}
            </span>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onQuickReportRadar}
          title="Reportar radar ou ponto de perigo na via"
          className="px-2.5 py-2 rounded-2xl bg-[#0D131D]/90 hover:bg-slate-800/90 border border-slate-700/90 active:scale-95 transition-all flex flex-col items-center justify-center gap-1 min-h-[78px] text-center"
        >
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
            VIA LIVRE
          </span>
          <span className="text-xs font-extrabold text-rose-300">
            + RADAR
          </span>
        </button>
      )}
    </div>
  );
};

export default SpeedLimitAndRadarRow;
