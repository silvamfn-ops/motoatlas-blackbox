import React from 'react';
import { RadarWarningState } from '../../types/state';

export interface SpeedLimitAndRadarRowProps {
  effectiveLimit: number | null;
  isOverLimit: boolean;
  activeRadar: RadarWarningState | null;
  roadBadgeLabel: string;
  onQuickReportRadar?: () => void;
}

/**
 * Bloco direito do cockpit v3:
 * Sinal circular regulamentar europeu/PT de limite de velocidade,
 * cartão dinâmico de radar próximo (#FF2A4B) e badge da via atual.
 */
export const SpeedLimitAndRadarRow: React.FC<SpeedLimitAndRadarRowProps> = ({
  effectiveLimit,
  isOverLimit,
  activeRadar,
  roadBadgeLabel,
  onQuickReportRadar,
}) => {
  return (
    <div className="flex flex-col items-end gap-1 w-full min-w-0">
      {activeRadar ? (
        <div
          role="alert"
          style={{ backgroundColor: '#FF2A4B' }}
          className="w-[56px] h-[56px] landscape:w-[50px] landscape:h-[50px] rounded-full border-[3px] border-white flex flex-col items-center justify-center text-white shadow-[0_0_20px_rgba(255,42,75,0.65)] shrink-0"
        >
          <span className="text-[8px] font-black uppercase leading-none tracking-tight">
            RADAR
          </span>
          <span className="text-xs font-black tabular-nums leading-tight mt-0.5">
            {activeRadar.distanceM >= 1000
              ? `${(activeRadar.distanceM / 1000).toFixed(1)}k`
              : `${Math.max(10, Math.round(activeRadar.distanceM))}m`}
          </span>
        </div>
      ) : effectiveLimit !== null ? (
        <button
          type="button"
          onClick={onQuickReportRadar}
          aria-label={`Limite de velocidade ${effectiveLimit} km/h`}
          className={`w-[54px] h-[54px] landscape:w-[48px] landscape:h-[48px] rounded-full bg-white border-[5px] border-[#E11D48] flex items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.65)] active:scale-95 transition-transform shrink-0 ${
            isOverLimit ? 'ring-4 ring-[#FF2A4B]/50' : ''
          }`}
        >
          <span className="text-[19px] landscape:text-[17px] font-black text-[#0A0E14] leading-none tabular-nums">
            {effectiveLimit}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onQuickReportRadar}
          aria-label="Limite de velocidade indisponível"
          className="w-[54px] h-[54px] landscape:w-[48px] landscape:h-[48px] rounded-full bg-[#131B26] border-[3px] border-slate-600/80 flex flex-col items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.55)] active:scale-95 transition-transform shrink-0"
        >
          <span className="text-[17px] landscape:text-[15px] font-black text-slate-400 leading-none">
            --
          </span>
        </button>
      )}

      <div className="max-w-full px-2 py-0.5 rounded-full bg-[#152232] border border-cyan-500/40 text-[9px] font-black text-cyan-200 truncate text-center">
        {roadBadgeLabel}
      </div>
    </div>
  );
};

export default SpeedLimitAndRadarRow;
