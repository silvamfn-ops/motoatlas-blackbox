import { useSyncExternalStore } from 'react';
import {
  ActiveRouteData,
  ActiveSafetyAlert,
  AppScreen,
  RiderProfile,
  RideStoreState,
} from '../types/state';

type StoreListener = () => void;

const STORAGE_KEY_SETTINGS = 'motoatlas_v4_settings';

function loadPersistedSettings(): Pick<RideStoreState, 'riderProfile' | 'audioSettings'> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        riderProfile: parsed.riderProfile ?? 'URBAN_RIDER',
        audioSettings: {
          muted: parsed.audioSettings?.muted ?? false,
          bluetoothPreWarmMs: parsed.audioSettings?.bluetoothPreWarmMs ?? 350,
          voiceRate: parsed.audioSettings?.voiceRate ?? 1.05,
        },
      };
    }
  } catch {
    // Fallback
  }
  return {
    riderProfile: 'URBAN_RIDER',
    audioSettings: {
      muted: false,
      bluetoothPreWarmMs: 350,
      voiceRate: 1.05,
    },
  };
}

class RideStore {
  private state: RideStoreState;
  private listeners: Set<StoreListener> = new Set();
  private alertTimer: number | null = null;

  constructor() {
    const persisted = loadPersistedSettings();
    this.state = {
      screen: 'SPLASH',
      rideMode: 'TURN_BY_TURN',
      riderProfile: persisted.riderProfile,
      isRecordingBlackbox: false,
      activeRideId: null,
      activeRoute: null,
      currentManeuverIndex: 0,
      nextManeuver: null,
      followingManeuver: null,
      activeSafetyAlert: null,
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
          audioSettings: this.state.audioSettings,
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
