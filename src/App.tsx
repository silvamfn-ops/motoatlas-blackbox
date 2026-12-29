import React, { useEffect } from 'react';
import { intercomAudioEngine } from './core/audio/IntercomAudioEngine';
import { navigationEngine } from './core/navigation/NavigationEngine';
import { ActiveRideHUD } from './screens/ActiveRideHUD';
import { RoutePlanningView } from './screens/RoutePlanningView';
import { SettingsScreen } from './screens/SettingsScreen';
import { rideOrchestrator } from './services/rideOrchestrator';
import { calculateDeterministicRoute } from './services/routing/routingService';
import { copilotSafetyService } from './services/safety/copilotSafetyService';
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
import { MotorsportCockpitDock } from './components/cockpit/MotorsportCockpitDock';
import { BikeProfileTab } from './components/settings/BikeProfileTab';
import { OfflineMapsTab } from './components/settings/OfflineMapsTab';

export const App: React.FC = () => {
  const screen = useRideStore((s) => s.screen);
  const isRecordingBlackbox = useRideStore((s) => s.isRecordingBlackbox);

  useWakeLock(screen === 'ACTIVE_RIDE');

  useInertialSensors({
    enabled: screen === 'ACTIVE_RIDE',
    onReading: ({ leanAngleDeg, accelLongG, accelLatG }) => {
      telemetryBus.publish({ leanAngleDeg, accelLongG, accelLatG });
    },
  });

  useEffect(() => {
    const initAuthAndSync = async () => {
      const user = await googleDriveSyncService.restoreSession();
      const pending = await localDatabase.getPendingSyncCount();
      rideStore.setGoogleAuth({
        isAuthenticated: Boolean(user),
        userEmail: user?.email ?? null,
        pendingSyncCount: pending,
      });

      if (user && pending > 0) {
        await googleDriveSyncService.syncPendingLogs();
        const updatedPending = await localDatabase.getPendingSyncCount();
        rideStore.setGoogleAuth({ pendingSyncCount: updatedPending });
      }
    };

    initAuthAndSync();

    if (screen === 'SPLASH') {
      const timer = window.setTimeout(() => rideStore.setScreen('PLANNING'), 800);
      return () => window.clearTimeout(timer);
    }
  }, [screen]);

  useEffect(() => {
    if (!('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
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

        const activeRoute = rideStore.getState().activeRoute;
        evaluateProximityRadars(
          filtered.pos,
          filtered.heading,
          activeRoute?.polyline ?? null
        );

        if (rideStore.getState().isRecordingBlackbox) {
          copilotSafetyService.updateRidingTimer(filtered.speedKmh);
        }
      },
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
    <div className="h-screen w-screen overflow-hidden bg-[#090D16]">
      {screen === 'SPLASH' && (
        <div className="h-full w-full flex flex-col items-center justify-center bg-[#090D16] text-white">
          <div className="text-3xl font-black tracking-widest text-cyan-400">MOTOATLAS</div>
          <div className="text-xs font-bold tracking-[0.25em] text-slate-400 mt-1.5">
            BLACKBOX v4.0 • iOS 15 READY
          </div>
        </div>
      )}

      {screen === 'PLANNING' && (
        <RoutePlanningView
          onCalculateDeterministicRoute={async (destinationQuery, profile) => {
            const latest = telemetryBus.getLatest();
            return calculateDeterministicRoute(
              { lat: latest.lat, lon: latest.lon },
              destinationQuery,
              profile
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
          CockpitDockSlot={<MotorsportCockpitDock isRecording={isRecordingBlackbox} />}
          onStopAndSyncRide={async () => {
            await rideOrchestrator.finishAndSyncRideSession(
              async (log) => {
                await persistAndSyncBlackboxLog(log);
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
