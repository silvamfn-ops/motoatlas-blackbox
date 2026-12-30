import React from 'react';

export interface FreeRideHudBannerProps {
  currentRoadName: string;
  isRecording: boolean;
  onExitFreeRide: () => void;
}

export const FreeRideHudBanner: React.FC<FreeRideHudBannerProps> = ({
  currentRoadName,
  isRecording,
  onExitFreeRide,
}) => {
  const displayRoad =
    currentRoadName && currentRoadName.trim().length > 0
      ? currentRoadName.trim()
      : 'A localizar via atual...';

  return (
    <div
      role="region"
      aria-label="Modo Ride Free Ativo"
      className="pointer-events-auto w-full rounded-3xl bg-gradient-to-br from-[#0F1824]/96 via-[#0B121C]/96 to-[#080D15]/98 border-2 border-[#00E5FF]/60 shadow-[0_14px_34px_rgba(0,0,0,0.85)] px-3.5 py-2.5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-12 h-12 rounded-2xl bg-[#00E5FF]/15 border-2 border-[#00E5FF]/70 flex items-center justify-center shrink-0 text-[#00E5FF]">
            <svg
              viewBox="0 0 24 24"
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 19L9 5" />
              <path d="M20 19L15 5" />
              <line x1="12" y1="6" x2="12" y2="9" />
              <line x1="12" y1="12" x2="12" y2="15" />
              <line x1="12" y1="18" x2="12" y2="20" />
            </svg>
          </div>

          <div className="min-w-0 flex-1">
            <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-[#00E5FF]">
              RIDE FREE · VIA ATUAL
            </span>
            <p className="text-base sm:text-lg font-black text-white leading-tight truncate mt-0.5">
              {displayRoad}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onExitFreeRide}
          aria-label="Sair do modo Ride Free e parar gravação"
          className="min-w-[54px] min-h-[52px] px-2.5 rounded-2xl bg-[#2A1017] active:bg-[#3A141E] border-2 border-[#FF2A4B]/80 text-rose-100 flex flex-col items-center justify-center leading-none active:scale-95 transition-all shrink-0 shadow-lg"
        >
          <span className="text-sm font-black leading-none text-[#FF2A4B]">✕</span>
          <span className="text-[10px] font-black uppercase tracking-wider mt-1">
            SAIR
          </span>
        </button>
      </div>

      <div className="pt-1.5 border-t border-slate-800/90 flex items-center justify-between gap-2 text-[11px] font-extrabold">
        <span className="text-slate-300 truncate">
          Condução Livre · Radares &amp; Copiloto IA Ativos
        </span>
        <span
          className={`inline-flex items-center gap-1.5 shrink-0 ${
            isRecording ? 'text-[#FF2A4B]' : 'text-slate-400'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isRecording ? 'bg-[#FF2A4B] animate-pulse' : 'bg-slate-500'
            }`}
          />
          {isRecording ? 'BLACKBOX REC' : 'BLACKBOX STBY'}
        </span>
      </div>
    </div>
  );
};
