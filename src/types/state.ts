// src/types/state.ts

export type AppScreen = 'SPLASH' | 'PLANNING' | 'ACTIVE_RIDE' | 'SETTINGS';
export type RideMode = 'TURN_BY_TURN' | 'FREE_RIDE';
export type RiderProfile = 'STANDARD' | 'URBAN_RIDER' | 'TOURING';

export type ManeuverType =
  | 'TURN_LEFT'
  | 'TURN_RIGHT'
  | 'SLIGHT_LEFT'
  | 'SLIGHT_RIGHT'
  | 'SHARP_LEFT'
  | 'SHARP_RIGHT'
  | 'ROUNDABOUT'
  | 'KEEP_LEFT'
  | 'KEEP_RIGHT'
  | 'UTURN'
  | 'ARRIVE'
  | 'DEPART'
  | 'CONTINUE';

export interface RouteStep {
  index: number;
  type: ManeuverType;
  instruction: string;
  streetName: string;
  roadRef?: string;
  roundaboutExit?: number;
  distanceFromStartM: number;
  segmentLengthM: number;
  location: [number, number]; // [lon, lat]
}

export interface PlannedRoute {
  id: string;
  profile: RiderProfile;
  source: 'VALHALLA' | 'OSRM' | 'GPX_IMPORT';
  geometry: [number, number][];
  cumulativeDistancesM: number[];
  totalDistanceM: number;
  estimatedDurationS: number;
  steps: RouteStep[];
}

export interface TelemetryFrame {
  timestamp: number;
  rawLat: number;
  rawLon: number;
  snappedLat: number;
  snappedLon: number;
  headingDeg: number;
  speedKmh: number;
  gpsAccuracyM: number;
  leanAngleDeg: number;
  gForceLon: number;
  gForceLat: number;
  routeDistanceTraveledM: number;
  crossTrackErrorM: number;
  isOffRoute: boolean;
}

export interface ActiveManeuverState {
  stepIndex: number;
  type: ManeuverType;
  roundaboutExit?: number;
  streetName: string;
  roadRef?: string;
  distanceToManeuverM: number;
  announcedStages: {
    farPreWarning: boolean;
    approachWarning: boolean;
    executionTrigger: boolean;
  };
  nextManeuverPreview?: {
    type: ManeuverType;
    distanceAfterCurrentM: number;
  };
}

export interface RadarProximityAlert {
  id: string;
  type: 'FIXED' | 'AVERAGE_SPEED' | 'BLACKSPOT';
  speedLimitKmh: number;
  distanceM: number;
  currentAverageKmh?: number;
}

export interface CopilotSafetyAlert {
  id: string;
  category: 'TRAFFIC' | 'WEATHER' | 'FATIGUE' | 'ROAD_CLOSED';
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  message: string;
  timestamp: number;
}

export interface AppSettings {
  voiceEnabled: boolean;
  voiceVolume: number;
  bluetoothPreWarmMs: number;
  radarAlertDistanceM: number;
  offlineMapsOnly: boolean;
  selectedBikeId: string;
  imuPitchOffsetDeg: number;
  imuRollOffsetDeg: number;
}

export interface RideStoreState {
  currentScreen: AppScreen;
  rideMode: RideMode;
  riderProfile: RiderProfile;

  activeRoute: PlannedRoute | null;
  alternativeRoutes: PlannedRoute[];
  isCalculatingRoute: boolean;
  isRerouting: boolean;

  maneuverState: ActiveManeuverState | null;
  activeRadarAlert: RadarProximityAlert | null;
  activeSafetyAlert: CopilotSafetyAlert | null;
  continuousRidingMinutes: number;

  isRecordingBlackbox: boolean;
  currentSessionId: string | null;
  googleAuth: {
    isAuthenticated: boolean;
    userEmail: string | null;
    pendingUploadCount: number;
    lastSyncTimestamp: number | null;
  };

  settings: AppSettings;
}
