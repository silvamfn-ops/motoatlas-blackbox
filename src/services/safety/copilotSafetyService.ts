import { AudioPriority, intercomAudioEngine } from '../../core/audio/IntercomAudioEngine';
import { rideStore } from '../../store/rideStore';
import { telemetryBus } from '../../store/telemetryBus';
import { ActiveSafetyAlert, RiderProfile } from '../../types/state';

export const COPILOT_SYSTEM_PROMPT = `És o Copiloto IA de segurança do MotoAtlas, otimizado para motociclistas em Portugal (pt-PT).
Recebes um JSON com telemetria, radares, trânsito, vias cortadas, meteorologia e tempo de condução.
Regras estritas:
1. Responde APENAS com uma frase curta, direta e natural estilo Waze (máximo 15 a 18 palavras) em Português de Portugal.
2. Nunca uses saudações, emojis, markdown ou explicações técnicas.
3. Adapta o tom ao perfil: em "URBAN_RIDER" foca-te em margem de filtragem e antecipação; em "TOURING" foca-te em conforto, vento/chuva e pausas.
4. Se não existir risco real ou ação necessária, responde exatamente: SILENT`;

export type SafetyTriggerCategory =
  | 'RADAR_FIXED'
  | 'RADAR_AVERAGE_SPEED'
  | 'ROAD_CLOSED'
  | 'TRAFFIC_HEAVY'
  | 'WEATHER_ADVERSE'
  | 'FATIGUE';

export interface CopilotTelemetryInput {
  perfil_conducao: RiderProfile;
  velocidade_atual_kmh: number;
  limite_via_kmh: number | null;
  tipo_via: 'Urbana' | 'IC / Nacional' | 'Autoestrada';
  transito: {
    nivel: 'Fluido' | 'Moderado' | 'Intenso' | 'Parado';
    via_cortada: boolean;
    motivo_corte?: string;
    distancia_evento_m: number | null;
  };
  radares: {
    id_radar: string | null;
    tipo: 'Nenhum' | 'Fixo' | 'Móvel' | 'Velocidade Média';
    distancia_m: number | null;
    limite_radar_kmh: number | null;
    velocidade_media_trecho_kmh: number | null;
  };
  meteorologia: {
    condicao: 'Limpo' | 'Chuva' | 'Chuva Forte' | 'Vento Forte' | 'Nevoeiro' | 'Piso Escorregadio';
    vento_rajada_kmh: number;
    precipitacao_mm: number;
    distancia_frente_m: number | null;
  };
  tempo_conducao_continua_min: number;
}

export interface BlackboxAlertRecord {
  timestamp: string;
  type: SafetyTriggerCategory;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  lat: number;
  lon: number;
  speedAtAlertKmh: number;
  speedLimitKmh: number | null;
  spokenText: string;
}

type GeminiCallFn = (systemPrompt: string, userJson: string) => Promise<string>;
type AlertLoggedCallback = (record: BlackboxAlertRecord) => void;

const COOLDOWNS_MS: Record<SafetyTriggerCategory, number> = {
  RADAR_FIXED: 45_000,
  RADAR_AVERAGE_SPEED: 30_000,
  ROAD_CLOSED: 60_000,
  TRAFFIC_HEAVY: 120_000,
  WEATHER_ADVERSE: 180_000,
  FATIGUE: 600_000,
};

const FATIGUE_MILESTONES_MIN = [90, 120, 150, 180];

export class CopilotSafetyService {
  private lastTriggerByKey: Map<string, number> = new Map();
  private triggeredFatigueMilestones: Set<number> = new Set();
  private continuousRidingStartMs: number = Date.now();
  private stoppedSinceMs: number | null = null;
  private isEvaluating = false;

  private geminiCaller: GeminiCallFn | null = null;
  private onAlertLogged: AlertLoggedCallback | null = null;

  public configure(options: {
    geminiCaller?: GeminiCallFn;
    onAlertLogged?: AlertLoggedCallback;
  }): void {
    if (options.geminiCaller) this.geminiCaller = options.geminiCaller;
    if (options.onAlertLogged) this.onAlertLogged = options.onAlertLogged;
  }

  public resetSession(): void {
    this.lastTriggerByKey.clear();
    this.triggeredFatigueMilestones.clear();
    this.continuousRidingStartMs = Date.now();
    this.stoppedSinceMs = null;
    this.isEvaluating = false;
  }

