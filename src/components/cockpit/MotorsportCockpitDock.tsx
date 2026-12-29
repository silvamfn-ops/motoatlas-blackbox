import React from 'react';
import type { CriticalRadarBannerData } from './SpeedLimitAndRadarRow';

export interface MotorsportCockpitDockProps {
  speedKmh: number;
  speedLimitKmh?: number | null;
  currentRoadName?: string | null;
  leanAngleDeg: number;
  maxLeanLeftDeg: number;
  maxLeanRightDeg: number;
  onResetLeanPeaks?: () => void;
  activeCriticalAlert?: CriticalRadarBannerData | null;
  gpsAccuracyMeters: number | null;
  isTelemetryLive: boolean;
  isRecording: boolean;
  onToggleRecording: () => void;
  onQuickReportRadar?: () => void;
  /** Lado da barra lateral em Landscape ('LEFT' | 'RIGHT') */
  landscapeSide?: 'LEFT' | 'RIGHT';
}

export const MotorsportCockpitDock: React.FC<MotorsportCockpitDockProps> = ({
  speedKmh,
  speedLimitKmh = null,
  currentRoadName = null,
  leanAngleDeg,
  maxLeanLeftDeg,
  maxLeanRightDeg,
  onResetLeanPeaks,
  activeCriticalAlert = null,
  gpsAccuracyMeters,
  isTelemetryLive,
  isRecording,
  onToggleRecording,
  onQuickReportRadar,
  landscapeSide = 'RIGHT',
}) => {
  const safeSpeed = Number.isFinite(speedKmh) && speedKmh > 0 ? speedKmh : 0;
  const effectiveLimit =
    activeCriticalAlert?.speedLimitKmh ?? speedLimitKmh ?? 80;
  const isOverLimit =
    typeof effectiveLimit === 'number' &&
    effectiveLimit > 0 &&
    safeSpeed > effectiveLimit + 3;

  const safeLean = Number.isFinite(leanAngleDeg) ? leanAngleDeg : 0;
  const clampedLean = Math.max(-60, Math.min(60, safeLean));
  const absLean = Math.abs(Math.round(clampedLean));
  const safeMaxLeft = Math.min(60, Math.max(0, Math.round(maxLeanLeftDeg || 0)));
  const safeMaxRight = Math.min(60, Math.max(0, Math.round(maxLeanRightDeg || 0)));

  const speedRatio = Math.min(1, Math.max(0, safeSpeed / 160));
  const leanRatio = Math.min(1, Math.max(0, absLean / 55));

  const gpsQualityLabel =
    gpsAccuracyMeters === null
      ? 'WAIT'
      : gpsAccuracyMeters <= 25
        ? 'HIGH'
        : gpsAccuracyMeters <= 60
          ? 'MED'
          : 'LOW';

  const gpsQualityColor =
    gpsQualityLabel === 'HIGH'
      ? 'text-cyan-300'
      : gpsQualityLabel === 'MED'
        ? 'text-amber-300'
        : 'text-slate-400';

  const roadBadgeLabel =
    currentRoadName && currentRoadName.trim().length > 0
      ? currentRoadName.trim()
      : 'FREE-RIDE';

  const landscapeBorderClass =
    landscapeSide === 'LEFT'
      ? 'landscape:rounded-r-[26px] landscape:border-r-2 landscape:border-l-0 landscape:shadow-[14px_0_40px_rgba(0,0,0,0.88)]'
      : 'landscape:rounded-l-[26px] landscape:border-l-2 landscape:border-r-0 landscape:shadow-[-14px_0_40px_rgba(0,0,0,0.88)]';

  return (
    <section
      aria-label="Painel de Instrumentação Motorsport"
      className={`
        relative w-full max-w-xl mx-auto
        rounded-t-[30px]
        bg-gradient-to-b from-[#131922]/96 via-[#0C1017]/98 to-[#080B10]
        border-t-2 border-slate-700/90
        shadow-[0_-14px_40px_rgba(0,0,0,0.88)]
        backdrop-blur-xl
        px-3.5 pt-2 pb-3
        flex flex-col justify-between gap-1.5
        landscape:w-full landscape:max-w-none landscape:mx-0
        landscape:rounded-none ${landscapeBorderClass}
        landscape:border-t landscape:border-slate-700/80
        landscape:px-2.5 landscape:pt-1.5 landscape:pb-2
      `}
    >
      {/* Topo: Arco Segmentado Ciano + Badge GPS FIX */}
      <div className="flex flex-col items-center justify-center -mt-1">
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

        <div className="-mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#17202D] border border-slate-700/90 text-[10px] font-black tracking-wider uppercase">
          <svg
            viewBox="0 0 24 24"
            className="w-3 h-3 text-cyan-400"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          >
            <polygon points="3 11 22 2 13 21 11 13 3 11" />
          </svg>
          <span className="text-slate-300">GPS FIX:</span>
          <span className={gpsQualityColor}>{gpsQualityLabel}</span>
        </div>
      </div>

      {/* Corpo Principal em 3 Colunas Proporcionais (sem cortes em Landscape!) */}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)_minmax(0,0.95fr)] items-center gap-1">
        {/* Coluna Esquerda: Mota + Arco Radial Lean Angle + Picos -/+ */}
        <button
          type="button"
          onClick={onResetLeanPeaks}
          title="Tocar para repor picos máximos de inclinação"
          className="flex flex-col items-start justify-between py-0.5 px-0.5 rounded-2xl active:scale-95 transition-transform text-left select-none min-w-0"
        >
          <svg
            viewBox="0 0 36 22"
            className="w-7 h-4 text-slate-400 mb-0.5"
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
                x2="26"
                y2="14"
                stroke="#FFFFFF"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
            <span className="absolute bottom-0 right-0.5 text-[22px] landscape:text-[19px] font-black text-white leading-none tabular-nums">
              {absLean}°
            </span>
          </div>

          <div className="w-full flex items-center justify-between gap-0.5 pt-1 text-[8px] font-extrabold text-slate-300 tabular-nums">
            <span>-{safeMaxLeft}°</span>
            <span className="text-[7px] tracking-wider text-slate-400 uppercase truncate">
              LEAN
            </span>
            <span>+{safeMaxRight}°</span>
          </div>
        </button>

        {/* Coluna Central: Velocímetro Gigante + TELEMETRY: LIVE */}
        <div className="flex flex-col items-center justify-center text-center select-none min-w-0">
          <span
            className={`text-[58px] sm:text-[68px] landscape:text-[46px] font-black leading-none tracking-tight tabular-nums ${
              isOverLimit ? 'text-[#FF2A4B]' : 'text-white'
            }`}
          >
            {Math.round(safeSpeed)}
          </span>
          <span className="text-xs font-bold text-slate-300 -mt-0.5 mb-1.5">
            km/h
          </span>

          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#151E2B] border border-slate-700/90 text-[8px] font-black tracking-wider uppercase whitespace-nowrap max-w-full">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isTelemetryLive ? 'bg-cyan-400 animate-pulse' : 'bg-slate-500'
              }`}
            />
            <span className="text-slate-300 truncate">
              {isTelemetryLive ? 'TEL: LIVE' : 'TEL: STBY'}
            </span>
          </div>
        </div>

        {/* Coluna Direita: Botão REC • BLACKBOX + Sinal Limite/Radar + Via Atual */}
        <div className="flex flex-col items-end justify-between gap-1 min-w-0">
          <button
            type="button"
            onClick={onToggleRecording}
            aria-pressed={isRecording}
            className={`min-h-[34px] px-2 py-0.5 rounded-xl border flex flex-col items-center justify-center leading-none active:scale-95 transition-all shrink-0 ${
              isRecording
                ? 'bg-[#2B0C14] border-[#FF2A4B] text-[#FF2A4B] shadow-[0_0_16px_rgba(255,42,75,0.45)] animate-pulse'
                : 'bg-[#191318] hover:bg-[#24161E] border-[#FF2A4B]/70 text-[#FF2A4B]'
            }`}
          >
            <span className="flex items-center gap-1 text-[10px] font-black tracking-wider uppercase">
              <span>{isRecording ? 'STOP' : 'REC'}</span>
              <span
                className="w-1.5 h-1.5 rounded-full inline-block"
                style={{ backgroundColor: '#FF2A4B' }}
              />
            </span>
            <span className="text-[6.5px] font-extrabold tracking-[0.12em] text-rose-200/80 uppercase mt-0.5">
              BLACKBOX
            </span>
          </button>

          {activeCriticalAlert ? (
            <div
              role="alert"
              style={{ backgroundColor: '#FF2A4B' }}
              className="w-[54px] h-[54px] rounded-full border-[3px] border-white flex flex-col items-center justify-center text-white shadow-lg shrink-0"
            >
              <span className="text-[8px] font-black uppercase leading-none">
                RADAR
              </span>
              <span className="text-xs font-black tabular-nums leading-tight">
                {Math.round(activeCriticalAlert.distanceMeters)}m
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onQuickReportRadar}
              title="Reportar radar na via"
              className={`w-[54px] h-[54px] landscape:w-[48px] landscape:h-[48px] rounded-full bg-white border-[5px] border-[#E11D48] flex items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.65)] active:scale-95 transition-transform shrink-0 ${
                isOverLimit ? 'ring-4 ring-[#FF2A4B]/50' : ''
              }`}
            >
              <span className="text-[19px] landscape:text-[17px] font-black text-[#0A0E14] leading-none tabular-nums">
                {effectiveLimit}
              </span>
            </button>
          )}

          <div className="max-w-full px-2 py-0.5 rounded-full bg-[#152232] border border-cyan-500/40 text-[9px] font-black text-cyan-200 truncate text-center">
            {roadBadgeLabel}
          </div>
        </div>
      </div>
    </section>
  );
};

export default MotorsportCockpitDock;
