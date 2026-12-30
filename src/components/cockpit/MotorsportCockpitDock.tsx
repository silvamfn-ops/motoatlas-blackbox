import React from 'react';
import { Navigation, Square } from 'lucide-react';
import { useTelemetrySelector } from '../../hooks/useTelemetrySelector';

interface MotorsportCockpitDockProps {
  isRecording: boolean;
  onStopBlackbox: () => void;
}

export const MotorsportCockpitDock: React.FC<MotorsportCockpitDockProps> = ({
  isRecording,
  onStopBlackbox,
}) => {
  const speedKmh = useTelemetrySelector((f) => Math.round(f.speedKmh), 250);
  const leanDeg = useTelemetrySelector((f) => Math.round(f.leanAngleDeg), 200);
  const accuracyM = useTelemetrySelector((f) => Math.round(f.gpsAccuracyM), 1000);
  const currentRoad = useTelemetrySelector((f) => f.currentRoadName, 500);
  const radar = useTelemetrySelector((f) => f.activeRadarWarning, 250);
  const roadLimit = useTelemetrySelector((f) => f.currentSpeedLimitKmh, 500);
  const speedLimit = radar?.speedLimitKmh ?? roadLimit ?? 50;

  const gpsQuality =
    accuracyM <= 12 ? 'HIGH' : accuracyM <= 30 ? 'MED' : 'LOW';

  return (
    <div className="relative rounded-2xl bg-[#0b1322]/95 border border-cyan-400/70 shadow-[0_0_24px_rgba(34,211,238,0.16)] px-3.5 pt-4 pb-3 select-none">
      {/* Pílula flutuante superior: GPS FIX */}
      <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-[#0f172a] border border-cyan-400/60 flex items-center gap-1.5 shadow">
        <Navigation className="w-3 h-3 text-cyan-400 rotate-45" />
        <span className="text-[10px] font-black tracking-wider text-slate-300">
          GPS FIX:{' '}
          <span
            className={
              gpsQuality === 'HIGH'
                ? 'text-emerald-400'
                : gpsQuality === 'MED'
                ? 'text-amber-400'
                : 'text-red-400'
            }
          >
            {gpsQuality}
          </span>
        </span>
      </div>

      {/* Corpo em 3 colunas: Inclinação | Velocidade | Stop + Limite */}
      <div className="grid grid-cols-3 items-center gap-2">
        {/* Coluna 1: Inclinação / Lean Angle */}
        <div className="flex flex-col items-start">
          <div className="flex items-center gap-1.5">
            {/* Silhueta leve da mota inclinada */}
            <svg
              width="28"
              height="24"
              viewBox="0 0 32 28"
              className="text-cyan-400 transition-transform duration-150"
              style={{ transform: `rotate(${Math.max(-45, Math.min(45, leanDeg))}deg)` }}
            >
              <circle cx="16" cy="6" r="3" fill="currentColor" />
              <path
                d="M16 10 L11 18 L21 18 Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <line x1="16" y1="18" x2="16" y2="25" stroke="currentColor" strokeWidth="2.5" />
            </svg>
            <span className="text-xl font-black text-white tabular-nums">
              {Math.abs(leanDeg)}°
            </span>
          </div>
          <div className="text-[9px] font-bold tracking-wider text-slate-400 mt-1">
            -60° <span className="text-cyan-400">LEAN</span> +60°
          </div>
        </div>

        {/* Coluna 2: Velocímetro Central */}
        <div className="flex flex-col items-center justify-center">
          <div className="text-4xl sm:text-5xl font-black text-white leading-none tabular-nums">
            {speedKmh}
          </div>
          <div className="text-[11px] font-bold text-slate-400 mt-0.5">km/h</div>
          <div className="mt-1 px-2 py-0.5 rounded-full bg-slate-900 border border-cyan-500/40 flex items-center gap-1">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isRecording ? 'bg-cyan-400' : 'bg-slate-500'
              }`}
            />
            <span className="text-[9px] font-black tracking-wider text-cyan-300">
              {isRecording ? 'TEL: LIVE' : 'STANDBY'}
            </span>
          </div>
        </div>

        {/* Coluna 3: Botão STOP BLACKBOX + Sinal de Limite + Rua */}
        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={onStopBlackbox}
            className="px-2.5 py-1.5 rounded-xl bg-rose-600 active:bg-rose-500 border border-rose-300/60 text-white flex flex-col items-center leading-none shadow-md"
          >
            <span className="text-[10px] font-black tracking-wider flex items-center gap-1">
              STOP <Square className="w-2.5 h-2.5 fill-current" />
            </span>
            <span className="text-[8px] font-bold opacity-90 mt-0.5">BLACKBOX</span>
          </button>

          <div className="h-11 w-11 rounded-full border-4 border-red-500 bg-white text-slate-950 font-black text-sm flex items-center justify-center shadow">
            {speedLimit}
          </div>

          <div className="max-w-[105px] px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-700 text-[9px] font-bold text-slate-300 truncate">
            {currentRoad || 'Via Local'}
          </div>
        </div>
      </div>
    </div>
  );
};
