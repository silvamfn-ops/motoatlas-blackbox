import React from 'react';
import { rideStore, useRideStore } from '../../store/rideStore';

export const OfflineMapsTab: React.FC = () => {
  const mapUi = useRideStore((s) => s.mapUi);

  return (
    <div className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-4">
      <div>
        <h2 className="text-base font-black text-white">
          Cartografia Tática &amp; Modos Offline
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Motor vetorial MapLibre GL com suporte para pacotes `.pmtiles` e Carta Militar Topográfica (SRTM).
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => rideStore.updateMapUi({ colorScheme: 'NOITE' })}
          className={`min-h-[52px] rounded-2xl border-2 font-black text-xs uppercase ${
            mapUi.colorScheme === 'NOITE'
              ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-cyan-200'
              : 'bg-[#0A0E14] border-slate-800 text-slate-400'
          }`}
        >
          Tema Noite Tática
        </button>
        <button
          type="button"
          onClick={() => rideStore.updateMapUi({ colorScheme: 'DIA' })}
          className={`min-h-[52px] rounded-2xl border-2 font-black text-xs uppercase ${
            mapUi.colorScheme === 'DIA'
              ? 'bg-amber-400/20 border-amber-400 text-amber-200'
              : 'bg-[#0A0E14] border-slate-800 text-slate-400'
          }`}
        >
          Tema Dia Alto Contraste
        </button>
      </div>

      <div className="p-3.5 rounded-2xl bg-[#0A0E14] border border-slate-800 text-xs text-slate-300 font-semibold">
        Estado do Motor: Dark/Day Tactical Vector + OpenTopoMap SRTM Ativos
      </div>
    </div>
  );
};
