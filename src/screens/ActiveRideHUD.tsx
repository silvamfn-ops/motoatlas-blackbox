// src/screens/ActiveRideHUD.tsx
import React, { useEffect } from 'react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { navigationEngine } from '../core/navigation/NavigationEngine';
import { useInertialSensors } from '../hooks/useInertialSensors';
import { useTelemetrySelector } from '../hooks/useTelemetrySelector';
import { useWakeLock } from '../hooks/useWakeLock';
import { rideStore, useRideSelector } from '../store/rideStore';
import { blackboxRecorderService } from '../services/storage/blackboxRecorderService';
import { soloDriveAutoSync } from '../services/cloud/soloDriveAutoSync';
import { rideSafetyLoop } from '../services/safety/rideSafetyLoop';

import { TacticalMapView } from '../components/map/TacticalMapView';
import { TurnByTurnHudBanner } from '../components/hud/TurnByTurnHudBanner';
import { FreeRideHudBanner } from '../components/hud/FreeRideHudBanner';
import { MotorsportCockpitDock } from '../components/cockpit/MotorsportCockpitDock';
import { SpeedLimitAndRadarRow } from '../components/cockpit/SpeedLimitAndRadarRow';

export const ActiveRideHUD: React.FC = () => {
  const rideMode = useRideSelector((s) => s.rideMode);
  const maneuverState = useRideSelector((s) => s.maneuverState);
  const activeRadarAlert = useRideSelector((s) => s.activeRadarAlert);
  const activeSafetyAlert = useRideSelector((s) => s.activeSafetyAlert);
  const isRerouting = useRideSelector((s) => s.isRerouting);

  const speedKmh = useTelemetrySelector((f) => Math.round(f.speedKmh));
  const leanAngleDeg = useTelemetrySelector((f) => Math.round(f.leanAngleDeg));
  const gpsAccuracyM = useTelemetrySelector((f) => Math.round(f.gpsAccuracyM));

  useWakeLock(true);
  useInertialSensors(true);

  useEffect(() => {
    const apiKey = import.meta.env.VITE_GEMINI_API_KEY as string | undefined;
    rideSafetyLoop.start(apiKey);
    return () => {
      rideSafetyLoop.stop();
      navigationEngine.stop();
    };
  }, []);

  const handleStopRide = async () => {
    intercomAudioEngine.clearAll();
    rideSafetyLoop.stop();
    navigationEngine.stop();

    const completedLog = await blackboxRecorderService.stopAndFinalizeSession();

    rideStore.setState({
      isRecordingBlackbox: false,
      currentSessionId: null,
      activeRoute: null,
      maneuverState: null,
      activeRadarAlert: null,
      activeSafetyAlert: null,
      currentScreen: 'PLANNING',
    });

    if (completedLog) {
      soloDriveAutoSync.enqueueAndSync(completedLog).catch(() => {});
    }
  };

  return (
    <div className="relative w-full h-full bg-black overflow-hidden select-none">
      <div className="absolute inset-0 z-0">
        <TacticalMapView />
      </div>

      <div className="relative z-10 pt-safe px-3 pt-3 pointer-events-none">
        {rideMode === 'TURN_BY_TURN' && maneuverState ? (
          <TurnByTurnHudBanner maneuver={maneuverState} isRerouting={isRerouting} />
        ) : (
          <FreeRideHudBanner gpsAccuracyM={gpsAccuracyM} isRecording={true} />
        )}

        {activeSafetyAlert && (
          <div
            className={`mt-2 p-3.5 rounded-2xl border shadow-xl pointer-events-auto ${
              activeSafetyAlert.severity === 'CRITICAL'
                ? 'bg-red-950/95 border-red-500 text-white'
                : 'bg-amber-950/95 border-amber-500 text-amber-100'
            }`}
          >
            <div className="text-xs font-mono uppercase tracking-wider opacity-80">
              {activeSafetyAlert.title}
            </div>
            <div className="text-base font-bold leading-snug mt-0.5">
              {activeSafetyAlert.message}
            </div>
          </div>
        )}
      </div>

      <div className="absolute bottom-0 inset-x-0 z-10 pb-safe px-3 pb-3 flex flex-col gap-2 pointer-events-none">
        <div className="pointer-events-auto">
          <SpeedLimitAndRadarRow activeRadar={activeRadarAlert} currentSpeedKmh={speedKmh} />
        </div>

        <div className="pointer-events-auto">
          <MotorsportCockpitDock
            speedKmh={speedKmh}
            leanAngleDeg={leanAngleDeg}
            onStopRide={handleStopRide}
          />
        </div>
      </div>
    </div>
  );
};
