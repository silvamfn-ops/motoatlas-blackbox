/**
 * MotoAtlas 3 — Copiloto de Voz Prioritário para Intercomunicador Bluetooth (Fase 5 — Secção 2.2)
 *
 * Premissas Inegociáveis cumpridas:
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8:
 *   * Desbloqueio obrigatório de `window.speechSynthesis` e `AudioContext` no primeiro toque de ecrã;
 *   * Seleção resiliente de voz `pt-PT` com fallback seguro.
 * - Fila com prioridades estritas: `CRITICAL` > `MANEUVER` > `INFO`.
 * - Expiração automática por distância (`validUntilDistance`): descarta instruções
 *   ultrapassadas antes da síntese quando o canal de áudio liberta.
 * - Pré-aquecimento Bluetooth configurável (`250 ms` | `400 ms` | `600 ms`) antes de
 *   `window.speechSynthesis` + cooldown mínimo de `1.5s` (`1500 ms`) entre frases.
 * - Dicionário natural em Português de Portugal (estilo Waze) com supressão de repetição
 *   de nomes de via quando o motociclista permanece na mesma estrada (ex.: IC19).
 * - Emissão de eventos estruturados compatíveis com `appAlerts` do `MotoAtlasBlackBoxLog v3.0` (Secção 3).
 */

import type { ManeuverType } from './navigationEngine';

export type IntercomAlertPriority = 'CRITICAL' | 'MANEUVER' | 'INFO';

export type BluetoothPrewarmDurationMs = 250 | 400 | 600;

export type BlackBoxAlertType =
  | 'RADAR_FIXED'
  | 'RADAR_MOBILE'
  | 'RADAR_AVERAGE_SPEED'
  | 'BLACK_SPOT_ANSR'
  | 'SPEED_LIMIT_EXCEEDED'
  | 'NAVIGATION_MANEUVER'
  | 'ROUTE_RECALCULATED'
  | 'SYSTEM_INFO';

/**
 * Evento estruturado compatível com `appAlerts` do schema `MotoAtlasBlackBoxLog v3.0` (Secção 3).
 */
export interface BlackBoxSpokenAlertEvent {
  timestamp: string;
  type: BlackBoxAlertType;
  severity: IntercomAlertPriority;
  lat: number;
  lon: number;
  speedAtAlertKmh: number;
  speedLimitKmh: number | null;
  spokenText: string;
}

export interface EnqueueVoicePromptOptions {
  id?: string;
  priority: IntercomAlertPriority;
  alertType: BlackBoxAlertType;
  spokenText: string;
  /**
   * Distância acumulada na rota (ou distância restante até ao ponto do evento, em metros)
   * até à qual este aviso permanece válido. Se o condutor ultrapassar `validUntilDistance`,
   * a mensagem é descartada imediatamente.
   */
  validUntilDistance?: number;
  /** Tempo máximo de validade opcional em ms (fallback para modo Free-Ride sem polilinha) */
  ttlMs?: number;
  /** Telemetria instantânea para carimbar o evento em `appAlerts` */
  telemetryContext?: {
    lat: number;
    lon: number;
    speedAtAlertKmh: number;
    speedLimitKmh?: number | null;
  };
}

interface QueuedVoiceItem extends Required<Pick<EnqueueVoicePromptOptions, 'id' | 'priority' | 'alertType' | 'spokenText'>> {
  enqueuedAtMs: number;
  expiresAtMs: number;
  validUntilDistance?: number;
  telemetryContext: {
    lat: number;
    lon: number;
    speedAtAlertKmh: number;
    speedLimitKmh: number | null;
  };
}

export type SpokenAlertEventListener = (event: BlackBoxSpokenAlertEvent) => void;

const PRIORITY_WEIGHT: Record<IntercomAlertPriority, number> = {
  CRITICAL: 3,
  MANEUVER: 2,
  INFO: 1,
};

