import React from 'react';
import { Square } from 'lucide-react';
import { useTelemetrySelector } from '../../hooks/useTelemetrySelector';
import { rideStore, useRideStore } from '../../store/rideStore';
import { MotorsportSpeedometerArc } from './MotorsportSpeedometerArc';
import { LeanAngleGauge } from './LeanAngleGauge';
import { SpeedLimitAndRadarRow } from './SpeedLimitAndRadarRow';

interface MotorsportCockpitDockProps {
  isRecording: boolean;
  onStopBlackbox: () => void;
}

export const MotorsportCockpitDock: React.FC<MotorsportCockpitDockProps> = ({
  isRecording,
  onStopBlackbox,
}) => {
  const panelSide = useRideStore((s) => s.mapUi.panelSide);

  const speedKmh = useTelemetrySelector((f) => Math.round(f.speedKmh), 250);
  const accuracyM = useTelemetrySelector((f) => Math.round(f.gpsAccuracyM), 1000);
  const currentRoad = useTelemetrySelector((f) => f.currentRoadName, 500);
  const radar = useTelemetrySelector((f) => f.activeRadarWarning, 250);
  const roadLimit = useTelemetrySelector((f) => f.currentSpeedLimitKmh, 500);
  const limitSource = useTelemetrySelector((f) => f.speedLimitSource, 500);

  const effectiveLimit: number | null =
    typeof radar?.speedLimitKmh === 'number' && radar.speedLimitKmh > 0
      ? radar.speedLimitKmh
      : typeof roadLimit === 'number' && roadLimit > 0
      ? roadLimit
      : 50;
  const isOverLimit =
    effectiveLimit !== null && speedKmh > effectiveLimit + 3;

  const gpsQualityLabel =
    accuracyM <= 25 ? 'HIGH' : accuracyM <= 60 ? 'MED' : 'LOW';

  const gpsQualityColor =
    gpsQualityLabel === 'HIGH'
      ? 'text-[#00E5FF]'
      : gpsQualityLabel === 'MED'
      ? 'text-amber-300'
      : 'text-slate-400';

  const roadBadgeLabel =
    currentRoad && currentRoad.trim().length > 0
      ? currentRoad.trim()
      : 'FREE-RIDE';

  const landscapeBorderClass =
    panelSide === 'ESQUERDA'
      ? 'landscape:rounded-r-[26px] landscape:border-r-2 landscape:border-l-0 landscape:shadow-[14px_0_40px_rgba(0,0,0,0.92)]'
      : 'landscape:rounded-l-[26px] landscape:border-l-2 landscape:border-r-0 landscape:shadow-[-14px_0_40px_rgba(0,0,0,0.92)]';

  const handleQuickReportRadar = () => {
    rideStore.showSafetyAlert(
      {
        id: `radar_report_${Date.now()}`,
        severity: 'WARNING',
        category: 'RADAR',
        title: 'PONTO DE CONTROLO REGISTADO',
        subtitle: `Coordenada marcada na via (${roadBadgeLabel})`,
      },
      4000
    );
  };

  return (
    <section
      aria-label="Painel de Instrumentação Motorsport"
      style={{ backgroundColor: 'rgba(13, 19, 29, 0.85)' }}
      className={`
        relative w-full max-w-xl mx-auto
        rounded-t-[30px]
        bg-[#0D131D]/85 backdrop-blur-md
        border-t-2 border-slate-700/90
        shadow-[0_-14px_40px_rgba(0,0,0,0.82)]
        px-3.5 pt-2 pb-3
        flex flex-col justify-between gap-1.5 select-none
        landscape:w-full landscape:max-w-none landscape:mx-0
        landscape:rounded-none ${landscapeBorderClass}
        landscape:border-t landscape:border-slate-700/90
        landscape:px-2.5 landscape:pt-1.5 landscape:pb-2
      `}
    >
      {/* Topo: Arco Segmentado Ciano + Badge GPS FIX */}
      <div className="flex flex-col items-center justify-center -mt-1">
        <MotorsportSpeedometerArc
          speedKmh={speedKmh}
          maxSpeedKmh={160}
          speedLimitKmh={effectiveLimit ?? undefined}
        />

        <div
          style={{ backgroundColor: '#17202D' }}
          className="-mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#17202D] border border-slate-700/90 text-[10px] font-black tracking-wider uppercase"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-3 h-3 text-[#00E5FF]"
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

      {/* Corpo Principal em 3 Colunas Proporcionais */}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)_minmax(0,0.95fr)] items-center gap-1">
        {/* Coluna Esquerda: Arco Radial Lean Angle + Picos -/+ */}
        <LeanAngleGauge />

        {/* Coluna Central: Velocímetro Gigante + TEL: LIVE */}
        <div className="flex flex-col items-center justify-center text-center select-none min-w-0">
          <span
            className={`text-[58px] sm:text-[68px] landscape:text-[46px] font-black leading-none tracking-tight tabular-nums ${
              isOverLimit ? 'text-[#FF2A4B]' : 'text-white'
            }`}
          >
            {speedKmh}
          </span>
          <span className="text-xs font-bold text-slate-300 -mt-0.5 mb-1.5">
            km/h
          </span>

          <div
            style={{ backgroundColor: '#151E2B' }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#151E2B] border border-slate-700/90 text-[8px] font-black tracking-wider uppercase whitespace-nowrap max-w-full"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isRecording ? 'bg-[#00E5FF] animate-pulse' : 'bg-slate-500'
              }`}
            />
            <span className="text-slate-300 truncate">
              {isRecording ? 'TEL: LIVE' : 'TEL: STBY'}
            </span>
          </div>
        </div>

        {/* Coluna Direita: Botão STOP • BLACKBOX + Sinal Limite/Radar + Via Atual */}
        <div className="flex flex-col items-end justify-between gap-1 min-w-0">
          <button
            type="button"
            onClick={onStopBlackbox}
            aria-pressed={isRecording}
            style={{ backgroundColor: isRecording ? '#2B0C14' : '#191318' }}
            className={`min-h-[38px] px-2.5 py-1 rounded-xl border flex flex-col items-center justify-center leading-none active:scale-95 transition-all shrink-0 ${
              isRecording
                ? 'bg-[#2B0C14] border-[#FF2A4B] text-[#FF2A4B] shadow-[0_0_16px_rgba(255,42,75,0.45)]'
                : 'bg-[#191318] border-[#FF2A4B]/70 text-[#FF2A4B]'
            }`}
          >
            <span className="flex items-center gap-1 text-[10px] font-black tracking-wider uppercase">
              <span>{isRecording ? 'STOP' : 'REC'}</span>
              <Square className="w-2.5 h-2.5 fill-current" />
            </span>
            <span className="text-[6.5px] font-extrabold tracking-[0.12em] text-rose-200/80 uppercase mt-0.5">
              BLACKBOX
            </span>
          </button>

          <SpeedLimitAndRadarRow
            effectiveLimit={effectiveLimit}
            isOverLimit={isOverLimit}
            activeRadar={radar}
            roadBadgeLabel={roadBadgeLabel}
            onQuickReportRadar={handleQuickReportRadar}
          />
        </div>
      </div>
    </section>
  );
};

export default MotorsportCockpitDock;
