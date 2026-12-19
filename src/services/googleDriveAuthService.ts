/**
 * MotoAtlas 3 — Serviço de Autenticação OAuth2 Google Drive (Fase 2)
 *
 * Premissas Inegociáveis cumpridas:
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8 (browser e modo PWA standalone).
 * - Sem popups `window.open()` (bloqueados pelo WebKit em modo standalone); utiliza fluxo
 *   de redirecionamento na mesma janela (`window.location.assign`) com retorno via hash
 *   e limpeza imediata do URL (`window.history.replaceState`).
 * - Construção determinística e normalizada do `redirect_uri` para eliminar o erro
 *   `400: redirect_uri_mismatch`, com fallback explícito para
 *   `https://silvamfn-ops.github.io/motoatlas-blackbox/`.
 * - Fornece `OAuthTokenProvider` diretamente compatível com `src/services/soloDriveAutoSync.ts`.
 */

import type { OAuthTokenProvider } from './soloDriveAutoSync';

export const DEFAULT_PRODUCTION_REDIRECT_URI =
  'https://silvamfn-ops.github.io/motoatlas-blackbox/';
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_FOLDER_NAME = 'MotoAtlas_Logs';

const STORAGE_KEYS = {
  CLIENT_ID: 'motoatlas3_google_oauth_client_id',
  ACCESS_TOKEN: 'motoatlas3_google_oauth_access_token',
  EXPIRES_AT_MS: 'motoatlas3_google_oauth_expires_at_ms',
  OAUTH_STATE: 'motoatlas3_google_oauth_csrf_state',
  RETURN_TAB: 'motoatlas3_google_oauth_return_tab',
  LAST_FOLDER_ID: 'motoatlas3_google_drive_folder_id',
  LAST_TEST_RESULT: 'motoatlas3_google_drive_last_test',
} as const;

export interface GoogleDriveAuthSession {
  isConnected: boolean;
  accessToken: string | null;
  expiresAtMs: number | null;
  remainingSeconds: number;
  clientId: string;
  redirectUri: string;
  folderId: string | null;
  lastTestMessage: string | null;
}

export interface DriveVerificationTestResult {
  ok: boolean;
  folderId: string;
  folderName: string;
  testFileId: string;
  testFileName: string;
  verifiedSizeBytes: number;
  timestampISO: string;
  message: string;
}

/**
 * Constrói o `redirect_uri` de forma determinística e normalizada:
 * - Usa `window.location.origin + window.location.pathname` sem hash `#` e sem query strings;
 * - Normaliza `/index.html` para `/` de modo a coincidir sempre com a raiz da PWA;
 * - Aplica fallback explícito para `https://silvamfn-ops.github.io/motoatlas-blackbox/` fora de HTTPS/localhost.
 */
export function getNormalizedGoogleRedirectUri(): string {
  if (typeof window === 'undefined' || !window.location) {
    return DEFAULT_PRODUCTION_REDIRECT_URI;
  }

  const { protocol, hostname, origin, pathname } = window.location;

  const isLocalDev =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.local');

  if (protocol !== 'https:' && !isLocalDev) {
    return DEFAULT_PRODUCTION_REDIRECT_URI;
  }

  let cleanPath = (pathname || '/').split('#')[0].split('?')[0];

  if (cleanPath.endsWith('/index.html')) {
    cleanPath = cleanPath.slice(0, -'index.html'.length);
  }

  if (!cleanPath.endsWith('/')) {
    cleanPath = `${cleanPath}/`;
  }

  if (
    hostname === 'silvamfn-ops.github.io' &&
    cleanPath.toLowerCase().startsWith('/motoatlas-blackbox')
  ) {
    return DEFAULT_PRODUCTION_REDIRECT_URI;
  }

  return `${origin}${cleanPath}`;
}

export function getSavedGoogleClientId(): string {
  try {
    return (window.localStorage.getItem(STORAGE_KEYS.CLIENT_ID) || '').trim();
  } catch {
    return '';
  }
}

export function saveGoogleClientId(clientId: string): string {
  const clean = clientId.trim();
  try {
    window.localStorage.setItem(STORAGE_KEYS.CLIENT_ID, clean);
  } catch {
    // ignora restrição de storage
  }
  return clean;
}

