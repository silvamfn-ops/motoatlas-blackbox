// src/services/safety/copilotSafetyService.ts
import { AudioPriority, intercomAudioEngine } from '../../core/audio/IntercomAudioEngine';
import { rideStore } from '../../store/rideStore';
import {
  CopilotSafetyAlert,
  RadarProximityAlert,
  RiderProfile,
  TelemetryFrame,
} from '../../types/state';
import { blackboxRecorderService } from '../storage/blackboxRecorderService';

export interface SafetySnapshotInput {
  radar: RadarProximityAlert | null;
  traffic: {
    hasSevereCongestionOrClosure: boolean;
    type: 'CONGESTION' | 'ROAD_CLOSED' | null;
    distanceM: number;
    delayMinutes: number;
    roadName?: string;
  } | null;
  weather: {
    hasAdverseConditionAhead: boolean;
    condition: 'RAIN' | 'STRONG_CROSSWIND' | 'FOG' | 'SLIPPERY' | null;
    distanceKm: number;
    windGustKmh?: number;
  } | null;
}

const FATIGUE_THRESHOLDS_MIN = [90, 120, 150, 180];
const STOP_RESET_DURATION_MS = 5 * 60 * 1000;

const COOLDOWNS_MS = {
  RADAR: 45_000,
  TRAFFIC: 120_000,
  WEATHER: 300_000,
  FATIGUE: 600_000,
};

const COPILOT_SYSTEM_PROMPT = `És um copiloto de segurança para motociclistas em Portugal (estilo Waze).
Recebes um JSON com um evento crítico de segurança.
Responde APENAS com uma frase curta em Português de Portugal (máximo 15 palavras), direta, calma e acionável.
Nunca uses saudações, pontos de exclamação excessivos ou termos técnicos. Se não houver risco real, responde apenas "SILENT".`;

class CopilotSafetyService {
  private lastSpokenTimestamps: Record<string, number> = {};
  private announcedFatigueMarks = new Set<number>();
  private ridingAccumulatedMs = 0;
  private stoppedAccumulatedMs = 0;
  private lastTickTimestamp = 0;
  private isFetchingAI = false;

  public resetSession(): void {
    this.lastSpokenTimestamps = {};
    this.announcedFatigueMarks.clear();
    this.ridingAccumulatedMs = 0;
    this.stoppedAccumulatedMs = 0;
    this.lastTickTimestamp = 0;
  }

  public async evaluate(
    frame: TelemetryFrame,
    env: SafetySnapshotInput,
    geminiApiKey?: string
  ): Promise<void> {
    const now = Date.now();
    this.updateRidingTimers(frame.speedKmh, now);

    const trigger = this.shouldTriggerAI(frame, env, now);
    if (!trigger) return;

    this.lastSpokenTimestamps[trigger.cooldownKey] = now;
    let finalPhrase = trigger.fallbackPhrasePT;

    if (geminiApiKey && navigator.onLine && !this.isFetchingAI) {
      try {
        this.isFetchingAI = true;
        const aiPhrase = await this.queryGeminiLowLatency(geminiApiKey, trigger.payload);
        if (aiPhrase === 'SILENT') return;
        if (aiPhrase && aiPhrase.length > 4 && aiPhrase.length <= 130) {
          finalPhrase = aiPhrase;
        }
      } catch {
        // Fallback determinístico
      } finally {
        this.isFetchingAI = false;
      }
    }

    const alertObj: CopilotSafetyAlert = {
      id: `safety_${now}`,
      category: trigger.category,
      severity: trigger.priority === AudioPriority.CRITICAL ? 'CRITICAL' : 'WARNING',
      title: trigger.title,
      message: finalPhrase,
      timestamp: now,
    };

    rideStore.setState({ activeSafetyAlert: alertObj });

    blackboxRecorderService.logAppAlert({
      timestamp: now,
      category: trigger.category,
      message: finalPhrase,
      lat: frame.snappedLat,
      lon: frame.snappedLon,
      speedKmh: frame.speedKmh,
    });

    intercomAudioEngine.enqueue({
      id: trigger.cooldownKey,
      priority: trigger.priority,
      text: finalPhrase,
      ttlMs: 10_000,
    });

    window.setTimeout(() => {
      if (rideStore.getState().activeSafetyAlert?.id === alertObj.id) {
        rideStore.setState({ activeSafetyAlert: null });
      }
    }, 8000);
  }

