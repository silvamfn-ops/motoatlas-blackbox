// src/services/weatherService.ts
// Serviço meteorológico em tempo real para motociclismo (Open-Meteo API, sem chave necessária)
// Otimizado para baixo consumo de rede/CPU e compatibilidade total com Safari iOS 15.8.8.

import { calcularDistanciaMetros } from '../data/pontosNegrosPT';

export type WeatherHazardType =
  | 'ICE_RISK'
  | 'STRONG_WIND'
  | 'HEAVY_RAIN'
  | 'SUDDEN_CHANGE';

export type WeatherSeverity = 'NONE' | 'ADVISORY' | 'WARNING' | 'CRITICAL';

export interface WeatherTelemetrySnapshot {
  timestampMs: number;
  lat: number;
  lon: number;
  ambientTempC: number;
  apparentTempC: number;
  humidityPct: number;
  windSpeedKmh: number;
  windGustKmh: number;
  windDirectionDeg: number;
  precipitationMmH: number;
  rainMmH: number;
  weatherCode: number;
  conditionLabel: string;
  shortIcon: string;
  isDay: boolean;
  hazardType: WeatherHazardType | null;
  hazardSeverity: WeatherSeverity;
  hazardTitle: string | null;
  hazardSpokenText: string | null;
}

export interface WeatherAlertEvent {
  id: string;
  hazardType: WeatherHazardType;
  severity: WeatherSeverity;
  title: string;
  spokenText: string;
  timestampMs: number;
  lat: number;
  lon: number;
  ambientTempC: number;
  windGustKmh: number;
  precipitationMmH: number;
}

const WEATHER_CACHE_STORAGE_KEY = 'motoatlas3_weather_cache_v1';
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutos
const CACHE_MIN_DISTANCE_METERS = 5000; // 5 km
const ALERT_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutos por tipo de alerta
const SUDDEN_CHANGE_WINDOW_MS = 15 * 60 * 1000; // Janela de 15 minutos para variações súbitas

interface CachedWeatherEntry {
  fetchedAtMs: number;
  lat: number;
  lon: number;
  snapshot: WeatherTelemetrySnapshot;
}

export function decodeWmoWeatherCode(code: number): {
  label: string;
  icon: string;
  isHeavyPrecip: boolean;
  isPrecipitating: boolean;
} {
  if (code === 0) {
    return { label: 'Céu limpo', icon: '☀️', isHeavyPrecip: false, isPrecipitating: false };
  }
  if (code === 1 || code === 2) {
    return { label: 'Pouco nublado', icon: '⛅', isHeavyPrecip: false, isPrecipitating: false };
  }
  if (code === 3) {
    return { label: 'Nublado', icon: '☁️', isHeavyPrecip: false, isPrecipitating: false };
  }
  if (code === 45 || code === 48) {
    return { label: 'Nevoeiro', icon: '🌫️', isHeavyPrecip: false, isPrecipitating: false };
  }
  if (code >= 51 && code <= 57) {
    return { label: 'Chuvisco', icon: '🌦️', isHeavyPrecip: false, isPrecipitating: true };
  }
  if (code === 61 || code === 63 || code === 80) {
    return { label: 'Chuva moderada', icon: '🌧️', isHeavyPrecip: false, isPrecipitating: true };
  }
  if (code === 65 || code === 66 || code === 67 || code === 81 || code === 82) {
    return { label: 'Chuva intensa', icon: '⛈️', isHeavyPrecip: true, isPrecipitating: true };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { label: 'Neve / Granizo', icon: '❄️', isHeavyPrecip: true, isPrecipitating: true };
  }
  if (code >= 95 && code <= 99) {
    return { label: 'Trovoada forte', icon: '⚡', isHeavyPrecip: true, isPrecipitating: true };
  }
  return { label: 'Variável', icon: '🌤️', isHeavyPrecip: false, isPrecipitating: false };
}

