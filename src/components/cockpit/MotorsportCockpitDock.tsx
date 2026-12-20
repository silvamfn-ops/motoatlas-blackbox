import React from 'react';
import { MotorsportSpeedometerArc } from './MotorsportSpeedometerArc';
import {
  SpeedLimitAndRadarRow,
  type CriticalRadarBannerData,
} from './SpeedLimitAndRadarRow';

export interface MotorsportCockpitDockProps {
  speedKmh: number;
  speedLimitKmh?: number | null;
  leanAngleDeg: number;
  maxLeanLeftDeg: number;
  maxLeanRightDeg: number;
  onResetLeanPeaks?: () => void;
  activeCriticalAlert?: CriticalRadarBannerData | null;
  gpsAccuracyMeters: number | null;
  isTelemetryLive: boolean;
  isRecording: boolean;
  isNavigationActive: boolean;
  onToggleRecording: () => void;
  onOpenRouteSelector: () => void;
  onQuickReportRadar?: () => void;
}

/**
 * Painel inferior unificado estilo Motorsport de alto contraste:
 * - Velocímetro digital gigante centrado + arco ciano (#00E5FF);
 * - Linha horizontal inferior de 3 indicadores (Lean Angle | Limite | Alerta Radar #FF2A4B);
 * - Barra de estado `GPS FIX: HIGH` | `TELEMETRY: LIVE`;
 * - Dois botões táteis de luvas (>= 56px): `REC • BLACKBOX` e `DESTINO / FREE-RIDE`.
 */
export const MotorsportCockpitDock: React.FC<MotorsportCockpitDockProps> = ({
  speedKmh,
  speedLimitKmh = null,
  leanAngleDeg,
  maxLeanLeftDeg,
  maxLeanRightDeg,
  onResetLeanPeaks,
  activeCriticalAlert = null,
  gpsAccuracyMeters,
  isTelemetryLive,
  isRecording,
  isNavigationActive,
  onToggleRecording,
  onOpenRouteSelector,
  onQuickReportRadar,
}) => {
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
      ? 'text-emerald-400'
      : gpsQualityLabel === 'MED'
        ? 'text-amber-300'
        : 'text-slate-400';

  return (
    <section
      aria-label="Painel de Instrumentação Motorsport"
      className="w-full max-w-xl mx-auto rounded-t-[28px] sm:rounded-[28px] bg-gradient-to-b from-[#0D131E]/92 via-[#0A0E14]/96 to-[#070A0F]/98 border-t-2 sm:border-2 border-slate-800/95 shadow-[0_-14px_40px_rgba(0,0,0,0.85)] backdrop-blur-xl px-3.5 pt-2.5 pb-3 sm:px-5 sm:pt-3 sm:pb-4 space-y-2.5 landscape:max-w-3xl landscape:py-2 landscape:space-y-1.5"
    >
      {/* Layout adaptativo Portrait (empilhado) vs Landscape (2 colunas sem scroll) */}
      <div className="flex flex-col landscape:grid landscape:grid-cols-12 landscape:items-center landscape:gap-3 space-y-2 landscape:space-y-0">
        {/* Bloco 1: Velocímetro Gigante + Arco Ciano */}
        <div className="landscape:col-span-5 flex items-center justify-center">
          <MotorsportSpeedometerArc
            speedKmh={speedKmh}
            speedLimitKmh={speedLimitKmh}
          />
        </div>

        {/* Bloco 2: Linha inferior com 3 indicadores (Lean Angle | Limite | Radar #FF2A4B) */}
        <div className="landscape:col-span-7">
          <SpeedLimitAndRadarRow
            leanAngleDeg={leanAngleDeg}
            maxLeanLeftDeg={maxLeanLeftDeg}
            maxLeanRightDeg={maxLeanRightDeg}
            onResetLeanPeaks={onResetLeanPeaks}
            speedLimitKmh={speedLimitKmh}
            currentSpeedKmh={speedKmh}
            activeCriticalAlert={activeCriticalAlert}
            onQuickReportRadar={onQuickReportRadar}
          />
        </div>
      </div>

      {/* Barra de Estado: GPS FIX: HIGH | TELEMETRY: LIVE */}
      <div className="flex items-center justify-between gap-2 px-1 pt-0.5 text-[11px] font-black tracking-wider uppercase">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#111827] border border-slate-800">
          <svg
            viewBox="0 0 24 24"
            className="w-3.5 h-3.5 text-emerald-400 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          >
            <polygon points="3 11 22 2 13 21 11 13 3 11" />
          </svg>
          <span className="text-slate-300">GPS FIX:</span>
          <span className={gpsQualityColor}>{gpsQualityLabel}</span>
        </div>

        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#111827] border border-slate-800">
          <span
            className={`w-2 h-2 rounded-full ${
              isTelemetryLive ? 'bg-cyan-400 animate-pulse' : 'bg-slate-500'
            }`}
          />
          <span className="text-slate-300">TELEMETRY:</span>
          <span className={isTelemetryLive ? 'text-cyan-300' : 'text-slate-400'}>
            {isTelemetryLive ? 'LIVE' : 'STANDBY'}
          </span>
        </div>
      </div>

      {/* Botões Táteis Operáveis com Luvas (>= 56px): REC • BLACKBOX e DESTINO / FREE-RIDE */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onToggleRecording}
          aria-pressed={isRecording}
          className={`min-h-[58px] sm:min-h-[62px] px-3 rounded-2xl border-2 flex flex-col items-center justify-center leading-tight active:scale-[0.98] transition-all shadow-lg ${
            isRecording
              ? 'bg-[#2A0B12] border-[#FF2A4B] text-[#FF2A4B] shadow-[0_0_24px_rgba(255,42,75,0.4)] animate-pulse'
              : 'bg-[#140E13] hover:bg-[#1E121A] border-[#FF2A4B]/75 text-[#FF2A4B]'
          }`}
        >
          <span className="flex items-center gap-1.5 text-base sm:text-lg font-black tracking-wider uppercase">
            <span>{isRecording ? 'STOP' : 'REC'}</span>
            <span
              className="w-3 h-3 rounded-full inline-block"
              style={{ backgroundColor: '#FF2A4B' }}
            />
          </span>
          <span className="text-[10px] font-extrabold tracking-[0.18em] text-rose-200/80 uppercase mt-0.5">
            BLACKBOX
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenRouteSelector}
          className={`min-h-[58px] sm:min-h-[62px] px-3 rounded-2xl border-2 flex flex-col items-center justify-center leading-tight active:scale-[0.98] transition-all shadow-lg ${
            isNavigationActive
              ? 'bg-[#072630] border-[#00E5FF] text-[#00E5FF] shadow-[0_0_22px_rgba(0,229,255,0.3)]'
              : 'bg-[#0B1922] hover:bg-[#0F2330] border-[#00E5FF]/80 text-[#00E5FF]'
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 text-[#00E5FF] mb-0.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="6" cy="19" r="3" />
            <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
            <circle cx="18" cy="5" r="3" />
          </svg>
          <span className="text-xs sm:text-sm font-black tracking-wide text-slate-100">
            {isNavigationActive ? 'Destino / Rota' : 'Destino / Free-Ride'}
          </span>
        </button>
      </div>
    </section>
  );
};

export default MotorsportCockpitDock;
