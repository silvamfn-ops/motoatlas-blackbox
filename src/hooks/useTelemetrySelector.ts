// src/hooks/useTelemetrySelector.ts
import { useEffect, useState } from 'react';
import { telemetryBus } from '../store/telemetryBus';
import { TelemetryFrame } from '../types/state';

export function useTelemetrySelector<T>(
  selector: (frame: TelemetryFrame) => T,
  equalityFn: (a: T, b: T) => boolean = Object.is
): T {
  const [selectedValue, setSelectedValue] = useState<T>(() =>
    selector(telemetryBus.getLatest())
  );

  useEffect(() => {
    return telemetryBus.subscribeUI((frame) => {
      const nextValue = selector(frame);
      setSelectedValue((prev) => (equalityFn(prev, nextValue) ? prev : nextValue));
    });
  }, [selector, equalityFn]);

  return selectedValue;
}
