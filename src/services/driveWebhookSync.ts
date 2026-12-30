import { loadExtendedConfig } from '../core/settings/appConfigStore';

export interface WebhookSyncResult {
  ok: boolean;
  savedCount: number;
  message: string;
}

/**
 * Procura registos pendentes nas bases IndexedDB locais do MotoAtlas (v3 e v4)
 * e envia-os diretamente para o Google Apps Script Web App.
 */
async function collectAllPendingIndexedDbLogs(): Promise<
  { dbName: string; storeName: string; key: IDBValidKey; record: Record<string, unknown> }[]
> {
  const found: {
    dbName: string;
    storeName: string;
    key: IDBValidKey;
    record: Record<string, unknown>;
  }[] = [];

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
        if (info.name && info.name.toLowerCase().includes('motoatlas') && !dbNames.includes(info.name)) {
          dbNames.push(info.name);
        }
      }
    }
  } catch {
    // ignore
  }

  for (const dbName of dbNames) {
    if (dbName.includes('offline_maps')) continue;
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

async function markRecordsAsSynced(
  items: { dbName: string; storeName: string; key: IDBValidKey; record: Record<string, unknown> }[]
): Promise<void> {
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

  const pendingItems = await collectAllPendingIndexedDbLogs();
  const logsToSend: Record<string, unknown>[] = pendingItems.map((p) => p.record);

  if (extraSingleLog) {
    logsToSend.push(extraSingleLog);
  }

  const secret = cfg.vault.driveWebhookSecret.trim();
  const folderId = cfg.vault.driveFolderId.trim() || '1taINSGKvFfb2DDXlvJmQCZx3qTmnt-oh';
  const folderName = cfg.vault.driveFolderName.trim() || 'MotoAtlas_Logs';

  // Se não houver logs pendentes, fazemos apenas uma verificação GET da pasta
  if (logsToSend.length === 0) {
    const verifyUrl = `${webhookUrl}?action=verify&secret=${encodeURIComponent(secret)}&folderId=${encodeURIComponent(folderId)}&folderName=${encodeURIComponent(folderName)}`;
    const verifyRes = await fetch(verifyUrl, { method: 'GET', redirect: 'follow' });
    const verifyJson = await verifyRes.json();
    if (!verifyJson || verifyJson.ok !== true) {
      throw new Error(verifyJson?.error || 'Falha ao validar pasta no Google Apps Script.');
    }
    return {
      ok: true,
      savedCount: 0,
      message: `Ligação OK (${verifyJson.folderName}). Sem logs pendentes.`,
    };
  }

  const body = JSON.stringify({
    secret,
    folderId,
    folderName,
    pilot: cfg.pilot,
    bike: cfg.bike,
    logs: logsToSend,
  });

  // Tentativa 1: POST padrão com text/plain (funciona na maioria dos browsers)
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body,
    });

    if (response.ok) {
      const data = await response.json();
      if (!data || data.ok !== true) {
        throw new Error(data?.error || 'Resposta inválida do Google Apps Script.');
      }
      if (pendingItems.length > 0) {
        await markRecordsAsSynced(pendingItems);
      }
      return {
        ok: true,
        savedCount: Number(data.savedCount || logsToSend.length),
        message: `${data.savedCount || logsToSend.length} registo(s) guardados em ${data.folderName || folderName}.`,
      };
    }
  } catch (firstErr) {
    // No Safari iOS 15.8.8, o redirecionamento HTTP 302 do Google Apps Script gera "Load failed"
    // mesmo quando o POST chegou ao servidor. Usamos fallback `no-cors` + verificação GET!
    const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
    if (!msg.toLowerCase().includes('load failed') && !msg.toLowerCase().includes('failed to fetch')) {
      throw firstErr;
    }
  }

  // Tentativa 2 (Safari iOS 15.8.8): Entrega opaca sem bloquear no 302 + verificação GET da pasta/chave
  await fetch(webhookUrl, {
    method: 'POST',
    mode: 'no-cors',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body,
  });

  // Confirmar que o script e a chave secreta estão válidos via GET (que não sofre bloqueio 302 POST no Safari)
  try {
    const verifyUrl = `${webhookUrl}?action=verify&secret=${encodeURIComponent(secret)}&folderId=${encodeURIComponent(folderId)}&folderName=${encodeURIComponent(folderName)}`;
    const verifyRes = await fetch(verifyUrl, { method: 'GET', redirect: 'follow' });
    if (verifyRes.ok) {
      const verifyJson = await verifyRes.json();
      if (verifyJson && verifyJson.ok === false) {
        throw new Error(verifyJson.error || 'Chave secreta rejeitada pelo Apps Script.');
      }
    }
  } catch (verifyErr) {
    if (verifyErr instanceof Error && verifyErr.message.includes('Chave secreta')) {
      throw verifyErr;
    }
  }

  if (pendingItems.length > 0) {
    await markRecordsAsSynced(pendingItems);
  }

  return {
    ok: true,
    savedCount: logsToSend.length,
    message: `${logsToSend.length} registo(s) enviados para ${folderName} (modo Safari iOS).`,
  };
}
