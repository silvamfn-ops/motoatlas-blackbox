import { useSyncExternalStore } from 'react';
import {
  ActiveRouteData,
  ActiveSafetyAlert,
  AppScreen,
  MapUiConfig,
  RiderProfile,
  RideStoreState,
  RouteCoordinate,
  RoutePreference,
  SavedPlaceItem,
} from '../types/state';

type StoreListener = () => void;

const STORAGE_KEY_SETTINGS = 'motoatlas_v4_settings';

const DEFAULT_FAVORITES: SavedPlaceItem[] = [
  { id: 'fav_home', label: 'Casa', query: 'Rinchoa, Sintra', icon: 'HOME' },
  { id: 'fav_work', label: 'Trabalho', query: 'Largo do Carmo, Lisboa', icon: 'WORK' },
  { id: 'fav_milfontes', label: 'Milfontes', query: 'Vila Nova de Milfontes', icon: 'STAR' },
];

const DEFAULT_RECENTS: SavedPlaceItem[] = [
  { id: 'rec_1', label: 'Vila Nova de Milfontes', query: 'Vila Nova de Milfontes', icon: 'STAR' },
  { id: 'rec_2', label: 'Cabo da Roca (Sintra)', query: 'Cabo da Roca, Sintra', icon: 'STAR' },
  { id: 'rec_3', label: 'Serra da Arrábida — Portinho', query: 'Portinho da Arrábida', icon: 'STAR' },
];

function loadPersistedData(): {
  riderProfile: RiderProfile;
  routePreference: RoutePreference;
  audioSettings: RideStoreState['audioSettings'];
  mapUi: MapUiConfig;
  favorites: SavedPlaceItem[];
  recents: SavedPlaceItem[];
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        riderProfile: parsed.riderProfile ?? 'URBAN_RIDER',
        routePreference: parsed.routePreference ?? 'RAPIDO',
        audioSettings: {
          muted: parsed.audioSettings?.muted ?? false,
          bluetoothPreWarmMs: parsed.audioSettings?.bluetoothPreWarmMs ?? 350,
          voiceRate: parsed.audioSettings?.voiceRate ?? 1.05,
        },
        mapUi: {
          viewMode:
            parsed.mapUi?.viewMode && parsed.mapUi.viewMode !== '3D_SIMPLES'
              ? parsed.mapUi.viewMode
              : 'BIRD_VIEW',
          colorScheme: parsed.mapUi?.colorScheme ?? 'NOITE',
          orientation: parsed.mapUi?.orientation ?? 'MARCHA',
          panelSide: parsed.mapUi?.panelSide ?? 'ESQUERDA',
          dynamicZoom: parsed.mapUi?.dynamicZoom ?? true,
          recenterTrigger: 0,
    showRadars: true,
    showBlackspots: true,
        },
        favorites: Array.isArray(parsed.favorites) && parsed.favorites.length > 0 ? parsed.favorites : DEFAULT_FAVORITES,
        recents: Array.isArray(parsed.recents) ? parsed.recents : DEFAULT_RECENTS,
      };
    }
  } catch {
    // Fallback
  }
  return {
    riderProfile: 'URBAN_RIDER',
    routePreference: 'RAPIDO',
    audioSettings: {
      muted: false,
      bluetoothPreWarmMs: 350,
      voiceRate: 1.05,
    },
    mapUi: {
      viewMode: 'BIRD_VIEW',
      colorScheme: 'NOITE',
      orientation: 'MARCHA',
      panelSide: 'ESQUERDA',
      dynamicZoom: true,
      recenterTrigger: 0,
    },
    favorites: DEFAULT_FAVORITES,
    recents: DEFAULT_RECENTS,
  };
}

class RideStore {
  private state: RideStoreState;
  private listeners: Set<StoreListener> = new Set();
  private alertTimer: number | null = null;

  constructor() {
    const persisted = loadPersistedData();
    this.state = {
      screen: 'SPLASH',
      rideMode: 'TURN_BY_TURN',
      riderProfile: persisted.riderProfile,
      routePreference: persisted.routePreference,
      isRecordingBlackbox: false,
      activeRideId: null,
      activeRoute: null,
      currentManeuverIndex: 0,
      nextManeuver: null,
      followingManeuver: null,
      activeSafetyAlert: null,
      lastTouchedMapCoord: null,
      mapUi: persisted.mapUi,
      favorites: persisted.favorites,
      recents: persisted.recents,
      googleAuth: {
        isAuthenticated: false,
        userEmail: null,
        pendingSyncCount: 0,
      },
      audioSettings: persisted.audioSettings,
    };
  }

  public getState = (): RideStoreState => this.state;

