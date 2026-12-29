import React from 'react';
import { useTelemetrySelector } from '../../hooks/useTelemetrySelector';

interface MotorsportCockpitDockProps {
  isRecording: boolean;
}

export const MotorsportCockpitDock: React.FC<MotorsportCockpitDockProps> = ({ isRecording }) => {
  const speedKmh = useTelemetrySelector((f) => Math.round(f.speedKmh), 250);
  const leanDeg = useTelemetrySelector((f) => Math.round(f.leanAngleDeg), 250);
  const radar = useTelemetrySelector((f) => f.activeRadarWarning, 250);
  const speedLimit = radar?.speedLimitKmh ?? useTelemetrySelector((f) => f.currentSpeedLimitKmh, 500);

  return (
    <div className="h-24 bg-slate-950/95 border-t border-slate-800 px-5 flex items-center justify-between">
      <div className="flex items-baseline gap-1.5">
        <span className="text-4xl font-black text-white tabular-nums">{speedKmh}</span>
        <span className="text-xs font-bold text-slate-400">KM/H</span>
      </div>

      <div className="text-center">
        <div className="text-[11px] font-bold tracking-wider text-slate-400">INCLINAÇÃO</div>
        <div className="text-2xl font-black text-cyan-400 tabular-nums">
          {leanDeg > 0 ? `+${leanDeg}°` : `${leanDeg}°`}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {speedLimit && (
          <div className="h-12 w-12 rounded-full border-4 border-red-500 bg-white text-slate-950 font-black text-base flex items-center justify-center shadow-md">
            {speedLimit}
          </div>
        )}
        <div
          className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black tracking-wider ${
            isRecording
              ? 'bg-red-500/20 text-red-400 border border-red-500/40'
              : 'text-slate-500'
          }`}
        >
          {isRecording ? 'REC 1HZ' : 'IDLE'}
        </div>
      </div>
    </div>
  );
};