class WeatherService {
  private memoryCache: CachedWeatherEntry | null = null;
  private history: WeatherTelemetrySnapshot[] = [];
  private inFlightPromise: Promise<WeatherTelemetrySnapshot | null> | null = null;
  private lastAlertTimestampByType: Map<WeatherHazardType, number> = new Map();

  constructor() {
    this.loadPersistedCache();
  }

  private loadPersistedCache(): void {
    try {
      const raw = window.localStorage.getItem(WEATHER_CACHE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as CachedWeatherEntry;
      if (
        parsed &&
        typeof parsed.fetchedAtMs === 'number' &&
        parsed.snapshot &&
        Date.now() - parsed.fetchedAtMs < 15 * 60 * 1000
      ) {
        this.memoryCache = parsed;
      }
    } catch {
      // Ignora erros de armazenamento
    }
  }

  private persistCache(entry: CachedWeatherEntry): void {
    try {
      window.localStorage.setItem(WEATHER_CACHE_STORAGE_KEY, JSON.stringify(entry));
    } catch {
      // Ignora erros de quota
    }
  }

  public resetSession(): void {
    this.history = [];
    this.lastAlertTimestampByType.clear();
  }

  public getCachedSnapshot(): WeatherTelemetrySnapshot | null {
    return this.memoryCache?.snapshot ?? null;
  }

  /**
   * Obtém as condições meteorológicas atuais para as coordenadas fornecidas.
   * Reutiliza cache se < 3 minutos e < 5 km de deslocamento.
   */
  public async getWeatherForCoords(
    lat: number,
    lon: number,
    forceRefresh = false
  ): Promise<WeatherTelemetrySnapshot | null> {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return this.memoryCache?.snapshot ?? null;
    }

    const nowMs = Date.now();
    if (!forceRefresh && this.memoryCache) {
      const ageMs = nowMs - this.memoryCache.fetchedAtMs;
      const movedMeters = calcularDistanciaMetros(
        this.memoryCache.lat,
        this.memoryCache.lon,
        lat,
        lon
      );
      if (ageMs < CACHE_TTL_MS && movedMeters < CACHE_MIN_DISTANCE_METERS) {
        return this.memoryCache.snapshot;
      }
    }

    if (this.inFlightPromise) {
      return this.inFlightPromise;
    }

    this.inFlightPromise = this.fetchFromOpenMeteo(lat, lon)
      .catch(() => this.memoryCache?.snapshot ?? null)
      .finally(() => {
        this.inFlightPromise = null;
      });

    return this.inFlightPromise;
  }

