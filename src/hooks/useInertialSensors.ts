import { useEffect } from 'react';

interface InertialReading {
  leanAngleDeg: number;
  accelLongG: number;
  accelLatG: number;
}

interface UseInertialSensorsOptions {
  enabled: boolean;
  onReading: (reading: InertialReading) => void;
}

export function useInertialSensors({ enabled, onReading }: UseInertialSensorsOptions): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    let lastEmit = 0;

    const handleOrientation = (e: DeviceOrientationEvent) => {
      const now = Date.now();
      if (now - lastEmit < 100) return; // 10 Hz cap para iPhone 7 Plus
      lastEmit = now;

      const gamma = typeof e.gamma === 'number' ? e.gamma : 0;
      const clampedLean = Math.max(-55, Math.min(55, gamma));
      onReading({
        leanAngleDeg: clampedLean,
        accelLongG: 0,
        accelLatG: Number((Math.sin((clampedLean * Math.PI) / 180)).toFixed(2)),
      });
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [enabled, onReading]);
}
