export type BloodType =
  | 'A+'
  | 'A-'
  | 'B+'
  | 'B-'
  | 'AB+'
  | 'AB-'
  | 'O+'
  | 'O-'
  | 'UNKNOWN';

export type RiderOperationProfile = 'URBAN' | 'TOURING' | 'URBAN_RIDER';
export type RiderProfileMode = 'URBAN' | 'TOURING' | 'URBAN_RIDER';
export type MotorcycleUsageMode = 'DAILY_COMMUTE' | 'WEEKEND_SPORT' | 'LONG_TOURING' | 'MIXED';
export type UrbanAgilityLevel = 'CONSERVATIVE' | 'MODERATE' | 'AGILE';
export type PreferredRouteProfile = 'FAST' | 'NO_TOLLS' | 'NATIONALS' | 'TOURING';

export type OfflineMapTheme =
  | 'TACTICAL_DARK'
  | 'DAYLIGHT_HIGH_CONTRAST'
  | 'MILITARY_TOPO';

export interface RiderEmergencySettings {
  fullName: string;
  bloodType: BloodType | string;
  allergiesOrConditions: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  preferredRouteProfile?: PreferredRouteProfile;
  urbanFilteringAgility?: UrbanAgilityLevel;
  voiceCopilotEnabled?: boolean;
  [key: string]: unknown;
}

export type RiderSettings = RiderEmergencySettings;

export interface MotorcycleSettings {
  brand: string;
  customBrandName?: string;
  model: string;
  year?: number;
  fuelTankLiters?: number;
  tankCapacityLiters?: number;
  avgConsumptionL100km?: number;
  riderProfileMode: RiderProfileMode;
  usageMode?: MotorcycleUsageMode;
  hasSidePanniers?: boolean;
  hasPassenger?: boolean;
  brandId?: string;
  silhouetteStyle?: string;
  accentColorHex?: string;
  [key: string]: unknown;
}

export interface AppBlackboxSettings {
  autoStartRecordingOnMotion?: boolean;
  recordingFrequencyHz?: 1;
  intercomBluetoothWarmupMs?: number;
  voiceAlertsEnabled?: boolean;
  radarAlertsEnabled?: boolean;
  blackSpotAlertsEnabled?: boolean;
  exportGpxAlongsideJson?: boolean;
  googleDriveClientId?: string;
  wifiOnlySync?: boolean;
  sensorCalibration?: {
    leanAngleOffsetDeg?: number;
    autoCalibrateOnStart?: boolean;
    [key: string]: unknown;
  };
  bluetoothAudioPrewarm?: {
    enabled?: boolean;
    warmupDelayMs?: number;
    cooldownMs?: number;
    [key: string]: unknown;
  };
  blackboxRecording?: {
    autoStartOnMotion?: boolean;
    sampleRateHz?: number;
    exportGpxAlongsideJson?: boolean;
    [key: string]: unknown;
  };
  googleDriveSync?: {
    enabled?: boolean;
    wifiOnly?: boolean;
    clientId?: string;
    folderName?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export type ApplicationSettings = AppBlackboxSettings;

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
  [key: string]: unknown;
}

export interface MotoAtlasSettings {
  schemaVersion: '3.0.0' | string;
  updatedAtISO: string;
  rider: RiderEmergencySettings;
  motorcycle: MotorcycleSettings;
  app: AppBlackboxSettings;
  cartography: OfflineCartographySettings;
  [key: string]: unknown;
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
    preferredRouteProfile: 'FAST',
    urbanFilteringAgility: 'AGILE',
    voiceCopilotEnabled: true,
  },
  motorcycle: {
    brand: 'Yamaha',
    customBrandName: '',
    model: 'MT-07',
    fuelTankLiters: 14,
    tankCapacityLiters: 14,
    avgConsumptionL100km: 4.3,
    riderProfileMode: 'URBAN_RIDER',
    usageMode: 'MIXED',
    hasSidePanniers: false,
    hasPassenger: false,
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
    sensorCalibration: {
      leanAngleOffsetDeg: 0,
      autoCalibrateOnStart: true,
    },
    bluetoothAudioPrewarm: {
      enabled: true,
      warmupDelayMs: 400,
      cooldownMs: 1500,
    },
    blackboxRecording: {
      autoStartOnMotion: true,
      sampleRateHz: 1,
      exportGpxAlongsideJson: true,
    },
    googleDriveSync: {
      enabled: true,
      wifiOnly: true,
      folderName: 'MotoAtlas_Logs',
    },
  },
  cartography: {
    mapTheme: 'TACTICAL_DARK',
    preferOfflinePmtiles: true,
    strictOfflineMode: false,
    activePmtilesFileName: null,
    availableRegions: [],
  },
};
