import { CopilotTelemetryInput } from '../safety/copilotSafetyService';

export interface LiveEnvironmentSnapshot {
  fetchedAt: number;
  traffic: CopilotTelemetryInput['transito'];
  weather: CopilotTelemetryInput['meteorologia'];
}

const DEFAULT_SNAPSHOT: LiveEnvironmentSnapshot = {
  fetchedAt: 0,
  traffic: {
    nivel: 'Fluido',
    via_cortada: false,
    distancia_evento_m: null,
  },
  weather: {
    condicao: 'Limpo',
    vento_rajada_kmh: 0,
    precipitacao_mm: 0,
    distancia_frente_m: null,
  },
};

const CACHE_TTL_MS = 120_000;

class LiveEnvironmentService {
  private cache: LiveEnvironmentSnapshot = { ...DEFAULT_SNAPSHOT };
  private inflight: Promise<LiveEnvironmentSnapshot> | null = null;

  public getCached(): LiveEnvironmentSnapshot {
    return this.cache;
  }

  public async refreshIfStale(lat: number, lon: number, nowMs = Date.now()): Promise<LiveEnvironmentSnapshot> {
    if (nowMs - this.cache.fetchedAt < CACHE_TTL_MS) {
      return this.cache;
    }
    if (this.inflight) {
      return this.inflight;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return this.cache;
    }

    this.inflight = this.fetchRemote(lat, lon, nowMs).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetchRemote(lat: number, lon: number, nowMs: number): Promise<LiveEnvironmentSnapshot> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 3500) : null;

    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
        `&current=precipitation,wind_gusts_10m,weather_code&timezone=auto`;
      const res = await fetch(url, { signal: controller?.signal });
      if (!res.ok) {
        return this.cache;
      }
      const data = (await res.json()) as {
        current?: {
          precipitation?: number;
          wind_gusts_10m?: number;
          weather_code?: number;
        };
      };
      const cur = data.current;
      const precip = typeof cur?.precipitation === 'number' ? cur.precipitation : 0;
      const gust = typeof cur?.wind_gusts_10m === 'number' ? cur.wind_gusts_10m : 0;
      const code = typeof cur?.weather_code === 'number' ? cur.weather_code : 0;

      let condicao: CopilotTelemetryInput['meteorologia']['condicao'] = 'Limpo';
      if (code === 45 || code === 48) {
        condicao = 'Nevoeiro';
      } else if (precip >= 4 || code >= 65) {
        condicao = 'Chuva Forte';
      } else if (precip > 0.2 || (code >= 51 && code <= 63)) {
        condicao = 'Chuva';
      } else if (gust >= 45) {
        condicao = 'Vento Forte';
      }

      this.cache = {
        fetchedAt: nowMs,
        traffic: { ...this.cache.traffic },
        weather: {
          condicao,
          vento_rajada_kmh: Math.round(gust),
          precipitacao_mm: Number(precip.toFixed(1)),
          distancia_frente_m: condicao === 'Limpo' ? null : 300,
        },
      };
      return this.cache;
    } catch {
      return this.cache;
    } finally {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    }
  }
}

export const liveEnvironmentService = new LiveEnvironmentService();
