/**
 * MotoAtlas 3 — Hook de Sensores Inerciais iOS 15.8.8 (Etapa 5C)
 *
 * - Lê `DeviceOrientationEvent` e `DeviceMotionEvent` com suporte explícito ao fluxo
 *   de permissão `requestPermission()` exigido pelo Safari / WebKit no iOS 15.8.8;
 * - Fallback silencioso quando os sensores não estão disponíveis (desktop) ou quando
 *   a permissão é recusada pelo utilizador;
 * - Calcula o ângulo de inclinação lateral (`leanAngleDeg`) descontando o offset de
 *   calibração 0° (`zeroRollOffsetDeg` / `leanAngleOffsetDeg`), picos máximos à esquerda
 *   (`maxLeanLeftDeg`) e direita (`maxLeanRightDeg`), e acelerações longitudinais/laterais
 *   (`accelLongG`, `accelLatG`) com filtragem exponencial suave.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { getAppSettings } from '../db/localDatabase';

export type InertialPermissionState =
  | 'UNKNOWN'
  | 'PROMPT_REQUIRED'
  | 'GRANTED'
  | 'DENIED'
  | 'UNSUPPORTED';

export interface InertialTelemetryState {
  /** Ângulo de inclinação lateral atual em graus (- esquerda, + direita), já calibrado */
  leanAngleDeg: number;
  /** Pico máximo de inclinação para a esquerda (valor positivo em graus, ex.: 34.2) */
  maxLeanLeftDeg: number;
  /** Pico máximo de inclinação para a direita (valor positivo em graus, ex.: 36.8) */
  maxLeanRightDeg: number;
  /** Aceleração longitudinal em G (+ aceleração, - travagem) */
  accelLongG: number;
  /** Aceleração lateral em G */
  accelLatG: number;
  /** Offset 0° ativo aplicado ao cálculo */
  appliedZeroOffsetDeg: number;
  /** Estado atual da permissão iOS 15.8.8 */
  permissionState: InertialPermissionState;
  /** Indica se já foram recebidas leituras reais do hardware */
  isReceivingData: boolean;
}

export interface UseInertialSensorsOptions {
  /** Ativa/desativa a escuta dos sensores (default: true) */
  enabled?: boolean;
  /** Offset manual opcional em graus (se omitido, carrega de `localDatabase.ts`) */
  zeroOffsetDeg?: number;
  /** Fator de suavização exponencial [0.05..1.0] (default: 0.25) */
  smoothingFactor?: number;
}

export interface UseInertialSensorsResult extends InertialTelemetryState {
  /** Solicita permissão de sensores no iOS 15.8.8 (deve ser chamado num gesto de toque) */
  requestSensorPermission: () => Promise<boolean>;
  /** Define a posição atual da mota como novo zero (0°) em memória */
  calibrateCurrentAsZero: () => number;
  /** Repõe os picos máximos de inclinação esquerda/direita */
  resetPeakLeanAngles: () => void;
}

interface DeviceMotionEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const GRAVITY_MS2 = 9.80665;
const MAX_PLAUSIBLE_LEAN_DEG = 68;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Deteta o ângulo de orientação atual do ecrã (0° Retrato, 90°/-90° Paisagem)
 * de forma compatível com Safari iOS 15.8.8 (`window.orientation` legado + ScreenOrientation).
 */
function getViewportRotationDeg(): number {
  if (typeof window === 'undefined') return 0;
  if (
    window.screen &&
    window.screen.orientation &&
    typeof window.screen.orientation.angle === 'number'
  ) {
    return window.screen.orientation.angle;
  }
  const legacyOrientation = (window as unknown as { orientation?: number })
    .orientation;
  return typeof legacyOrientation === 'number' ? legacyOrientation : 0;
}

