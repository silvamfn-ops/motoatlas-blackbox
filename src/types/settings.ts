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

export type RiderProfileMode = 'URBAN' | 'TOURING';
export type MotorcycleUsageMode = 'URBAN' | 'TOURING';
export type UrbanAgilityLevel = 'CONSERVATIVE' | 'MODERATE' | 'AGILE';
export type PreferredRouteProfile =
  | 'FAST'
  | 'NORMAL'
  | 'TOURING'
  | 'AI_SMART';

export type OfflineMapTheme =
  | 'TACTICAL_DARK'
  | 'DAYLIGHT_HIGH_CONTRAST'
  | 'MILITARY_TOPO';

export interface RiderEmergencySettings {
  fullName: string;
  riderAlias: string;
  bloodType: BloodType;
  allergiesOrConditions: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  preferredRouteProfile: PreferredRouteProfile;
  urbanFilteringAgility: UrbanAgilityLevel;
  voiceCopilotEnabled: boolean;
}

export type RiderSettings = RiderEmergencySettings;

export interface MotorcycleSettings {
  brand: string;
  customBrandName: string;
  model: string;
  year?: number;
  fuelTankLiters: number;
  tankCapacityLiters: number;
  avgConsumptionL100km: number;
  riderProfileMode: RiderProfileMode;
  usageMode: MotorcycleUsageMode;
  hasSidePanniers: boolean;
  hasPassenger: boolean;
  brandId?: string;
  silhouetteStyle?: string;
  accentColorHex?: string;
}

export interface SensorCalibrationSettings {
  leanAngleOffsetDeg?: number;
  zeroRollOffsetDeg: number;
  zeroPitchOffsetDeg: number;
  yawAxisOffsetDeg?: number;
  autoCalibrateOnStart?: boolean;
  smoothingFactor?: number;
  calibratedAtISO: string | null;
}

export interface BluetoothAudioPrewarmSettings {
  enabled: boolean;
  prewarmLeadTimeMs: number;
  warmupDelayMs?: number;
  cooldownMs?: number;
  speechRate?: number;
}

export interface BlackboxRecordingSettings {
  enabled: boolean;
  autoStartOnMotion: boolean;
  sampleRateHz: 1;
  exportGpxAlongsideJson: boolean;
  retentionDays: number;
}

export interface GoogleDriveSyncSettings {
  enabled: boolean;
  autoUploadOnRideEnd: boolean;
  wifiOnly?: boolean;
  wifiOnlyUpload: boolean;
  clientId: string;
  folderName?: string;
  lastSyncAt?: string | null;
  lastSyncISO?: string | null;
}

export interface AppBlackboxSettings {
  autoStartRecordingOnMotion: boolean;
  recordingFrequencyHz: 1;
  intercomBluetoothWarmupMs: number;
  voiceAlertsEnabled: boolean;
  radarAlertsEnabled: boolean;
  blackSpotAlertsEnabled: boolean;
  exportGpxAlongsideJson: boolean;
  geminiApiKey?: string;
  aiRoutingEnabled?: boolean;
  googleDriveClientId?: string;
  wifiOnlySync?: boolean;
  sensorCalibration: SensorCalibrationSettings;
  bluetoothAudioPrewarm: BluetoothAudioPrewarmSettings;
  blackboxRecording: BlackboxRecordingSettings;
  googleDriveSync: GoogleDriveSyncSettings;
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
    riderAlias: '',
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
    riderProfileMode: 'URBAN',
    usageMode: 'URBAN',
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
    geminiApiKey: '',
    aiRoutingEnabled: true,
    wifiOnlySync: true,
    sensorCalibration: {
      leanAngleOffsetDeg: 0,
      zeroRollOffsetDeg: 0,
      zeroPitchOffsetDeg: 0,
      yawAxisOffsetDeg: 0,
      autoCalibrateOnStart: true,
      smoothingFactor: 0.25,
      calibratedAtISO: null,
    },
    bluetoothAudioPrewarm: {
      enabled: true,
      prewarmLeadTimeMs: 400,
      warmupDelayMs: 400,
      cooldownMs: 1500,
      speechRate: 1.05,
    },
    blackboxRecording: {
      enabled: true,
      autoStartOnMotion: true,
      sampleRateHz: 1,
      exportGpxAlongsideJson: true,
      retentionDays: 7,
    },
    googleDriveSync: {
      enabled: true,
      autoUploadOnRideEnd: true,
      wifiOnly: true,
      wifiOnlyUpload: true,
      clientId: '',
      folderName: 'MotoAtlas_Logs',
      lastSyncAt: null,
      lastSyncISO: null,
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
