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

  return (
    <section
      aria-label="Painel de Instrumentação Motorsport"
      className="
        relative w-full max-w-xl mx-auto
        rounded-t-[30px]
        bg-gradient-to-b from-[#131922]/96 via-[#0C1017]/98 to-[#080B10]
        border-t-2 border-slate-700/90
        shadow-[0_-14px_40px_rgba(0,0,0,0.88)]
        backdrop-blur-xl
        px-3.5 pt-2 pb-3
        flex flex-col justify-between gap-1.5
        landscape:w-[290px] landscape:max-w-none landscape:mx-0
        landscape:h-full landscape:rounded-none landscape:rounded-l-[28px]
        landscape:border-t-0 landscape:border-l-2 landscape:border-slate-700/90
        landscape:shadow-[-14px_0_40px_rgba(0,0,0,0.88)]
        landscape:px-3 landscape:py-2.5
      "
    >
      {/* Topo: Arco Segmentado Ciano + Badge GPS FIX */}
      <div className="flex flex-col items-center justify-center -mt-1">
        <svg
          viewBox="0 0 260 36"
          className="w-[230px] h-[30px] overflow-visible"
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

        <div className="-mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#17202D] border border-slate-700/90 text-[10px] font-black tracking-wider uppercase">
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

      {/* Corpo Principal em 3 Colunas: [Lean Angle] | [Velocímetro] | [REC + Limite + Via] */}
      <div className="grid grid-cols-[1fr_1.15fr_1fr] items-center gap-1.5">
        {/* Coluna Esquerda: Mota + Arco Radial Lean Angle + Picos -/+ */}
        <button
          type="button"
          onClick={onResetLeanPeaks}
          title="Tocar para repor picos máximos de inclinação"
          className="flex flex-col items-start justify-between py-1 px-1 rounded-2xl active:scale-95 transition-transform text-left select-none"
        >
          {/* Ícone Mota */}
          <svg
            viewBox="0 0 36 22"
            className="w-8 h-5 text-slate-400 mb-0.5"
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

          {/* Arco de Inclinação + Ponteiro Branco + Valor em Graus */}
          <div className="relative w-full h-[54px] flex items-end justify-center">
            <svg
              viewBox="0 0 90 64"
              className="w-[84px] h-[58px] overflow-visible"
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
            <span className="absolute bottom-0 right-1 text-[26px] font-black text-white leading-none tabular-nums">
              {absLean}°
            </span>
          </div>

          {/* Rodapé -28° LEAN ANGLE +28° */}
          <div className="w-full flex items-center justify-between gap-0.5 pt-1 text-[9px] font-extrabold text-slate-300 tabular-nums">
            <span>-{safeMaxLeft}°</span>
            <span className="text-[8px] tracking-wider text-slate-400 uppercase">
              LEAN ANGLE
            </span>
            <span>+{safeMaxRight}°</span>
          </div>
        </button>

        {/* Coluna Central: Velocímetro Gigante + TELEMETRY: LIVE */}
        <div className="flex flex-col items-center justify-center text-center select-none">
          <span
            className={`text-[64px] sm:text-[72px] landscape:text-[54px] font-black leading-none tracking-tight tabular-nums ${
              isOverLimit ? 'text-[#FF2A4B]' : 'text-white'
            }`}
          >
            {Math.round(safeSpeed)}
          </span>
          <span className="text-sm font-bold text-slate-300 -mt-0.5 mb-2">
            km/h
          </span>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#151E2B] border border-slate-700/90 text-[9px] font-black tracking-wider uppercase whitespace-nowrap">
            <span
              className={`w-2 h-2 rounded-full ${
                isTelemetryLive ? 'bg-cyan-400 animate-pulse' : 'bg-slate-500'
              }`}
            />
            <span className="text-slate-300">TELEMETRY:</span>
            <span className={isTelemetryLive ? 'text-cyan-300' : 'text-slate-400'}>
              {isTelemetryLive ? 'LIVE' : 'STBY'}
            </span>
          </div>
        </div>

        {/* Coluna Direita: Botão REC • BLACKBOX + Sinal Limite/Radar + Via Atual */}
        <div className="flex flex-col items-end justify-between gap-1.5">
          <button
            type="button"
            onClick={onToggleRecording}
            aria-pressed={isRecording}
            className={`min-h-[38px] px-2.5 py-1 rounded-xl border flex flex-col items-center justify-center leading-none active:scale-95 transition-all ${
              isRecording
                ? 'bg-[#2B0C14] border-[#FF2A4B] text-[#FF2A4B] shadow-[0_0_16px_rgba(255,42,75,0.45)] animate-pulse'
                : 'bg-[#191318] hover:bg-[#24161E] border-[#FF2A4B]/70 text-[#FF2A4B]'
            }`}
          >
            <span className="flex items-center gap-1 text-[11px] font-black tracking-wider uppercase">
              <span>{isRecording ? 'STOP' : 'REC'}</span>
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: '#FF2A4B' }}
              />
            </span>
            <span className="text-[7px] font-extrabold tracking-[0.14em] text-rose-200/80 uppercase mt-0.5">
              BLACKBOX
            </span>
          </button>

          {/* Sinal Circular Regulamentar de Limite (ou Alerta Radar #FF2A4B) */}
          {activeCriticalAlert ? (
            <div
              role="alert"
              style={{ backgroundColor: '#FF2A4B' }}
              className="w-[64px] h-[64px] rounded-full border-4 border-white flex flex-col items-center justify-center text-white shadow-lg"
            >
              <span className="text-[9px] font-black uppercase leading-none">
                RADAR
              </span>
              <span className="text-sm font-black tabular-nums leading-tight">
                {Math.round(activeCriticalAlert.distanceMeters)}m
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onQuickReportRadar}
              title="Reportar radar na via"
              className={`w-[62px] h-[62px] rounded-full bg-white border-[6px] border-[#E11D48] flex items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.65)] active:scale-95 transition-transform ${
                isOverLimit ? 'ring-4 ring-[#FF2A4B]/50' : ''
              }`}
            >
              <span className="text-[22px] font-black text-[#0A0E14] leading-none tabular-nums">
                {effectiveLimit}
              </span>
            </button>
          )}

          {/* Badge Via Atual (ex.: IC19) */}
          <div className="max-w-[96px] px-2.5 py-0.5 rounded-full bg-[#152232] border border-cyan-500/40 text-[10px] font-black text-cyan-200 truncate text-center">
            {roadBadgeLabel}
          </div>
        </div>
      </div>
    </section>
  );
};

export default MotorsportCockpitDock;
