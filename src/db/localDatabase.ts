import { MotoAtlasBlackBoxLogV3 } from '../services/rideOrchestrator';

const DB_NAME = 'MotoAtlasBlackBoxDB_v4';
const DB_VERSION = 1;
const STORE_LOGS = 'blackbox_logs';

export interface StoredLogEntry {
  rideId: string;
  synced: boolean;
  createdAt: string;
  payload: MotoAtlasBlackBoxLogV3;
}

class LocalDatabase {
  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_LOGS)) {
          const store = db.createObjectStore(STORE_LOGS, { keyPath: 'rideId' });
          store.createIndex('synced', 'synced', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  public async saveBlackboxLog(log: MotoAtlasBlackBoxLogV3): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LOGS, 'readwrite');
      const entry: StoredLogEntry = {
        rideId: log.rideId,
        synced: false,
        createdAt: log.summary.startTime,
        payload: log,
      };
      tx.objectStore(STORE_LOGS).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  public async markLogAsSynced(rideId: string): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LOGS, 'readwrite');
      const store = tx.objectStore(STORE_LOGS);
      const getReq = store.get(rideId);
      getReq.onsuccess = () => {
        const item = getReq.result as StoredLogEntry | undefined;
        if (item) {
          item.synced = true;
          store.put(item);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  public async getPendingLogs(): Promise<StoredLogEntry[]> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LOGS, 'readonly');
      const req = tx.objectStore(STORE_LOGS).getAll();
      req.onsuccess = () => {
        const all = (req.result as StoredLogEntry[]) ?? [];
        resolve(all.filter((item) => !item.synced));
      };
      req.onerror = () => reject(req.error);
    });
  }

  public async getPendingSyncCount(): Promise<number> {
    const pending = await this.getPendingLogs();
    return pending.length;
  }
}

export const localDatabase = new LocalDatabase();
