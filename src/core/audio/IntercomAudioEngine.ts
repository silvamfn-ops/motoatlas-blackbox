// src/core/audio/IntercomAudioEngine.ts
import { rideStore } from '../../store/rideStore';

export enum AudioPriority {
  CRITICAL = 100,
  MANEUVER = 80,
  COPILOT_AI = 50,
  INFO = 20,
}

export interface SpeechRequest {
  id: string;
  priority: AudioPriority;
  text: string;
  ttlMs?: number;
  abortBelowDistanceM?: number;
  getCurrentDistanceM?: () => number;
  onStart?: () => void;
  onEnd?: () => void;
}

interface InternalQueueItem extends SpeechRequest {
  createdAt: number;
  expiresAt: number;
}

class IntercomAudioEngine {
  private queue: InternalQueueItem[] = [];
  private isProcessing = false;
  private currentItem: InternalQueueItem | null = null;
  private audioCtx: AudioContext | null = null;
  private ptVoice: SpeechSynthesisVoice | null = null;
  private watchdogTimer: number | null = null;
  private isUnlocked = false;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.loadVoices();
      window.speechSynthesis.onvoiceschanged = () => this.loadVoices();
    }
  }

  public unlockAudioSession(): void {
    if (this.isUnlocked) return;
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass && !this.audioCtx) {
        this.audioCtx = new AudioContextClass();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
      this.playSilentPulse(50);

      if ('speechSynthesis' in window) {
        const silentUtterance = new SpeechSynthesisUtterance(' ');
        silentUtterance.volume = 0;
        window.speechSynthesis.speak(silentUtterance);
      }

      this.loadVoices();
      this.isUnlocked = true;
    } catch (err) {
      console.warn('[IntercomAudioEngine] Aviso ao desbloquear áudio:', err);
    }
  }

  private loadVoices(): void {
    if (!('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;

    this.ptVoice =
      voices.find((v) => v.lang.toLowerCase() === 'pt-pt' && v.localService) ||
      voices.find((v) => v.lang.toLowerCase() === 'pt-pt') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('pt')) ||
      null;
  }

  public enqueue(req: SpeechRequest): void {
    const { settings } = rideStore.getState();
    if (!settings.voiceEnabled || !('speechSynthesis' in window)) return;

    const now = Date.now();
    const normalizedText = this.normalizePortugueseText(req.text);

    if (
      this.currentItem?.id === req.id ||
      this.queue.some((item) => item.id === req.id)
    ) {
      return;
    }

    const item: InternalQueueItem = {
      ...req,
      text: normalizedText,
      createdAt: now,
      expiresAt: now + (req.ttlMs ?? 8000),
    };

    if (
      item.priority === AudioPriority.CRITICAL &&
      this.currentItem &&
      this.currentItem.priority < AudioPriority.CRITICAL
    ) {
      this.abortCurrentSpeech();
    }

    this.queue.push(item);
    this.queue.sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);

    this.processNext();
  }

  public purgeStaleItems(): void {
    const now = Date.now();
    this.queue = this.queue.filter((item) => !this.isItemObsolete(item, now));

    if (this.currentItem && this.isItemObsolete(this.currentItem, now)) {
      this.abortCurrentSpeech();
    }
  }

  public clearAll(): void {
    this.queue = [];
    this.abortCurrentSpeech();
  }

  private isItemObsolete(item: InternalQueueItem, now: number): boolean {
    if (now > item.expiresAt) return true;
    if (
      item.abortBelowDistanceM !== undefined &&
      typeof item.getCurrentDistanceM === 'function'
    ) {
      const dist = item.getCurrentDistanceM();
      if (dist < item.abortBelowDistanceM) {
        return true;
      }
    }
    return false;
  }

  private async processNext(): Promise<void> {
    if (this.isProcessing) return;

    this.purgeStaleItems();
    const next = this.queue.shift();
    if (!next) return;

    this.isProcessing = true;
    this.currentItem = next;

    const { settings } = rideStore.getState();

    if (settings.bluetoothPreWarmMs > 0) {
      await this.playSilentPulse(settings.bluetoothPreWarmMs);
    }

    if (this.isItemObsolete(next, Date.now())) {
      this.finishCurrentItem();
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(next.text);
      if (this.ptVoice) {
        utterance.voice = this.ptVoice;
      }
      utterance.lang = 'pt-PT';
      utterance.volume = settings.voiceVolume;
      utterance.rate = 1.06;
      utterance.pitch = 1.0;

      const maxDurationMs = Math.min(10000, Math.max(3500, next.text.length * 120 + 2500));
      this.watchdogTimer = window.setTimeout(() => {
        window.speechSynthesis.cancel();
        this.finishCurrentItem();
      }, maxDurationMs);

      utterance.onstart = () => {
        next.onStart?.();
      };

      utterance.onend = () => {
        next.onEnd?.();
        this.finishCurrentItem();
      };

      utterance.onerror = () => {
        this.finishCurrentItem();
      };

      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      this.finishCurrentItem();
    }
  }

  private finishCurrentItem(): void {
    if (this.watchdogTimer !== null) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    this.currentItem = null;
    this.isProcessing = false;
    window.setTimeout(() => this.processNext(), 150);
  }

  private abortCurrentSpeech(): void {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.finishCurrentItem();
  }

  private playSilentPulse(durationMs: number): Promise<void> {
    return new Promise((resolve) => {
      try {
        if (!this.audioCtx) {
          resolve();
          return;
        }
        if (this.audioCtx.state === 'suspended') {
          this.audioCtx.resume();
        }
        const oscillator = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        gain.gain.value = 0.0005;
        oscillator.frequency.value = 220;
        oscillator.connect(gain);
        gain.connect(this.audioCtx.destination);

        oscillator.start();
        window.setTimeout(() => {
          try {
            oscillator.stop();
            oscillator.disconnect();
            gain.disconnect();
          } catch {
            // Ignora
          }
          resolve();
        }, durationMs);
      } catch {
        resolve();
      }
    });
  }

  private normalizePortugueseText(raw: string): string {
    return raw
      .replace(/\bAv\.\s*/gi, 'Avenida ')
      .replace(/\bR\.\s*/gi, 'Rua ')
      .replace(/\bTv\.\s*/gi, 'Travessa ')
      .replace(/\bPct\.\s*/gi, 'Praceta ')
      .replace(/\bRot\.\s*/gi, 'Rotunda ')
      .replace(/\bIC(\d+)\b/gi, 'I C $1')
      .replace(/\bIP(\d+)\b/gi, 'I P $1')
      .replace(/\bEN(\d+)\b/gi, 'Nacional $1')
      .replace(/\bN(\d+)\b/gi, 'Nacional $1')
      .replace(/\bA(\d+)\b/gi, 'A $1')
      .replace(/\b(\d+)\s*m\b/gi, '$1 metros')
      .replace(/\b(\d+)\s*km\b/gi, '$1 quilómetros')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

export const intercomAudioEngine = new IntercomAudioEngine();