/** Cooldown mínimo obrigatório entre frases para intercomunicadores Bluetooth (1.5 segundos) */
export const MIN_INTERCOM_COOLDOWN_MS = 1500;
/** Duração padrão de pré-aquecimento Bluetooth (400 ms) */
export const DEFAULT_BLUETOOTH_PREWARM_MS: BluetoothPrewarmDurationMs = 400;

const ORDINAL_EXIT_PT: Record<number, string> = {
  1: 'primeira',
  2: 'segunda',
  3: 'terceira',
  4: 'quarta',
  5: 'quinta',
  6: 'sexta',
};

/**
 * Formata distâncias de forma natural para fala em Português de Portugal.
 */
export function formatDistanceForSpeechPt(distanceMeters: number): string {
  const d = Math.max(0, Math.round(distanceMeters));
  if (d < 40) return 'agora';
  if (d < 100) return `a ${Math.round(d / 10) * 10} metros`;
  if (d < 950) return `em ${Math.round(d / 50) * 50} metros`;
  if (d < 1250) return 'a um quilómetro';
  const km = (d / 1000).toFixed(1).replace('.0', '').replace('.', ' vírgula ');
  return `a ${km} quilómetros`;
}

/**
 * Dicionário natural estilo Waze em Português de Portugal (PT-PT) para manobras de navegação.
 * Omite o nome da via quando `suppressRoadName` é verdadeiro (ex.: permanência na IC19).
 */
export function buildWazeStyleManeuverPhrasePt(params: {
  maneuverType: ManeuverType;
  distanceMeters: number;
  roadName?: string;
  roundaboutExit?: number;
  suppressRoadName?: boolean;
}): string {
  const {
    maneuverType,
    distanceMeters,
    roadName,
    roundaboutExit,
    suppressRoadName = false,
  } = params;

  const distPrefix = formatDistanceForSpeechPt(distanceMeters);
  const cleanRoad = !suppressRoadName && roadName ? roadName.trim() : '';
  const ontoRoadSuffix = cleanRoad ? ` para a ${cleanRoad}` : '';

  if (maneuverType === 'ARRIVE') {
    return distanceMeters <= 40
      ? 'Chegaste ao teu destino.'
      : `${distPrefix}, vais chegar ao teu destino.`;
  }

  if (maneuverType === 'ROUNDABOUT') {
    const exitOrdinal =
      roundaboutExit && ORDINAL_EXIT_PT[roundaboutExit]
        ? `na ${ORDINAL_EXIT_PT[roundaboutExit]} saída`
        : 'na saída indicada';
    return distanceMeters <= 40
      ? `Na rotunda, sai ${exitOrdinal}${ontoRoadSuffix}.`
      : `${distPrefix}, na rotunda, sai ${exitOrdinal}${ontoRoadSuffix}.`;
  }

  const actionMap: Record<Exclude<ManeuverType, 'ARRIVE' | 'ROUNDABOUT'>, string> = {
    DEPART: 'Arranca e segue em frente',
    STRAIGHT: 'Segue em frente',
    SLIGHT_LEFT: 'Mantém-te ligeiramente à esquerda',
    TURN_LEFT: 'Vira à esquerda',
    SHARP_LEFT: 'Vira fechado à esquerda',
    SLIGHT_RIGHT: 'Mantém-te ligeiramente à direita',
    TURN_RIGHT: 'Vira à direita',
    SHARP_RIGHT: 'Vira fechado à direita',
    UTURN: 'Faz inversão de marcha quando for seguro',
    EXIT_RIGHT: 'Sai à direita',
    EXIT_LEFT: 'Sai à esquerda',
    MERGE: 'Entra na via',
  };

  const actionText = actionMap[maneuverType] || 'Segue em frente';
  if (distanceMeters <= 40) {
    return `${actionText}${ontoRoadSuffix}.`;
  }
  return `${distPrefix}, ${actionText.charAt(0).toLowerCase()}${actionText.slice(1)}${ontoRoadSuffix}.`;
}