export function useInertialSensors(
  options: UseInertialSensorsOptions = {}
): UseInertialSensorsResult {
  const {
    enabled = true,
    zeroOffsetDeg,
    smoothingFactor = 0.25,
  } = options;

  const [permissionState, setPermissionState] =
    useState<InertialPermissionState>(() => {
      if (typeof window === 'undefined') return 'UNSUPPORTED';
      const hasOrientation = 'DeviceOrientationEvent' in window;
      const hasMotion = 'DeviceMotionEvent' in window;
      if (!hasOrientation && !hasMotion) return 'UNSUPPORTED';

      const motionCtor =
        window.DeviceMotionEvent as unknown as DeviceMotionEventWithPermission;
      const orientCtor =
        window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;

      if (
        typeof motionCtor?.requestPermission === 'function' ||
        typeof orientCtor?.requestPermission === 'function'
      ) {
        return 'PROMPT_REQUIRED';
      }
      return 'GRANTED';
    });

  const [appliedOffsetDeg, setAppliedOffsetDeg] = useState<number>(
    zeroOffsetDeg ?? 0
  );
  const [telemetry, setTelemetry] = useState<
    Omit<InertialTelemetryState, 'appliedZeroOffsetDeg' | 'permissionState'>
  >({
    leanAngleDeg: 0,
    maxLeanLeftDeg: 0,
    maxLeanRightDeg: 0,
    accelLongG: 0,
    accelLatG: 0,
    isReceivingData: false,
  });

  const rawRollRef = useRef<number>(0);
  const offsetRef = useRef<number>(zeroOffsetDeg ?? 0);
  const smoothLeanRef = useRef<number>(0);
  const smoothLongGRef = useRef<number>(0);
  const smoothLatGRef = useRef<number>(0);
  const maxLeftRef = useRef<number>(0);
  const maxRightRef = useRef<number>(0);
  const hasDataRef = useRef<boolean>(false);

  // Sincroniza offset externo ou carrega calibração guardada nas definições
  useEffect(() => {
    if (typeof zeroOffsetDeg === 'number' && Number.isFinite(zeroOffsetDeg)) {
      offsetRef.current = zeroOffsetDeg;
      setAppliedOffsetDeg(zeroOffsetDeg);
      return;
    }

    let mounted = true;
    getAppSettings()
      .then((settings) => {
        if (!mounted) return;
        const savedOffset =
          settings.app.sensorCalibration.zeroRollOffsetDeg ??
          settings.app.sensorCalibration.leanAngleOffsetDeg ??
          0;
        offsetRef.current = savedOffset;
        setAppliedOffsetDeg(savedOffset);
      })
      .catch(() => {
        // fallback silencioso se IndexedDB ainda não estiver pronto
      });

    return () => {
      mounted = false;
    };
  }, [zeroOffsetDeg]);

  /**
   * Solicita explicitamente permissão aos sensores de movimento/orientação no iOS 15.8.8.
   * Deve ser invocado dentro de um handler de interação do utilizador (`onClick` / `onTouchStart`).
   */
  const requestSensorPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') {
      setPermissionState('UNSUPPORTED');
      return false;
    }

    const motionCtor =
      window.DeviceMotionEvent as unknown as DeviceMotionEventWithPermission;
    const orientCtor =
      window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;

    try {
      let granted = true;

      if (typeof orientCtor?.requestPermission === 'function') {
        const res = await orientCtor.requestPermission();
        if (res !== 'granted') granted = false;
      }

      if (typeof motionCtor?.requestPermission === 'function') {
        const res = await motionCtor.requestPermission();
        if (res !== 'granted') granted = false;
      }

      setPermissionState(granted ? 'GRANTED' : 'DENIED');
      return granted;
    } catch {
      // No Safari iOS 15.8.8, chamar fora de gesto do utilizador lança erro: mantém PROMPT_REQUIRED
      setPermissionState('PROMPT_REQUIRED');
      return false;
    }
  }, []);

  const calibrateCurrentAsZero = useCallback((): number => {
    const nextOffset = round1(rawRollRef.current);
    offsetRef.current = nextOffset;
    smoothLeanRef.current = 0;
    setAppliedOffsetDeg(nextOffset);
    setTelemetry((prev) => ({
      ...prev,
      leanAngleDeg: 0,
    }));
    return nextOffset;
  }, []);

  const resetPeakLeanAngles = useCallback((): void => {
    maxLeftRef.current = 0;
    maxRightRef.current = 0;
    setTelemetry((prev) => ({
      ...prev,
      maxLeanLeftDeg: 0,
      maxLeanRightDeg: 0,
    }));
  }, []);

  // Subscreve eventos nativos de orientação e movimento quando permitido
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    if (permissionState === 'DENIED' || permissionState === 'UNSUPPORTED') {
      return;
    }

    const alpha = clamp(smoothingFactor, 0.05, 1);

    const handleDeviceOrientation = (event: DeviceOrientationEvent) => {
      const { beta, gamma } = event;
      if (typeof gamma !== 'number' || Number.isNaN(gamma)) return;

      // Se recebemos eventos sem precisar de prompt (Android / iOS sem bloqueio), marca GRANTED
      if (permissionState !== 'GRANTED') {
        setPermissionState('GRANTED');
      }

      const screenRot = getViewportRotationDeg();
      let rawLateralRoll = gamma;

      // Adapta eixo de inclinação lateral quando o iPhone está montado em paisagem
      if (screenRot === 90 && typeof beta === 'number' && !Number.isNaN(beta)) {
        rawLateralRoll = beta;
      } else if (
        (screenRot === -90 || screenRot === 270) &&
        typeof beta === 'number' &&
        !Number.isNaN(beta)
      ) {
        rawLateralRoll = -beta;
      }

      rawRollRef.current = rawLateralRoll;

      const calibrated = clamp(
        rawLateralRoll - offsetRef.current,
        -MAX_PLAUSIBLE_LEAN_DEG,
        MAX_PLAUSIBLE_LEAN_DEG
      );

      smoothLeanRef.current =
        smoothLeanRef.current + alpha * (calibrated - smoothLeanRef.current);

      const roundedLean = round1(smoothLeanRef.current);

      if (roundedLean < 0) {
        const leftAbs = Math.abs(roundedLean);
        if (leftAbs > maxLeftRef.current) {
          maxLeftRef.current = leftAbs;
        }
      } else if (roundedLean > 0) {
        if (roundedLean > maxRightRef.current) {
          maxRightRef.current = roundedLean;
        }
      }

      hasDataRef.current = true;
      setTelemetry((prev) => {
        if (
          prev.isReceivingData &&
          Math.abs(prev.leanAngleDeg - roundedLean) < 0.2 &&
          prev.maxLeanLeftDeg === maxLeftRef.current &&
          prev.maxLeanRightDeg === maxRightRef.current
        ) {
          return prev;
        }
        return {
          ...prev,
          leanAngleDeg: roundedLean,
          maxLeanLeftDeg: round1(maxLeftRef.current),
          maxLeanRightDeg: round1(maxRightRef.current),
          isReceivingData: true,
        };
      });
    };

    const handleDeviceMotion = (event: DeviceMotionEvent) => {
      const acc = event.acceleration ?? event.accelerationIncludingGravity;
      if (!acc) return;

      const ax = typeof acc.x === 'number' && !Number.isNaN(acc.x) ? acc.x : 0;
      const ay = typeof acc.y === 'number' && !Number.isNaN(acc.y) ? acc.y : 0;
      const az = typeof acc.z === 'number' && !Number.isNaN(acc.z) ? acc.z : 0;

      const screenRot = getViewportRotationDeg();
      let rawLatMs2 = ax;
      let rawLongMs2 = event.acceleration ? -az : ay;

      if (screenRot === 90) {
        rawLatMs2 = -ay;
      } else if (screenRot === -90 || screenRot === 270) {
        rawLatMs2 = ay;
      }

      const latG = clamp(rawLatMs2 / GRAVITY_MS2, -2.5, 2.5);
      const longG = clamp(rawLongMs2 / GRAVITY_MS2, -2.5, 2.5);

      smoothLatGRef.current =
        smoothLatGRef.current + alpha * (latG - smoothLatGRef.current);
      smoothLongGRef.current =
        smoothLongGRef.current + alpha * (longG - smoothLongGRef.current);

      const roundedLatG = Math.round(smoothLatGRef.current * 100) / 100;
      const roundedLongG = Math.round(smoothLongGRef.current * 100) / 100;

      hasDataRef.current = true;
      setTelemetry((prev) => {
        if (
          prev.isReceivingData &&
          Math.abs(prev.accelLatG - roundedLatG) < 0.02 &&
          Math.abs(prev.accelLongG - roundedLongG) < 0.02
        ) {
          return prev;
        }
        return {
          ...prev,
          accelLatG: roundedLatG,
          accelLongG: roundedLongG,
          isReceivingData: true,
        };
      });
    };

    window.addEventListener('deviceorientation', handleDeviceOrientation, true);
    window.addEventListener('devicemotion', handleDeviceMotion, true);

    return () => {
      window.removeEventListener(
        'deviceorientation',
        handleDeviceOrientation,
        true
      );
      window.removeEventListener('devicemotion', handleDeviceMotion, true);
    };
  }, [enabled, permissionState, smoothingFactor]);

  return {
    ...telemetry,
    appliedZeroOffsetDeg: appliedOffsetDeg,
    permissionState,
    requestSensorPermission,
    calibrateCurrentAsZero,
    resetPeakLeanAngles,
  };
}

export default useInertialSensors;