function generateOAuthStateToken(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Processa o retorno OAuth2 presente no hash (`#access_token=...&expires_in=...&state=...`)
 * após o redirecionamento na mesma janela do Safari iOS 15.8.8.
 * Deve ser chamado no arranque da aplicação ou ao montar o separador Blackbox.
 */
export function consumeOAuthRedirectCallbackIfPresent(): {
  handled: boolean;
  success: boolean;
  error?: string;
  returnTab?: string;
} {
  if (typeof window === 'undefined' || !window.location) {
    return { handled: false, success: false };
  }

  const rawHash = window.location.hash || '';
  const rawSearch = window.location.search || '';

  const hasOAuthHash =
    rawHash.includes('access_token=') ||
    rawHash.includes('error=') ||
    rawHash.includes('state=');
  const hasOAuthQueryError = rawSearch.includes('error=');

  if (!hasOAuthHash && !hasOAuthQueryError) {
    return { handled: false, success: false };
  }

  const paramString = hasOAuthHash ? rawHash.replace(/^#/, '') : rawSearch.replace(/^\?/, '');
  const params = new URLSearchParams(paramString);

  const errorCode = params.get('error');
  const accessToken = params.get('access_token');
  const expiresInSec = Number(params.get('expires_in') || '3600');
  const returnedState = params.get('state') || '';

  let savedReturnTab = 'blackbox';
  try {
    savedReturnTab = window.localStorage.getItem(STORAGE_KEYS.RETURN_TAB) || 'blackbox';
  } catch {
    // fallback
  }

  // Limpa imediatamente os parâmetros sensíveis da barra de endereço do Safari
  try {
    const cleanUrl = `${window.location.origin}${window.location.pathname}`;
    window.history.replaceState(null, document.title, cleanUrl);
  } catch {
    // ignora em WebViews restritas
  }

  if (errorCode) {
    const errorDesc = params.get('error_description') || errorCode;
    return {
      handled: true,
      success: false,
      error: `Google OAuth recusado: ${errorDesc}`,
      returnTab: savedReturnTab,
    };
  }

  if (!accessToken) {
    return {
      handled: true,
      success: false,
      error: 'Resposta OAuth sem access_token.',
      returnTab: savedReturnTab,
    };
  }

  try {
    const expectedState = window.localStorage.getItem(STORAGE_KEYS.OAUTH_STATE);
    if (expectedState && returnedState && expectedState !== returnedState) {
      return {
        handled: true,
        success: false,
        error: 'Falha de validação de segurança (state OAuth inválido).',
        returnTab: savedReturnTab,
      };
    }

    const safeExpiresSec = Number.isFinite(expiresInSec) && expiresInSec > 60 ? expiresInSec : 3600;
    const expiresAtMs = Date.now() + (safeExpiresSec - 60) * 1000;

    window.localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, accessToken);
    window.localStorage.setItem(STORAGE_KEYS.EXPIRES_AT_MS, String(expiresAtMs));
    window.localStorage.removeItem(STORAGE_KEYS.OAUTH_STATE);
  } catch {
    // prossegue
  }

  return {
    handled: true,
    success: true,
    returnTab: savedReturnTab,
  };
}

/**
 * Inicia o fluxo OAuth2 na mesma janela (`window.location.assign`) para compatibilidade total
 * com Safari iOS 15.8.8 em modo PWA instalado no ecrã principal.
 */
export function startGoogleDriveOAuthRedirect(params: {
  clientId: string;
  returnTab?: string;
  promptMode?: 'consent' | 'select_account' | 'none';
}): void {
  const cleanClientId = saveGoogleClientId(params.clientId);
  if (!cleanClientId) {
    throw new Error('Insere primeiro o Google OAuth2 Client ID.');
  }

  const redirectUri = getNormalizedGoogleRedirectUri();
  const state = generateOAuthStateToken();

  try {
    window.localStorage.setItem(STORAGE_KEYS.OAUTH_STATE, state);
    window.localStorage.setItem(STORAGE_KEYS.RETURN_TAB, params.returnTab || 'blackbox');
  } catch {
    // ignora
  }

  const authParams = new URLSearchParams({
    client_id: cleanClientId,
    redirect_uri: redirectUri,
    response_type: 'token',
    scope: GOOGLE_DRIVE_SCOPE,
    include_granted_scopes: 'true',
    state,
    prompt: params.promptMode || 'consent',
  });

  const targetUrl = `${GOOGLE_AUTH_ENDPOINT}?${authParams.toString()}`;
  window.location.assign(targetUrl);
}

/**
 * Tenta renovar silenciosamente o token OAuth2 via iframe oculto (`prompt=none`)
 * quando o utilizador já autorizou a aplicação anteriormente no Safari.
 */
export function attemptSilentGoogleTokenRefresh(
  clientId?: string,
  timeoutMs = 6000
): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      resolve(null);
      return;
    }

    const activeClientId = (clientId || getSavedGoogleClientId()).trim();
    if (!activeClientId) {
      resolve(null);
      return;
    }

    const redirectUri = getNormalizedGoogleRedirectUri();
    const state = generateOAuthStateToken();

    const authParams = new URLSearchParams({
      client_id: activeClientId,
      redirect_uri: redirectUri,
      response_type: 'token',
      scope: GOOGLE_DRIVE_SCOPE,
      include_granted_scopes: 'true',
      state,
      prompt: 'none',
    });

    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.setAttribute('aria-hidden', 'true');

    let settled = false;
    const cleanup = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      cleanup();
      resolve(token);
    };

    const timerId = window.setTimeout(() => finish(null), timeoutMs);

    iframe.onload = () => {
      try {
        const hash = iframe.contentWindow?.location?.hash || '';
        if (!hash) return;
        const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
        const newToken = hashParams.get('access_token');
        const returnedState = hashParams.get('state');
        const expiresInSec = Number(hashParams.get('expires_in') || '3600');

        if (newToken && returnedState === state) {
          const expiresAtMs = Date.now() + Math.max(60, expiresInSec - 60) * 1000;
          window.localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, newToken);
          window.localStorage.setItem(STORAGE_KEYS.EXPIRES_AT_MS, String(expiresAtMs));
          finish(newToken);
        } else if (hashParams.get('error')) {
          finish(null);
        }
      } catch {
        // Enquanto estiver no domínio accounts.google.com, o acesso cross-origin lança SecurityError esperado
      }
    };

    iframe.src = `${GOOGLE_AUTH_ENDPOINT}?${authParams.toString()}`;
    document.body.appendChild(iframe);
  });
}