  public updateRidingTimer(speedKmh: number, now = Date.now()): number {
    if (speedKmh < 3) {
      if (this.stoppedSinceMs === null) {
        this.stoppedSinceMs = now;
      } else if (now - this.stoppedSinceMs >= 5 * 60 * 1000) {
        this.continuousRidingStartMs = now;
        this.triggeredFatigueMilestones.clear();
      }
    } else {
      if (this.stoppedSinceMs !== null && now - this.stoppedSinceMs >= 5 * 60 * 1000) {
        this.continuousRidingStartMs = now;
        this.triggeredFatigueMilestones.clear();
      }
      this.stoppedSinceMs = null;
    }

    const minutes = Math.floor((now - this.continuousRidingStartMs) / 60000);
    telemetryBus.publish({ continuousRidingMinutes: minutes });
    return minutes;
  }

  public evaluateTrigger(input: CopilotTelemetryInput): {
    shouldTrigger: boolean;
    category?: SafetyTriggerCategory;
    dedupKey?: string;
    priority?: AudioPriority;
    severity?: ActiveSafetyAlert['severity'];
  } {
    const now = Date.now();

    if (
      input.transito.via_cortada &&
      input.transito.distancia_evento_m !== null &&
      input.transito.distancia_evento_m <= 1200
    ) {
      const key = `ROAD_CLOSED_${Math.round(input.transito.distancia_evento_m / 200)}`;
      if (this.canFire('ROAD_CLOSED', key, now)) {
        return {
          shouldTrigger: true,
          category: 'ROAD_CLOSED',
          dedupKey: key,
          priority: 1,
          severity: 'CRITICAL',
        };
      }
    }

    if (
      (input.radares.tipo === 'Fixo' || input.radares.tipo === 'Móvel') &&
      input.radares.distancia_m !== null &&
      input.radares.distancia_m <= 800
    ) {
      const radarId = input.radares.id_radar ?? `pos_${Math.round(input.radares.distancia_m / 100)}`;
      const key = `RADAR_FIXED_${radarId}`;
      if (this.canFire('RADAR_FIXED', key, now)) {
        return {
          shouldTrigger: true,
          category: 'RADAR_FIXED',
          dedupKey: key,
          priority: 1,
          severity: 'CRITICAL',
        };
      }
    }

    if (
      input.radares.tipo === 'Velocidade Média' &&
      input.radares.velocidade_media_trecho_kmh !== null &&
      input.radares.limite_radar_kmh !== null &&
      input.radares.velocidade_media_trecho_kmh >= input.radares.limite_radar_kmh - 2
    ) {
      const key = `RADAR_AVG_${input.radares.id_radar ?? 'zone'}`;
      if (this.canFire('RADAR_AVERAGE_SPEED', key, now)) {
        return {
          shouldTrigger: true,
          category: 'RADAR_AVERAGE_SPEED',
          dedupKey: key,
          priority: 3,
          severity: 'WARNING',
        };
      }
    }

    if (
      (input.transito.nivel === 'Intenso' || input.transito.nivel === 'Parado') &&
      input.transito.distancia_evento_m !== null &&
      input.transito.distancia_evento_m <= 1000
    ) {
      const key = `TRAFFIC_${input.transito.nivel}_${input.tipo_via}`;
      if (this.canFire('TRAFFIC_HEAVY', key, now)) {
        return {
          shouldTrigger: true,
          category: 'TRAFFIC_HEAVY',
          dedupKey: key,
          priority: 3,
          severity: 'WARNING',
        };
      }
    }

    const isAdverseWeather =
      input.meteorologia.condicao !== 'Limpo' ||
      input.meteorologia.vento_rajada_kmh >= 45 ||
      input.meteorologia.precipitacao_mm >= 1.0;

    if (isAdverseWeather) {
      const key = `WEATHER_${input.meteorologia.condicao}`;
      if (this.canFire('WEATHER_ADVERSE', key, now)) {
        return {
          shouldTrigger: true,
          category: 'WEATHER_ADVERSE',
          dedupKey: key,
          priority: 3,
          severity: 'WARNING',
        };
      }
    }

    const reachedMilestone = FATIGUE_MILESTONES_MIN.find(
      (m) => input.tempo_conducao_continua_min >= m && !this.triggeredFatigueMilestones.has(m)
    );
    if (reachedMilestone !== undefined) {
      this.triggeredFatigueMilestones.add(reachedMilestone);
      return {
        shouldTrigger: true,
        category: 'FATIGUE',
        dedupKey: `FATIGUE_${reachedMilestone}`,
        priority: 3,
        severity: 'INFO',
      };
    }

    return { shouldTrigger: false };
  }

