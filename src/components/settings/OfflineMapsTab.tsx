import React from 'react';

export const OfflineMapsTab: React.FC = () => {
  return (
    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <h2 className="text-base font-bold text-white">Mapas Vetoriais Offline (.pmtiles)</h2>
      <p className="text-xs text-slate-400">
        Suporte nativo para pacotes vetoriais locais em IndexedDB/CacheStorage para zonas sem rede
        móvel (serra e fronteira).
      </p>
      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
        Camada Base: Dark Tactical Vector/Raster Cache-First Ativo
      </div>
    </div>
  );
};
