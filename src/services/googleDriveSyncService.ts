import { localDatabase } from '../db/localDatabase';
import { MotoAtlasBlackBoxLogV3 } from './rideOrchestrator';
import { buildDriveLogTitle } from './driveLogNaming';

const STORAGE_AUTH_KEY = 'motoatlas_google_auth_v4';

export interface GoogleUserSession {
  email: string;
  accessToken: string;
  expiresAt: number;
}

class GoogleDriveSyncService {
  private session: GoogleUserSession | null = null;

  public async restoreSession(): Promise<GoogleUserSession | null> {
    try {
      const raw = localStorage.getItem(STORAGE_AUTH_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as GoogleUserSession;
      if (parsed.expiresAt > Date.now()) {
        this.session = parsed;
        return parsed;
      }
    } catch {
      // Ignore
    }
    return null;
  }

  public isAuthenticated(): boolean {
    return Boolean(this.session && this.session.expiresAt > Date.now());
  }

  public async signInWithToken(email: string, accessToken: string, expiresInSec = 3600): Promise<GoogleUserSession> {
    this.session = {
      email,
      accessToken,
      expiresAt: Date.now() + expiresInSec * 1000,
    };
    localStorage.setItem(STORAGE_AUTH_KEY, JSON.stringify(this.session));
    return this.session;
  }

  public async signOut(): Promise<void> {
    this.session = null;
    localStorage.removeItem(STORAGE_AUTH_KEY);
  }

  private async ensureMotoAtlasFolder(token: string): Promise<string> {
    const query = encodeURIComponent(
      "name='MotoAtlas_Logs' and mimeType='application/vnd.google-apps.folder' and trashed=false"
    );
    const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const searchJson = await searchRes.json();
    if (searchJson.files?.length > 0) {
      return searchJson.files[0].id;
    }

    const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'MotoAtlas_Logs',
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });
    const created = await createRes.json();
    return created.id;
  }

  public async uploadLogToDrive(log: MotoAtlasBlackBoxLogV3): Promise<boolean> {
    if (!this.session || this.session.expiresAt <= Date.now()) return false;

    const folderId = await this.ensureMotoAtlasFolder(this.session.accessToken);
    const metadata = {
      name: buildDriveLogTitle({ rideId: log.rideId, startTime: log.summary?.startTime, routeMode: log.routeMode, ext: 'json' }),
      parents: [folderId],
      mimeType: 'application/json',
    };

    const boundary = 'motoatlas_boundary_v4';
    const body =
      `--${boundary}
Content-Type: application/json; charset=UTF-8

` +
      `${JSON.stringify(metadata)}
` +
      `--${boundary}
Content-Type: application/json

` +
      `${JSON.stringify(log, null, 2)}
--${boundary}--`;

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.session.accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );

    if (res.status === 200) {
      await localDatabase.markLogAsSynced(log.rideId);
      return true;
    }
    return false;
  }

  public async syncPendingLogs(): Promise<number> {
    if (!this.isAuthenticated()) return 0;
    const pending = await localDatabase.getPendingLogs();
    let syncedCount = 0;
    for (const item of pending) {
      const ok = await this.uploadLogToDrive(item.payload);
      if (ok) syncedCount++;
    }
    return syncedCount;
  }
}

export const googleDriveSyncService = new GoogleDriveSyncService();
