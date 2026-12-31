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
      style={{ backgroundColor: 'rgba(13, 19, 29, 0.85)' }}
      className="pointer-events-auto w-full max-h-[30dvh] rounded-3xl bg-[#0D131D]/85 backdrop-blur-md border-2 border-[#00E5FF]/70 shadow-[0_14px_34px_rgba(0,0,0,0.82)] px-3.5 py-2.5 space-y-1.5 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            style={{ backgroundColor: 'rgba(10, 14, 20, 0.86)' }}
            className="w-12 h-12 rounded-2xl bg-[#0A0E14]/85 border-2 border-[#00E5FF]/70 flex items-center justify-center shrink-0 text-[#00E5FF]"
          >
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
            <span className="block text-[9px] font-black uppercase tracking-[0.16em] text-[#00E5FF]">
              RIDE FREE · VIA ATUAL
            </span>
            <p className="text-sm sm:text-base font-black text-white leading-tight truncate mt-0.5">
              {displayRoad}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onExitFreeRide}
          aria-label="Sair do modo Ride Free e parar gravação"
          style={{ backgroundColor: '#2A1017' }}
          className="min-w-[48px] min-h-[48px] px-2 rounded-2xl bg-[#2A1017] active:bg-[#3A141E] border-2 border-[#FF2A4B]/85 text-rose-100 flex flex-col items-center justify-center leading-none active:scale-95 transition-all shrink-0 shadow-lg"
        >
          <span className="text-xs font-black leading-none text-[#FF2A4B]">✕</span>
          <span className="text-[9px] font-black uppercase tracking-wider mt-1">
            SAIR
          </span>
        </button>
      </div>

      <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between gap-2 text-[10px] font-extrabold">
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
