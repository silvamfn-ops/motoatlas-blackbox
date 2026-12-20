export type RiderProfileMode = 'URBAN_RIDER' | 'TOURING';

export type OfflineMapTheme =
  | 'TACTICAL_DARK'
  | 'DAYLIGHT_HIGH_CONTRAST'
  | 'MILITARY_TOPO';

export interface RiderEmergencySettings {
  fullName: string;
  bloodType: string;
  allergiesOrConditions: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
}

export interface MotorcycleSettings {
  brand: string;
  model: string;
  year?: number;
  fuelTankLiters: number;
  avgConsumptionL100km: number;
  riderProfileMode: RiderProfileMode;
  brandId?: string;
  silhouetteStyle?: string;
  accentColorHex?: string;
}

export interface AppBlackboxSettings {
  autoStartRecordingOnMotion: boolean;
  recordingFrequencyHz: 1;
  intercomBluetoothWarmupMs: number;
  voiceAlertsEnabled: boolean;
  radarAlertsEnabled: boolean;
  blackSpotAlertsEnabled: boolean;
  exportGpxAlongsideJson: boolean;
  googleDriveClientId?: string;
  wifiOnlySync?: boolean;
}

export interface OfflineRegionEntry {
  regionId: string;
  displayName: string;
  fileName: string;
  sizeBytes: number;
  downloadedAtISO: string;
  isVerified: boolean;
}

export interface OfflineCartographySettings {
  mapTheme: OfflineMapTheme;
  preferOfflinePmtiles: boolean;
  strictOfflineMode: boolean;
  activePmtilesFileName: string | null;
  availableRegions: OfflineRegionEntry[];
}

export interface MotoAtlasSettings {
  schemaVersion: '3.0.0';
  updatedAtISO: string;
  rider: RiderEmergencySettings;
  motorcycle: MotorcycleSettings;
  app: AppBlackboxSettings;
  cartography: OfflineCartographySettings;
}

export const DEFAULT_MOTOATLAS_SETTINGS: MotoAtlasSettings = {
  schemaVersion: '3.0.0',
  updatedAtISO: new Date(0).toISOString(),
  rider: {
    fullName: '',
    bloodType: 'O+',
    allergiesOrConditions: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  },
  motorcycle: {
    brand: 'Yamaha',
    model: 'MT-07',
    fuelTankLiters: 14,
    avgConsumptionL100km: 4.3,
    riderProfileMode: 'URBAN_RIDER',
    brandId: 'yamaha',
    silhouetteStyle: 'NAKED_ROADSTER',
    accentColorHex: '#00E5FF',
  },
  app: {
    autoStartRecordingOnMotion: true,
    recordingFrequencyHz: 1,
    intercomBluetoothWarmupMs: 400,
    voiceAlertsEnabled: true,
    radarAlertsEnabled: true,
    blackSpotAlertsEnabled: true,
    exportGpxAlongsideJson: true,
    wifiOnlySync: true,
  },
  cartography: {
    mapTheme: 'TACTICAL_DARK',
    preferOfflinePmtiles: true,
    strictOfflineMode: false,
    activePmtilesFileName: null,
    availableRegions: [],
  },
};
