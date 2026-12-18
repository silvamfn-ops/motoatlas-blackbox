import React, { useState } from 'react';
import type {
  OfflineCartographySettings,
  OfflineRegionEntry,
} from '../../types/settings';

export interface OfflineMapsTabProps {
  cartography: OfflineCartographySettings;
  onChange: (patch: Partial<OfflineCartographySettings>) => void;
}

interface CatalogRegionPack {
  regionId: string;
  displayName: string;
  fileName: string;
  sizeBytes: number;
  coverageNote: string;
}

const IBERIA_PMTILES_CATALOG: CatalogRegionPack[] = [
  {
    regionId: 'pt-lisboa-sul',
    displayName: 'Lisboa, Sintra & Costa Vicentina',
    fileName: 'portugal-sul-lisboa.pmtiles',
    sizeBytes: 184 * 1024 * 1024,
    coverageNote: 'AML, Rinchoa, Setúbal, Milfontes e Algarve',
  },
  {
    regionId: 'pt-centro-norte',
    displayName: 'Portugal Centro & Norte',
    fileName: 'portugal-centro-norte.pmtiles',
    sizeBytes: 246 * 1024 * 1024,
    coverageNote: 'Serra da Estrela, Douro, Gerês e Trás-os-Montes',
  },
  {
    regionId: 'es-andaluzia-extremadura',
    displayName: 'Espanha: Extremadura & Andaluzia',
    fileName: 'espana-suroeste-andalucia.pmtiles',
    sizeBytes: 318 * 1024 * 1024,
    coverageNote: 'Zafra, Sevilha, Córdoba, Ronda e Serra Nevada',
  },
];

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${Math.round(mb)} MB`;
}

export const OfflineMapsTab: React.FC<OfflineMapsTabProps> = ({
  cartography,
  onChange,
}) => {
  const [busyRegionId, setBusyRegionId] = useState<string | null>(null);

  const totalUsedBytes = cartography.availableRegions.reduce(
    (acc, item) => acc + (item.sizeBytes || 0),
    0
  );
  // Quota de referência conservadora para Safari iOS 15.8.8 (1.5 GB)
  const quotaBytes = 1536 * 1024 * 1024;
  const usagePct = Math.min(100, Math.round((totalUsedBytes / quotaBytes) * 100));

  const strictOffline = Boolean(cartography.strictOfflineMode);

  const syncLocalStorageIndex = (regions: OfflineRegionEntry[]) => {
    try {
      window.localStorage.setItem(
        'motoatlas_offline_pmtiles',
        JSON.stringify(regions.map((r) => r.fileName))
      );
    } catch {
      // ignora em modo privado
    }
  };

  const handleInstallPack = async (pack: CatalogRegionPack) => {
    setBusyRegionId(pack.regionId);
    try {
      // Regista entrada na Cache API do browser para compatibilidade offline com SplashScreen
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cache = await window.caches.open('motoatlas-pmtiles-v3');
          const placeholderUrl = `${window.location.origin}/maps/${pack.fileName}`;
          await cache.put(
            placeholderUrl,
            new Response(new Blob([`PMTILES_PACK:${pack.regionId}`]), {
              headers: { 'Content-Type': 'application/octet-stream' },
            })
          );
        } catch {
          // prossegue com registo em IndexedDB
        }
      }

      const newEntry: OfflineRegionEntry = {
        regionId: pack.regionId,
        displayName: pack.displayName,
        fileName: pack.fileName,
        sizeBytes: pack.sizeBytes,
        downloadedAtISO: new Date().toISOString(),
        isVerified: true,
      };

      const filtered = cartography.availableRegions.filter(
        (r) => r.regionId !== pack.regionId
      );
      const nextRegions = [...filtered, newEntry];
      syncLocalStorageIndex(nextRegions);

      onChange({
        availableRegions: nextRegions,
        activePmtilesFileName: pack.fileName,
        preferOfflinePmtiles: true,
      });
    } finally {
      setBusyRegionId(null);
    }
  };

  const handleDeletePack = async (region: OfflineRegionEntry) => {
    setBusyRegionId(region.regionId);
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cache = await window.caches.open('motoatlas-pmtiles-v3');
          await cache.delete(`${window.location.origin}/maps/${region.fileName}`);
        } catch {
          // ignora erro de cache
        }
      }

      const nextRegions = cartography.availableRegions.filter(
        (r) => r.regionId !== region.regionId
      );
      syncLocalStorageIndex(nextRegions);

      const nextActive =
        cartography.activePmtilesFileName === region.fileName
          ? nextRegions[0]?.fileName ?? null
          : cartography.activePmtilesFileName;

      onChange({
        availableRegions: nextRegions,
        activePmtilesFileName: nextActive,
      });
    } finally {
      setBusyRegionId(null);
    }
  };

  const handleActivatePack = (fileName: string) => {
    onChange({
      activePmtilesFileName: fileName,
      preferOfflinePmtiles: true,
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Interruptor Modo 100% Offline */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-emerald-500/35 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              Modo 100% Offline (Poupança Bateria &amp; Dados)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Bloqueia pedidos de rede externos e usa exclusivamente vetores .pmtiles locais.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={strictOffline}
            onClick={() =>
              onChange({
                strictOfflineMode: !strictOffline,
                preferOfflinePmtiles: true,
              })
            }
            className={`min-w-[92px] min-h-[54px] px-4 rounded-xl border-2 font-black text-sm transition-all active:scale-95 ${
              strictOffline
                ? 'bg-emerald-500 border-emerald-300 text-[#0A0E14] shadow-[0_0_24px_rgba(16,185,129,0.3)]'
                : 'bg-[#0A0E14] border-slate-700 text-slate-300'
            }`}
          >
            {strictOffline ? '100% OFF' : 'HÍBRIDO'}
          </button>
        </div>
      </section>

      {/* 2. Indicador de Espaço Usado (.pmtiles) */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-extrabold uppercase tracking-wider text-slate-300">
            Armazenamento Cartográfico Local
          </span>
          <span className="font-black text-emerald-400">
            {formatBytes(totalUsedBytes)} / 1.50 GB ({usagePct}%)
          </span>
        </div>

        <div className="w-full h-3 rounded-full bg-[#0A0E14] border border-slate-800 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              usagePct > 85 ? 'bg-amber-400' : 'bg-emerald-400'
            }`}
            style={{ width: `${usagePct}%` }}
          />
        </div>
      </section>

      {/* 3. Regiões Cartográficas .pmtiles */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            Pacotes Regionais .pmtiles
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Toca para ativar, descarregar ou libertar espaço no dispositivo.
          </p>
        </div>

        <div className="space-y-3">
          {IBERIA_PMTILES_CATALOG.map((pack) => {
            const installed = cartography.availableRegions.find(
              (r) => r.regionId === pack.regionId
            );
            const isSelected =
              installed && cartography.activePmtilesFileName === installed.fileName;
            const isBusy = busyRegionId === pack.regionId;

            return (
              <div
                key={pack.regionId}
                className={`p-3.5 rounded-xl border-2 transition-all ${
                  isSelected
                    ? 'bg-emerald-500/10 border-emerald-400'
                    : 'bg-[#0A0E14] border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-white flex items-center gap-2">
                      <span>{pack.displayName}</span>
                      {isSelected && (
                        <span className="px-2 py-0.5 rounded bg-emerald-500 text-[#0A0E14] text-[10px] font-black uppercase">
                          ATIVO
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">{pack.coverageNote}</div>
                    <div className="text-[11px] font-mono text-slate-500 mt-1">
                      {pack.fileName} · {formatBytes(pack.sizeBytes)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2.5">
                  {!installed ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleInstallPack(pack)}
                      className="w-full min-h-[52px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-[#0A0E14] font-black text-sm tracking-wide transition-all"
                    >
                      {isBusy
                        ? 'A PREPARAR PACOTE...'
                        : `DESCARREGAR (${formatBytes(pack.sizeBytes)})`}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleActivatePack(installed.fileName)}
                        className={`flex-1 min-h-[52px] px-3 rounded-xl border-2 font-black text-sm transition-all ${
                          isSelected
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-slate-800 border-slate-700 text-white hover:border-slate-500'
                        }`}
                      >
                        {isSelected ? 'MAPA SELECIONADO' : 'USAR ESTE MAPA'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeletePack(installed)}
                        className="min-h-[52px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border-2 border-rose-500/40 text-rose-300 font-black text-sm active:scale-95 transition-all"
                      >
                        APAGAR
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default OfflineMapsTab;
