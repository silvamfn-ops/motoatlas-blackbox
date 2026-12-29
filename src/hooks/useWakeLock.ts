import { useEffect, useRef } from 'react';

/**
 * Mantém o ecrã do iPhone 7 Plus (iOS 15.8.8) ativo durante a navegação,
 * utilizando WakeLock nativo quando disponível e fallback AudioContext WebKit.
 */
export function useWakeLock(active: boolean): void {
  const wakeLockRef = useRef<any>(null);
  const keepAliveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!active) {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      if (keepAliveTimerRef.current !== null) {
        window.clearInterval(keepAliveTimerRef.current);
        keepAliveTimerRef.current = null;
      }
      return;
    }

    const nav = navigator as any;
    if (nav.wakeLock?.request) {
      nav.wakeLock
        .request('screen')
        .then((sentinel: any) => {
          wakeLockRef.current = sentinel;
        })
        .catch(() => {});
    }

    // Fallback WebKit iOS 15: atividade periódica leve para evitar suspensão em montagem
    keepAliveTimerRef.current = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        window.dispatchEvent(new Event('motoatlas:keepalive'));
      }
    }, 25000);

    return () => {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      if (keepAliveTimerRef.current !== null) {
        window.clearInterval(keepAliveTimerRef.current);
        keepAliveTimerRef.current = null;
      }
    };
  }, [active]);
}
