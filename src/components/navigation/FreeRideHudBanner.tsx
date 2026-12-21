/**
 * MotoAtlas 3 — Banner Superior de Modo "Ride Free" (Condução Livre com Telemetria)
 *
 * Substitui as indicações curva-a-curva quando o motociclista escolhe "Ride Free":
 * - Mostra em destaque o nome da via atual onde a mota circula;
 * - Mantém o indicador de gravação BlackBox ativa;
 * - Botão tátil "SAIR" (>= 48px) para encerrar o modo Ride Free e guardar/sincronizar
 *   automaticamente a gravação da Caixa Negra.
 */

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
      className="pointer-events-auto w-full max-w-xl mx-auto rounded-3xl bg-gradient-to-br from-[#0F1824]/95 via-[#0B121C]/96 to-[#080D15]/98 border-2 border-[#00E5FF]/60 shadow-[0_14px_34px_rgba(0,0,0,0.85)] backdrop-blur-xl px-3.5 py-2.5 sm:px-4 sm:py-3 landscape:px-3 landscape:py-2.5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2.5">
        {/* Ícone Bússola / Estrada Livre + Via Atual */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-12 h-12 sm:w-14 sm:h-14 landscape:w-11 landscape:h-11 rounded-2xl bg-[#00E5FF]/15 border-2 border-[#00E5FF]/70 flex items-center justify-center shrink-0 text-[#00E5FF] shadow-[0_0_20px_rgba(0,229,255,0.2)]">
            <svg
              viewBox="0 0 24 24"
              className="w-7 h-7 landscape:w-6 landscape:h-6"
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
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.16em] text-[#00E5FF]">
                RIDE FREE · VIA ATUAL
              </span>
            </div>
            <p className="text-lg sm:text-xl landscape:text-base font-black text-white leading-tight truncate mt-0.5">
              {displayRoad}
            </p>
          </div>
        </div>

        {/* Botão Tátil SAIR (encerra Ride Free + gravação BlackBox) */}
        <button
          type="button"
          onClick={onExitFreeRide}
          aria-label="Sair do modo Ride Free e parar gravação"
          className="min-w-[58px] min-h-[52px] landscape:min-w-[52px] landscape:min-h-[46px] px-2.5 rounded-2xl bg-[#2A1017] hover:bg-[#3A141E] border-2 border-[#FF2A4B]/80 text-rose-100 flex flex-col items-center justify-center leading-none active:scale-95 transition-all shrink-0 shadow-lg"
        >
          <span className="text-sm font-black leading-none text-[#FF2A4B]">
            ✕
          </span>
          <span className="text-[10px] font-black uppercase tracking-wider mt-1">
            SAIR
          </span>
        </button>
      </div>

      {/* Barra Inferior de Estado BlackBox */}
      <div className="pt-1.5 border-t border-slate-800/90 flex items-center justify-between gap-2 text-[11px] font-extrabold">
        <span className="text-slate-300 truncate">
          Condução Livre · Sem Destino Fixo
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

export default FreeRideHudBanner;
