import React, { useState } from 'react';
import {
  ApiKeysVault,
  loadExtendedConfig,
  updateVaultConfig,
} from '../../core/settings/appConfigStore';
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
  const [showGemini, setShowGemini] = useState(false);
  const [showTomtom, setShowTomtom] = useState(false);
  const [showClientId, setShowClientId] = useState(false);
  const [folderInput, setFolderInput] = useState<string>(() => vault.driveFolderName || 'MotoAtlas_Logs');
  const [folderIdInput, setFolderIdInput] = useState<string>(() => localStorage.getItem('motoatlas_drive_folder_id') || '');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const googleAuth = useRideStore((s) => s.googleAuth);
  const activeRoute = useRideStore((s) => s.activeRoute);

  const triggerSaved = (label: string) => {
    setSavedNotice(label);
    window.setTimeout(() => setSavedNotice(null), 2000);
  };

  const handleSaveVault = (patch: Partial<ApiKeysVault>, label = 'Configuração guardada') => {
    const updated = updateVaultConfig(patch);
    setVault(updated.vault);
    triggerSaved(label);
  };

  const handleSaveDriveDestination = () => {
    const cleanName = folderInput.trim() || 'MotoAtlas_Logs';
    const cleanId = folderIdInput.trim();
    localStorage.setItem('motoatlas_drive_folder_name', cleanName);
    if (cleanId) {
      localStorage.setItem('motoatlas_drive_folder_id', cleanId);
    } else {
      localStorage.removeItem('motoatlas_drive_folder_id');
    }
    handleSaveVault(
      { driveFolderName: cleanName },
      `Pasta destino guardada: ${cleanName}`
    );
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    try {
      const cleanName = folderInput.trim() || 'MotoAtlas_Logs';
      localStorage.setItem('motoatlas_drive_folder_name', cleanName);
      if (folderIdInput.trim()) {
        localStorage.setItem('motoatlas_drive_folder_id', folderIdInput.trim());
      }
      window.dispatchEvent(
        new CustomEvent('motoatlas:drive-sync-requested', {
          detail: {
            folderName: cleanName,
            folderId: folderIdInput.trim() || null,
            autoSyncOnFinish: vault.autoSyncOnFinish,
          },
        })
      );
      await onForceDriveSync();
      triggerSaved(`Sincronização concluída em ${cleanName}`);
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
    triggerSaved('Ficheiro .GPX exportado');
  };

  const hasGemini = vault.geminiApiKey.trim().length > 10;
  const hasTomtom = vault.tomtomApiKey.trim().length > 10;

  return (
    <div className="space-y-4">
      {savedNotice && (
        <div className="p-3 rounded-2xl bg-emerald-500/20 border border-emerald-400 text-emerald-200 text-xs font-black text-center">
          ✓ {savedNotice}
        </div>
      )}

      {/* Botão Rápido Exportar .GPX */}
      <button
        type="button"
        onClick={handleExportQuickGpx}
        style={{ backgroundColor: '#111722' }}
        className="w-full min-h-[54px] rounded-2xl bg-[#111722] active:bg-slate-800 border-2 border-[#00E5FF]/65 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg"
      >
        <span className="text-[#00E5FF]">↓</span>
        <span>EXPORTAR .GPX</span>
      </button>

      {/* Cartão 1: Copiloto IA de Rotas (Google Gemini) */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-white">
              Copiloto IA de Rotas (Gemini)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Avalia meteorologia, rajadas de vento vs carga da mota e trânsito estilo Waze.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase shrink-0 border ${
              hasGemini
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-amber-500/15 border-amber-400/60 text-amber-300'
            }`}
          >
            {hasGemini ? 'ATIVA' : 'FALLBACK LOCAL'}
          </span>
        </div>

        <div>
          <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
            CHAVE API GOOGLE GEMINI (GUARDADA LOCALMENTE)
          </label>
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
              onClick={() =>
                handleSaveVault({ geminiApiKey: vault.geminiApiKey.trim() }, 'Chave Gemini guardada')
              }
              className="min-h-[50px] px-4 rounded-2xl bg-[#00E5FF] text-[#0A0E14] font-black text-xs uppercase tracking-wider shrink-0"
            >
              GUARDAR
            </button>
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5">
            Sem chave preenchida: usa avaliação local determinística de clima e trânsito como fallback.
          </p>
        </div>
      </div>

      {/* Cartão 2: Trânsito em Tempo Real & Radares (TomTom API) */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-white">
              Trânsito &amp; Incidentes (TomTom)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Fluxo de trânsito em tempo real, obras e cortes de via para recálculo dinâmico.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase shrink-0 border ${
              hasTomtom
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-300'
            }`}
          >
            {hasTomtom ? 'ATIVA' : 'OSM / OSRM'}
          </span>
        </div>

        <div>
          <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
            CHAVE API TOMTOM DEVELOPER
          </label>
          <div className="flex items-center gap-2">
            <input
              type={showTomtom ? 'text' : 'password'}
              value={vault.tomtomApiKey}
              onChange={(e) => setVault({ ...vault, tomtomApiKey: e.target.value })}
              placeholder="Introduz a TomTom API Key..."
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
              onClick={() =>
                handleSaveVault({ tomtomApiKey: vault.tomtomApiKey.trim() }, 'Chave TomTom guardada')
              }
              className="min-h-[50px] px-4 rounded-2xl bg-[#00E5FF] text-[#0A0E14] font-black text-xs uppercase tracking-wider shrink-0"
            >
              GUARDAR
            </button>
          </div>
        </div>
      </div>

      {/* Cartão 3: Sincronização Google Drive & OAuth Client ID */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3"
      >
        <div>
          <h2 className="text-base font-black text-white">
            Sincronização Google Drive &amp; OAuth
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Pasta destino: <strong className="text-emerald-300">{folderInput.trim() || 'MotoAtlas_Logs'}</strong> ·
            Gravação local em IndexedDB garantida mesmo offline.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
              PASTA DESTINO NO GOOGLE DRIVE
            </label>
            <input
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="MotoAtlas_Logs"
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-emerald-400 outline-none text-xs font-bold text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
              ID DA PASTA DRIVE (OPCIONAL)
            </label>
            <input
              type="text"
              value={folderIdInput}
              onChange={(e) => setFolderIdInput(e.target.value)}
              placeholder="Ex.: 1AbCdEfGhIjKlMnOp"
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] outline-none text-xs font-bold text-white"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              handleSaveVault(
                { autoSyncOnFinish: !vault.autoSyncOnFinish },
                vault.autoSyncOnFinish
                  ? 'Envio automático ao terminar desativado'
                  : 'Envio automático ao terminar ativado'
              )
            }
            className={`px-3 py-2 rounded-xl border text-[11px] font-black ${
              vault.autoSyncOnFinish
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-[#0A0E14] border-slate-700 text-slate-400'
            }`}
          >
            {vault.autoSyncOnFinish ? '✓ Auto-envio ao terminar' : 'Auto-envio desligado'}
          </button>

          <button
            type="button"
            onClick={handleSaveDriveDestination}
            className="px-4 py-2 rounded-xl bg-emerald-400 text-[#0A0E14] font-black text-xs uppercase tracking-wider"
          >
            GUARDAR PASTA
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
            GOOGLE OAUTH CLIENT ID (OPCIONAL)
          </label>
          <div className="flex items-center gap-2">
            <input
              type={showClientId ? 'text' : 'password'}
              value={vault.googleClientId}
              onChange={(e) => setVault({ ...vault, googleClientId: e.target.value })}
              placeholder="123456789-xxxx.apps.googleusercontent.com"
              style={{ backgroundColor: '#0A0E14' }}
              className="flex-1 min-w-0 min-h-[48px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] outline-none text-xs font-bold text-white"
            />
            <button
              type="button"
              onClick={() => setShowClientId((v) => !v)}
              style={{ backgroundColor: '#0A0E14' }}
              className="min-h-[48px] px-3 rounded-2xl bg-[#0A0E14] border border-slate-700 text-xs font-black text-slate-300 shrink-0"
            >
              {showClientId ? 'Ocultar' : 'Ver'}
            </button>
            <button
              type="button"
              onClick={() =>
                handleSaveVault(
                  { googleClientId: vault.googleClientId.trim() },
                  'Client ID Google guardado'
                )
              }
              className="min-h-[48px] px-3.5 rounded-2xl bg-emerald-400 text-[#0A0E14] font-black text-xs uppercase shrink-0"
            >
              GUARDAR
            </button>
          </div>
        </div>

        {googleAuth.isAuthenticated ? (
          <div className="space-y-2.5 pt-1">
            <div
              style={{ backgroundColor: '#0A0E14' }}
              className="p-3.5 rounded-2xl bg-[#0A0E14] border border-emerald-400/50 text-xs space-y-1"
            >
              <div className="text-emerald-300 font-black uppercase">
                Sessão Ativa: {googleAuth.userEmail}
              </div>
              <div className="text-slate-300 font-bold tabular-nums">
                Logs pendentes de envio: {googleAuth.pendingSyncCount}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSyncNow}
              disabled={isSyncing}
              className="w-full min-h-[52px] rounded-2xl bg-[#00E5FF] text-[#0A0E14] font-black text-sm uppercase tracking-wider disabled:opacity-50"
            >
              {isSyncing ? 'A SINCRONIZAR...' : 'SINCRONIZAR LOGS AGORA'}
            </button>

            <button
              type="button"
              onClick={onGoogleLogout}
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[46px] rounded-2xl bg-[#0A0E14] border border-slate-700 text-[#FF2A4B] font-black text-xs uppercase"
            >
              Terminar Sessão Google
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onGoogleLogin}
            className="w-full min-h-[52px] rounded-2xl bg-emerald-500 active:bg-emerald-400 text-[#0A0E14] font-black text-sm uppercase tracking-wider"
          >
            LIGAR GOOGLE DRIVE
          </button>
        )}
      </div>
    </div>
  );
};
