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
  /** Estado já filtrado por tolerância (+5 km/h ou +5%), persistência 2.5s e janela de 4s */
  isSpeedLimitExceeded?: boolean;
  activeCriticalAlert?: CriticalRadarBannerData | null;
  onQuickReportRadar?: () => void;
}

export const SpeedLimitAndRadarRow: React.FC<SpeedLimitAndRadarRowProps> = ({
  leanAngleDeg,
  maxLeanLeftDeg,
  maxLeanRightDeg,
  onResetLeanPeaks,
  speedLimitKmh = null,
  currentSpeedKmh,
  isSpeedLimitExceeded,
  activeCriticalAlert = null,
  onQuickReportRadar,
}) => {
  const effectiveLimit =
    activeCriticalAlert?.speedLimitKmh ?? speedLimitKmh ?? null;

  const fallbackToleranceKmh =
    typeof effectiveLimit === 'number' && effectiveLimit > 0
      ? Math.max(5, effectiveLimit * 0.05)
      : 5;

  const isSpeeding =
    typeof isSpeedLimitExceeded === 'boolean'
      ? isSpeedLimitExceeded
      : typeof effectiveLimit === 'number' &&
        effectiveLimit > 0 &&
        currentSpeedKmh > effectiveLimit + fallbackToleranceKmh;

  const formattedRadarDistance = activeCriticalAlert
    ? activeCriticalAlert.distanceMeters >= 1000
      ? `${(activeCriticalAlert.distanceMeters / 1000).toFixed(1)}km`
      : `${Math.max(10, Math.round(activeCriticalAlert.distanceMeters))}m`
    : null;

  return (
    <div className="grid grid-cols-3 items-stretch gap-1.5 sm:gap-2.5 w-full">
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
          aria-label={
            effectiveLimit !== null
              ? `Limite de velocidade ${effectiveLimit} km/h`
              : 'Limite de velocidade não disponível'
          }
          className={`w-[66px] h-[66px] sm:w-[74px] sm:h-[74px] landscape:w-[58px] landscape:h-[58px] rounded-full bg-white border-[6px] sm:border-[7px] landscape:border-[5px] border-[#E11D48] flex flex-col items-center justify-center shadow-[0_6px_22px_rgba(0,0,0,0.65)] transition-transform ${
            isSpeeding ? 'scale-105 ring-4 ring-[#FF2A4B]/60' : ''
          }`}
        >
          <span className="text-xl sm:text-[26px] landscape:text-lg font-black text-[#0A0E14] leading-none tabular-nums tracking-tight">
            {effectiveLimit !== null ? effectiveLimit : '--'}
          </span>
        </div>
      </div>

      {/* 3. Direita: Cartão vermelho dinâmico de alerta de radar (#FF2A4B) */}
      {activeCriticalAlert ? (
        <div
          role="alert"
          style={{ backgroundColor: '#FF2A4B' }}
          className="px-2 py-1.5 rounded-2xl border-2 border-rose-200/80 shadow-[0_0_26px_rgba(255,42,75,0.55)] flex flex-col sm:flex-row landscape:flex-col items-center justify-center gap-1 text-white min-h-[76px] text-center"
        >
          <div className="w-7 h-7 landscape:w-6 landscape:h-6 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="w-4 h-4 text-white"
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
            <span className="text-[11px] font-black tracking-tight text-white truncate">
              {activeCriticalAlert.title || 'Radar'}
            </span>
            <span className="text-sm font-black text-white tabular-nums">
              {formattedRadarDistance}
            </span>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onQuickReportRadar}
          title="Reportar radar ou ponto de perigo na via"
          className="px-1.5 py-1.5 rounded-2xl bg-[#0D131D]/90 hover:bg-slate-800/90 border border-slate-700/90 active:scale-95 transition-all flex flex-col items-center justify-center gap-1 min-h-[76px] text-center"
        >
          <span className="text-[9px] font-black uppercase tracking-wider text-emerald-400 leading-tight">
            VIA LIVRE
          </span>
          <span className="text-[11px] font-extrabold text-rose-300 leading-tight">
            + RADAR
          </span>
        </button>
      )}
    </div>
  );
};

export default SpeedLimitAndRadarRow;
