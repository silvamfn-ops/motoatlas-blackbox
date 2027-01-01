import { MotoAtlasBlackBoxLogV3 } from '../services/rideOrchestrator';
import { RiderProfile } from '../types/state';

const DB_NAME = 'MotoAtlasBlackBoxDB_v4';
const DB_VERSION = 2;
const STORE_LOGS = 'blackbox_logs';
const STORE_HABITS = 'habit_profiles';

export interface StoredLogEntry {
  rideId: string;
  synced: boolean;
  createdAt: string;
  payload: MotoAtlasBlackBoxLogV3;
}

export interface HabitProfileRecord {
  key: string; // `${riderProfile}:${roadCategory}`
  riderProfile: RiderProfile;
  roadCategory: 'URBAN' | 'REGIONAL' | 'HIGHWAY';
  samples: number;
  paceFactor: number; // ratio actualDuration / plannedDuration, clamped [0.8, 1.3]
  updatedAt: string;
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
        if (!db.objectStoreNames.contains(STORE_HABITS)) {
          db.createObjectStore(STORE_HABITS, { keyPath: 'key' });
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

  public async upsertHabitProfile(record: HabitProfileRecord): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_HABITS, 'readwrite');
      tx.objectStore(STORE_HABITS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  public async getHabitProfile(key: string): Promise<HabitProfileRecord | null> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_HABITS, 'readonly');
      const req = tx.objectStore(STORE_HABITS).get(key);
      req.onsuccess = () => resolve((req.result as HabitProfileRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  }
}

export const localDatabase = new LocalDatabase();
