/**
 * MotoAtlas 3 — Separador de Definições: Aplicação, Caixa Negra & Exportação Replay (Fase 6)
 *
 * - Compatível com `<AppBlackboxTab app={settings.app} onChange={...} />` do `SettingsScreen.tsx`
 *   e com modo autónomo (`settings` / `getAppSettings()`);
 * - Calibração do zero (0°) do sensor de inclinação (Lean Angle);
 * - Pré-aquecimento Bluetooth (250 ms / 400 ms / 600 ms) para intercomunicador;
 * - Ligação OAuth2 ao Google Drive (redirect_uri determinístico para Safari iOS 15.8.8)
 *   e verificação da pasta `MotoAtlas_Logs`;
 * - Rede de segurança com lista de sessões gravadas, estado da máquina transacional
 *   (`RECORDING` / `READY_TO_SYNC` / `UPLOADING` / `VERIFIED`) e exportação manual
 *   `.json` (`MotoAtlasBlackBoxLog v3.0.0`) e `.gpx` para validação direta no MotoAtlas Replay.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Compass,
  Download,
  FileCode2,
  HardDrive,
  Radio,
  RefreshCw,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import { getAppSettings, saveAppSettings } from '../../db/localDatabase';
import {
  DEFAULT_MOTOATLAS_SETTINGS,
  type AppBlackboxSettings,
  type MotoAtlasSettings,
} from '../../types/settings';
import {
  blackboxRecorderService,
  getAllStoredBlackBoxSessions,
} from '../../services/blackboxRecorderService';
import type { StoredBlackBoxSessionRecord } from '../../types/blackbox';

export interface AppBlackboxTabProps {
  app?: AppBlackboxSettings;
  onChange?: (patch: Partial<AppBlackboxSettings>) => void;
  settings?: MotoAtlasSettings;
  onUpdateSettings?: (next: MotoAtlasSettings) => void;
  onSettingsUpdated?: (next: MotoAtlasSettings) => void;
}

const DEFAULT_GDRIVE_CLIENT_ID =
  '1053211044254-nuutp0khauag9f8trpmhe4.apps.googleusercontent.com';

function resolveDeterministicRedirectUri(): string {
  if (typeof window === 'undefined') {
    return 'https://silvamfn-ops.github.io/motoatlas-blackbox/';
  }
  const cleanOrigin = window.location.origin;
  const cleanPath = window.location.pathname || '/';
  if (cleanOrigin.includes('github.io')) {
    return `${cleanOrigin}${cleanPath.endsWith('/') ? cleanPath : `${cleanPath}/`}`;
  }
  return `${cleanOrigin}${cleanPath}`;
}

export const AppBlackboxTab: React.FC<AppBlackboxTabProps> = ({
  app: externalApp,
  onChange,
  settings: externalSettings,
  onUpdateSettings,
  onSettingsUpdated,
}) => {
  const [settings, setSettings] = useState<MotoAtlasSettings>(
    externalSettings ?? DEFAULT_MOTOATLAS_SETTINGS
  );
  const [sessions, setSessions] = useState<StoredBlackBoxSessionRecord[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const activeApp: AppBlackboxSettings = externalApp ?? settings.app;
  const redirectUri = resolveDeterministicRedirectUri();

  const refreshSessions = useCallback(async () => {
    const list = await getAllStoredBlackBoxSessions();
    setSessions(list);
  }, []);

  useEffect(() => {
    if (externalSettings) {
      setSettings(externalSettings);
    } else {
      getAppSettings()
        .then((loaded) => setSettings(loaded))
        .catch(() => {});
    }
    void refreshSessions();
  }, [externalSettings, refreshSessions]);

  const applyAppPatch = useCallback(
    async (patch: Partial<AppBlackboxSettings>) => {
      onChange?.(patch);

      const nextApp: AppBlackboxSettings = {
        ...activeApp,
        ...patch,
      };
      const nextSettings: MotoAtlasSettings = {
        ...settings,
        updatedAtISO: new Date().toISOString(),
        app: nextApp,
      };
      setSettings(nextSettings);
      onUpdateSettings?.(nextSettings);
      onSettingsUpdated?.(nextSettings);
      try {
        await saveAppSettings(nextSettings);
      } catch {
        // ignora
      }
    },
    [activeApp, onChange, onSettingsUpdated, onUpdateSettings, settings]
  );

  const handleCalibrateZero = async () => {
    await applyAppPatch({
      sensorCalibration: {
        ...activeApp.sensorCalibration,
        zeroRollOffsetDeg: 0,
        leanAngleOffsetDeg: 0,
        calibratedAtISO: new Date().toISOString(),
      },
    });
    setFeedbackBanner('Calibração 0° do sensor de inclinação guardada.');
  };

  const handlePrewarmChange = async (ms: 250 | 400 | 600) => {
    await applyAppPatch({
      intercomBluetoothWarmupMs: ms,
      bluetoothAudioPrewarm: {
        ...activeApp.bluetoothAudioPrewarm,
        enabled: true,
        prewarmLeadTimeMs: ms,
        warmupDelayMs: ms,
      },
    });
  };

  const handleConnectGoogleDrive = () => {
    const clientId =
      activeApp.googleDriveSync.clientId?.trim() || DEFAULT_GDRIVE_CLIENT_ID;
    const scope = encodeURIComponent(
      'https://www.googleapis.com/auth/drive.file'
    );
    const encodedRedirect = encodeURIComponent(redirectUri);
    const state = encodeURIComponent(`motoatlas3_${Date.now()}`);
    const authUrl =
      `https://accounts.google.com/o/oauth2/v2/auth` +
      `?client_id=${encodeURIComponent(clientId)}` +
      `&redirect_uri=${encodedRedirect}` +
      `&response_type=token` +
      `&scope=${scope}` +
      `&include_granted_scopes=true` +
      `&state=${state}`;

    // Redirecionamento na mesma janela (compatível com Safari iOS 15.8.8 PWA)
    window.location.assign(authUrl);
  };

  const handleSyncAllPending = async () => {
    setIsSyncing(true);
    setFeedbackBanner(null);
    try {
      const count = await blackboxRecorderService.syncAllPendingSessions();
      await refreshSessions();
      const errDetail = blackboxRecorderService.getStatusSnapshot().lastError;
      setFeedbackBanner(
        count > 0
          ? `${count} sessão(ões) (JSON + GPX) verificada(s) na pasta MotoAtlas_Logs.`
          : errDetail || 'Sem sessões pendentes por sincronizar.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportJson = async (rideId?: string) => {
    const ok = await blackboxRecorderService.exportSessionJsonFile(rideId);
    setFeedbackBanner(
      ok
        ? 'Ficheiro JSON (MotoAtlasBlackBoxLog v3.0.0) exportado para o dispositivo.'
        : 'Ainda não existem viagens gravadas na Caixa Negra para exportar.'
    );
  };

  const handleExportGpx = async (rideId?: string) => {
    const ok = await blackboxRecorderService.exportSessionGpxFile(rideId);
    setFeedbackBanner(
      ok
        ? 'Ficheiro GPX 1.1 exportado com sucesso.'
        : 'Ainda não existem viagens gravadas na Caixa Negra para exportar.'
    );
  };

  const activePrewarm = activeApp.intercomBluetoothWarmupMs || 400;

  return (
    <div className="space-y-4 pb-6 text-slate-100">
      {feedbackBanner && (
        <div className="rounded-2xl border border-cyan-400/50 bg-cyan-950/50 px-4 py-3 text-sm font-medium text-cyan-200">
          {feedbackBanner}
        </div>
      )}

      {/* Secção 1: Exportação Manual & Rede de Segurança MotoAtlas Replay */}
      <section className="rounded-2xl border border-slate-800 bg-[#0F1520] p-4 shadow-lg">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-5 w-5 text-[#00E5FF]" />
            <div>
              <h3 className="text-base font-extrabold tracking-wide text-white">
                Caixa Negra &amp; MotoAtlas Replay
              </h3>
              <p className="text-xs text-slate-400">
                Schema v3.0.0 • Amostragem 1 Hz • Retenção local 7 dias
              </p>
            </div>
          </div>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
            {sessions.length} SESSÕES
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void handleExportJson()}
            className="flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl border-2 border-[#00E5FF] bg-[#00E5FF]/15 px-4 py-3 text-sm font-black tracking-wide text-[#00E5FF] active:scale-95 transition-transform"
          >
            <FileCode2 className="h-5 w-5 shrink-0" />
            <span>EXPORTAR .JSON (REPLAY)</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportGpx()}
            className="flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl border-2 border-slate-600 bg-slate-800/80 px-4 py-3 text-sm font-black tracking-wide text-slate-100 active:scale-95 transition-transform"
          >
            <Download className="h-5 w-5 shrink-0" />
            <span>EXPORTAR .GPX</span>
          </button>
        </div>

        {/* Lista de viagens gravadas localmente com estado transacional */}
        {sessions.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Registos Locais ({sessions.length})
            </div>
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {sessions.map((item) => {
                const km = (item.log.summary.distanceMeters / 1000).toFixed(1);
                const mins = Math.max(
                  1,
                  Math.round(item.log.summary.durationSeconds / 60)
                );
                const isVerified = item.syncStatus === 'VERIFIED';

                return (
                  <div
                    key={item.rideId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0A0E14] px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-white">
                          {new Date(item.createdAtISO).toLocaleString('pt-PT', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-black uppercase ${
                            isVerified
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {item.syncStatus}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {km} km • {mins} min • Máx {item.log.summary.maxSpeedKmh}{' '}
                        km/h • Incl. {item.log.summary.maxLeanLeftDeg}°/
                        {item.log.summary.maxLeanRightDeg}°
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleExportJson(item.rideId)}
                        className="min-h-[44px] rounded-xl border border-cyan-500/50 bg-cyan-500/10 px-3 text-xs font-extrabold text-cyan-300 active:scale-95"
                      >
                        JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportGpx(item.rideId)}
                        className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-extrabold text-slate-200 active:scale-95"
                      >
                        GPX
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Secção 2: Ponte Google Drive (MotoAtlas_Logs) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0F1520] p-4 shadow-lg">
        <div className="mb-3 flex items-center gap-2.5">
          <CloudUpload className="h-5 w-5 text-[#00E676]" />
          <div>
            <h3 className="text-base font-extrabold tracking-wide text-white">
              Sincronização Google Drive
            </h3>
            <p className="text-xs text-slate-400">
              Pasta destino:{' '}
              <span className="font-mono text-slate-200">MotoAtlas_Logs</span>
            </p>
          </div>
        </div>

        <div className="mb-3 rounded-xl border border-slate-800 bg-[#0A0E14] p-2.5 text-[11px] text-slate-400">
          <span className="font-bold text-slate-300">Redirect URI ativo:</span>{' '}
          <span className="break-all font-mono text-cyan-300">{redirectUri}</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleConnectGoogleDrive}
            className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border-2 border-emerald-400 bg-emerald-500/20 px-4 py-3 text-sm font-black text-emerald-300 active:scale-95"
          >
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <span>LIGAR GOOGLE DRIVE</span>
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void handleSyncAllPending()}
            className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border-2 border-slate-600 bg-slate-800 px-4 py-3 text-sm font-black text-white disabled:opacity-50 active:scale-95"
          >
            <RefreshCw
              className={`h-5 w-5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`}
            />
            <span>{isSyncing ? 'A SINCRONIZAR...' : 'SINCRONIZAR PENDENTES'}</span>
          </button>
        </div>
      </section>

      {/* Secção 3: Sensores Inerciais & Intercomunicador Bluetooth */}
      <section className="rounded-2xl border border-slate-800 bg-[#0F1520] p-4 shadow-lg space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Compass className="h-5 w-5 text-[#00E5FF]" />
            <div>
              <div className="text-sm font-extrabold text-white">
                Calibração Lean Angle (0°)
              </div>
              <div className="text-xs text-slate-400">
                Offset atual:{' '}
                {activeApp.sensorCalibration.zeroRollOffsetDeg ?? 0}°
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCalibrateZero()}
            className="flex min-h-[56px] items-center gap-2 rounded-2xl border border-cyan-400/60 bg-cyan-500/15 px-4 text-xs font-black uppercase text-cyan-300 active:scale-95"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>CALIBRAR 0°</span>
          </button>
        </div>

        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-extrabold text-white">
            <Volume2 className="h-4 w-4 text-[#00E5FF]" />
            <span>Pré-aquecimento Bluetooth Intercomunicador</span>
            <Radio className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {([250, 400, 600] as const).map((ms) => (
              <button
                key={ms}
                type="button"
                onClick={() => void handlePrewarmChange(ms)}
                className={`min-h-[56px] rounded-2xl border-2 text-sm font-black transition-all ${
                  activePrewarm === ms
                    ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF]'
                    : 'border-slate-700 bg-[#0A0E14] text-slate-300'
                }`}
              >
                {ms} ms
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default AppBlackboxTab;