export function disconnectGoogleDriveSession(): void {
  try {
    const currentToken = window.localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    if (currentToken && typeof fetch === 'function') {
      fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(currentToken)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }).catch(() => {});
    }
    window.localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
    window.localStorage.removeItem(STORAGE_KEYS.EXPIRES_AT_MS);
    window.localStorage.removeItem(STORAGE_KEYS.OAUTH_STATE);
    window.localStorage.removeItem(STORAGE_KEYS.LAST_FOLDER_ID);
    window.localStorage.removeItem(STORAGE_KEYS.LAST_TEST_RESULT);
  } catch {
    // ignora
  }
}

export function getGoogleDriveAuthSession(): GoogleDriveAuthSession {
  const redirectUri = getNormalizedGoogleRedirectUri();
  const clientId = getSavedGoogleClientId();

  try {
    const token = window.localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    const expiresAtRaw = window.localStorage.getItem(STORAGE_KEYS.EXPIRES_AT_MS);
    const folderId = window.localStorage.getItem(STORAGE_KEYS.LAST_FOLDER_ID);
    const lastTestMessage = window.localStorage.getItem(STORAGE_KEYS.LAST_TEST_RESULT);
    const expiresAtMs = expiresAtRaw ? Number(expiresAtRaw) : null;

    if (token && expiresAtMs && Number.isFinite(expiresAtMs) && Date.now() < expiresAtMs) {
      return {
        isConnected: true,
        accessToken: token,
        expiresAtMs,
        remainingSeconds: Math.max(0, Math.round((expiresAtMs - Date.now()) / 1000)),
        clientId,
        redirectUri,
        folderId,
        lastTestMessage,
      };
    }

    return {
      isConnected: false,
      accessToken: null,
      expiresAtMs: null,
      remainingSeconds: 0,
      clientId,
      redirectUri,
      folderId,
      lastTestMessage,
    };
  } catch {
    return {
      isConnected: false,
      accessToken: null,
      expiresAtMs: null,
      remainingSeconds: 0,
      clientId,
      redirectUri,
      folderId: null,
      lastTestMessage: null,
    };
  }
}

