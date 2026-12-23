export enum AlertPriority {
  CRITICAL_SPEED_EXCESS = 4, // Excesso de velocidade em radar / média / limite crítico
  RADAR_AHEAD = 3,           // Aproximação de radar dentro do limite
  TURN_MANEUVER = 2,         // Instrução de navegação
  INFO = 1,                  // Informações gerais (autonomia, clima, etc.)
}

export type RadarType = 'FIXED' | 'AVERAGE_START' | 'AVERAGE_ONGOING' | 'MOBILE' | 'RED_LIGHT';

export interface RadarAlertPayload {
  radarId: string;
  radarType: RadarType;
  distanceMeters: number;
  speedLimit: number;
  currentSpeed: number;
  currentAverageSpeed?: number; // Aplicável apenas a AVERAGE_ONGOING
}

interface QueuedSpeechItem {
  id: string;
  text: string;
  priority: AlertPriority;
  rate: number;
  timestamp: number;
  isRadar: boolean;
  radarId?: string;
  speedLimit?: number;
  isExcess?: boolean;
}

export class TTSAlertManager {
  private queue: QueuedSpeechItem[] = [];
  private isSpeaking: boolean = false;
  private currentItem: QueuedSpeechItem | null = null;
  private ptVoice: SpeechSynthesisVoice | null = null;

  // Controlo de Anti-Spam e Cooldowns
  private lastRadarSpokenAt: number = 0;
  private lastSpokenRadarLimit: number | null = null;
  private announcedRadarIds: Set<string> = new Set();
  private lastAvgOngoingWarningAt: number = 0;

  // Constantes de calibração
  private readonly RADAR_COOLDOWN_MS = 8000;          // 8 segundos entre radares
  private readonly AVG_ONGOING_COOLDOWN_MS = 25000;   // 25 segundos entre avisos de média alta
  private readonly EXCESS_MARGIN_KMH = 3;             // Tolerância antes de tom imperativo
  private readonly MAX_QUEUE_AGE_MS = 6000;           // Descarta avisos obsoletos em fila

