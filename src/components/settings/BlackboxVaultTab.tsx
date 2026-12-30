import React, { useState } from 'react';
import {
  ApiKeysVault,
  loadExtendedConfig,
  updateVaultConfig,
} from '../../core/settings/appConfigStore';
import { syncLogsViaWebhook } from '../../services/driveWebhookSync';
import { useRideStore } from '../../store/rideStore';
import { telemetryBus } from '../../store/telemetryBus';

interface BlackboxVaultTabProps {
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  onForceDriveSync: () => Promise<void>;
}

export const BlackboxVaultTab: React.FC<BlackboxVaultTabProps> = ({
  onGoogleLogin,
  onGoogleLogout,
  onForceDriveSync,
}) => {
  const [vault, setVault] = useState<ApiKeysVault>(() => loadExtendedConfig().vault);
  const [showWebhookUrl, setShowWebhookUrl] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showGemini, setShowGemini] = useState(false);
  const [showTomtom, setShowTomtom] = useState(false);
  const [showOAuthAdvanced, setShowOAuthAdvanced] = useState(false);
  const [showClientId, setShowClientId] = useState(false);

  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const googleAuth = useRideStore((s) => s.googleAuth);
  const activeRoute = useRideStore((s) => s.activeRoute);

  const triggerSaved = (label: string) => {
    setErrorNotice(null);
    setSavedNotice(label);
    window.setTimeout(() => setSavedNotice(null), 3200);
  };

  const triggerError = (label: string) => {
    setSavedNotice(null);
    setErrorNotice(label);
  };

  const handleSaveDriveConfig = () => {
    const updated = updateVaultConfig({
      driveFolderName: vault.driveFolderName.trim() || 'MotoAtlas_Logs',
      driveFolderId: vault.driveFolderId.trim(),
      driveWebhookUrl: vault.driveWebhookUrl.trim(),
      driveWebhookSecret: vault.driveWebhookSecret.trim(),
    });
    setVault(updated.vault);
    triggerSaved(`Destino guardado: ${updated.vault.driveFolderName}`);
  };

  const handleToggleAutoSync = () => {
    const updated = updateVaultConfig({
      autoSyncOnFinish: !vault.autoSyncOnFinish,
    });
    setVault(updated.vault);
    triggerSaved(
      updated.vault.autoSyncOnFinish
        ? 'Envio automático ao terminar ativado'
        : 'Envio automático desativado'
    );
  };

  const handleSyncNow = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setErrorNotice(null);

    try {
      // Guardar alterações pendentes antes de sincronizar
      const updated = updateVaultConfig({
        driveFolderName: vault.driveFolderName.trim() || 'MotoAtlas_Logs',
        driveFolderId: vault.driveFolderId.trim(),
        driveWebhookUrl: vault.driveWebhookUrl.trim(),
        driveWebhookSecret: vault.driveWebhookSecret.trim(),
      });
      setVault(updated.vault);

      if (updated.vault.driveWebhookUrl.trim()) {
        const res = await syncLogsViaWebhook();
        await onForceDriveSync().catch(() => {});
        triggerSaved(res.message);
      } else {
        await onForceDriveSync();
        triggerSaved('Sincronização OAuth executada');
      }
    } catch (err) {
      triggerError(
        err instanceof Error ? err.message : 'Falha ao sincronizar com o Google Drive.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportQuickGpx = () => {
    const latest = telemetryBus.getLatest();
    const cfg = loadExtendedConfig();
    const points =
      activeRoute && activeRoute.polyline.length > 0
        ? activeRoute.polyline
        : [{ lat: latest.snappedLat || latest.lat, lon: latest.snappedLon || latest.lon }];

    const isoNow = new Date().toISOString();
    const trkpts = points
      .map(
        (p) =>
          `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><time>${isoNow}</time></trkpt>`
      )
      .join('\n');

    const safeCallsign =
      cfg.pilot.callsign.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Piloto';
    const dateTag = isoNow.slice(0, 10);

    const gpx =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<gpx version="1.1" creator="MotoAtlas BlackBox v4" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      '  <metadata>\n' +
      `    <name>MotoAtlas_${safeCallsign}_${dateTag}</name>\n` +
      `    <desc>Mota: ${cfg.bike.brand} ${cfg.bike.model} | Carga: ${cfg.bike.loadout} | Perfil: ${cfg.bike.defaultRiderProfile}</desc>\n` +
      '  </metadata>\n' +
      '  <trk>\n' +
      '    <name>Registo MotoAtlas BlackBox</name>\n' +
      '    <trkseg>\n' +
      trkpts +
      '\n    </trkseg>\n' +
      '  </trk>\n' +
      '</gpx>';

    const blob = new Blob([gpx], { type: 'application/gpx+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MotoAtlas_${safeCallsign}_${isoNow.slice(0, 19).replace(/[:T]/g, '-')}.gpx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    triggerSaved('Ficheiro .GPX exportado para Ficheiros');
  };

  const hasWebhook = vault.driveWebhookUrl.trim().startsWith('https://');
  const hasGemini = vault.geminiApiKey.trim().length > 10;
  const hasTomtom = vault.tomtomApiKey.trim().length > 10;

  return (
    <div className="space-y-4">
      {savedNotice && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/20 border-2 border-emerald-400 text-emerald-200 text-xs font-black text-center">
          ✓ {savedNotice}
        </div>
      )}

      {errorNotice && (
        <div className="p-3.5 rounded-2xl bg-[#2B0C14] border-2 border-[#FF2A4B] text-rose-100 text-xs font-bold text-center">
          {errorNotice}
        </div>
      )}

      {/* SECÇÃO 1: ENVIO AUTOMÁTICO GOOGLE DRIVE (APPS SCRIPT SEM EXPIRAÇÃO) */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-emerald-500/55 space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-white">
              Envio Automático Google Drive
            </h2>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Envia os logs diretamente para a tua pasta do Drive sem tokens que expiram no iPhone.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase shrink-0 border ${
              hasWebhook
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-amber-500/15 border-amber-400/60 text-amber-300'
            }`}
          >
            {hasWebhook ? 'SCRIPT ATIVO' : 'CONFIGURAR'}
          </span>
        </div>

        {/* Pasta Destino & ID */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
              PASTA DESTINO NO DRIVE
            </label>
            <input
              type="text"
              value={vault.driveFolderName}
              onChange={(e) => setVault({ ...vault, driveFolderName: e.target.value })}
              placeholder="MotoAtlas_Logs"
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-emerald-400 outline-none text-sm font-bold text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
              ID DA PASTA GOOGLE DRIVE
            </label>
            <input
              type="text"
              value={vault.driveFolderId}
              onChange={(e) => setVault({ ...vault, driveFolderId: e.target.value })}
              placeholder="1taINSGKvFfb2DDXlvJmQCZx3qTmnt-oh"
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] outline-none text-xs font-bold text-white"
            />
          </div>
        </div>

        {/* URL do Google Apps Script */}
        <div>
          <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
            URL GOOGLE APPS SCRIPT (WEB APP /EXEC)
          </label>
          <div className="flex items-center gap-2">
            <input
              type={showWebhookUrl ? 'text' : 'password'}
              value={vault.driveWebhookUrl}
              onChange={(e) => setVault({ ...vault, driveWebhookUrl: e.target.value })}
              placeholder="https://script.google.com/macros/s/.../exec"
              style={{ backgroundColor: '#0A0E14' }}
              className="flex-1 min-w-0 min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-emerald-400 outline-none text-xs font-bold text-white"
            />
            <button
              type="button"
              onClick={() => setShowWebhookUrl((v) => !v)}
              style={{ backgroundColor: '#0A0E14' }}
              className="min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border border-slate-700 text-xs font-black text-slate-300 shrink-0"
            >
              {showWebhookUrl ? 'Ocultar' : 'Ver'}
            </button>
          </div>
        </div>

        {/* Chave Secreta do Script */}
        <div>
          <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
            CHAVE SECRETA DO SCRIPT
          </label>
          <div className="flex items-center gap-2">
            <input
              type={showSecret ? 'text' : 'password'}
              value={vault.driveWebhookSecret}
              onChange={(e) => setVault({ ...vault, driveWebhookSecret: e.target.value })}
              placeholder="MOTOATLAS_SEGREDO_2026"
              style={{ backgroundColor: '#0A0E14' }}
              className="flex-1 min-w-0 min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-emerald-400 outline-none text-xs font-bold text-white"
            />
            <button
              type="button"
              onClick={() => setShowSecret((v) => !v)}
              style={{ backgroundColor: '#0A0E14' }}
              className="min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border border-slate-700 text-xs font-black text-slate-300 shrink-0"
            >
              {showSecret ? 'Ocultar' : 'Ver'}
            </button>
          </div>
        </div>

        {/* Toggle Auto-envio + Guardar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleToggleAutoSync}
            className={`min-h-[50px] px-3 rounded-2xl border-2 font-black text-xs uppercase tracking-wider ${
              vault.autoSyncOnFinish
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-[#0A0E14] border-slate-700 text-slate-400'
            }`}
          >
            {vault.autoSyncOnFinish ? '✓ Auto-envio ao terminar' : 'Auto-envio desligado'}
          </button>

          <button
            type="button"
            onClick={handleSaveDriveConfig}
            className="min-h-[50px] px-4 rounded-2xl bg-emerald-400 active:bg-emerald-300 text-[#0A0E14] font-black text-xs uppercase tracking-wider"
          >
            GUARDAR CONFIGURAÇÃO DRIVE
          </button>
        </div>

        {/* Estado da Fila Local + Botão Sincronizar Agora */}
        <div
          style={{ backgroundColor: '#0A0E14' }}
          className="p-3.5 rounded-2xl bg-[#0A0E14] border border-slate-800 space-y-3"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-300">
              Destino: <strong className="text-emerald-300">{vault.driveFolderName}</strong>
            </span>
            <span className="font-black text-[#00E5FF] tabular-nums">
              Pendentes: {googleAuth.pendingSyncCount}
            </span>
          </div>

          <button
            type="button"
            onClick={handleSyncNow}
            disabled={isSyncing}
            className="w-full min-h-[54px] rounded-2xl bg-[#00E5FF] active:bg-cyan-300 text-[#0A0E14] font-black text-sm uppercase tracking-wider disabled:opacity-50 shadow-[0_0_20px_rgba(0,229,255,0.25)]"
          >
            {isSyncing ? 'A ENVIAR PARA O DRIVE...' : 'SINCRONIZAR LOGS AGORA'}
          </button>
        </div>

        {/* Exportação Local de Backup */}
        <button
          type="button"
          onClick={handleExportQuickGpx}
          style={{ backgroundColor: '#0A0E14' }}
          className="w-full min-h-[50px] rounded-2xl bg-[#0A0E14] active:bg-slate-800 border-2 border-slate-700 text-slate-200 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2"
        >
          <span className="text-[#00E5FF]">↓</span>
          <span>EXPORTAR .GPX LOCAL (BACKUP)</span>
        </button>
      </div>

      {/* SECÇÃO 2: COPILOTO IA (GEMINI) & TRÂNSITO (TOMTOM) */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-4"
      >
        <div>
          <h2 className="text-base font-black text-white">
            Chaves API (Copiloto IA &amp; Trânsito)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Guardadas apenas neste dispositivo. Sem chave, o MotoAtlas usa fallback local.
          </p>
        </div>

        {/* Gemini */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-300">
              CHAVE API GOOGLE GEMINI
            </label>
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase ${
                hasGemini ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {hasGemini ? 'ATIVA' : 'FALLBACK LOCAL'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type={showGemini ? 'text' : 'password'}
              value={vault.geminiApiKey}
              onChange={(e) => setVault({ ...vault, geminiApiKey: e.target.value })}
              placeholder="AIzaSy..."
              style={{ backgroundColor: '#0A0E14' }}
              className="flex-1 min-w-0 min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] outline-none text-sm font-bold text-white"
            />
            <button
              type="button"
              onClick={() => setShowGemini((v) => !v)}
              style={{ backgroundColor: '#0A0E14' }}
              className="min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border border-slate-700 text-xs font-black text-slate-300 shrink-0"
            >
              {showGemini ? 'Ocultar' : 'Ver'}
            </button>
            <button
              type="button"
              onClick={() => {
                const updated = updateVaultConfig({ geminiApiKey: vault.geminiApiKey.trim() });
                setVault(updated.vault);
                triggerSaved('Chave Gemini guardada');
              }}
              className="min-h-[50px] px-4 rounded-2xl bg-[#00E5FF] text-[#0A0E14] font-black text-xs uppercase shrink-0"
            >
              GUARDAR
            </button>
          </div>
        </div>

        {/* TomTom */}
        <div className="space-y-1.5 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-300">
              CHAVE API TOMTOM (TRÂNSITO)
            </label>
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase ${
                hasTomtom ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {hasTomtom ? 'ATIVA' : 'OSM / OSRM'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type={showTomtom ? 'text' : 'password'}
              value={vault.tomtomApiKey}
              onChange={(e) => setVault({ ...vault, tomtomApiKey: e.target.value })}
              placeholder="TomTom Developer API Key..."
              style={{ backgroundColor: '#0A0E14' }}
              className="flex-1 min-w-0 min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] outline-none text-sm font-bold text-white"
            />
            <button
              type="button"
              onClick={() => setShowTomtom((v) => !v)}
              style={{ backgroundColor: '#0A0E14' }}
              className="min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border border-slate-700 text-xs font-black text-slate-300 shrink-0"
            >
              {showTomtom ? 'Ocultar' : 'Ver'}
            </button>
            <button
              type="button"
              onClick={() => {
                const updated = updateVaultConfig({ tomtomApiKey: vault.tomtomApiKey.trim() });
                setVault(updated.vault);
                triggerSaved('Chave TomTom guardada');
              }}
              className="min-h-[50px] px-4 rounded-2xl bg-[#00E5FF] text-[#0A0E14] font-black text-xs uppercase shrink-0"
            >
              GUARDAR
            </button>
          </div>
        </div>
      </div>

      {/* SECÇÃO 3: OAUTH2 CLÁSSICO (OPCIONAL / AVANÇADO) */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border border-slate-800 space-y-3"
      >
        <button
          type="button"
          onClick={() => setShowOAuthAdvanced((v) => !v)}
          className="w-full flex items-center justify-between text-left"
        >
          <div>
            <div className="text-xs font-black uppercase tracking-wider text-slate-300">
              Autenticação OAuth2 Direta (Avançado)
            </div>
            <div className="text-[11px] text-slate-400">
              {googleAuth.isAuthenticated
                ? `Sessão ligada: ${googleAuth.userEmail}`
                : 'Opcional se já usares o Google Apps Script acima'}
            </div>
          </div>
          <span className="text-xs font-black text-slate-400">
            {showOAuthAdvanced ? '▲' : '▼'}
          </span>
        </button>

        {showOAuthAdvanced && (
          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex items-center gap-2">
              <input
                type={showClientId ? 'text' : 'password'}
                value={vault.googleClientId}
                onChange={(e) => setVault({ ...vault, googleClientId: e.target.value })}
                placeholder="1053211044254-xxxx.apps.googleusercontent.com"
                style={{ backgroundColor: '#0A0E14' }}
                className="flex-1 min-w-0 min-h-[48px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 outline-none text-xs font-bold text-white"
              />
              <button
                type="button"
                onClick={() => setShowClientId((v) => !v)}
                style={{ backgroundColor: '#0A0E14' }}
                className="min-h-[48px] px-3 rounded-2xl bg-[#0A0E14] border border-slate-700 text-xs font-black text-slate-300"
              >
                {showClientId ? 'Ocultar' : 'Ver'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const updated = updateVaultConfig({ googleClientId: vault.googleClientId.trim() });
                  setVault(updated.vault);
                  triggerSaved('Client ID OAuth guardado');
                }}
                className="min-h-[48px] px-3.5 rounded-2xl bg-emerald-400 text-[#0A0E14] font-black text-xs uppercase"
              >
                GUARDAR
              </button>
            </div>

            {googleAuth.isAuthenticated ? (
              <button
                type="button"
                onClick={onGoogleLogout}
                style={{ backgroundColor: '#0A0E14' }}
                className="w-full min-h-[46px] rounded-2xl bg-[#0A0E14] border border-[#FF2A4B]/60 text-[#FF2A4B] font-black text-xs uppercase"
              >
                Terminar Sessão OAuth ({googleAuth.userEmail})
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoogleLogin}
                className="w-full min-h-[46px] rounded-2xl bg-slate-800 text-white font-black text-xs uppercase"
              >
                Iniciar Sessão OAuth Manual
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
