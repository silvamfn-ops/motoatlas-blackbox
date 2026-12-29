export type AppScreen = 'SPLASH' | 'PLANNING' | 'ACTIVE_RIDE' | 'SETTINGS';
export type RideMode = 'TURN_BY_TURN' | 'FREE_RIDE';
export type RiderProfile = 'STANDARD' | 'URBAN_RIDER' | 'TOURING';

export type ManeuverType =
  | 'DEPART'
  | 'TURN_LEFT'
  | 'TURN_RIGHT'
  | 'SLIGHT_LEFT'
  | 'SLIGHT_RIGHT'
  | 'SHARP_LEFT'
  | 'SHARP_RIGHT'
  | 'UTURN'
  | 'ROUNDABOUT'
  | 'KEEP_LEFT'
  | 'KEEP_RIGHT'
  | 'MERGE'
  | 'EXIT'
  | 'CONTINUE'
  | 'ARRIVE';

export interface RouteCoordinate {
  lat: number;
  lon: number;
  alt?: number;
}

export interface ManeuverStep {
  index: number;
  type: ManeuverType;
  instructionRaw: string;
  roadName: string;
  exitNumber?: number;
  coordinate: RouteCoordinate;
  polylineStartIndex: number;
  polylineEndIndex: number;
  distanceFromStartM: number;
  stepDistanceM: number;
  stepDurationS: number;
  speedLimitKmh?: number;
}

export interface ActiveRouteData {
  id: string;
  source: 'VALHALLA' | 'OSRM' | 'GPX_DRIVE';
  originLabel: string;
  destinationLabel: string;
  totalDistanceM: number;
  baseDurationS: number;
  calibratedEtaS: number;
  polyline: RouteCoordinate[];
  cumulativeDistancesM: number[];
  steps: ManeuverStep[];
}

export interface RadarWarningState {
  radarId: string;
  type: 'FIXED' | 'MOBILE' | 'AVERAGE_SPEED' | 'BLACKSPOT';
  distanceM: number;
  speedLimitKmh: number;
  spokenStage: 'NONE' | 'FAR_800M' | 'NEAR_300M';
}

export interface AverageSpeedZoneState {
  zoneId: string;
  speedLimitKmh: number;
  currentAvgKmh: number;
  distanceRemainingM: number;
  isExceedingThreshold: boolean;
}

export interface TelemetryFrame {
  timestamp: number;
  lat: number;
  lon: number;
  alt: number;
  speedKmh: number;
  heading: number;
  gpsAccuracyM: number;
  leanAngleDeg: number;
  accelLongG: number;
  accelLatG: number;
  snappedLat: number;
  snappedLon: number;
  activeSegmentIndex: number;
  distanceAlongRouteM: number;
  distanceToNextManeuverM: number;
  distanceRemainingM: number;
  etaSecondsRemaining: number;
  isOffRoute: boolean;
  offRouteDistanceM: number;
  currentRoadName: string;
  currentSpeedLimitKmh: number | null;
  activeRadarWarning: RadarWarningState | null;
  averageSpeedZone: AverageSpeedZoneState | null;
  continuousRidingMinutes: number;
}

export interface ActiveSafetyAlert {
  id: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  category: 'RADAR' | 'AVERAGE_SPEED' | 'TRAFFIC' | 'ROAD_CLOSED' | 'WEATHER' | 'FATIGUE' | 'REROUTE';
  title: string;
  subtitle: string;
  expiresAt: number;
}

export interface RideStoreState {
  screen: AppScreen;
  rideMode: RideMode;
  riderProfile: RiderProfile;
  isRecordingBlackbox: boolean;
  activeRideId: string | null;
  activeRoute: ActiveRouteData | null;
  currentManeuverIndex: number;
  nextManeuver: ManeuverStep | null;
  followingManeuver: ManeuverStep | null;
  activeSafetyAlert: ActiveSafetyAlert | null;
  googleAuth: {
    isAuthenticated: boolean;
    userEmail: string | null;
    pendingSyncCount: number;
  };
  audioSettings: {
    muted: boolean;
    bluetoothPreWarmMs: number;
    voiceRate: number;
  };
}
