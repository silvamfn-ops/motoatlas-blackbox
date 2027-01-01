import React, { useEffect } from 'react';
import { intercomAudioEngine } from './core/audio/IntercomAudioEngine';
import { navigationEngine } from './core/navigation/NavigationEngine';
import { loadExtendedConfig } from './core/settings/appConfigStore';
import { ActiveRideHUD } from './screens/ActiveRideHUD';
import { RoutePlanningView } from './screens/RoutePlanningView';
import { SettingsScreen } from './screens/SettingsScreen';
import { SplashScreen } from './screens/SplashScreen';
import { rideOrchestrator } from './services/rideOrchestrator';
import { calculateDeterministicRoute } from './services/routing/routingService';
import { copilotSafetyService } from './services/safety/copilotSafetyService';
import { syncLogsViaWebhook } from './services/driveWebhookSync';
import {
  evaluateProximityRadars,
  filterGpsReading,
  googleDriveSyncService,
  importDriveGpxAsActiveRoute,
  localDatabase,
  persistAndSyncBlackboxLog,
} from './services/legacyBridge';
import { rideStore, useRideStore } from './store/rideStore';
import { telemetryBus } from './store/telemetryBus';
import { useInertialSensors } from './hooks/useInertialSensors';
import { useWakeLock } from './hooks/useWakeLock';
import { TacticalMapView } from './components/map/TacticalMapView';
import { BikeProfileTab } from './components/settings/BikeProfileTab';
import { OfflineMapsTab } from './components/settings/OfflineMapsTab';

