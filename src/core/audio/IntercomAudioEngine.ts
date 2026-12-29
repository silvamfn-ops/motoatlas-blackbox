import { rideStore } from '../../store/rideStore';
import { telemetryBus } from '../../store/telemetryBus';

export type AudioPriority = 1 | 2 | 3 | 4;

export interface QueuedSpeechItem {
  id: string;
  priority: AudioPriority;
  text: string;
  createdAt: number;
  expiresAt: number;
  maneuverIndex?: number;
  minValidDistanceM?: number;
  onSpoken?: (text: string) => void;
}

class IntercomAudioEngine {
  private queue: QueuedSpeechItem[] = [];
  private isSpeaking = false;
  private currentItem: QueuedSpeechItem | null = null;
  private lastSpokenAt = 0;
  private watchdogTimer: number | null = null;
  private audioCtx: AudioContext | null = null;
  private preferredVoice: SpeechSynthesisVoice | null = null;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.loadPortugueseVoice();
      window.speechSynthesis.onvoiceschanged = () => this.loadPortugueseVoice();
    }
  }

  private loadPortugueseVoice(): void {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;

    this.preferredVoice =
      voices.find((v) => v.lang.toLowerCase() === 'pt-pt' && v.localService) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('pt-pt')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('pt')) ||
      null;
  }

  public unlockAudioSession(): void {
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!this.audioCtx && AudioContextClass) {
        this.audioCtx = new AudioContextClass();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }

      if ('speechSynthesis' in window) {
        const silentUtterance = new SpeechSynthesisUtterance('');
        silentUtterance.volume = 0;
        window.speechSynthesis.speak(silentUtterance);
      }
    } catch (e) {
      console.warn('[IntercomAudio] iOS unlock warning:', e);
    }
  }

  public enqueue(item: Omit<QueuedSpeechItem, 'createdAt'>): void {
    const { muted } = rideStore.getState().audioSettings;
    if (muted || !('speechSynthesis' in window)) return;

    const now = Date.now();
    if (item.expiresAt <= now) return;
    if (this.queue.some((q) => q.id === item.id)) return;

    const fullItem: QueuedSpeechItem = {
      ...item,
      createdAt: now,
    };

    if (this.isSpeaking && this.currentItem && fullItem.priority < this.currentItem.priority) {
      this.interruptCurrent();
    }

    this.queue.push(fullItem);
    this.queue.sort((a, b) => a.priority - b.priority || a.createdAt - b.createdAt);

    if (!this.isSpeaking) {
      this.processNext();
    }
  }

  public cancelManeuverAudio(maneuverIndex: number): void {
    this.queue = this.queue.filter((item) => item.maneuverIndex !== maneuverIndex);
    if (this.isSpeaking && this.currentItem?.maneuverIndex === maneuverIndex) {
      this.interruptCurrent();
    }
  }

  public clearAll(): void {
    this.queue = [];
    this.interruptCurrent();
  }

  private interruptCurrent(): void {
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
    this.isSpeaking = false;
    this.currentItem = null;
  }

  private isItemStillValid(item: QueuedSpeechItem): boolean {
    const now = Date.now();
    if (now > item.expiresAt) return false;

    const store = rideStore.getState();
    const telemetry = telemetryBus.getLatest();

    if (item.maneuverIndex !== undefined && item.maneuverIndex !== store.currentManeuverIndex) {
      return false;
    }

    if (
      item.minValidDistanceM !== undefined &&
      telemetry.distanceToNextManeuverM < item.minValidDistanceM
    ) {
      return false;
    }

    return true;
  }

  private async preWarmBluetoothChannel(): Promise<void> {
    const { bluetoothPreWarmMs } = rideStore.getState().audioSettings;
    const idleMs = Date.now() - this.lastSpokenAt;

    if (bluetoothPreWarmMs <= 0 || idleMs < 4000) return;

    try {
      if (this.audioCtx) {
        if (this.audioCtx.state === 'suspended') {
          await this.audioCtx.resume();
        }
        const oscillator = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        gain.gain.value = 0.0001;
        oscillator.connect(gain);
        gain.connect(this.audioCtx.destination);
        oscillator.start();
        oscillator.stop(this.audioCtx.currentTime + bluetoothPreWarmMs / 1000);
      }
    } catch {
      // Fallback
    }

    await new Promise((resolve) => window.setTimeout(resolve, bluetoothPreWarmMs));
  }

  private async processNext(): Promise<void> {
    if (this.isSpeaking) return;

    let nextItem: QueuedSpeechItem | undefined;
    while (this.queue.length > 0) {
      const candidate = this.queue.shift()!;
      if (this.isItemStillValid(candidate)) {
        nextItem = candidate;
        break;
      }
    }

    if (!nextItem) return;

    this.isSpeaking = true;
    this.currentItem = nextItem;

    await this.preWarmBluetoothChannel();

    if (!this.isItemStillValid(nextItem)) {
      this.isSpeaking = false;
      this.currentItem = null;
      this.processNext();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(nextItem.text);
    utterance.lang = 'pt-PT';
    utterance.rate = rideStore.getState().audioSettings.voiceRate;
    utterance.pitch = 1.0;
    if (this.preferredVoice) {
      utterance.voice = this.preferredVoice;
    }

    const finishUtterance = () => {
      if (this.watchdogTimer !== null) {
        window.clearTimeout(this.watchdogTimer);
        this.watchdogTimer = null;
      }
      this.lastSpokenAt = Date.now();
      const finishedItem = this.currentItem;
      this.isSpeaking = false;
      this.currentItem = null;

      if (finishedItem?.onSpoken) {
        finishedItem.onSpoken(finishedItem.text);
      }

      window.setTimeout(() => this.processNext(), 250);
    };

    utterance.onend = finishUtterance;
    utterance.onerror = finishUtterance;

    const wordCount = nextItem.text.split(/\s+/).length;
    const maxDurationMs = Math.max(3000, wordCount * 480 + 1800);
    this.watchdogTimer = window.setTimeout(finishUtterance, maxDurationMs);

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      finishUtterance();
    }
  }
}

export const intercomAudioEngine = new IntercomAudioEngine();
