// src/store/rideStore.ts
import { useSyncExternalStore } from 'react';
import { AppSettings, RideStoreState } from '../types/state';

const SETTINGS_STORAGE_KEY = 'motoatlas_v4_settings';

const DEFAULT_SETTINGS: AppSettings = {
  voiceEnabled: true,
  voiceVolume: 1.0,
  bluetoothPreWarmMs: 350,
  radarAlertDistanceM: 800,
  offlineMapsOnly: false,
  selectedBikeId: 'default_bike',
  imuPitchOffsetDeg: 0,
  imuRollOffsetDeg: 0,
};

function loadPersistedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

class RideStore {
  private state: RideStoreState = {
    currentScreen: 'SPLASH',
    rideMode: 'FREE_RIDE',
    riderProfile: 'STANDARD',

    activeRoute: null,
    alternativeRoutes: [],
    isCalculatingRoute: false,
    isRerouting: false,

    maneuverState: null,
    activeRadarAlert: null,
    activeSafetyAlert: null,
    continuousRidingMinutes: 0,

    isRecordingBlackbox: false,
    currentSessionId: null,
    googleAuth: {
      isAuthenticated: false,
      userEmail: null,
      pendingUploadCount: 0,
      lastSyncTimestamp: null,
    },

    settings: loadPersistedSettings(),
  };

  private listeners = new Set<() => void>();

  public getState = (): RideStoreState => this.state;

  public setState(updater: Partial<RideStoreState> | ((prev: RideStoreState) => RideStoreState)): void {
    const nextState = typeof updater === 'function' ? updater(this.state) : { ...this.state, ...updater };
    if (nextState === this.state) return;
    this.state = nextState;
    this.emit();
  }

  public updateSettings(partial: Partial<AppSettings>): void {
    const updatedSettings = { ...this.state.settings, ...partial };
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updatedSettings));
    } catch (e) {
      console.warn('[RideStore] Falha ao persistir settings:', e);
    }
    this.setState({ settings: updatedSettings });
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }
}

export const rideStore = new RideStore();

export function useRideSelector<T>(selector: (state: RideStoreState) => T): T {
  return useSyncExternalStore(
    rideStore.subscribe,
    () => selector(rideStore.getState()),
    () => selector(rideStore.getState())
  );
}