export const App: React.FC = () => {
  const screen = useRideStore((s) => s.screen);

  useWakeLock(screen === 'ACTIVE_RIDE');

  useInertialSensors({
    enabled: screen === 'ACTIVE_RIDE',
    onReading: ({ leanAngleDeg, accelLongG, accelLatG }) => {
      telemetryBus.publish({ leanAngleDeg, accelLongG, accelLatG });
    },
  });

  useEffect(() => {
    const savedCfg = loadExtendedConfig();
    rideStore.setRiderProfile(savedCfg.bike.defaultRiderProfile);

    const initAuthAndSync = async () => {
      const user = await googleDriveSyncService.restoreSession();
      let pending = await localDatabase.getPendingSyncCount();
      rideStore.setGoogleAuth({
        isAuthenticated: Boolean(user),
        userEmail: user?.email ?? null,
        pendingSyncCount: pending,
      });

      if (savedCfg.vault.driveWebhookUrl.trim() && savedCfg.vault.autoSyncOnFinish) {
        try {
          const res = await syncLogsViaWebhook();
          if (res.savedCount > 0) {
            pending = Math.max(0, pending - res.savedCount);
            rideStore.setGoogleAuth({ pendingSyncCount: pending });
          }
        } catch (err) {
          console.warn('[DriveWebhook] Sincronização automática adiada:', err);
        }
      } else if (user && pending > 0) {
        await googleDriveSyncService.syncPendingLogs();
        const updatedPending = await localDatabase.getPendingSyncCount();
        rideStore.setGoogleAuth({ pendingSyncCount: updatedPending });
      }
    };

    initAuthAndSync();
  }, []);

  useEffect(() => {
    if (!('geolocation' in navigator)) return;

    let firstFixCentered = false;
    const handlePosition = (position: GeolocationPosition) => {
      const { latitude, longitude, altitude, speed, heading, accuracy } = position.coords;
      const rawSpeedKmh = speed !== null && speed >= 0 ? speed * 3.6 : 0;
      const rawHeading = heading !== null && !Number.isNaN(heading) ? heading : 0;

      const filtered = filterGpsReading(
        latitude,
        longitude,
        altitude ?? 0,
        rawSpeedKmh,
        rawHeading,
        accuracy,
        position.timestamp
      );

      navigationEngine.processGpsFix(
        filtered.pos,
        filtered.speedKmh,
        filtered.heading,
        accuracy
      );

      if (!firstFixCentered) {
        firstFixCentered = true;
        rideStore.triggerMapRecenter();
      }

      const activeRoute = rideStore.getState().activeRoute;
      evaluateProximityRadars(
        filtered.pos,
        filtered.heading,
        activeRoute?.polyline ?? null
      );

      if (rideStore.getState().isRecordingBlackbox) {
        copilotSafetyService.updateRidingTimer(filtered.speedKmh);
      }
    };

    navigator.geolocation.getCurrentPosition(
      handlePosition,
      (err) => console.warn('[GPS] Aviso inicial:', err.message),
      {
        enableHighAccuracy: true,
        maximumAge: 15000,
        timeout: 6000,
      }
    );

    const watchId = navigator.geolocation.watchPosition(
      handlePosition,
      (err) => console.warn('[GPS] Aviso de leitura:', err.message),
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 5000,
      }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  useEffect(() => {
    return () => intercomAudioEngine.clearAll();
  }, []);

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#0A0E14]">
      {screen === 'SPLASH' && (
        <SplashScreen
          durationMs={1400}
          onComplete={() => rideStore.setScreen('PLANNING')}
        />
      )}

      {screen === 'PLANNING' && (
        <RoutePlanningView
          onCalculateDeterministicRoute={async (destinationQuery, profile, preference) => {
            const latest = telemetryBus.getLatest();
            return calculateDeterministicRoute(
              { lat: latest.lat, lon: latest.lon },
              destinationQuery,
              profile,
              preference
            );
          }}
          onImportGpxFromDrive={importDriveGpxAsActiveRoute}
          onStartRecordingBlackbox={async (rideId, route) => {
            await rideOrchestrator.startRideSession(rideId, route);
          }}
        />
      )}

      {screen === 'ACTIVE_RIDE' && (
        <ActiveRideHUD
          MapSlot={<TacticalMapView />}
          onStopAndSyncRide={async () => {
            await rideOrchestrator.finishAndSyncRideSession(
              async (log) => {
                await persistAndSyncBlackboxLog(log);
                const cfg = loadExtendedConfig();
                if (cfg.vault.driveWebhookUrl.trim() && cfg.vault.autoSyncOnFinish) {
                  await syncLogsViaWebhook(log as unknown as Record<string, unknown>).catch((e) =>
                    console.warn('[DriveWebhook] Envio ao terminar falhou (ficou em fila local):', e)
                  );
                }
              },
              async () => googleDriveSyncService.isAuthenticated()
            );
            const pending = await localDatabase.getPendingSyncCount();
            rideStore.setGoogleAuth({ pendingSyncCount: pending });
          }}
        />
      )}

      {screen === 'SETTINGS' && (
        <SettingsScreen
          BikeTabSlot={<BikeProfileTab />}
          OfflineMapsTabSlot={<OfflineMapsTab />}
          onGoogleLogin={async () => {
            const email = window.prompt('Email da Conta Google para sincronização:');
            const token = window.prompt('Token OAuth2 Google Drive:');
            if (email && token) {
              const user = await googleDriveSyncService.signInWithToken(email, token);
              rideStore.setGoogleAuth({
                isAuthenticated: true,
                userEmail: user.email,
              });
            }
          }}
          onGoogleLogout={async () => {
            await googleDriveSyncService.signOut();
            rideStore.setGoogleAuth({
              isAuthenticated: false,
              userEmail: null,
            });
          }}
          onForceDriveSync={async () => {
            const cfg = loadExtendedConfig();
            if (cfg.vault.driveWebhookUrl.trim()) {
              const res = await syncLogsViaWebhook();
              const currentPending = rideStore.getState().googleAuth.pendingSyncCount;
              rideStore.setGoogleAuth({
                pendingSyncCount: Math.max(0, currentPending - res.savedCount),
              });
              return;
            }
            await googleDriveSyncService.syncPendingLogs();
            const pending = await localDatabase.getPendingSyncCount();
            rideStore.setGoogleAuth({ pendingSyncCount: pending });
          }}
        />
      )}
    </div>
  );
};

export default App;
