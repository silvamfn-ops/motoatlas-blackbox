/**
 * MotoAtlas 3 — Separador de Mapas Offline .pmtiles (Fase 3)
 * Portado do MotoAtlas Solo 2 (`offlineVectorMapService.ts`) com:
 * - Importação real de ficheiros `.pmtiles` a partir da app Ficheiros (iOS 15.8.8) ou disco;
 * - Validação de cabeçalho vetorial PMTiles e persistência em IndexedDB;
 * - Descarga direta por URL HTTPS com barra de progresso em streaming e cancelamento;
 * - Presets Ibéria & Sul de França com comandos `pmtiles extract` prontos a copiar;
 * - Indicador discreto do estado offline nas Definições (sem banner no ecrã de condução).
 */

import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type {
  OfflineCartographySettings,
  OfflineRegionEntry,
} from '../../types/settings';
import {
  carregarUrlsCatalogoRegioes,
  definirRegiaoAtivaId,
  descarregarRegiaoPMTilesPorUrl,
  formatarTamanhoMB,
  guardarUrlsCatalogoRegioes,
  inicializarProtocoloPMTiles,
  obterRegioesOfflineGuardadas,
  REGIOES_IBERIA_PRESETS,
  registarArquivoPMTilesRegiao,
  removerRegiaoPMTiles,
  type RegiaoOfflinePMTiles,
} from '../../services/offlineMapStorageService';

export interface OfflineMapsTabProps {
  cartography: OfflineCartographySettings;
  onChange: (patch: Partial<OfflineCartographySettings>) => void;
}

function mapRegioesToSettingsEntries(
  regioes: RegiaoOfflinePMTiles[]
): OfflineRegionEntry[] {
  return regioes.map((r) => ({
    regionId: r.id,
    displayName: r.nomeRegiao,
    fileName: r.nomeFicheiro,
    sizeBytes: r.tamanhoBytes,
    downloadedAtISO: r.dataImportacaoISO,
    isVerified: true,
  }));
}

