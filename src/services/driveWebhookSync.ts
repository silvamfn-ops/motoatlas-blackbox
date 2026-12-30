import { loadExtendedConfig } from '../core/settings/appConfigStore';
import { buildDriveLogTitle, getDriveDeviceTag } from './driveLogNaming';

export interface WebhookSyncResult {
  ok: boolean;
  savedCount: number;
  message: string;
}

interface PendingDbRecord {
  dbName: string;
  storeName: string;
  key: IDBValidKey;
  record: Record<string, unknown>;
}

async function getMotoAtlasDbNames(): Promise<string[]> {
  const candidateDbs = [
    'motoatlas_blackbox_v4',
    'motoatlas_blackbox',
    'MotoAtlasBlackbox',
    'MotoAtlasDB',
    'motoatlas_db',
  ];
  const dbNames = [...candidateDbs];
  try {
    if (typeof indexedDB.databases === 'function') {
      const list = await indexedDB.databases();
      for (const info of list) {
        if (
          info.name &&
          info.name.toLowerCase().includes('motoatlas') &&
          !info.name.includes('offline_maps') &&
          !dbNames.includes(info.name)
        ) {
          dbNames.push(info.name);
        }
      }
    }
  } catch {
    // ignore
  }
  return dbNames;
}

async function collectAllPendingIndexedDbLogs(): Promise<PendingDbRecord[]> {
  const found: PendingDbRecord[] = [];
  const dbNames = await getMotoAtlasDbNames();

  for (const dbName of dbNames) {
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(dbName);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });

      const storeNames = Array.from(db.objectStoreNames);
      for (const storeName of storeNames) {
        if (storeName === 'chunks' || storeName === 'regions') continue;
        await new Promise<void>((resolve) => {
          try {
            const tx = db.transaction(storeName, 'readonly');
            const store = tx.objectStore(storeName);
            const cursorReq = store.openCursor();
            cursorReq.onsuccess = () => {
              const cursor = cursorReq.result;
              if (!cursor) {
                resolve();
                return;
              }
              const val = cursor.value as Record<string, unknown> | null;
              if (
                val &&
                typeof val === 'object' &&
                val.synced !== true &&
                val.isSynced !== true &&
                (val.frames || val.telemetry || val.points || val.polyline || val.rideId || val.id)
              ) {
                found.push({
                  dbName,
                  storeName,
                  key: cursor.key,
                  record: val,
                });
              }
              cursor.continue();
            };
            cursorReq.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      }
      db.close();
    } catch {
      // DB não existe
    }
  }

  return found;
}

async function markRecordsAsSynced(items: PendingDbRecord[]): Promise<void> {
  for (const item of items) {
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(item.dbName);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve) => {
        const tx = db.transaction(item.storeName, 'readwrite');
        const store = tx.objectStore(item.storeName);
        const updated = {
          ...item.record,
          synced: true,
          isSynced: true,
          syncedAt: new Date().toISOString(),
        };
        if (store.keyPath) {
          store.put(updated);
        } else {
          store.put(updated, item.key);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
    } catch {
      // ignore
    }
  }
}

/**
 * Valida a ligação e a chave secreta no Apps Script via JSONP (<script>),
 * contornando por completo o erro "Load failed" de fetch/302 no Safari iOS 15.8.8.
 */