  public subscribe = (listener: StoreListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private setState(updater: Partial<RideStoreState>): void {
    this.state = { ...this.state, ...updater };
    this.listeners.forEach((l) => l());
  }

  private persistSettings(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY_SETTINGS,
        JSON.stringify({
          riderProfile: this.state.riderProfile,
          routePreference: this.state.routePreference,
          audioSettings: this.state.audioSettings,
          mapUi: {
            viewMode: this.state.mapUi.viewMode,
            colorScheme: this.state.mapUi.colorScheme,
            orientation: this.state.mapUi.orientation,
            panelSide: this.state.mapUi.panelSide,
            dynamicZoom: this.state.mapUi.dynamicZoom,
          },
          favorites: this.state.favorites,
          recents: this.state.recents,
        })
      );
    } catch {
      // Ignore
    }
  }

  public setScreen(screen: AppScreen): void {
    this.setState({ screen });
  }

  public setRiderProfile(riderProfile: RiderProfile): void {
    this.setState({ riderProfile });
    this.persistSettings();
  }

  public setRoutePreference(routePreference: RoutePreference): void {
    this.setState({ routePreference });
    this.persistSettings();
  }

  public updateMapUi(partial: Partial<MapUiConfig>): void {
    this.setState({
      mapUi: { ...this.state.mapUi, ...partial },
    });
    this.persistSettings();
  }

  public triggerMapRecenter(): void {
    this.setState({
      mapUi: { ...this.state.mapUi, recenterTrigger: Date.now() },
    });
  }

  public setLastTouchedMapCoord(coord: RouteCoordinate | null): void {
    this.setState({ lastTouchedMapCoord: coord });
  }

  public toggleFavorite(place: Omit<SavedPlaceItem, 'id'>): void {
    const exists = this.state.favorites.some(
      (f) => f.label.toLowerCase() === place.label.toLowerCase()
    );
    const nextFavs = exists
      ? this.state.favorites.filter((f) => f.label.toLowerCase() !== place.label.toLowerCase())
      : [{ ...place, id: `fav_${Date.now()}` }, ...this.state.favorites];
    this.setState({ favorites: nextFavs });
    this.persistSettings();
  }

  public addRecent(place: Omit<SavedPlaceItem, 'id'>): void {
    const filtered = this.state.recents.filter(
      (r) => r.label.toLowerCase() !== place.label.toLowerCase()
    );
    const nextRecents = [{ ...place, id: `rec_${Date.now()}` }, ...filtered].slice(0, 6);
    this.setState({ recents: nextRecents });
    this.persistSettings();
  }

  public updateAudioSettings(partial: Partial<RideStoreState['audioSettings']>): void {
    this.setState({
      audioSettings: { ...this.state.audioSettings, ...partial },
    });
    this.persistSettings();
  }

  public startTurnByTurnRide(route: ActiveRouteData, rideId: string): void {
    const firstStep = route.steps[1] ?? route.steps[0] ?? null;
    const secondStep = route.steps[2] ?? null;

    this.setState({
      screen: 'ACTIVE_RIDE',
      rideMode: 'TURN_BY_TURN',
      activeRoute: route,
      activeRideId: rideId,
      isRecordingBlackbox: true,
      currentManeuverIndex: firstStep ? firstStep.index : 0,
      nextManeuver: firstStep,
      followingManeuver: secondStep,
      activeSafetyAlert: null,
    });
  }

  public startFreeRide(rideId: string): void {
    this.setState({
      screen: 'ACTIVE_RIDE',
      rideMode: 'FREE_RIDE',
      activeRoute: null,
      activeRideId: rideId,
      isRecordingBlackbox: true,
      currentManeuverIndex: 0,
      nextManeuver: null,
      followingManeuver: null,
      activeSafetyAlert: null,
    });
  }

  public endRide(): void {
    this.setState({
      screen: 'PLANNING',
      isRecordingBlackbox: false,
      activeRideId: null,
      activeRoute: null,
      currentManeuverIndex: 0,
      nextManeuver: null,
      followingManeuver: null,
      activeSafetyAlert: null,
    });
  }

  public advanceManeuver(newStepIndex: number): void {
    const route = this.state.activeRoute;
    if (!route) return;

    const next = route.steps[newStepIndex] ?? null;
    const following = route.steps[newStepIndex + 1] ?? null;

    this.setState({
      currentManeuverIndex: newStepIndex,
      nextManeuver: next,
      followingManeuver: following,
    });
  }

  public showSafetyAlert(alert: Omit<ActiveSafetyAlert, 'expiresAt'>, durationMs = 6000): void {
    if (this.alertTimer !== null) {
      window.clearTimeout(this.alertTimer);
    }

    const expiresAt = Date.now() + durationMs;
    this.setState({
      activeSafetyAlert: { ...alert, expiresAt },
    });

    this.alertTimer = window.setTimeout(() => {
      this.setState({ activeSafetyAlert: null });
      this.alertTimer = null;
    }, durationMs);
  }

  public setGoogleAuth(partial: Partial<RideStoreState['googleAuth']>): void {
    this.setState({
      googleAuth: { ...this.state.googleAuth, ...partial },
    });
  }
}

export const rideStore = new RideStore();

export function useRideStore<T>(selector: (state: RideStoreState) => T): T {
  return useSyncExternalStore(
    rideStore.subscribe,
    () => selector(rideStore.getState()),
    () => selector(rideStore.getState())
  );
}
