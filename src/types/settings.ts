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

export type OfflineMapTheme = 'TACTICAL_DARK' | 'DAYLIGHT_HIGH_CONTRAST' | 'MILITARY_TOPO';

export type MapCameraPerspective = '2D_NORTH' | '3D_TACTICAL' | 'BIRD_VIEW' | 'MILITARY_CHART';

/**
 * 1. Configurações do Motociclista
 */
export interface RiderSettings {
  riderAlias: string;
  preferredRouteProfile: 'AI_SMART' | 'FAST' | 'NORMAL' | 'TOURING';
  avoidTollsByDefault: boolean;
  avoidUnpavedRoads: boolean;
  speedExcessToleranceKmh: number;
  voiceCopilotEnabled: boolean;
  voiceSpeechRate: number; // 0.85 .. 1.35
  /** Evita repetir o nome da via se o condutor permanecer na mesma estrada */
  suppressRedundantRoadNames: boolean;
}

/**
 * 2. Configurações do Motociclo
 */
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

/**
 * 3. Configurações da Aplicação (Sensores, Bluetooth, Caixa Negra e Google Drive)
 */
export interface ApplicationSettings {
  /** Calibração do ponto zero (0°) de inclinação com a mota na vertical */
  sensorCalibration: {
    zeroRollOffsetDeg: number;
    zeroPitchOffsetDeg: number;
    calibratedAtISO: string | null;
  };
  /** Pré-aquecimento de áudio Bluetooth / intercomunicador antes de falar */
  bluetoothAudioPrewarm: {
    enabled: boolean;
    prewarmLeadTimeMs: number; // ex.: 350ms de tom silencioso antes da síntese de voz
  };
  /** Caixa Negra 1 Hz */
  blackboxRecording: {
    autoStartOnIgnitionOrMotion: boolean;
    autoStartMinSpeedKmh: number;
    autoStopIdleSeconds: number;
    keepScreenAwake: boolean;
  };
  /** Integração Google Drive para arquivo automático de logs JSON/GPX */
  googleDriveSync: {
    enabled: boolean;
    autoUploadOnRideEnd: boolean;
    wifiOnlyUpload: boolean;
    targetFolderName: string;
    clientId: string;
    lastSyncISO: string | null;
  };
}

/**
 * 4. Configurações de Cartografia Offline (.pmtiles)
 */
export interface OfflineCartographySettings {
  preferOfflinePmtiles: boolean;
  activePmtilesFileName: string | null;
  availableRegions: Array<{
    regionId: string;
    displayName: string;
    fileName: string;
    sizeBytes: number;
    downloadedAtISO: string;
    isVerified: boolean;
  }>;
  mapTheme: OfflineMapTheme;
  cameraPerspective: MapCameraPerspective;
  /** Escala aumentada (+30%) dos indicadores de velocidade e direção para leitura com luvas */
  oversizedHudControls: boolean;
  showSincroRadars: boolean;
  showAnsrBlackSpots: boolean;
  radarAlertDistanceMeters: number;
}

/**
 * Agregador completo das definições persistidas do MotoAtlas 3
 */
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
      prewarmLeadTimeMs: 350,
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