/**
 * Provider pronto a passar diretamente ao `runSoloDriveAutoSyncCycle` e `syncSingleRideToGoogleDrive`.
 */
export const googleDriveTokenProvider: OAuthTokenProvider = {
  async getValidAccessToken(forceRefresh = false): Promise<string | null> {
    if (!forceRefresh) {
      const session = getGoogleDriveAuthSession();
      if (session.isConnected && session.accessToken) {
        return session.accessToken;
      }
    }
    return attemptSilentGoogleTokenRefresh();
  },
};

/**
 * Verifica/cria a pasta `MotoAtlas_Logs` e envia um ficheiro de verificação JSON
 * validando HTTP 200, `file.id` e `size > 0` bytes.
 */
export async function verifyGoogleDriveLogsFolderAndUploadTest(): Promise<DriveVerificationTestResult> {
  let accessToken = await googleDriveTokenProvider.getValidAccessToken(false);
  if (!accessToken) {
    accessToken = await googleDriveTokenProvider.getValidAccessToken(true);
  }
  if (!accessToken) {
    throw new Error('Sessão Google Drive não autenticada ou expirada. Clica em LIGAR GOOGLE DRIVE.');
  }

  // 1. Procurar ou criar pasta `MotoAtlas_Logs`
  const query = encodeURIComponent(
    `name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchResp = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!searchResp.ok) {
    throw new Error(`Erro ao consultar Google Drive (HTTP ${searchResp.status}).`);
  }

  const searchJson = (await searchResp.json()) as {
    files?: Array<{ id?: string; name?: string }>;
  };

  let folderId = searchJson.files?.[0]?.id || '';

  if (!folderId) {
    const createResp = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: DRIVE_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });

    if (!createResp.ok) {
      throw new Error(`Falha ao criar pasta ${DRIVE_FOLDER_NAME} (HTTP ${createResp.status}).`);
    }

    const createdJson = (await createResp.json()) as { id?: string };
    folderId = createdJson.id || '';
  }

  if (!folderId) {
    throw new Error(`Não foi possível obter o ID da pasta ${DRIVE_FOLDER_NAME}.`);
  }

  // 2. Enviar ficheiro de verificação multipart para `MotoAtlas_Logs`
  const timestampISO = new Date().toISOString();
  const testFileName = `MotoAtlas3_DriveCheck_${timestampISO.slice(0, 19).replace(/[:T]/g, '-')}.json`;
  const testPayload = JSON.stringify(
    {
      schemaVersion: '3.0.0',
      type: 'DRIVE_CONNECTION_VERIFICATION',
      folderName: DRIVE_FOLDER_NAME,
      folderId,
      redirectUriUsed: getNormalizedGoogleRedirectUri(),
      verifiedAt: timestampISO,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
    },
    null,
    2
  );

  const boundary = `motoatlas3_check_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify({
      name: testFileName,
      parents: [folderId],
      mimeType: 'application/json',
    }),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    testPayload,
    `--${boundary}--`,
  ].join('\r\n');

  const uploadResp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (uploadResp.status !== 200) {
    throw new Error(`Upload de verificação falhou (HTTP ${uploadResp.status}).`);
  }

  const uploadedMeta = (await uploadResp.json()) as {
    id?: string;
    size?: string | number;
  };

  const testFileId = (uploadedMeta.id || '').trim();
  const verifiedSizeBytes = Number(uploadedMeta.size ?? 0);

  if (!testFileId || !Number.isFinite(verifiedSizeBytes) || verifiedSizeBytes <= 0) {
    throw new Error('Google Drive não devolveu file.id ou tamanho > 0 bytes.');
  }

  const message = `LIGADO · Pasta ${DRIVE_FOLDER_NAME} (${folderId}) · Teste OK (${verifiedSizeBytes} B)`;

  try {
    window.localStorage.setItem(STORAGE_KEYS.LAST_FOLDER_ID, folderId);
    window.localStorage.setItem(STORAGE_KEYS.LAST_TEST_RESULT, message);
  } catch {
    // ignora
  }

  return {
    ok: true,
    folderId,
    folderName: DRIVE_FOLDER_NAME,
    testFileId,
    testFileName,
    verifiedSizeBytes,
    timestampISO,
    message,
  };
}