function verifyWebhookViaJsonp(
  webhookUrl: string,
  secret: string,
  folderId: string,
  folderName: string
): Promise<{ ok: boolean; folderName?: string; folderId?: string; error?: string }> {
  return new Promise((resolve, reject) => {
    const cbName = `__motoatlas_jsonp_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      try {
        delete (window as unknown as Record<string, unknown>)[cbName];
      } catch {
        (window as unknown as Record<string, unknown>)[cbName] = undefined;
      }
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Tempo esgotado ao contactar Google Apps Script (verifica internet ou URL /exec).'));
    }, 12000);

    (window as unknown as Record<string, unknown>)[cbName] = (data: {
      ok: boolean;
      folderName?: string;
      folderId?: string;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Não foi possível carregar o Google Apps Script. Verifica se está publicado como "Qualquer pessoa".'));
    };

    const sep = webhookUrl.includes('?') ? '&' : '?';
    script.src =
      `${webhookUrl}${sep}action=verify` +
      `&callback=${encodeURIComponent(cbName)}` +
      `&secret=${encodeURIComponent(secret)}` +
      `&folderId=${encodeURIComponent(folderId)}` +
      `&folderName=${encodeURIComponent(folderName)}` +
      `&_t=${Date.now()}`;

    document.head.appendChild(script);
  });
}

/**
 * Envia o payload via <form method="POST"> direcionado a um <iframe> oculto.
 * O Safari iOS 15.8.8 executa submissões nativas de formulário sem bloqueio CORS nem "Load failed".
 */
function postPayloadViaHiddenIframe(webhookUrl: string, jsonPayload: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frameName = `motoatlas_drive_frame_${Date.now()}`;
    const iframe = document.createElement('iframe');
    iframe.name = frameName;
    iframe.style.display = 'none';

    const form = document.createElement('form');
    form.method = 'POST';
    form.action = webhookUrl;
    form.target = frameName;
    form.style.display = 'none';

    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'payload';
    input.value = jsonPayload;
    form.appendChild(input);

    let finished = false;
    const cleanup = () => {
      window.setTimeout(() => {
        if (form.parentNode) form.parentNode.removeChild(form);
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 400);
    };

    const timer = window.setTimeout(() => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('Tempo esgotado ao enviar dados para o Google Drive.'));
    }, 20000);

    iframe.onload = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      cleanup();
      resolve();
    };

    iframe.onerror = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Falha no transporte iframe para o Google Apps Script.'));
    };

    document.body.appendChild(iframe);
    document.body.appendChild(form);
    form.submit();
  });
}

export async function syncLogsViaWebhook(
  extraSingleLog?: Record<string, unknown>
): Promise<WebhookSyncResult> {
  const cfg = loadExtendedConfig();
  const webhookUrl = cfg.vault.driveWebhookUrl.trim();

  if (!webhookUrl) {
    return {
      ok: false,
      savedCount: 0,
      message: 'URL do Google Apps Script não configurado.',
    };
  }

  if (!webhookUrl.startsWith('https://script.google.com/')) {
    return {
      ok: false,
      savedCount: 0,
      message: 'O URL deve começar por https://script.google.com/macros/s/.../exec',
    };
  }

  const secret = cfg.vault.driveWebhookSecret.trim();
  const folderId = cfg.vault.driveFolderId.trim() || '1taINSGKvFfb2DDXlvJmQCZx3qTmnt-oh';
  const folderName = cfg.vault.driveFolderName.trim() || 'MotoAtlas_Logs';

  // Passo 1: Validar script + chave secreta + pasta via JSONP (funciona sempre no Safari iOS 15.8.8)
  const verify = await verifyWebhookViaJsonp(webhookUrl, secret, folderId, folderName);
  if (!verify.ok) {
    throw new Error(verify.error || 'Chave secreta ou pasta inválida no Apps Script.');
  }

  const pendingItems = await collectAllPendingIndexedDbLogs();
  const logsToSend: Record<string, unknown>[] = pendingItems.map((p) => p.record);

  if (extraSingleLog) {
    logsToSend.push(extraSingleLog);
  }

  if (logsToSend.length === 0) {
    return {
      ok: true,
      savedCount: 0,
      message: `Ligação OK (${verify.folderName || folderName}). Sem logs pendentes.`,
    };
  }

  const deviceTag = getDriveDeviceTag();
  const enrichedLogs = logsToSend.map((rec) => {
    const summary = (rec.summary as { startTime?: string } | undefined) || undefined;
    const rideId = typeof rec.rideId === 'string' ? rec.rideId : undefined;
    const routeMode = typeof rec.routeMode === 'string' ? rec.routeMode : 'BlackBox';
    const fileName = buildDriveLogTitle({
      rideId,
      startTime: summary?.startTime,
      routeMode,
      ext: 'json',
    });
    return {
      ...rec,
      deviceTag,
      driveFileName: fileName,
    };
  });

  const jsonPayload = JSON.stringify({
    secret,
    folderId,
    folderName,
    deviceTag,
    pilot: cfg.pilot,
    bike: cfg.bike,
    logs: enrichedLogs,
  });

  // Passo 2: Enviar via formulário nativo + iframe oculto (sem bloqueios fetch/302 do iOS 15.8.8)
  await postPayloadViaHiddenIframe(webhookUrl, jsonPayload);

  // Só marca como sincronizado depois do iframe concluir o carregamento com sucesso
  if (pendingItems.length > 0) {
    await markRecordsAsSynced(pendingItems);
  }

  return {
    ok: true,
    savedCount: logsToSend.length,
    message: `${logsToSend.length} registo(s) guardados em ${verify.folderName || folderName}.`,
  };
}