/**
 * Dicionário natural estilo Waze em Português de Portugal (PT-PT) para alertas críticos e trânsito.
 */
export function buildWazeStyleAlertPhrasePt(params: {
  type: BlackBoxAlertType;
  distanceMeters?: number;
  speedLimitKmh?: number | null;
}): string {
  const { type, distanceMeters, speedLimitKmh } = params;
  const distPart =
    typeof distanceMeters === 'number' && distanceMeters > 30
      ? ` a ${Math.round(distanceMeters / 50) * 50} metros`
      : '';
  const limitPart =
    typeof speedLimitKmh === 'number' && speedLimitKmh > 0
      ? `. Limite de ${Math.round(speedLimitKmh)} quilómetros por hora`
      : '';

  switch (type) {
    case 'RADAR_FIXED':
      return `Atenção, radar fixo${distPart}${limitPart}.`;
    case 'RADAR_MOBILE':
      return `Atenção, possível radar móvel${distPart}${limitPart}.`;
    case 'RADAR_AVERAGE_SPEED':
      return `Atenção, zona de radar de velocidade média${distPart}${limitPart}.`;
    case 'BLACK_SPOT_ANSR':
      return `Cuidado, ponto negro de sinistralidade${distPart}. Reduz a velocidade.`;
    case 'SPEED_LIMIT_EXCEEDED':
      return typeof speedLimitKmh === 'number' && speedLimitKmh > 0
        ? `Estás acima do limite de ${Math.round(speedLimitKmh)}.`
        : 'Reduz a velocidade.';
    case 'ROUTE_RECALCULATED':
      return 'A recalcular percurso.';
    default:
      return 'Aviso de navegação.';
  }
}

export class IntercomAudioService {
  private queue: QueuedVoiceItem[] = [];
  private isUnlocked: boolean = false;
  private isMuted: boolean = false;
  private isSpeakingOrPrewarming: boolean = false;
  private lastFinishedSpeechAtMs: number = 0;
  private prewarmDurationMs: BluetoothPrewarmDurationMs = DEFAULT_BLUETOOTH_PREWARM_MS;
  private currentRouteProgressMeters: number = 0;
  private latestTelemetry = {
    lat: 0,
    lon: 0,
    speedAtAlertKmh: 0,
    speedLimitKmh: null as number | null,
  };
  private audioCtx: AudioContext | null = null;
  private processTimerId: number | null = null;
  private alertListeners: Set<SpokenAlertEventListener> = new Set();
  private recordedAlerts: BlackBoxSpokenAlertEvent[] = [];
  private unlockBoundHandler: (() => void) | null = null;

  constructor() {
    this.installFirstTouchUnlockListeners();
  }

  /**
   * Regista listeners globais para desbloquear áudio e `speechSynthesis`
   * no primeiro toque de ecrã (obrigatório no Safari / WebKit iOS 15.8.8).
   */
  public installFirstTouchUnlockListeners(): void {
    if (typeof window === 'undefined' || this.unlockBoundHandler) return;

    this.unlockBoundHandler = () => {
      this.unlockAudio();
      if (this.isUnlocked && this.unlockBoundHandler) {
        window.removeEventListener('touchstart', this.unlockBoundHandler);
        window.removeEventListener('pointerdown', this.unlockBoundHandler);
        window.removeEventListener('click', this.unlockBoundHandler);
        this.unlockBoundHandler = null;
      }
    };

    window.addEventListener('touchstart', this.unlockBoundHandler, { passive: true });
    window.addEventListener('pointerdown', this.unlockBoundHandler, { passive: true });
    window.addEventListener('click', this.unlockBoundHandler, { passive: true });
  }

  /**
   * Desbloqueia explicitamente o canal de áudio WebKit (`AudioContext` + `speechSynthesis`)
   * após interação do utilizador no iOS 15.8.8.
   */
  public unlockAudio(): boolean {
    if (typeof window === 'undefined') return false;

    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;

      if (AudioContextCtor && !this.audioCtx) {
        this.audioCtx = new AudioContextCtor();
      }

      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }

