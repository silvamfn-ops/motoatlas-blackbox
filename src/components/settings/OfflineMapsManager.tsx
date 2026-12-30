import React, { useEffect, useRef, useState } from 'react';
import {
  MAX_STORAGE_BYTES,
  OfflineMapsPrefs,
  OfflinePmtilesRegion,
  deleteOfflineRegion,
  downloadPmtilesFromUrl,
  getOfflineMapsPrefs,
  importPmtilesFromFile,
  listOfflineRegions,
  saveOfflineMapsPrefs,
} from '../../core/maps/pmtilesOfflineStore';
import { useRideStore } from '../../store/rideStore';

export const OfflineMapsManager: React.FC = () => {
  const mapUi = useRideStore((s) => s.mapUi);

  const [regions, setRegions] = useState<OfflinePmtilesRegion[]>([]);
  const [prefs, setPrefs] = useState<OfflineMapsPrefs>(() => getOfflineMapsPrefs());
  const [urlInput, setUrlInput] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);

  const refreshRegions = async () => {
    const list = await listOfflineRegions();
    setRegions(list);
    setPrefs(getOfflineMapsPrefs());
  };

  useEffect(() => {
    refreshRegions();
    const handler = () => {
      refreshRegions();
    };
    window.addEventListener('motoatlas:pmtiles-changed', handler);
    return () => {
      window.removeEventListener('motoatlas:pmtiles-changed', handler);
      downloadAbortRef.current?.abort();
    };
  }, []);

  const totalUsedBytes = regions.reduce((acc, r) => acc + r.sizeBytes, 0);
  const usedMb = (totalUsedBytes / (1024 * 1024)).toFixed(0);
  const maxGb = (MAX_STORAGE_BYTES / (1024 * 1024 * 1024)).toFixed(2);
  const usagePct = Math.min(100, Math.round((totalUsedBytes / MAX_STORAGE_BYTES) * 100));

  const activeRegion =
    regions.find((r) => r.id === prefs.selectedRegionId) || regions[0] || null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsBusy(true);
    setErrorMessage(null);
    setProgressPct(2);
    setStatusMessage(`A preparar ${file.name}...`);

    try {
      await importPmtilesFromFile(file, (pct, label) => {
        setProgressPct(pct);
        setStatusMessage(label);
      });
      await refreshRegions();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao importar ficheiro .pmtiles');
    } finally {
      setIsBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadUrl = async () => {
    if (!urlInput.trim() || isBusy) return;
    const controller = new AbortController();
    downloadAbortRef.current = controller;

    setIsBusy(true);
    setErrorMessage(null);
    setProgressPct(5);
    setStatusMessage('A ligar ao servidor de mapas...');

    try {
      await downloadPmtilesFromUrl(
        urlInput.trim(),
        (pct, label) => {
          setProgressPct(pct);
          setStatusMessage(label);
        },
        controller.signal
      );
      setUrlInput('');
      await refreshRegions();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setStatusMessage('Download cancelado e blocos temporários limpos.');
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Erro ao descarregar .pmtiles (verifica ligação HTTPS e CORS do servidor).'
        );
      }
    } finally {
      downloadAbortRef.current = null;
      setIsBusy(false);
    }
  };

  const handleCancelDownload = () => {
    downloadAbortRef.current?.abort();
  };

  const handleToggleAutoGps = () => {
    const next: OfflineMapsPrefs = {
      ...prefs,
      autoSelectByGps: !prefs.autoSelectByGps,
    };
    saveOfflineMapsPrefs(next);
    setPrefs(next);
  };

  const handleSelectRegion = (id: string) => {
    const next: OfflineMapsPrefs = {
      ...prefs,
      selectedRegionId: id,
    };
    saveOfflineMapsPrefs(next);
    setPrefs(next);
  };

  const handleDeleteRegion = async (region: OfflinePmtilesRegion) => {
    if (isBusy || deletingId) return;
    setDeletingId(region.id);
    setErrorMessage(null);
    try {
      await deleteOfflineRegion(region.id);
      await refreshRegions();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `Falha ao apagar ${region.name}.pmtiles`
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Cartão 1: Estado da Memória Local IndexedDB */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-white">
              Cartografia Offline (.pmtiles)
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              {regions.length > 0
                ? `Mapa local ativo: ${activeRegion?.name}.pmtiles (funciona 100% sem rede).`
                : 'Nenhum ficheiro .pmtiles importado (a usar vetores online de reserva).'}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider shrink-0 border ${
              regions.length > 0
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-amber-500/15 border-amber-400/60 text-amber-300'
            }`}
          >
            {regions.length > 0 ? 'OFFLINE PRONTO' : 'AUTO / ONLINE'}
          </span>
        </div>

        <div
          style={{ backgroundColor: '#0A0E14' }}
          className="p-3.5 rounded-2xl bg-[#0A0E14] border border-slate-800 space-y-2"
        >
          <div className="flex items-center justify-between text-xs font-black">
            <span className="text-slate-300 uppercase tracking-wider">
              MEMÓRIA LOCAL INDEXEDDB (IOS 15.8.8)
            </span>
            <span className="text-[#00E5FF] tabular-nums">
              {usedMb} MB / {maxGb} GB ({usagePct}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${usagePct}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 px-1">
          <span>
            Tema Ativo:{' '}
            <strong className="text-slate-200">
              {mapUi.viewMode === 'CARTA_MILITAR'
                ? 'Carta Militar Topográfica'
                : mapUi.colorScheme === 'DIA'
                ? 'Dia Alto Contraste'
                : 'Noite Tática'}
            </strong>
          </span>
          <span className="text-emerald-400">Fallback Automático Ativo</span>
        </div>
      </div>

      {/* Cartão 2: Importar Ficheiro .pmtiles Local ou Descarregar por Link HTTPS */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-4"
      >
        <div className="space-y-2">
          <div className="text-xs font-black uppercase tracking-wider text-emerald-400">
            IMPORTAR FICHEIRO .PMTILES LOCAL
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Seleciona um mapa <code className="text-cyan-300">.pmtiles</code> guardado na app Ficheiros do iPhone (leitura em blocos de baixa memória).
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pmtiles,application/octet-stream"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[56px] px-4 rounded-2xl bg-emerald-400 active:bg-emerald-300 disabled:opacity-50 text-[#0A0E14] font-black text-xs sm:text-sm uppercase tracking-wider shadow-[0_0_22px_rgba(52,211,153,0.3)] flex items-center justify-center gap-2 transition-all"
          >
            <span>+ IMPORTAR FICHEIRO .PMTILES DO DISPOSITIVO</span>
          </button>
        </div>

        <div className="pt-3 border-t border-slate-800 space-y-2.5">
          <div className="text-xs font-black uppercase tracking-wider text-slate-300">
            OU DESCARREGAR DIRETAMENTE POR LINK HTTPS (.PMTILES)
          </div>

          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://.../portugal.pmtiles"
            disabled={isBusy}
            style={{ backgroundColor: '#0A0E14' }}
            className="w-full min-h-[52px] px-4 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] outline-none text-sm font-bold text-white placeholder-slate-500"
          />

          <div className="flex gap-2">
            <button
              type="button"
              disabled={isBusy || !urlInput.trim()}
              onClick={handleDownloadUrl}
              className="flex-1 min-h-[54px] rounded-2xl bg-[#00A8CC] active:bg-[#00E5FF] disabled:opacity-45 text-[#0A0E14] font-black text-sm uppercase tracking-wider transition-all"
            >
              DESCARREGAR
            </button>

            {isBusy && downloadAbortRef.current && (
              <button
                type="button"
                onClick={handleCancelDownload}
                className="min-h-[54px] px-4 rounded-2xl bg-[#2A1017] border border-[#FF2A4B] text-[#FF2A4B] font-black text-xs uppercase tracking-wider"
              >
                CANCELAR
              </button>
            )}
          </div>
        </div>

        {(isBusy || statusMessage) && (
          <div
            style={{ backgroundColor: '#0A0E14' }}
            className="p-3.5 rounded-2xl bg-[#0A0E14] border border-[#00E5FF]/60 space-y-2"
          >
            <div className="flex items-center justify-between text-xs font-black text-[#00E5FF]">
              <span>{statusMessage || 'A processar...'}</span>
              <span className="tabular-nums">{progressPct}%</span>
            </div>
            {isBusy && (
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#00E5FF] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>
        )}

        {errorMessage && (
          <div className="p-3 rounded-2xl bg-[#2B0C14] border border-[#FF2A4B] text-xs font-bold text-rose-100">
            {errorMessage}
          </div>
        )}
      </div>

      {/* Cartão 3: Regiões Instaladas neste iPhone + Seleção Automática por GPS */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-[#00E5FF]">
            REGIÕES INSTALADAS NESTE IPHONE ({regions.length})
          </span>

          <button
            type="button"
            onClick={handleToggleAutoGps}
            className={`px-3 py-1.5 rounded-xl border text-[11px] font-black transition-all ${
              prefs.autoSelectByGps
                ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-[#00E5FF]'
                : 'bg-[#0A0E14] border-slate-700 text-slate-400'
            }`}
          >
            {prefs.autoSelectByGps ? '✓ Seleção automática por GPS' : 'Seleção manual'}
          </button>
        </div>

        {regions.length === 0 ? (
          <div
            style={{ backgroundColor: '#0A0E14' }}
            className="p-4 rounded-2xl bg-[#0A0E14] border border-slate-800 text-xs text-slate-400 leading-relaxed"
          >
            Ainda não tens mapas guardados localmente. Importa um ficheiro{' '}
            <strong className="text-slate-200">.pmtiles</strong> (ex.: Portugal ou Andaluzia) para navegar sem internet em zonas sem rede móvel.
          </div>
        ) : (
          <div className="space-y-2.5">
            {regions.map((region) => {
              const isSelected = prefs.selectedRegionId === region.id;
              const isDeleting = deletingId === region.id;
              const sizeMb = (region.sizeBytes / (1024 * 1024)).toFixed(1);
              return (
                <div
                  key={region.id}
                  style={{ backgroundColor: '#0A0E14' }}
                  className={`p-3.5 rounded-2xl bg-[#0A0E14] border-2 flex items-center justify-between gap-3 ${
                    isSelected ? 'border-emerald-400' : 'border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectRegion(region.id)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-white truncate">
                        {region.name}.pmtiles
                      </span>
                      {isSelected && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-black uppercase">
                          ATIVO
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-bold text-slate-400 mt-0.5 tabular-nums">
                      {sizeMb} MB · Zoom {region.minZoom}–{region.maxZoom}
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(deletingId) || isBusy}
                    onClick={() => handleDeleteRegion(region)}
                    aria-label={`Apagar ${region.name}`}
                    className="min-w-[46px] min-h-[46px] rounded-xl bg-[#2A1017] border border-[#FF2A4B]/70 text-[#FF2A4B] font-black text-xs flex items-center justify-center shrink-0 active:scale-95 disabled:opacity-50"
                  >
                    {isDeleting ? '…' : '✕'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