  private shouldTriggerAI(
    frame: TelemetryFrame,
    env: SafetySnapshotInput,
    now: number
  ): {
    cooldownKey: string;
    category: CopilotSafetyAlert['category'];
    priority: AudioPriority;
    title: string;
    fallbackPhrasePT: string;
    payload: Record<string, unknown>;
  } | null {
    const profile: RiderProfile = rideStore.getState().riderProfile;

    if (env.radar) {
      if (env.radar.type === 'FIXED' && env.radar.distanceM <= 800) {
        const key = `radar_fixed_${env.radar.id}`;
        if (!this.isInCooldown(key, COOLDOWNS_MS.RADAR, now)) {
          return {
            cooldownKey: key,
            category: 'TRAFFIC',
            priority: AudioPriority.CRITICAL,
            title: `Radar ${env.radar.speedLimitKmh} km/h`,
            fallbackPhrasePT: `Atenção, radar de ${env.radar.speedLimitKmh} quilómetros por hora a ${Math.round(env.radar.distanceM / 50) * 50} metros.`,
            payload: {
              event: 'FIXED_RADAR',
              limit: env.radar.speedLimitKmh,
              distanceM: env.radar.distanceM,
              currentSpeed: Math.round(frame.speedKmh),
            },
          };
        }
      }

      if (
        env.radar.type === 'AVERAGE_SPEED' &&
        env.radar.currentAverageKmh !== undefined &&
        env.radar.currentAverageKmh >= env.radar.speedLimitKmh - 2
      ) {
        const key = `radar_avg_${env.radar.id}`;
        if (!this.isInCooldown(key, COOLDOWNS_MS.RADAR, now)) {
          return {
            cooldownKey: key,
            category: 'TRAFFIC',
            priority: AudioPriority.CRITICAL,
            title: `Vel. Média ${Math.round(env.radar.currentAverageKmh)} km/h`,
            fallbackPhrasePT: `Troço de velocidade média a ${env.radar.speedLimitKmh}. Reduz ligeiramente o ritmo.`,
            payload: {
              event: 'AVERAGE_SPEED_ZONE',
              limit: env.radar.speedLimitKmh,
              measuredAverage: Math.round(env.radar.currentAverageKmh),
            },
          };
        }
      }
    }

    if (env.traffic?.hasSevereCongestionOrClosure && env.traffic.distanceM <= 1000) {
      const isClosed = env.traffic.type === 'ROAD_CLOSED';
      const key = `traffic_${env.traffic.type}_${env.traffic.roadName ?? 'via'}`;
      if (!this.isInCooldown(key, COOLDOWNS_MS.TRAFFIC, now)) {
        const fallback = isClosed
          ? `Via cortada a ${Math.round(env.traffic.distanceM / 100) * 100} metros. Prepara desvio.`
          : profile === 'URBAN_RIDER'
          ? `Trânsito parado a ${Math.round(env.traffic.distanceM / 100) * 100} metros. Atenção redobrada na filtragem.`
          : `Retenção severa à frente a ${Math.round(env.traffic.distanceM / 100) * 100} metros.`;

        return {
          cooldownKey: key,
          category: isClosed ? 'ROAD_CLOSED' : 'TRAFFIC',
          priority: isClosed ? AudioPriority.CRITICAL : AudioPriority.COPILOT_AI,
          title: isClosed ? 'Via Cortada à Frente' : 'Trânsito Intenso',
          fallbackPhrasePT: fallback,
          payload: {
            event: env.traffic.type,
            distanceM: env.traffic.distanceM,
            riderProfile: profile,
            speedKmh: Math.round(frame.speedKmh),
          },
        };
      }
    }

    if (env.weather?.hasAdverseConditionAhead && env.weather.condition) {
      const key = `weather_${env.weather.condition}`;
      if (!this.isInCooldown(key, COOLDOWNS_MS.WEATHER, now)) {
        const mapWeatherPT: Record<string, string> = {
          RAIN: 'Chuva prevista nos próximos quilómetros. Suaviza a travagem.',
          STRONG_CROSSWIND: 'Rajadas de vento lateral fortes à frente. Mantém firmeza no guiador.',
          FOG: 'Nevoeiro denso à frente. Reduz a velocidade e aumenta a distância.',
          SLIPPERY: 'Piso escorregadio sinalizado à frente. Evita inclinações bruscas.',
        };
        return {
          cooldownKey: key,
          category: 'WEATHER',
          priority: AudioPriority.COPILOT_AI,
          title: 'Alerta Meteorológico',
          fallbackPhrasePT: mapWeatherPT[env.weather.condition] ?? 'Condições adversas à frente.',
          payload: {
            event: 'ADVERSE_WEATHER',
            condition: env.weather.condition,
            windGustKmh: env.weather.windGustKmh,
            distanceKm: env.weather.distanceKm,
          },
        };
      }
    }

    const continuousMinutes = Math.floor(this.ridingAccumulatedMs / 60_000);
    for (const mark of FATIGUE_THRESHOLDS_MIN) {
      if (continuousMinutes >= mark && !this.announcedFatigueMarks.has(mark)) {
        this.announcedFatigueMarks.add(mark);
        const key = `fatigue_${mark}`;
        return {
          cooldownKey: key,
          category: 'FATIGUE',
          priority: AudioPriority.COPILOT_AI,
          title: `${mark} min de condução`,
          fallbackPhrasePT: `Já conduzes há ${mark} minutos seguidos. Considera fazer uma pausa breve.`,
          payload: { event: 'FATIGUE_CHECK', continuousMinutes: mark, riderProfile: profile },
        };
      }
    }

    return null;
  }

  private updateRidingTimers(speedKmh: number, now: number): void {
    if (this.lastTickTimestamp === 0) {
      this.lastTickTimestamp = now;
      return;
    }
    const deltaMs = Math.min(5000, now - this.lastTickTimestamp);
    this.lastTickTimestamp = now;

    if (speedKmh > 5) {
      this.ridingAccumulatedMs += deltaMs;
      this.stoppedAccumulatedMs = 0;
    } else {
      this.stoppedAccumulatedMs += deltaMs;
      if (this.stoppedAccumulatedMs >= STOP_RESET_DURATION_MS) {
        this.ridingAccumulatedMs = 0;
        this.announcedFatigueMarks.clear();
      }
    }

    const mins = Math.floor(this.ridingAccumulatedMs / 60_000);
    if (rideStore.getState().continuousRidingMinutes !== mins) {
      rideStore.setState({ continuousRidingMinutes: mins });
    }
  }

  private isInCooldown(key: string, cooldownMs: number, now: number): boolean {
    const last = this.lastSpokenTimestamps[key];
    return last !== undefined && now - last < cooldownMs;
  }

  private async queryGeminiLowLatency(
    apiKey: string,
    payload: Record<string, unknown>
  ): Promise<string> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 2200);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: COPILOT_SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 45,
            },
          }),
        }
      );

      if (!response.ok) return '';
      const data = await response.json();
      const text: string = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      return text.replace(/["\n\r]/g, '').trim();
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const copilotSafetyService = new CopilotSafetyService();