      // Emite pulso silencioso de 1 frame para acordar o canal de áudio WebKit
      if (this.audioCtx) {
        const buffer = this.audioCtx.createBuffer(1, 1, 22050);
        const source = this.audioCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(this.audioCtx.destination);
        source.start(0);
      }

      if ('speechSynthesis' in window) {
        const primeUtterance = new SpeechSynthesisUtterance('');
        primeUtterance.volume = 0;
        primeUtterance.lang = 'pt-PT';
        window.speechSynthesis.speak(primeUtterance);
      }

      this.isUnlocked = true;
      this.scheduleQueueProcessing(0);
      return true;
    } catch {
      return false;
    }
  }

  public isAudioUnlocked(): boolean {
    return this.isUnlocked;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignora
      }
      this.queue = [];
      this.isSpeakingOrPrewarming = false;
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  /**
   * Configura o tempo de pré-aquecimento Bluetooth (250 ms, 400 ms ou 600 ms).
   */
  public setPrewarmDurationMs(durationMs: BluetoothPrewarmDurationMs): void {
    if (durationMs === 250 || durationMs === 400 || durationMs === 600) {
      this.prewarmDurationMs = durationMs;
    }
  }

  public getPrewarmDurationMs(): BluetoothPrewarmDurationMs {
    return this.prewarmDurationMs;
  }

  /**
   * Atualiza a posição acumulada atual na rota e a telemetria instantânea
   * para expirar automaticamente mensagens com `validUntilDistance` ultrapassado.
   */
  public updateTelemetryAndProgress(params: {
    routeProgressMeters: number;
    lat: number;
    lon: number;
    speedAtAlertKmh: number;
    speedLimitKmh?: number | null;
  }): void {
    this.currentRouteProgressMeters = params.routeProgressMeters;
    this.latestTelemetry = {
      lat: params.lat,
      lon: params.lon,
      speedAtAlertKmh: params.speedAtAlertKmh,
      speedLimitKmh: params.speedLimitKmh ?? null,
    };
    this.purgeExpiredItems();
  }

  /**
   * Subscreve eventos estruturados compatíveis com `appAlerts` do `MotoAtlasBlackBoxLog v3.0`.
   */
  public subscribeAppAlerts(listener: SpokenAlertEventListener): () => void {
    this.alertListeners.add(listener);
    return () => {
      this.alertListeners.delete(listener);
    };
  }

  /**
   * Devolve cópia dos eventos falados registados na sessão atual para gravação na Caixa Negra.
   */
  public getRecordedAppAlerts(): BlackBoxSpokenAlertEvent[] {
    return [...this.recordedAlerts];
  }

  public clearRecordedAppAlerts(): void {
    this.recordedAlerts = [];
  }

  /**
   * Adiciona um comando/aviso à fila prioritária (`CRITICAL` > `MANEUVER` > `INFO`).
   * - Se chegar um aviso `CRITICAL` enquanto uma frase `INFO` está a ser falada,
   *   interrompe imediatamente a frase de baixa prioridade.
   * - Evita duplicados idênticos seguidos na fila.
   */
  public enqueue(options: EnqueueVoicePromptOptions): string {
    const cleanText = options.spokenText.trim();
    const id =
      options.id ||
      `voice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (!cleanText || this.isMuted) {
      return id;
    }

    const nowMs = Date.now();
    const ttlMs = options.ttlMs ?? (options.priority === 'CRITICAL' ? 12000 : 8000);

    const item: QueuedVoiceItem = {
      id,
      priority: options.priority,
      alertType: options.alertType,
      spokenText: cleanText,
      enqueuedAtMs: nowMs,
      expiresAtMs: nowMs + ttlMs,
      validUntilDistance: options.validUntilDistance,
      telemetryContext: {
        lat: options.telemetryContext?.lat ?? this.latestTelemetry.lat,
        lon: options.telemetryContext?.lon ?? this.latestTelemetry.lon,
        speedAtAlertKmh:
          options.telemetryContext?.speedAtAlertKmh ??
          this.latestTelemetry.speedAtAlertKmh,
        speedLimitKmh:
          options.telemetryContext?.speedLimitKmh ??
          this.latestTelemetry.speedLimitKmh,
      },
    };

    // Descarta imediatamente se já nasceu expirado pela distância
    if (this.isItemExpired(item, nowMs)) {
      return id;
    }

    // Remove duplicado pendente com o mesmo texto ou mesmo ID
    this.queue = this.queue.filter(
      (existing) =>
        existing.id !== item.id && existing.spokenText !== item.spokenText
    );

    this.queue.push(item);
    this.sortQueueByPriority();

    // Preempção imediata se entrar alerta CRITICAL e houver speech não crítico em curso
    if (
      item.priority === 'CRITICAL' &&
      this.isSpeakingOrPrewarming &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignora
      }
      this.isSpeakingOrPrewarming = false;
    }

    this.scheduleQueueProcessing(0);
    return id;
  }

  private sortQueueByPriority(): void {
    this.queue.sort((a, b) => {
      const pDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      if (pDiff !== 0) return pDiff;
      return a.enqueuedAtMs - b.enqueuedAtMs;
    });
  }

  private isItemExpired(item: QueuedVoiceItem, nowMs: number): boolean {
    if (nowMs > item.expiresAtMs) return true;
    if (
      typeof item.validUntilDistance === 'number' &&
      Number.isFinite(item.validUntilDistance) &&
      this.currentRouteProgressMeters > item.validUntilDistance
    ) {
      return true;
    }
    return false;
  }

  private purgeExpiredItems(): void {
    const nowMs = Date.now();
    this.queue = this.queue.filter((item) => !this.isItemExpired(item, nowMs));
  }

  private scheduleQueueProcessing(delayMs: number): void {
    if (typeof window === 'undefined') return;
    if (this.processTimerId !== null) {
      window.clearTimeout(this.processTimerId);
      this.processTimerId = null;
    }
    this.processTimerId = window.setTimeout(() => {
      this.processTimerId = null;
      this.processNextItem();
    }, Math.max(0, delayMs));
  }

  private processNextItem(): void {
    if (this.isMuted || this.isSpeakingOrPrewarming) return;

    this.purgeExpiredItems();
    if (this.queue.length === 0) return;

    const nowMs = Date.now();
    const elapsedSinceLastSpeech = nowMs - this.lastFinishedSpeechAtMs;

    // Respeita o cooldown mínimo de 1.5s entre frases (exceto preempção CRITICAL urgente)
    const nextPeek = this.queue[0];
    if (
      this.lastFinishedSpeechAtMs > 0 &&
      elapsedSinceLastSpeech < MIN_INTERCOM_COOLDOWN_MS &&
      nextPeek.priority !== 'CRITICAL'
    ) {
      this.scheduleQueueProcessing(
        MIN_INTERCOM_COOLDOWN_MS - elapsedSinceLastSpeech
      );
      return;
    }

    const nextItem = this.queue.shift();
    if (!nextItem) return;

    // Verifica novamente TTL no instante exato em que o canal liberta
    if (this.isItemExpired(nextItem, Date.now())) {
      this.scheduleQueueProcessing(0);
      return;
    }

    this.speakWithBluetoothPrewarm(nextItem);
  }

  /**
   * Executa o pré-aquecimento Bluetooth (250 / 400 / 600 ms) antes de disparar
   * `window.speechSynthesis` e emite o evento estruturado `BlackBoxSpokenAlertEvent`.
   */
  private speakWithBluetoothPrewarm(item: QueuedVoiceItem): void {
    if (typeof window === 'undefined') return;

    this.isSpeakingOrPrewarming = true;

    // Pulso silencioso suave no AudioContext para acordar o perfil HFP/A2DP do intercomunicador
    this.triggerSilentBluetoothWakePulse(this.prewarmDurationMs);

    window.setTimeout(() => {
      // Volta a validar se a instrução não expirou durante o buffer de pré-aquecimento
      if (this.isMuted || this.isItemExpired(item, Date.now())) {
        this.isSpeakingOrPrewarming = false;
        this.scheduleQueueProcessing(0);
        return;
      }

      // Emite evento estruturado compatível com `appAlerts` do `MotoAtlasBlackBoxLog v3.0`
      const alertEvent: BlackBoxSpokenAlertEvent = {
        timestamp: new Date().toISOString(),
        type: item.alertType,
        severity: item.priority,
        lat: item.telemetryContext.lat,
        lon: item.telemetryContext.lon,
        speedAtAlertKmh:
          Math.round(item.telemetryContext.speedAtAlertKmh * 10) / 10,
        speedLimitKmh: item.telemetryContext.speedLimitKmh,
        spokenText: item.spokenText,
      };
      this.emitSpokenAlertEvent(alertEvent);

      if (!('speechSynthesis' in window)) {
        this.isSpeakingOrPrewarming = false;
        this.lastFinishedSpeechAtMs = Date.now();
        this.scheduleQueueProcessing(MIN_INTERCOM_COOLDOWN_MS);
        return;
      }

      try {
        const utterance = new SpeechSynthesisUtterance(item.spokenText);
        utterance.lang = 'pt-PT';
        utterance.rate = 1.02;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;

        const ptVoice = this.selectPortugueseVoice();
        if (ptVoice) {
          utterance.voice = ptVoice;
        }

        let finalized = false;
        const finalizeSpeech = () => {
          if (finalized) return;
          finalized = true;
          this.isSpeakingOrPrewarming = false;
          this.lastFinishedSpeechAtMs = Date.now();
          this.scheduleQueueProcessing(MIN_INTERCOM_COOLDOWN_MS);
        };

        utterance.onend = finalizeSpeech;
        utterance.onerror = finalizeSpeech;

        // Salvaguarda para Safari iOS 15.8.8 caso `onend` não dispare em frases longas
        const safetyTimeoutMs = Math.max(
          3500,
          item.spokenText.length * 95 + 1500
        );
        window.setTimeout(finalizeSpeech, safetyTimeoutMs);

        window.speechSynthesis.speak(utterance);
      } catch {
        this.isSpeakingOrPrewarming = false;
        this.lastFinishedSpeechAtMs = Date.now();
        this.scheduleQueueProcessing(MIN_INTERCOM_COOLDOWN_MS);
      }
    }, this.prewarmDurationMs);
  }

  private triggerSilentBluetoothWakePulse(durationMs: number): void {
    try {
      if (!this.audioCtx) return;
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      // Ganho praticamente inaudível (0.0001) apenas para manter o canal Bluetooth ativo
      gain.gain.value = 0.0001;
      osc.frequency.value = 220;
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      const now = this.audioCtx.currentTime;
      osc.start(now);
      osc.stop(now + durationMs / 1000);
    } catch {
      // ignora se AudioContext não estiver disponível
    }
  }

  private selectPortugueseVoice(): SpeechSynthesisVoice | null {
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return null;
      return (
        voices.find((v) => v.lang.toLowerCase() === 'pt-pt') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('pt')) ||
        null
      );
    } catch {
      return null;
    }
  }

  private emitSpokenAlertEvent(event: BlackBoxSpokenAlertEvent): void {
    this.recordedAlerts.push(event);
    this.alertListeners.forEach((listener) => {
      try {
        listener(event);
      } catch {
        // Isola erros de subscritores
      }
    });
  }
}

/** Instância singleton do copiloto de voz Bluetooth */
export const intercomAudioService = new IntercomAudioService();