  private canFire(category: SafetyTriggerCategory, dedupKey: string, now: number): boolean {
    const last = this.lastTriggerByKey.get(dedupKey) ?? 0;
    return now - last >= COOLDOWNS_MS[category];
  }

  public async processTelemetrySnapshot(input: CopilotTelemetryInput): Promise<void> {
    if (this.isEvaluating) return;

    const decision = this.evaluateTrigger(input);
    if (!decision.shouldTrigger || !decision.category || !decision.dedupKey) {
      return;
    }

    this.isEvaluating = true;
    const now = Date.now();
    this.lastTriggerByKey.set(decision.dedupKey, now);

    try {
      let spokenText = this.buildDeterministicFallbackPhrase(decision.category, input);

      if (decision.category !== 'RADAR_FIXED' && this.geminiCaller) {
        const aiText = await this.callGeminiWithTimeout(
          COPILOT_SYSTEM_PROMPT,
          JSON.stringify(input),
          2200
        );

        if (aiText) {
          const cleaned = aiText.trim().replace(/^["']|["']$/g, '');
          if (cleaned === 'SILENT') return;
          if (cleaned.length > 0 && cleaned.length <= 160) {
            spokenText = cleaned;
          }
        }
      }

      this.dispatchAlert(
        decision.category,
        decision.priority ?? 3,
        decision.severity ?? 'WARNING',
        spokenText,
        input
      );
    } finally {
      this.isEvaluating = false;
    }
  }

  private async callGeminiWithTimeout(
    systemPrompt: string,
    payload: string,
    timeoutMs: number
  ): Promise<string | null> {
    if (!this.geminiCaller) return null;

    try {
      const timeoutPromise = new Promise<null>((resolve) =>
        window.setTimeout(() => resolve(null), timeoutMs)
      );
      return await Promise.race([this.geminiCaller(systemPrompt, payload), timeoutPromise]);
    } catch {
      return null;
    }
  }

  private dispatchAlert(
    category: SafetyTriggerCategory,
    priority: AudioPriority,
    severity: ActiveSafetyAlert['severity'],
    spokenText: string,
    input: CopilotTelemetryInput
  ): void {
    const telemetry = telemetryBus.getLatest();
    const alertId = `safety_${category}_${Date.now()}`;

    rideStore.showSafetyAlert(
      {
        id: alertId,
        severity,
        category: this.mapCategoryToUi(category),
        title: this.getAlertTitle(category, input),
        subtitle: spokenText,
      },
      6500
    );

    intercomAudioEngine.enqueue({
      id: alertId,
      priority,
      text: spokenText,
      expiresAt: Date.now() + (priority === 1 ? 5000 : 8000),
      onSpoken: (finalText) => {
        if (this.onAlertLogged) {
          this.onAlertLogged({
            timestamp: new Date().toISOString(),
            type: category,
            severity,
            lat: telemetry.lat,
            lon: telemetry.lon,
            speedAtAlertKmh: Math.round(telemetry.speedKmh * 10) / 10,
            speedLimitKmh: input.radares.limite_radar_kmh ?? input.limite_via_kmh,
            spokenText: finalText,
          });
        }
      },
    });
  }

  private buildDeterministicFallbackPhrase(
    category: SafetyTriggerCategory,
    input: CopilotTelemetryInput
  ): string {
    switch (category) {
      case 'ROAD_CLOSED': {
        const dist = input.transito.distancia_evento_m ?? 500;
        return `Atenção, via cortada a ${Math.round(dist / 50) * 50} metros à frente.`;
      }
      case 'RADAR_FIXED': {
        const dist = input.radares.distancia_m ?? 400;
        const limit = input.radares.limite_radar_kmh;
        const rounded = Math.max(100, Math.round(dist / 50) * 50);
        return limit
          ? `Atenção, radar a ${rounded} metros. Limite ${limit}.`
          : `Atenção, radar a ${rounded} metros.`;
      }
      case 'RADAR_AVERAGE_SPEED': {
        const avg = Math.round(input.radares.velocidade_media_trecho_kmh ?? 0);
        const limit = input.radares.limite_radar_kmh ?? 100;
        return `Velocidade média a ${avg}, reduz para cumprir o limite de ${limit}.`;
      }
      case 'TRAFFIC_HEAVY': {
        const dist = Math.round((input.transito.distancia_evento_m ?? 500) / 50) * 50;
        return input.perfil_conducao === 'URBAN_RIDER'
          ? `Trânsito ${input.transito.nivel.toLowerCase()} a ${dist} metros, prepara margem de filtragem.`
          : `Atenção, trânsito ${input.transito.nivel.toLowerCase()} a ${dist} metros.`;
      }
      case 'WEATHER_ADVERSE': {
        if (input.meteorologia.condicao === 'Vento Forte' || input.meteorologia.vento_rajada_kmh >= 45) {
          return `Atenção a rajadas de vento lateral de ${Math.round(input.meteorologia.vento_rajada_kmh)} quilómetros por hora.`;
        }
        if (input.meteorologia.condicao === 'Nevoeiro') {
          return 'Nevoeiro à frente, reduz a velocidade e aumenta a distância de segurança.';
        }
        return 'Piso molhado à frente, suaviza a travagem e a inclinação.';
      }
      case 'FATIGUE':
        return `${input.tempo_conducao_continua_min} minutos seguidos em andamento, considera fazer uma pausa curta.`;
    }
  }

  private getAlertTitle(category: SafetyTriggerCategory, input: CopilotTelemetryInput): string {
    switch (category) {
      case 'ROAD_CLOSED':
        return 'VIA CORTADA À FRENTE';
      case 'RADAR_FIXED':
        return `RADAR ${input.radares.limite_radar_kmh ? `${input.radares.limite_radar_kmh} KM/H` : 'À FRENTE'}`;
      case 'RADAR_AVERAGE_SPEED':
        return `VEL. MÉDIA: ${Math.round(input.radares.velocidade_media_trecho_kmh ?? 0)} KM/H`;
      case 'TRAFFIC_HEAVY':
        return `TRÂNSITO ${input.transito.nivel.toUpperCase()}`;
      case 'WEATHER_ADVERSE':
        return `METEO: ${input.meteorologia.condicao.toUpperCase()}`;
      case 'FATIGUE':
        return `PAUSA SUGERIDA (${input.tempo_conducao_continua_min} MIN)`;
    }
  }

  private mapCategoryToUi(category: SafetyTriggerCategory): ActiveSafetyAlert['category'] {
    switch (category) {
      case 'RADAR_FIXED':
        return 'RADAR';
      case 'RADAR_AVERAGE_SPEED':
        return 'AVERAGE_SPEED';
      case 'ROAD_CLOSED':
        return 'ROAD_CLOSED';
      case 'TRAFFIC_HEAVY':
        return 'TRAFFIC';
      case 'WEATHER_ADVERSE':
        return 'WEATHER';
      case 'FATIGUE':
        return 'FATIGUE';
    }
  }
}

export const copilotSafetyService = new CopilotSafetyService();


export function emitBlackspotAlert(params: {
  id: string;
  name: string;
  road: string;
  distanceMeters: number;
  severity: 'HIGH' | 'CRITICAL';
  reason: string;
  speak?: boolean;
}): void {
  const distText =
    params.distanceMeters >= 1000
      ? `${(params.distanceMeters / 1000).toFixed(1)} km`
      : `${Math.max(20, Math.round(params.distanceMeters))} metros`;

  const uiSeverity: ActiveSafetyAlert['severity'] =
    params.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING';

  const alert: Omit<ActiveSafetyAlert, 'expiresAt'> = {
    id: `blackspot_${params.id}`,
    category: 'BLACKSPOT',
    severity: uiSeverity,
    title: `PONTO NEGRO · ${params.road}`,
    subtitle: `${params.name} a ${distText} — ${params.reason}`,
  };

  rideStore.showSafetyAlert(alert, 7500);

  if (params.speak) {
    const audioPriority: AudioPriority = params.severity === 'CRITICAL' ? 1 : 2;
    const now = Date.now();
    intercomAudioEngine.enqueue({
      id: `voice_bs_${params.id}_${Math.floor(now / 30000)}`,
      priority: audioPriority,
      text: `Atenção, ponto negro em ${params.road} a ${distText}. ${params.reason}.`,
      createdAt: now,
      expiresAt: now + 8000,
    });
  }
}
