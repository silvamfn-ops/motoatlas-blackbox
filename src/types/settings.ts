/**
 * MotoAtlas 3 — Tipagem Estrita das Configurações do Utilizador, Motociclo, App e Mapas Offline
 */

export type BikeBrandId =
  | 'HONDA'
  | 'YAMAHA'
  | 'BMW'
  | 'SUZUKI'
  | 'KAWASAKI'
  | 'TRIUMPH'
  | 'DUCATI'
  | 'KTM'
  | 'APRILIA'
  | 'BENELLI'
  | 'CFMOTO'
  | 'OTHER';

export type MotorcycleUsageMode = 'URBAN' | 'TOURING';

export type BloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'UNKNOWN';

export type UrbanAgilityLevel = 'CONSERVATIVE' | 'MODERATE' | 'AGILE';

export type OfflineMapTheme = 'TACTICAL_DARK' | 'DAYLIGHT_HIGH_CONTRAST' | 'MILITARY_TOPO';

export type MapCameraPerspective = '2D_NORTH' | '3D_TACTICAL' | 'BIRD_VIEW' | 'MILITARY_CHART';

export interface RiderSettings {
  riderAlias: string;
  bloodType?: BloodType;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  urbanFilteringAgility?: UrbanAgilityLevel;
  preferredRouteProfile: 'AI_SMART' | 'FAST' | 'NORMAL' | 'TOURING';
  avoidTollsByDefault: boolean;
  avoidUnpavedRoads: boolean;
  speedExcessToleranceKmh: number;
  voiceCopilotEnabled: boolean;
  voiceSpeechRate: number;
  suppressRedundantRoadNames: boolean;
}

export interface MotorcycleSettings {
  brand: BikeBrandId;
  customBrandName?: string;
  model: string;
  year?: number;
  tankCapacityLiters: number;
  avgConsumptionL100km: number;
  reserveWarningKm: number;
  riderProfileMode: MotorcycleUsageMode;
  hasSidePanniers: boolean;
  hasPassenger: boolean;
}

export interface ApplicationSettings {
  sensorCalibration: {
    zeroRollOffsetDeg: number;
    zeroPitchOffsetDeg: number;
    calibratedAtISO: string | null;
  };
  bluetoothAudioPrewarm: {
    enabled: boolean;
    prewarmLeadTimeMs: number;
  };
  blackboxRecording: {
    autoStartOnIgnitionOrMotion: boolean;
    autoStartMinSpeedKmh: number;
    autoStopIdleSeconds: number;
    keepScreenAwake: boolean;
  };
  googleDriveSync: {
    enabled: boolean;
    autoUploadOnRideEnd: boolean;
    wifiOnlyUpload: boolean;
    targetFolderName: string;
    clientId: string;
    lastSyncISO: string | null;
  };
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
  preferOfflinePmtiles: boolean;
  strictOfflineMode?: boolean;
  activePmtilesFileName: string | null;
  availableRegions: OfflineRegionEntry[];
  mapTheme: OfflineMapTheme;
  cameraPerspective: MapCameraPerspective;
  oversizedHudControls: boolean;
  showSincroRadars: boolean;
  showAnsrBlackSpots: boolean;
  radarAlertDistanceMeters: number;
}

export interface MotoAtlasSettings {
  schemaVersion: '3.0.0';
  updatedAtISO: string;
  rider: RiderSettings;
  motorcycle: MotorcycleSettings;
  app: ApplicationSettings;
  cartography: OfflineCartographySettings;
}

export const DEFAULT_MOTOATLAS_SETTINGS: MotoAtlasSettings = {
  schemaVersion: '3.0.0',
  updatedAtISO: new Date().toISOString(),
  rider: {
    riderAlias: 'Rider',
    bloodType: 'UNKNOWN',
    emergencyContactName: '',
    emergencyContactPhone: '',
    urbanFilteringAgility: 'MODERATE',
    preferredRouteProfile: 'AI_SMART',
    avoidTollsByDefault: false,
    avoidUnpavedRoads: true,
    speedExcessToleranceKmh: 8,
    voiceCopilotEnabled: true,
    voiceSpeechRate: 1.05,
    suppressRedundantRoadNames: true,
  },
  motorcycle: {
    brand: 'HONDA',
    model: '',
    tankCapacityLiters: 18.0,
    avgConsumptionL100km: 4.8,
    reserveWarningKm: 60,
    riderProfileMode: 'URBAN',
    hasSidePanniers: false,
    hasPassenger: false,
  },
  app: {
    sensorCalibration: {
      zeroRollOffsetDeg: 0,
      zeroPitchOffsetDeg: 0,
      calibratedAtISO: null,
    },
    bluetoothAudioPrewarm: {
      enabled: true,
      prewarmLeadTimeMs: 400,
    },
    blackboxRecording: {
      autoStartOnIgnitionOrMotion: true,
      autoStartMinSpeedKmh: 14,
      autoStopIdleSeconds: 240,
      keepScreenAwake: true,
    },
    googleDriveSync: {
      enabled: false,
      autoUploadOnRideEnd: false,
      wifiOnlyUpload: true,
      targetFolderName: 'MotoAtlas_BlackBox_v3',
      clientId: '',
      lastSyncISO: null,
    },
  },
  cartography: {
    preferOfflinePmtiles: true,
    strictOfflineMode: false,
    activePmtilesFileName: null,
    availableRegions: [],
    mapTheme: 'TACTICAL_DARK',
    cameraPerspective: '3D_TACTICAL',
    oversizedHudControls: true,
    showSincroRadars: true,
    showAnsrBlackSpots: true,
    radarAlertDistanceMeters: 500,
  },
};