  private async fetchFromOpenMeteo(
    lat: number,
    lon: number
  ): Promise<WeatherTelemetrySnapshot | null> {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,is_day` +
      `&wind_speed_unit=kmh&timezone=auto`;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);

    try {
      const response = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!response.ok) {
        return this.memoryCache?.snapshot ?? null;
      }

      const data = await response.json();
      const cur = data?.current;
      if (!cur || typeof cur.temperature_2m !== 'number') {
        return this.memoryCache?.snapshot ?? null;
      }

      const nowMs = Date.now();
      const ambientTempC = Number(cur.temperature_2m);
      const apparentTempC =
        typeof cur.apparent_temperature === 'number'
          ? Number(cur.apparent_temperature)
          : ambientTempC;
      const humidityPct =
        typeof cur.relative_humidity_2m === 'number'
          ? Math.round(cur.relative_humidity_2m)
          : 50;
      const precipitationMmH =
        typeof cur.precipitation === 'number' ? Number(cur.precipitation) : 0;
      const rainMmH = typeof cur.rain === 'number' ? Number(cur.rain) : precipitationMmH;
      const weatherCode = typeof cur.weather_code === 'number' ? Number(cur.weather_code) : 0;
      const windSpeedKmh =
        typeof cur.wind_speed_10m === 'number' ? Math.round(cur.wind_speed_10m) : 0;
      const windGustKmh =
        typeof cur.wind_gusts_10m === 'number'
          ? Math.round(cur.wind_gusts_10m)
          : windSpeedKmh;
      const windDirectionDeg =
        typeof cur.wind_direction_10m === 'number' ? Math.round(cur.wind_direction_10m) : 0;
      const isDay = cur.is_day !== 0;

      const decoded = decodeWmoWeatherCode(weatherCode);

      const evaluated = this.evaluateHazards({
        timestampMs: nowMs,
        ambientTempC,
        humidityPct,
        windSpeedKmh,
        windGustKmh,
        precipitationMmH,
        weatherCode,
        isHeavyPrecip: decoded.isHeavyPrecip,
        isPrecipitating: decoded.isPrecipitating,
      });

      const snapshot: WeatherTelemetrySnapshot = {
        timestampMs: nowMs,
        lat,
        lon,
        ambientTempC,
        apparentTempC,
        humidityPct,
        windSpeedKmh,
        windGustKmh,
        windDirectionDeg,
        precipitationMmH,
        rainMmH,
        weatherCode,
        conditionLabel: decoded.label,
        shortIcon: decoded.icon,
        isDay,
        hazardType: evaluated.hazardType,
        hazardSeverity: evaluated.hazardSeverity,
        hazardTitle: evaluated.hazardTitle,
        hazardSpokenText: evaluated.hazardSpokenText,
      };

      this.history.push(snapshot);
      if (this.history.length > 24) {
        this.history = this.history.slice(-24);
      }

      const entry: CachedWeatherEntry = {
        fetchedAtMs: nowMs,
        lat,
        lon,
        snapshot,
      };
      this.memoryCache = entry;
      this.persistCache(entry);

      return snapshot;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  private evaluateHazards(params: {
    timestampMs: number;
    ambientTempC: number;
    humidityPct: number;
    windSpeedKmh: number;
    windGustKmh: number;
    precipitationMmH: number;
    weatherCode: number;
    isHeavyPrecip: boolean;
    isPrecipitating: boolean;
  }): {
    hazardType: WeatherHazardType | null;
    hazardSeverity: WeatherSeverity;
    hazardTitle: string | null;
    hazardSpokenText: string | null;
  } {
    const {
      timestampMs,
      ambientTempC,
      humidityPct,
      windSpeedKmh,
      windGustKmh,
      precipitationMmH,
      isHeavyPrecip,
      isPrecipitating,
    } = params;

    const roundedTemp = Math.round(ambientTempC);

    // 1. Perigo de Gelo / Geada (Prioridade máxima para motociclistas)
    if (ambientTempC <= 3.0 || (ambientTempC <= 4.0 && humidityPct >= 85)) {
      const isCriticalIce = ambientTempC <= 1.5;
      return {
        hazardType: 'ICE_RISK',
        hazardSeverity: isCriticalIce ? 'CRITICAL' : 'WARNING',
        hazardTitle: `PERIGO DE GELO • ${roundedTemp}°C (${humidityPct}% HR)`,
        hazardSpokenText: `Atenção, perigo de gelo na via. Temperatura ambiente de ${roundedTemp} graus.`,
      };
    }

    // 2. Vento Muito Elevado / Rajadas Laterais
    if (windGustKmh >= 65 || windSpeedKmh >= 45) {
      const isCriticalWind = windGustKmh >= 80 || windSpeedKmh >= 60;
      return {
        hazardType: 'STRONG_WIND',
        hazardSeverity: isCriticalWind ? 'CRITICAL' : 'WARNING',
        hazardTitle: `VENTO FORTE • Rajadas ${windGustKmh} km/h`,
        hazardSpokenText: `Atenção, vento forte com rajadas de ${windGustKmh} quilómetros por hora.`,
      };
    }

    // 3. Chuva Intensa / Trovoada / Granizo
    if (precipitationMmH >= 4.0 || isHeavyPrecip) {
      return {
        hazardType: 'HEAVY_RAIN',
        hazardSeverity: precipitationMmH >= 8.0 ? 'CRITICAL' : 'WARNING',
        hazardTitle: `CHUVA INTENSA • ${precipitationMmH.toFixed(1)} mm/h`,
        hazardSpokenText: `Atenção, chuva intensa e piso escorregadio. Modera a velocidade.`,
      };
    }

    // 4. Mudança Súbita de Condições nos últimos 15 minutos
    const recentBaseline = this.history.find(
      (h) =>
        timestampMs - h.timestampMs <= SUDDEN_CHANGE_WINDOW_MS &&
        timestampMs - h.timestampMs >= 60 * 1000
    );

    if (recentBaseline) {
      const tempDrop = recentBaseline.ambientTempC - ambientTempC;
      const gustJump = windGustKmh - recentBaseline.windGustKmh;
      const startedRainingAbruptly =
        !decodeWmoWeatherCode(recentBaseline.weatherCode).isPrecipitating &&
        recentBaseline.precipitationMmH < 0.2 &&
        (isPrecipitating || precipitationMmH >= 0.8);

      if (tempDrop >= 4.0) {
        return {
          hazardType: 'SUDDEN_CHANGE',
          hazardSeverity: 'WARNING',
          hazardTitle: `QUEDA TÉRMICA SÚBITA • -${tempDrop.toFixed(1)}°C (${roundedTemp}°C)`,
          hazardSpokenText: `Atenção, descida brusca de temperatura para ${roundedTemp} graus.`,
        };
      }

      if (gustJump >= 20 && windGustKmh >= 40) {
        return {
          hazardType: 'SUDDEN_CHANGE',
          hazardSeverity: 'WARNING',
          hazardTitle: `AUMENTO SÚBITO DE VENTO • Rajadas ${windGustKmh} km/h`,
          hazardSpokenText: `Atenção, aumento súbito do vento com rajadas de ${windGustKmh} quilómetros por hora.`,
        };
      }

      if (startedRainingAbruptly) {
        return {
          hazardType: 'SUDDEN_CHANGE',
          hazardSeverity: 'ADVISORY',
          hazardTitle: `INÍCIO DE CHUVA • Piso húmido (${roundedTemp}°C)`,
          hazardSpokenText: `Atenção, início de chuva na zona. Piso potencialmente escorregadio.`,
        };
      }
    }

    return {
      hazardType: null,
      hazardSeverity: 'NONE',
      hazardTitle: null,
      hazardSpokenText: null,
    };
  }

  /**
   * Verifica se o snapshot atual contém um alerta meteorológico elegível para anúncio
   * respeitando o cooldown de 10 minutos por tipo de perigo.
   */
  public consumeTriggerableAlert(
    snapshot: WeatherTelemetrySnapshot | null,
    nowMs = Date.now()
  ): WeatherAlertEvent | null {
    if (
      !snapshot ||
      !snapshot.hazardType ||
      !snapshot.hazardTitle ||
      !snapshot.hazardSpokenText ||
      snapshot.hazardSeverity === 'NONE'
    ) {
      return null;
    }

    const lastSent = this.lastAlertTimestampByType.get(snapshot.hazardType) ?? 0;
    if (nowMs - lastSent < ALERT_COOLDOWN_MS) {
      return null;
    }

    this.lastAlertTimestampByType.set(snapshot.hazardType, nowMs);

    return {
      id: `wx_${snapshot.hazardType}_${Math.floor(nowMs / 1000)}`,
      hazardType: snapshot.hazardType,
      severity: snapshot.hazardSeverity,
      title: snapshot.hazardTitle,
      spokenText: snapshot.hazardSpokenText,
      timestampMs: nowMs,
      lat: snapshot.lat,
      lon: snapshot.lon,
      ambientTempC: snapshot.ambientTempC,
      windGustKmh: snapshot.windGustKmh,
      precipitationMmH: snapshot.precipitationMmH,
    };
  }
}

export const weatherService = new WeatherService();
