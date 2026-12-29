import { useEffect, useRef, useState } from 'react';
import { telemetryBus } from '../store/telemetryBus';
import { TelemetryFrame } from '../types/state';

export function useTelemetrySelector<T>(
  selector: (frame: TelemetryFrame) => T,
  throttleMs = 250
): T {
  const [selected, setSelected] = useState<T>(() => selector(telemetryBus.getLatest()));
  const lastValueRef = useRef<T>(selected);

  useEffect(() => {
    const unsubscribe = telemetryBus.subscribe((frame) => {
      const nextValue = selector(frame);
      if (!Object.is(lastValueRef.current, nextValue)) {
        lastValueRef.current = nextValue;
        setSelected(nextValue);
      }
    }, throttleMs);

    return unsubscribe;
  }, [selector, throttleMs]);

  return selected;
}