  constructor() {
    this.initVoice();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = () => this.initVoice();
    }
  }

  /**
   * Seleciona a melhor voz PT-PT disponível (Joana/Cristiano no iOS, etc.)
   */
  private initVoice(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    this.ptVoice =
      voices.find((v) => v.lang === 'pt-PT' && v.localService) ||
      voices.find((v) => v.lang === 'pt-PT') ||
      voices.find((v) => v.lang.startsWith('pt')) ||
      null;
  }

  /**
   * Limpa o histórico de radares anunciados (ex.: ao iniciar nova rota ou após afastar-se)
   */
  public clearAnnouncedRadar(radarId: string): void {
    this.announcedRadarIds.delete(radarId);
  }

  public resetSession(): void {
    this.queue = [];
    this.announcedRadarIds.clear();
    this.lastRadarSpokenAt = 0;
    this.lastSpokenRadarLimit = null;
    this.lastAvgOngoingWarningAt = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isSpeaking = false;
    this.currentItem = null;
  }

  /**
   * Ponto de entrada principal para alertas de Radar (Fixo, Vel. Média, Móvel)
   */
  public notifyRadar(payload: RadarAlertPayload): void {
    const now = Date.now();
    const { radarId, radarType, distanceMeters, speedLimit, currentSpeed, currentAverageSpeed } = payload;

    // 1. Caso especial: Aviso contínuo dentro de troço de Velocidade Média
    if (radarType === 'AVERAGE_ONGOING') {
      if (!currentAverageSpeed || currentAverageSpeed <= speedLimit) return;
      if (now - this.lastAvgOngoingWarningAt < this.AVG_ONGOING_COOLDOWN_MS) return;

      this.lastAvgOngoingWarningAt = now;
      const text = this.buildRadarPhrase(payload, true);
      this.enqueue(
        {
          id: `avg_${radarId}_${now}`,
          text,
          priority: AlertPriority.CRITICAL_SPEED_EXCESS,
          rate: 1.15,
          timestamp: now,
          isRadar: true,
          radarId,
          speedLimit,
          isExcess: true,
        },
        true // Pode interromper fala não-crítica
      );
      return;
    }

    // 2. Evita repetir o mesmo radar na mesma aproximação
    if (this.announcedRadarIds.has(radarId)) {
      return;
    }

    const isExcess = currentSpeed > speedLimit + this.EXCESS_MARGIN_KMH;
    const timeSinceLastRadar = now - this.lastRadarSpokenAt;

    // 3. Regra de Cooldown Global de 8s com exceção de segurança crítica
    const isMoreRestrictiveAndOverLimit =
      isExcess &&
      this.lastSpokenRadarLimit !== null &&
      speedLimit < this.lastSpokenRadarLimit;

    if (timeSinceLastRadar < this.RADAR_COOLDOWN_MS && !isMoreRestrictiveAndOverLimit) {
      // Ignora rajada de radares secundários dentro da janela de 8s
      return;
    }

    // Marca radar como anunciado e atualiza estado
    this.announcedRadarIds.add(radarId);
    this.lastRadarSpokenAt = now;
    this.lastSpokenRadarLimit = speedLimit;

    const text = this.buildRadarPhrase(payload, isExcess);
    const priority = isExcess ? AlertPriority.CRITICAL_SPEED_EXCESS : AlertPriority.RADAR_AHEAD;
    const rate = isExcess ? 1.15 : 1.05;

    this.enqueue(
      {
        id: `radar_${radarId}`,
        text,
        priority,
        rate,
        timestamp: now,
        isRadar: true,
        radarId,
        speedLimit,
        isExcess,
      },
      isMoreRestrictiveAndOverLimit || isExcess
    );
  }

  /**
   * Ponto de entrada para manobras de navegação ou informação geral
   */
  public notifyNavigation(text: string, priority: AlertPriority = AlertPriority.TURN_MANEUVER): void {
    const sanitized = this.sanitizePhonetics(text);
    this.enqueue(
      {
        id: `nav_${Date.now()}`,
        text: sanitized,
        priority,
        rate: 1.05,
        timestamp: Date.now(),
        isRadar: false,
      },
      false
    );
  }

  /**
   * Constrói a frase telegráfica estilo cockpit
   */
  private buildRadarPhrase(payload: RadarAlertPayload, isExcess: boolean): string {
    const { radarType, distanceMeters, speedLimit, currentAverageSpeed } = payload;
    const distText = this.formatDistancePT(distanceMeters);
    const limitInt = Math.round(speedLimit);

    if (radarType === 'AVERAGE_ONGOING' && currentAverageSpeed) {
      const avgInt = Math.round(currentAverageSpeed);
      return `Média atual a ${avgInt}. Reduz para ${limitInt}.`;
    }

    if (isExcess) {
      const prefix = radarType === 'AVERAGE_START' ? 'Velocidade média' : 'Radar';
      return `${prefix} a ${distText}! Reduz para ${limitInt}.`;
    }

    // Dentro do limite (informativo conciso)
    switch (radarType) {
      case 'AVERAGE_START':
        return `Velocidade média a ${distText}, limite ${limitInt}.`;
      case 'MOBILE':
        return `Possível radar móvel a ${distText}, limite ${limitInt}.`;
      case 'RED_LIGHT':
        return `Radar de semáforo a ${distText}, limite ${limitInt}.`;
      case 'FIXED':
      default:
        return `Radar fixo a ${distText}, limite ${limitInt}.`;
    }
  }

  /**
   * Formatação fonética natural de distâncias em PT-PT
   */
  private formatDistancePT(meters: number): string {
    if (meters >= 950) {
      const km = Math.round((meters / 1000) * 10) / 10;
      if (km === 1) return '1 quilómetro';
      return `${km.toString().replace('.', ' vírgula ')} quilómetros`;
    }
    // Arredonda à dezena ou cinquentena mais próxima para leitura limpa
    const rounded = meters >= 200 ? Math.round(meters / 50) * 50 : Math.round(meters / 10) * 10;
    return `${rounded} metros`;
  }

  /**
   * Remove abreviaturas técnicas e símbolos problemáticos para TTS PT-PT
   */
  private sanitizePhonetics(raw: string): string {
    return raw
      .replace(/km\/h/gi, '')
      .replace(/PT_FIXO/gi, 'radar fixo')
      .replace(/\bAv\.\s*/gi, 'Avenida ')
      .replace(/\bR\.\s*/gi, 'Rua ')
      .replace(/\bIC(\d+)/gi, 'I C $1')
      .replace(/\bIP(\d+)/gi, 'I P $1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Gere a fila com prioridades e preempção (interrupção)
   */
  private enqueue(item: QueuedSpeechItem, forcePreempt: boolean): void {
    // Se for crítico/mais restritivo e estiver algo menos prioritário a tocar, interrompe já
    if (forcePreempt && this.isSpeaking && this.currentItem) {
      if (item.priority >= this.currentItem.priority) {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
        this.isSpeaking = false;
        this.currentItem = null;
        this.queue.unshift(item);
        this.processQueue();
        return;
      }
    }

    this.queue.push(item);
    // Ordena por prioridade (descendente) e antiguidade (ascendente)
    this.queue.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.timestamp - b.timestamp;
    });

    if (!this.isSpeaking) {
      this.processQueue();
    }
  }

  private processQueue(): void {
    if (this.isSpeaking || this.queue.length === 0) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const now = Date.now();
    // Descarta mensagens que ficaram retidas demasiado tempo na fila
    while (this.queue.length > 0 && now - this.queue[0].timestamp > this.MAX_QUEUE_AGE_MS) {
      this.queue.shift();
    }

    const next = this.queue.shift();
    if (!next) return;

    this.isSpeaking = true;
    this.currentItem = next;

    const utterance = new SpeechSynthesisUtterance(next.text);
    if (this.ptVoice) utterance.voice = this.ptVoice;
    utterance.lang = 'pt-PT';
    utterance.rate = next.rate;
    utterance.pitch = next.isExcess ? 1.05 : 1.0;
    utterance.volume = 1.0;

    // Salvaguarda para bug conhecido do iOS Safari onde onend pode falhar em suspensões
    const fallbackTimer = window.setTimeout(() => {
      if (this.currentItem?.id === next.id) {
        this.isSpeaking = false;
        this.currentItem = null;
        this.processQueue();
      }
    }, Math.max(3000, next.text.length * 85));

    utterance.onend = () => {
      window.clearTimeout(fallbackTimer);
      this.isSpeaking = false;
      this.currentItem = null;
      this.processQueue();
    };

    utterance.onerror = () => {
      window.clearTimeout(fallbackTimer);
      this.isSpeaking = false;
      this.currentItem = null;
      this.processQueue();
    };

    window.speechSynthesis.speak(utterance);
  }
}

export const ttsAlertManager = new TTSAlertManager();
export default TTSAlertManager;
