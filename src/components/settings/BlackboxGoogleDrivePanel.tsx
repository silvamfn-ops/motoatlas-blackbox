/**
 * MotoAtlas 3 — Painel de Ligação Google Drive OAuth2 no Separador Blackbox (Fase 2)
 * Compatível estritamente com Safari / WebKit iOS 15.8.8 (alvos táteis >= 48px, alto contraste).
 */

import React, { useEffect, useState } from 'react';
import {
  consumeOAuthRedirectCallbackIfPresent,
  disconnectGoogleDriveSession,
  getGoogleDriveAuthSession,
  getNormalizedGoogleRedirectUri,
  saveGoogleClientId,
  startGoogleDriveOAuthRedirect,
  verifyGoogleDriveLogsFolderAndUploadTest,
  type DriveVerificationTestResult,
  type GoogleDriveAuthSession,
} from '../../services/googleDriveAuthService';

interface BlackboxGoogleDrivePanelProps {
  initialClientId?: string;
  onClientIdChange?: (newClientId: string) => void;
  wifiOnlySync?: boolean;
  onToggleWifiOnly?: () => void;
}

export const BlackboxGoogleDrivePanel: React.FC<BlackboxGoogleDrivePanelProps> = ({
  initialClientId = '',
  onClientIdChange,
  wifiOnlySync = true,
  onToggleWifiOnly,
}) => {
  const [clientId, setClientId] = useState<string>(() => {
    const session = getGoogleDriveAuthSession();
    return session.clientId || initialClientId || '';
  });
  const [session, setSession] = useState<GoogleDriveAuthSession>(() =>
    getGoogleDriveAuthSession()
  );
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isTestingDrive, setIsTestingDrive] = useState(false);
  const [lastTestDetails, setLastTestDetails] = useState<DriveVerificationTestResult | null>(
    null
  );
  const [copiedUri, setCopiedUri] = useState(false);

  const exactRedirectUri = getNormalizedGoogleRedirectUri();

  useEffect(() => {
    const callbackResult = consumeOAuthRedirectCallbackIfPresent();
    const refreshedSession = getGoogleDriveAuthSession();
    setSession(refreshedSession);

    if (refreshedSession.clientId && !clientId) {
      setClientId(refreshedSession.clientId);
    }

    if (callbackResult.handled) {
      if (callbackResult.success) {
        setStatusBanner({
          type: 'success',
          text: 'Autenticação Google Drive concluída com sucesso!',
        });
      } else {
        setStatusBanner({
          type: 'error',
          text: callbackResult.error || 'Falha na autenticação Google Drive.',
        });
      }
    }
  }, []);

  const handleClientIdInput = (value: string) => {
    setClientId(value);
    const saved = saveGoogleClientId(value);
    if (onClientIdChange) {
      onClientIdChange(saved);
    }
  };

  const handleConnectDrive = () => {
    const clean = clientId.trim();
    if (!clean) {
      setStatusBanner({
        type: 'error',
        text: 'Introduz primeiro o Google OAuth2 Client ID.',
      });
      return;
    }
    try {
      startGoogleDriveOAuthRedirect({
        clientId: clean,
        returnTab: 'blackbox',
        promptMode: 'consent',
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao iniciar OAuth2.',
      });
    }
  };

  const handleDisconnectDrive = () => {
    disconnectGoogleDriveSession();
    setSession(getGoogleDriveAuthSession());
    setLastTestDetails(null);
    setStatusBanner({
      type: 'info',
      text: 'Sessão Google Drive desligada neste dispositivo.',
    });
  };

  const handleTestFolderAndUpload = async () => {
    setIsTestingDrive(true);
    setStatusBanner(null);
    try {
      const result = await verifyGoogleDriveLogsFolderAndUploadTest();
      setLastTestDetails(result);
      setSession(getGoogleDriveAuthSession());
      setStatusBanner({
        type: 'success',
        text: result.message,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao verificar pasta MotoAtlas_Logs.',
      });
    } finally {
      setIsTestingDrive(false);
    }
  };

  const handleCopyRedirectUri = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(exactRedirectUri);
        setCopiedUri(true);
        window.setTimeout(() => setCopiedUri(false), 2500);
      }
    } catch {
      // Fallback silencioso para iOS 15 em contexto restrito
    }
  };

  return (
    <div className="rounded-2xl border border-slate-700/80 bg-slate-900/90 p-4 text-slate-100 shadow-lg">
      {/* Cabeçalho e Badge de Estado */}
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-amber-400">
            Arquivo Automático Google Drive (OAuth2)
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            Sincroniza os logs JSON v3.0.0 da Caixa Negra para a pasta{' '}
            <span className="font-mono font-semibold text-cyan-300">MotoAtlas_Logs</span>.
          </p>
        </div>

        <span
          className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide ${
            session.isConnected
              ? 'border-emerald-400/70 bg-emerald-950/80 text-emerald-300'
              : 'border-rose-400/60 bg-rose-950/70 text-rose-300'
          }`}
        >
          {session.isConnected ? 'LIGADO' : 'DESLIGADO'}
        </span>
      </div>

      {/* URI de Redirecionamento Exato para Conferência na Google Cloud Console */}
      <div className="mb-3 rounded-xl border border-cyan-500/40 bg-slate-950/90 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
            Redirect URI Exato (Google Cloud Console)
          </span>
          <button
            type="button"
            onClick={handleCopyRedirectUri}
            className="min-h-[36px] rounded-lg border border-cyan-500/50 bg-cyan-950/60 px-2.5 py-1 text-[11px] font-bold text-cyan-200 active:scale-95"
          >
            {copiedUri ? 'COPIADO ✓' : 'COPIAR URI'}
          </button>
        </div>
        <p className="mt-1.5 break-all font-mono text-xs text-slate-200 select-all">
          {exactRedirectUri}
        </p>
        <p className="mt-1 text-[11px] text-slate-400">
          Garante que este URL exato (com barra final) está nos{' '}
          <span className="text-slate-200">URIs de redirecionamento autorizados</span> do Client ID.
        </p>
      </div>

      {/* Campo Google OAuth2 Client ID */}
      <label className="mb-3 block">
        <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-300">
          Google OAuth2 Client ID
        </span>
        <input
          type="text"
          value={clientId}
          onChange={(e) => handleClientIdInput(e.target.value)}
          placeholder="1053211044254-....apps.googleusercontent.com"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-h-[48px] w-full rounded-xl border border-slate-600 bg-slate-950 px-3 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
        />
      </label>

      {/* Informação de Sessão / Pasta Ativa */}
      {(session.folderId || session.lastTestMessage) && (
        <div className="mb-3 rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
          {session.folderId && (
            <div className="font-mono text-[11px]">
              Pasta <span className="font-bold">MotoAtlas_Logs</span> ID:{' '}
              <span className="text-emerald-300 select-all">{session.folderId}</span>
            </div>
          )}
          {session.lastTestMessage && (
            <div className="mt-1 text-[11px] text-emerald-300">{session.lastTestMessage}</div>
          )}
        </div>
      )}

      {/* Banner de Feedback */}
      {statusBanner && (
        <div
          className={`mb-3 rounded-xl border p-3 text-xs font-medium ${
            statusBanner.type === 'success'
              ? 'border-emerald-400/60 bg-emerald-950/70 text-emerald-200'
              : statusBanner.type === 'error'
              ? 'border-rose-400/70 bg-rose-950/80 text-rose-200'
              : 'border-slate-600 bg-slate-800/80 text-slate-200'
          }`}
        >
          {statusBanner.text}
        </div>
      )}

      {/* Botão Principal: Ligar / Reautorizar Google Drive */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={handleConnectDrive}
          className="min-h-[52px] w-full rounded-xl bg-amber-500 px-4 py-3 text-sm font-black uppercase tracking-wider text-slate-950 shadow-md transition active:scale-[0.99] hover:bg-amber-400"
        >
          {session.isConnected ? 'REAUTORIZAR GOOGLE DRIVE' : 'LIGAR GOOGLE DRIVE'}
        </button>

        {/* Botão de Teste: Verificar/Criar Pasta MotoAtlas_Logs & Enviar Ficheiro */}
        <button
          type="button"
          onClick={handleTestFolderAndUpload}
          disabled={isTestingDrive || !session.isConnected}
          className={`min-h-[52px] w-full rounded-xl border px-4 py-3 text-xs font-extrabold uppercase tracking-wider transition active:scale-[0.99] ${
            session.isConnected
              ? 'border-cyan-400 bg-cyan-950/80 text-cyan-200 hover:bg-cyan-900/80'
              : 'cursor-not-allowed border-slate-700 bg-slate-800/50 text-slate-500'
          }`}
        >
          {isTestingDrive
            ? 'A VERIFICAR PASTA MOTOATLAS_LOGS...'
            : 'TESTAR LIGAÇÃO & PASTA MOTOATLAS_LOGS'}
        </button>

        {/* Detalhes do Último Teste */}
        {lastTestDetails && lastTestDetails.ok && (
          <div className="rounded-xl border border-slate-700 bg-slate-950/80 p-2.5 font-mono text-[11px] text-slate-300">
            <div>Ficheiro: {lastTestDetails.testFileName}</div>
            <div>File ID: {lastTestDetails.testFileId}</div>
            <div>Tamanho verificado: {lastTestDetails.verifiedSizeBytes} bytes</div>
          </div>
        )}

        {/* Toggle Apenas Wi-Fi */}
        {onToggleWifiOnly && (
          <button
            type="button"
            onClick={onToggleWifiOnly}
            className="min-h-[48px] w-full rounded-xl border border-emerald-500/50 bg-emerald-950/50 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-emerald-200 active:scale-[0.99]"
          >
            Apenas Wi-Fi: {wifiOnlySync ? 'SIM' : 'NÃO'}
          </button>
        )}

        {/* Desligar Sessão */}
        {session.isConnected && (
          <button
            type="button"
            onClick={handleDisconnectDrive}
            className="min-h-[44px] w-full rounded-xl border border-rose-500/40 bg-transparent px-4 py-2 text-xs font-bold uppercase tracking-wider text-rose-300 hover:bg-rose-950/40"
          >
            Desligar Conta Google Drive
          </button>
        )}
      </div>
    </div>
  );
};

export default BlackboxGoogleDrivePanel;
