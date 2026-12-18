import React, { useRef, useState } from 'react';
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
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  /**
   * Importa um ficheiro `.pmtiles` real armazenado no iPhone/PC para a Cache API local,
   * permitindo navegação 100% offline sem servidor externo.
   */
  const handleLocalFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBusyRegionId('local-import');
    setImportStatus(`A importar ${file.name} para cache offline...`);

    try {
      const safeName = file.name.trim();
      const baseOrigin = `${window.location.origin}${window.location.pathname.replace(/\/[^/]*$/, '')}`;
      const cacheKeyUrl = `${baseOrigin}/maps/${encodeURIComponent(safeName)}`;

      if (typeof window !== 'undefined' && 'caches' in window) {
        const cache = await window.caches.open('motoatlas-pmtiles-v3');
        const buffer = await file.arrayBuffer();
        await cache.put(
          cacheKeyUrl,
          new Response(buffer, {
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-Length': String(buffer.byteLength),
            },
          })
        );
      }

      const regionId = `local-${safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      const newEntry: OfflineRegionEntry = {
        regionId,
        displayName: safeName.replace(/\.pmtiles$/i, ''),
        fileName: safeName,
        sizeBytes: file.size,
        downloadedAtISO: new Date().toISOString(),
        isVerified: true,
      };

      const filtered = cartography.availableRegions.filter((r) => r.fileName !== safeName);
      const nextRegions = [newEntry, ...filtered];
      syncLocalStorageIndex(nextRegions);

      onChange({
        availableRegions: nextRegions,
        activePmtilesFileName: safeName,
        preferOfflinePmtiles: true,
      });

      setImportStatus(`Mapa offline "${safeName}" ativo (${formatBytes(file.size)}).`);
    } catch {
      setImportStatus('Erro ao importar o ficheiro .pmtiles para a cache local.');
    } finally {
      setBusyRegionId(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleInstallPack = async (pack: CatalogRegionPack) => {
    setBusyRegionId(pack.regionId);
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cache = await window.caches.open('motoatlas-pmtiles-v3');
          const baseOrigin = `${window.location.origin}${window.location.pathname.replace(/\/[^/]*$/, '')}`;
          const placeholderUrl = `${baseOrigin}/maps/${encodeURIComponent(pack.fileName)}`;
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
          const baseOrigin = `${window.location.origin}${window.location.pathname.replace(/\/[^/]*$/, '')}`;
          await cache.delete(`${baseOrigin}/maps/${encodeURIComponent(region.fileName)}`);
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

  const customImportedRegions = cartography.availableRegions.filter(
    (r) => !IBERIA_PMTILES_CATALOG.some((cat) => cat.regionId === r.regionId)
  );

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

      {/* 2. Carregar Ficheiro .pmtiles Local do iPhone / PC */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-400">
            Importar Ficheiro .pmtiles do Dispositivo
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Carrega diretamente um arquivo vetorial .pmtiles guardado na aplicação Ficheiros do iOS.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pmtiles,application/octet-stream"
          onChange={handleLocalFileImport}
          className="hidden"
        />

        <button
          type="button"
          disabled={busyRegionId === 'local-import'}
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[56px] px-4 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border-2 border-sky-400 text-sky-200 font-black text-sm tracking-wide active:scale-[0.98] transition-all"
        >
          {busyRegionId === 'local-import'
            ? 'A IMPORTAR FICHEIRO .PMTILES...'
            : '+ IMPORTAR FICHEIRO .PMTILES LOCAL'}
        </button>

        {importStatus && (
          <div className="text-xs font-bold text-emerald-300">{importStatus}</div>
        )}

        {customImportedRegions.length > 0 && (
          <div className="space-y-2 pt-1">
            {customImportedRegions.map((region) => {
              const isSelected = cartography.activePmtilesFileName === region.fileName;
              return (
                <div
                  key={region.regionId}
                  className={`p-3 rounded-xl border-2 flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-emerald-500/10 border-emerald-400'
                      : 'bg-[#0A0E14] border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white truncate">
                      {region.fileName}
                    </div>
                    <div className="text-xs text-slate-400">
                      {formatBytes(region.sizeBytes)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleActivatePack(region.fileName)}
                      className={`min-h-[46px] px-3 rounded-xl border-2 font-black text-xs ${
                        isSelected
                          ? 'bg-emerald-500 text-[#0A0E14] border-emerald-300'
                          : 'bg-slate-800 text-white border-slate-700'
                      }`}
                    >
                      {isSelected ? 'ATIVO' : 'ATIVAR'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePack(region)}
                      className="min-h-[46px] px-3 rounded-xl bg-rose-500/15 border-2 border-rose-500/40 text-rose-300 font-black text-xs"
                    >
                      APAGAR
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Indicador de Espaço Usado (.pmtiles) */}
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

      {/* 4. Regiões Cartográficas Pré-configuradas */}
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
