/**
 * MotoAtlas 3 — Hook Screen Wake Lock com Fallback Silencioso iOS 15.8.8 (Etapa 5C)
 *
 * - Mantém o ecrã ativo durante a condução através da Screen Wake Lock API (`navigator.wakeLock`);
 * - Reacquire automaticamente o bloqueio quando a PWA regressa ao primeiro plano (`visibilitychange`);
 * - Fallback completamente silencioso no Safari / WebKit iOS 15.8.8 (onde `navigator.wakeLock`
 *   não existe nativamente), evitando exceções não tratadas.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
  removeEventListener?: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

export interface UseWakeLockOptions {
  /** Ativa o pedido automático de Wake Lock enquanto montado (default: true) */
  enabled?: boolean;
}

export interface UseWakeLockResult {
  /** Indica se a API Screen Wake Lock é suportada pelo browser atual */
  isSupported: boolean;
  /** Indica se o bloqueio de ecrã está atualmente ativo */
  isActive: boolean;
  /** Solicita manualmente o Wake Lock */
  requestWakeLock: () => Promise<boolean>;
  /** Liberta manualmente o Wake Lock */
  releaseWakeLock: () => Promise<void>;
}

export function useWakeLock(
  options: UseWakeLockOptions = {}
): UseWakeLockResult {
  const { enabled = true } = options;

  const isSupported =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as unknown as NavigatorWithWakeLock).wakeLock?.request);

  const [isActive, setIsActive] = useState<boolean>(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const enabledRef = useRef<boolean>(enabled);
  enabledRef.current = enabled;

  const releaseWakeLock = useCallback(async (): Promise<void> => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    setIsActive(false);

    if (!sentinel) return;
    try {
      if (!sentinel.released) {
        await sentinel.release();
      }
    } catch {
      // Fallback silencioso
    }
  }, []);

  const requestWakeLock = useCallback(async (): Promise<boolean> => {
    if (!enabledRef.current || typeof navigator === 'undefined') {
      return false;
    }

    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') {
      // Safari iOS 15.8.8: API indisponível — falha silenciosamente sem erro
      setIsActive(false);
      return false;
    }

    try {
      if (sentinelRef.current && !sentinelRef.current.released) {
        setIsActive(true);
        return true;
      }

      const sentinel = await nav.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setIsActive(true);

      const handleRelease = () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
        }
        setIsActive(false);
      };

      sentinel.addEventListener?.('release', handleRelease);
      return true;
    } catch {
      // Pode falhar se bateria estiver muito fraca ou página oculta; ignora silenciosamente
      setIsActive(false);
      return false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      void releaseWakeLock();
      return;
    }

    void requestWakeLock();

    const handleVisibilityChange = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        enabledRef.current
      ) {
        void requestWakeLock();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      void releaseWakeLock();
    };
  }, [enabled, requestWakeLock, releaseWakeLock]);

  return {
    isSupported,
    isActive,
    requestWakeLock,
    releaseWakeLock,
  };
}

export default useWakeLock;
