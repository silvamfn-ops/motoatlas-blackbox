// src/App.tsx
import React, { useEffect } from 'react';
import { navigationEngine } from './core/navigation/NavigationEngine';
import { rideStore, useRideSelector } from './store/rideStore';
import { telemetryBus } from './store/telemetryBus';
import { routingService } from './services/routing/routingService';
import { SplashScreen } from './screens/SplashScreen';
import { RoutePlanningView } from './screens/RoutePlanningView';
import { ActiveRideHUD } from './screens/ActiveRideHUD';
import { SettingsScreen } from './screens/SettingsScreen';

export const App: React.FC = () => {
  const currentScreen = useRideSelector((s) => s.currentScreen);

  useEffect(() => {
    if (currentScreen === 'SPLASH') {
      const timer = window.setTimeout(() => {
        rideStore.setState({ currentScreen: 'PLANNING' });
      }, 1200);
      return () => clearTimeout(timer);
    }
  }, [currentScreen]);

  useEffect(() => {
    if (!('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        navigationEngine.ingestRawGPS(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.speed,
          pos.coords.heading,
          pos.coords.accuracy,
          pos.timestamp
        );
      },
      (err) => {
        console.warn('[GPS] Erro de leitura:', err.message);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 5000,
      }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  useEffect(() => {
    const handleReroute = async () => {
      const { activeRoute, riderProfile } = rideStore.getState();
      if (!activeRoute || activeRoute.geometry.length === 0) {
        rideStore.setState({ isRerouting: false });
        return;
      }

      const latest = telemetryBus.getLatest();
      const destination = activeRoute.geometry[activeRoute.geometry.length - 1];

      try {
        const recalculated = await routingService.recalculateFromPosition(
          [latest.snappedLon, latest.snappedLat],
          destination,
          riderProfile
        );
        if (recalculated) {
          navigationEngine.setRoute(recalculated);
        }
      } finally {
        rideStore.setState({ isRerouting: false });
      }
    };

    window.addEventListener('motoatlas:request-reroute', handleReroute);
    return () => window.removeEventListener('motoatlas:request-reroute', handleReroute);
  }, []);

  return (
    <main className="w-screen h-screen overflow-hidden bg-zinc-950 text-zinc-100">
      {currentScreen === 'SPLASH' && <SplashScreen />}
      {currentScreen === 'PLANNING' && <RoutePlanningView />}
      {currentScreen === 'ACTIVE_RIDE' && <ActiveRideHUD />}
      {currentScreen === 'SETTINGS' && <SettingsScreen />}
    </main>
  );
};

export default App;