export const OfflineMapsTab: React.FC<OfflineMapsTabProps> = ({
  cartography,
  onChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [regioes, setRegioes] = useState<RegiaoOfflinePMTiles[]>(() =>
    obterRegioesOfflineGuardadas()
  );
  const [urlsCatalogo, setUrlsCatalogo] = useState<Record<string, string>>(() =>
    carregarUrlsCatalogoRegioes()
  );
  const [customUrl, setCustomUrl] = useState<string>('');
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [activeTransferId, setActiveTransferId] = useState<string | null>(null);
  const [progressPercent, setProgressPercent] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedCmdId, setCopiedCmdId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    inicializarProtocoloPMTiles(maplibregl)
      .then((restored) => {
        if (!mounted) return;
        setRegioes(restored);
        const mapped = mapRegioesToSettingsEntries(restored);
        const activeFile =
          cartography.activePmtilesFileName &&
          restored.some((r) => r.nomeFicheiro === cartography.activePmtilesFileName)
            ? cartography.activePmtilesFileName
            : restored[0]?.nomeFicheiro ?? null;

        onChange({
          availableRegions: mapped,
          activePmtilesFileName: activeFile,
        });
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

  const syncSettingsFromRegioes = (
    lista: RegiaoOfflinePMTiles[],
    preferredActiveFile?: string | null
  ) => {
    setRegioes(lista);
    const activeFile =
      preferredActiveFile !== undefined
        ? preferredActiveFile
        : lista[0]?.nomeFicheiro ?? null;

    onChange({
      availableRegions: mapRegioesToSettingsEntries(lista),
      activePmtilesFileName: activeFile,
      preferOfflinePmtiles: true,
    });
  };

  const handleImportLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsBusy(true);
    setActiveTransferId('local-file');
    setProgressPercent(null);
    setErrorMessage(null);
    setStatusMessage(`A ler ${file.name} (${formatarTamanhoMB(file.size)})...`);

    try {
      const atualizadas = await registarArquivoPMTilesRegiao(file, maplibregl, {
        onProgresso: (msg) => setStatusMessage(msg),
      });
      syncSettingsFromRegioes(atualizadas, file.name);
      setStatusMessage(
        `Mapa "${file.name}" validado e guardado localmente (${formatarTamanhoMB(file.size)}).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erro ao importar ficheiro .pmtiles local.'
      );
      setStatusMessage(null);
    } finally {
      setIsBusy(false);
      setActiveTransferId(null);
      setProgressPercent(null);
    }
  };

  const handleDownloadFromUrl = async (
    url: string,
    opts?: { regiaoId?: string; nomeRegiao?: string }
  ) => {
    const clean = url.trim();
    if (!clean) {
      setErrorMessage('Cola primeiro o link HTTPS do ficheiro .pmtiles.');
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsBusy(true);
    setActiveTransferId(opts?.regiaoId || 'custom-url');
    setProgressPercent(0);
    setErrorMessage(null);
    setStatusMessage('A iniciar ligação HTTPS...');

    try {
      const atualizadas = await descarregarRegiaoPMTilesPorUrl(clean, maplibregl, {
        regiaoId: opts?.regiaoId,
        nomeRegiao: opts?.nomeRegiao,
        signal: controller.signal,
        onProgresso: (pct, txt) => {
          setProgressPercent(pct);
          setStatusMessage(txt);
        },
      });
      const recemCriada = atualizadas[0];
      syncSettingsFromRegioes(atualizadas, recemCriada?.nomeFicheiro ?? null);
      setStatusMessage(
        `Região "${recemCriada?.nomeRegiao || 'Offline'}" descarregada e ativa!`
      );
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setStatusMessage('Descarga cancelada pelo utilizador.');
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : 'Falha ao descarregar .pmtiles.'
        );
        setStatusMessage(null);
      }
    } finally {
      abortControllerRef.current = null;
      setIsBusy(false);
      setActiveTransferId(null);
      setProgressPercent(null);
    }
  };

  const handleCancelDownload = () => {
    abortControllerRef.current?.abort();
  };

  const handleActivateRegion = (regiao: RegiaoOfflinePMTiles) => {
    definirRegiaoAtivaId(regiao.id);
    onChange({
      activePmtilesFileName: regiao.nomeFicheiro,
      preferOfflinePmtiles: true,
    });
    setStatusMessage(`Mapa ativo definido para: ${regiao.nomeRegiao}`);
  };

  const handleDeleteRegion = async (regiao: RegiaoOfflinePMTiles) => {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const restantes = await removerRegiaoPMTiles(regiao.id);
      const nextActive =
        cartography.activePmtilesFileName === regiao.nomeFicheiro
          ? restantes[0]?.nomeFicheiro ?? null
          : cartography.activePmtilesFileName;
      syncSettingsFromRegioes(restantes, nextActive);
      setStatusMessage(`Região "${regiao.nomeRegiao}" removida da memória local.`);
    } finally {
      setIsBusy(false);
    }
  };

  const handlePresetUrlChange = (presetId: string, value: string) => {
    const next = { ...urlsCatalogo, [presetId]: value };
    setUrlsCatalogo(next);
    guardarUrlsCatalogoRegioes(next);
  };

  const handleCopyCommand = async (presetId: string, fileName: string, bboxCmd: string) => {
    const cmd = `pmtiles extract https://build.protomaps.com/20261201.pmtiles ${fileName} ${bboxCmd}`;
    try {
      await navigator.clipboard?.writeText(cmd);
      setCopiedCmdId(presetId);
      window.setTimeout(() => setCopiedCmdId(null), 2200);
    } catch {
      // ignora em WebViews restritas
    }
  };

  const totalUsedBytes = regioes.reduce((acc, item) => acc + (item.tamanhoBytes || 0), 0);
  const quotaBytes = 1536 * 1024 * 1024; // 1.5 GB referência segura Safari iOS 15.8.8
  const usagePct = Math.min(100, Math.round((totalUsedBytes / quotaBytes) * 100));
  const strictOffline = Boolean(cartography.strictOfflineMode);

  return (
    <div className="space-y-5">
      {/* 1. Estado Discreto da Cartografia Offline (Movido do HUD principal para as Definições) */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-cyan-500/35 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  regioes.length > 0 ? 'bg-cyan-400' : 'bg-amber-400'
                }`}
              />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                Estado do Motor Cartográfico (Padrão Solo 2)
              </h3>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              {regioes.length > 0
                ? `Ativo: ${
                    cartography.activePmtilesFileName || regioes[0].nomeFicheiro
                  } (${regioes.length} ${
                    regioes.length === 1 ? 'região offline' : 'regiões offline'
                  })`
                : 'Nenhum ficheiro .pmtiles importado (a usar vetores online de reserva).'}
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
            className={`min-w-[96px] min-h-[52px] px-3.5 rounded-xl border-2 font-black text-xs uppercase transition-all active:scale-95 ${
              strictOffline
                ? 'bg-cyan-400 border-cyan-200 text-[#0A0E14] shadow-[0_0_20px_rgba(0,229,255,0.3)]'
                : 'bg-[#0A0E14] border-slate-700 text-slate-300'
            }`}
          >
            {strictOffline ? '100% OFF' : 'AUTO'}
          </button>
        </div>

        {/* Barra de Armazenamento IndexedDB */}
        <div className="pt-1 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold uppercase tracking-wider text-slate-400">
              Memória Local IndexedDB (iOS 15.8.8)
            </span>
            <span className="font-black text-cyan-300">
              {formatarTamanhoMB(totalUsedBytes)} / 1.50 GB ({usagePct}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#0A0E14] border border-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                usagePct > 85 ? 'bg-amber-400' : 'bg-cyan-400'
              }`}
              style={{ width: `${usagePct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Banners de Progresso / Feedback / Erro */}
      {(statusMessage || errorMessage) && (
        <div
          className={`p-3.5 rounded-2xl border text-xs space-y-2 ${
            errorMessage
              ? 'bg-rose-950/70 border-rose-500/70 text-rose-200'
              : 'bg-cyan-950/60 border-cyan-500/60 text-cyan-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">{errorMessage || statusMessage}</span>
            {isBusy && abortControllerRef.current && (
              <button
                type="button"
                onClick={handleCancelDownload}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-black text-[11px] uppercase"
              >
                Cancelar
              </button>
            )}
          </div>
          {progressPercent !== null && (
            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full bg-cyan-400 transition-all duration-150"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* 2. Importar Ficheiro .pmtiles do iPhone (App Ficheiros / iCloud / AirDrop) */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            Importar Ficheiro .pmtiles Local
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Seleciona um mapa <span className="font-mono text-slate-200">.pmtiles</span> guardado
            na app Ficheiros do iPhone (leitura em blocos de baixa memória).
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pmtiles,application/octet-stream"
          onChange={handleImportLocalFile}
          className="hidden"
        />

        <button
          type="button"
          disabled={isBusy}
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[54px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50 text-[#0A0E14] font-black text-sm uppercase tracking-wider transition-all shadow-md"
        >
          {isBusy && activeTransferId === 'local-file'
            ? 'A IMPORTAR E VALIDAR...'
            : '+ IMPORTAR FICHEIRO .PMTILES DO DISPOSITIVO'}
        </button>

        {/* Descarga por URL Direto */}
        <div className="pt-2 border-t border-slate-800/90 space-y-2">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Ou descarregar diretamente por Link HTTPS (.pmtiles)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://.../portugal.pmtiles"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="flex-1 min-h-[48px] px-3 rounded-xl bg-[#0A0E14] border border-slate-700 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={isBusy || !customUrl.trim()}
              onClick={() => handleDownloadFromUrl(customUrl)}
              className="min-h-[48px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-[#0A0E14] font-black text-xs uppercase tracking-wider"
            >
              DESCARREGAR
            </button>
          </div>
        </div>
      </section>

      {/* 3. Biblioteca de Regiões Guardadas no iPhone */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
            Regiões Instaladas neste iPhone ({regioes.length})
          </h3>
          <span className="text-[11px] text-slate-400">Seleção automática por GPS</span>
        </div>

        {regioes.length === 0 ? (
          <div className="p-4 rounded-xl bg-[#0A0E14] border border-dashed border-slate-700 text-center text-xs text-slate-400">
            Ainda não tens mapas <span className="font-mono">.pmtiles</span> guardados. Importa um
            ficheiro acima ou usa um dos presets Ibéria abaixo.
          </div>
        ) : (
          <div className="space-y-2.5">
            {regioes.map((reg) => {
              const isSelected = cartography.activePmtilesFileName === reg.nomeFicheiro;
              return (
                <div
                  key={reg.id}
                  className={`p-3.5 rounded-xl border-2 transition-all ${
                    isSelected
                      ? 'bg-cyan-500/10 border-cyan-400'
                      : 'bg-[#0A0E14] border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-white flex items-center gap-2">
                        <span>{reg.nomeRegiao}</span>
                        {isSelected && (
                          <span className="px-2 py-0.5 rounded bg-cyan-400 text-[#0A0E14] text-[10px] font-black uppercase">
                            ATIVO
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {reg.nomeFicheiro} · {formatarTamanhoMB(reg.tamanhoBytes)}
                        {typeof reg.minZoom === 'number' && typeof reg.maxZoom === 'number'
                          ? ` · z${reg.minZoom}–z${reg.maxZoom}`
                          : ''}
                      </div>
                      <div className="text-[10px] text-emerald-400 mt-0.5">
                        {reg.origemPersistente === 'indexeddb'
                          ? '✓ Guardado permanentemente em IndexedDB'
                          : 'Sessão ativa (memória temporária)'}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleActivateRegion(reg)}
                      className={`flex-1 min-h-[48px] px-3 rounded-xl border-2 font-black text-xs uppercase transition-all ${
                        isSelected
                          ? 'bg-cyan-400/20 border-cyan-400 text-cyan-200'
                          : 'bg-slate-800 border-slate-700 text-white hover:border-slate-500'
                      }`}
                    >
                      {isSelected ? 'REGIÃO SELECIONADA' : 'USAR ESTA REGIÃO'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeleteRegion(reg)}
                      className="min-h-[48px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border-2 border-rose-500/40 text-rose-300 font-black text-xs uppercase active:scale-95"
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

      {/* 4. Catálogo Presets Ibéria & Sul de França (Solo 2) */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
            Presets Regionais Ibéria &amp; Pirenéus (Solo 2)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Cola o teu link HTTPS alojado (GitHub Releases / Drive / servidor próprio) ou copia o
            comando <span className="font-mono text-slate-200">pmtiles extract</span>.
          </p>
        </div>

        <div className="space-y-3">
          {REGIOES_IBERIA_PRESETS.map((preset) => {
            const savedUrl = urlsCatalogo[preset.id] || '';
            const isDownloadingThis = isBusy && activeTransferId === preset.id;

            return (
              <div
                key={preset.id}
                className="p-3.5 rounded-xl bg-[#0A0E14] border border-slate-800 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-white">{preset.nome}</div>
                    <div className="text-xs text-slate-400">{preset.descricao}</div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {preset.fileName} · {preset.tamanhoEstimado}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleCopyCommand(preset.id, preset.fileName, preset.bboxCmd)
                    }
                    className="shrink-0 min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900 text-[10px] font-bold text-slate-300 active:scale-95"
                  >
                    {copiedCmdId === preset.id ? 'CMD COPIADO ✓' : 'COPIAR CLI'}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={savedUrl}
                    onChange={(e) => handlePresetUrlChange(preset.id, e.target.value)}
                    placeholder={`https://.../${preset.fileName}`}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="flex-1 min-h-[46px] px-3 rounded-xl bg-slate-950 border border-slate-700 font-mono text-xs text-white placeholder-slate-600 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isBusy || !savedUrl.trim()}
                    onClick={() =>
                      handleDownloadFromUrl(savedUrl, {
                        regiaoId: preset.id,
                        nomeRegiao: preset.nome,
                      })
                    }
                    className="min-h-[46px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-[#0A0E14] font-black text-xs uppercase tracking-wider"
                  >
                    {isDownloadingThis ? 'A BAIXAR...' : 'BAIXAR'}
                  </button>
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
