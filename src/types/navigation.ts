/**
 * MotoAtlas 3 — Tipagem Estrita de Navegação, Perfis de Rota, Alertas e Favoritos
 */

export type TravelRouteProfile = 'AI_SMART' | 'FAST' | 'NORMAL' | 'TOURING';

export type ManeuverType =
  | 'DEPART'
  | 'TURN_LEFT'
  | 'TURN_RIGHT'
  | 'SLIGHT_LEFT'
  | 'SLIGHT_RIGHT'
  | 'SHARP_LEFT'
  | 'SHARP_RIGHT'
  | 'UTURN'
  | 'ROUNDABOUT_ENTER'
  | 'ROUNDABOUT_EXIT'
  | 'MERGE'
  | 'FORK_LEFT'
  | 'FORK_RIGHT'
  | 'STRAIGHT'
  | 'ARRIVE';

export interface NavigationStep {
  stepIndex: number;
  maneuver: ManeuverType;
  instructionText: string;
  voicePromptText: string;
  roadName: string;
  distanceMeters: number;
  durationSeconds: number;
  roundaboutExit?: number;
  speedLimitKmh?: number | null;
  coordinates: [number, number]; // [lon, lat]
  motorcycleAdvisory?: string;
}

export type AlertPriorityLevel = 'CRITICAL' | 'MANEUVER' | 'INFO';

export interface TacticalNavigationAlert {
  id: string;
  priority: AlertPriorityLevel;
  title: string;
  voiceMessage: string;
  distanceMeters: number;
  timestampMs: number;
  coordinates?: [number, number]; // [lon, lat]
  speedLimitKmh?: number;
  autoDismissMs?: number;
}

export interface CalculatedRouteOption {
  routeId: string;
  profile: TravelRouteProfile;
  label: string;
  summary: string;
  totalDistanceKm: number;
  estimatedDurationSec: number;
  smartEtaDurationSec: number;
  hasTolls: boolean;
  highwaySharePct: number;
  scenicScore: number;
  geometry: Array<[number, number]>;
  steps: NavigationStep[];
  aiCopilotNotes?: string;
}

export type DestinationPlaceType =
  | 'HOME'
  | 'WORK'
  | 'FAVORITE'
  | 'FUEL_STATION'
  | 'WORKSHOP'
  | 'RECENT_HISTORY';

export interface SavedDestinationPlace {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  placeType: DestinationPlaceType;
  useCount: number;
  lastUsedAtISO: string;
  createdAtISO: string;
}

export interface DestinationSearchHistoryEntry {
  id: string;
  queryText: string;
  resolvedPlace: SavedDestinationPlace;
  searchedAtISO: string;
}
