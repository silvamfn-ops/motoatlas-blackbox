import {
  PONTOS_NEGROS_ANSR,
  calcularBearingGraus,
  calcularDistanciaMetros,
  type PontoNegroANSR,
} from '../data/pontosNegrosPT';
import {
  RADARES_SINCRO_PT,
  carregarCacheRadaresOSM,
  type RadarSINCRO,
} from '../data/radaresPT';
import type { IncidenteTransito } from './trafficService';
import {
  weatherService,
  type WeatherAlertEvent,
  type WeatherTelemetrySnapshot,
} from './weatherService';
import type { CriticalRadarBannerData } from '../components/cockpit';

export interface TacticalVoiceTrigger {
  id: string;
  alertType:
    | 'RADAR_FIXED'
    | 'RADAR_AVERAGE_SPEED'
    | 'BLACK_SPOT_ANSR'
    | 'TRAFFIC_HAZARD'
    | 'WEATHER_HAZARD';
  title: string;
  distanceMeters: number;
  speedLimitKmh?: number;
  spokenText: string;
}

export interface TacticalEvaluationResult {
  activeBanner: CriticalRadarBannerData | null;
  currentZoneSpeedLimitKmh: number | null;
  newVoiceAlertToTrigger: TacticalVoiceTrigger | null;
  activeTrafficLevel: 1 | 2 | 3 | 4;
  currentWeather: WeatherTelemetrySnapshot | null;
  newWeatherAlertEvent: WeatherAlertEvent | null;
}

interface ActiveAverageSpeedSection {
  radar: RadarSINCRO;
  entryTimestampMs: number;
  distanceCoveredMeters: number;
  lastLat: number;
  lastLon: number;
  warnedOverLimit: boolean;
}

function angularDifferenceDeg(a: number, b: number): number {
  const diff = Math.abs(((a - b + 540) % 360) - 180);
  return diff;
}

class TacticalSafetyMonitor {
  private radars: RadarSINCRO[] = [...RADARES_SINCRO_PT];

  constructor() {
    this.mergeDynamicRadars(carregarCacheRadaresOSM());
  }

  private blackspots: PontoNegroANSR[] = [...PONTOS_NEGROS_ANSR];
  private trafficIncidents: IncidenteTransito[] = [];
  private announcedIds: Set<string> = new Set();
  private activeAvgSection: ActiveAverageSpeedSection | null = null;
  private currentWeatherSnapshot: WeatherTelemetrySnapshot | null =
    weatherService.getCachedSnapshot();

  public resetSession(): void {
    this.announcedIds.clear();
    this.activeAvgSection = null;
    weatherService.resetSession();
  }

  public mergeDynamicRadars(dynamicRadars: RadarSINCRO[]): void {
    if (!dynamicRadars || dynamicRadars.length === 0) return;
    const merged = [...this.radars];
    for (const candidate of dynamicRadars) {
      const duplicate = merged.some(
        (existing) =>
          existing.tipo === candidate.tipo &&
          calcularDistanciaMetros(
            existing.lat,
            existing.lng,
            candidate.lat,
            candidate.lng
          ) < 85
      );
      if (!duplicate) {
        merged.push(candidate);
      }
    }
    this.radars = merged;
  }

  public setTrafficIncidents(incidents: IncidenteTransito[]): void {
    this.trafficIncidents = Array.isArray(incidents) ? incidents : [];
  }

  public setCurrentWeather(weather: WeatherTelemetrySnapshot | null): void {
    this.currentWeatherSnapshot = weather;
  }

  public getCurrentWeather(): WeatherTelemetrySnapshot | null {
    return this.currentWeatherSnapshot ?? weatherService.getCachedSnapshot();
  }

  public getRadarsCount(): number {
    return this.radars.length;
  }

  public getBlackspotsCount(): number {
    return this.blackspots.length;
  }

  public evaluateTick(params: {
    lat: number;
    lon: number;
    speedKmh: number;
    headingDeg: number | null;
    timestampMs?: number;
    weatherSnapshot?: WeatherTelemetrySnapshot | null;
  }): TacticalEvaluationResult {
    const { lat, lon, speedKmh, headingDeg } = params;
    const nowMs = params.timestampMs ?? Date.now();

    if (params.weatherSnapshot !== undefined) {
      this.currentWeatherSnapshot = params.weatherSnapshot;
    }
    const activeWeather =
      this.currentWeatherSnapshot ?? weatherService.getCachedSnapshot();

    const hasReliableHeading =
      typeof headingDeg === 'number' &&
      !Number.isNaN(headingDeg) &&
      speedKmh >= 8;

    let bestBanner: CriticalRadarBannerData | null = null;
    let bestBannerPriority = 99;
    let bestBannerDistance = Infinity;
    let zoneSpeedLimit: number | null = null;
    let voiceTrigger: TacticalVoiceTrigger | null = null;

    // 1. Gestão de Troço Ativo de Velocidade Média (ex: IC19 Sintra <-> Lisboa)
    if (this.activeAvgSection) {
      const sec = this.activeAvgSection;
      const stepMeters = calcularDistanciaMetros(
        sec.lastLat,
        sec.lastLon,
        lat,
        lon
      );
      if (stepMeters > 0 && stepMeters < 150) {
        sec.distanceCoveredMeters += stepMeters;
      }
      sec.lastLat = lat;
      sec.lastLon = lon;

      const elapsedHours = Math.max(
        1 / 3600,
        (nowMs - sec.entryTimestampMs) / 3600000
      );
      const avgSpeedKmh = Math.round(
        sec.distanceCoveredMeters / 1000 / elapsedHours
      );

      const distToEnd =
        typeof sec.radar.fimLat === 'number' &&
        typeof sec.radar.fimLng === 'number'
          ? calcularDistanciaMetros(lat, lon, sec.radar.fimLat, sec.radar.fimLng)
          : Math.max(
              0,
              (sec.radar.extensaoMetros ?? 5000) - sec.distanceCoveredMeters
            );

      const reachedEnd =
        distToEnd <= 65 ||
        sec.distanceCoveredMeters >= (sec.radar.extensaoMetros ?? 6200) + 120;

      if (reachedEnd) {
        this.activeAvgSection = null;
      } else {
        zoneSpeedLimit = sec.radar.limiteKmh;
        const isOverAvg =
          sec.distanceCoveredMeters >= 250 && avgSpeedKmh > sec.radar.limiteKmh;

        const avgTitle = isOverAvg
          ? `VEL. MÉDIA ALTA: ${avgSpeedKmh} km/h (Lim. ${sec.radar.limiteKmh})`
          : `VEL. MÉDIA ${sec.radar.via}: ${avgSpeedKmh} / ${sec.radar.limiteKmh} km/h`;
        bestBanner = {
          title: avgTitle,
          distanceMeters: distToEnd,
          speedLimitKmh: sec.radar.limiteKmh,
        };
        bestBannerPriority = 1;
        bestBannerDistance = distToEnd;

        if (isOverAvg && !sec.warnedOverLimit) {
          sec.warnedOverLimit = true;
          voiceTrigger = {
            id: `avg_over_${sec.radar.id}_${Math.floor(nowMs / 30000)}`,
            alertType: 'RADAR_AVERAGE_SPEED',
            title: avgTitle,
            distanceMeters: distToEnd,
            speedLimitKmh: sec.radar.limiteKmh,
            spokenText: `Atenção, velocidade média atual de ${avgSpeedKmh} quilómetros por hora. Reduz para ${sec.radar.limiteKmh}.`,
          };
        }
      }
    }

    // 2. Avaliar Radares SINCRO + Velocidade Média + OSM
    for (const rad of this.radars) {
      const dist = calcularDistanciaMetros(lat, lon, rad.lat, rad.lng);

      if (dist > rad.raioAlertaMetros + 300) {
        this.announcedIds.delete(rad.id);
        continue;
      }

      if (dist > rad.raioAlertaMetros) continue;

      const bearingToRadar = calcularBearingGraus(lat, lon, rad.lat, rad.lng);
      const maxHeadingConeDeg =
        rad.ambiente === 'urbano' || rad.limiteKmh <= 50 ? 40 : 52;
      const isAhead =
        !hasReliableHeading ||
        angularDifferenceDeg(headingDeg as number, bearingToRadar) <=
          maxHeadingConeDeg;

      let matchesSectionDirection = true;
      if (
        rad.tipo === 'velocidade_media' &&
        typeof rad.fimLat === 'number' &&
        typeof rad.fimLng === 'number' &&
        hasReliableHeading
      ) {
        const sectionBearing = calcularBearingGraus(
          rad.lat,
          rad.lng,
          rad.fimLat,
          rad.fimLng
        );
        matchesSectionDirection =
          angularDifferenceDeg(headingDeg as number, sectionBearing) <= 65;
      }

      if (!isAhead || !matchesSectionDirection) continue;

      if (
        rad.tipo === 'velocidade_media' &&
        dist <= 65 &&
        (!this.activeAvgSection || this.activeAvgSection.radar.id !== rad.id)
      ) {
        this.activeAvgSection = {
          radar: rad,
          entryTimestampMs: nowMs,
          distanceCoveredMeters: 0,
          lastLat: lat,
          lastLon: lon,
          warnedOverLimit: false,
        };
      }

      if (dist <= 450) {
        zoneSpeedLimit = rad.limiteKmh;
      }

      const radarTitle =
        rad.tipo === 'velocidade_media'
          ? `RADAR VEL. MÉDIA • ${rad.limiteKmh} km/h`
          : `RADAR ${rad.via} • ${rad.limiteKmh} km/h`;

      if (bestBannerPriority > 1 || dist < bestBannerDistance) {
        bestBannerPriority = 1;
        bestBannerDistance = dist;
        bestBanner = {
          title: radarTitle,
          distanceMeters: dist,
          speedLimitKmh: rad.limiteKmh,
        };
      }

      if (!this.announcedIds.has(rad.id) && !voiceTrigger) {
        this.announcedIds.add(rad.id);
        const roundedDist = Math.max(50, Math.round(dist / 50) * 50);
        const spokenText =
          rad.tipo === 'velocidade_media'
            ? `Atenção, início de controlo de velocidade média a ${roundedDist} metros. Limite de ${rad.limiteKmh} quilómetros por hora.`
            : `Atenção, radar a ${roundedDist} metros. Limite de ${rad.limiteKmh} quilómetros por hora.`;

        voiceTrigger = {
          id: rad.id,
          alertType:
            rad.tipo === 'velocidade_media'
              ? 'RADAR_AVERAGE_SPEED'
              : 'RADAR_FIXED',
          title: radarTitle,
          distanceMeters: dist,
          speedLimitKmh: rad.limiteKmh,
          spokenText,
        };
      }
    }

    // 3. Avaliar Pontos Negros ANSR (offline)
    for (const pn of this.blackspots) {
      const dist = calcularDistanciaMetros(lat, lon, pn.lat, pn.lng);

      if (dist > pn.raioAlertaMetros + 300) {
        this.announcedIds.delete(pn.id);
        continue;
      }

      if (dist > pn.raioAlertaMetros) continue;

      const bearingToPn = calcularBearingGraus(lat, lon, pn.lat, pn.lng);
      const isAhead =
        !hasReliableHeading ||
        angularDifferenceDeg(headingDeg as number, bearingToPn) <= 50;

      if (!isAhead) continue;

      if (bestBannerPriority > 2 && dist < bestBannerDistance) {
        bestBannerPriority = 2;
        bestBannerDistance = dist;
        bestBanner = {
          title: `PONTO NEGRO ANSR • ${pn.via}`,
          distanceMeters: dist,
          speedLimitKmh: zoneSpeedLimit ?? 80,
        };
      }

      if (!this.announcedIds.has(pn.id) && !voiceTrigger) {
        this.announcedIds.add(pn.id);
        const roundedDist = Math.max(50, Math.round(dist / 50) * 50);
        voiceTrigger = {
          id: pn.id,
          alertType: 'BLACK_SPOT_ANSR',
          title: `PONTO NEGRO ANSR • ${pn.via}`,
          distanceMeters: dist,
          spokenText: `Atenção, zona de acumulação de acidentes a ${roundedDist} metros. ${pn.riscoMotociclistas}.`,
        };
      }
    }

    // 4. Avaliar Incidentes de Trânsito TomTom Live (Engarrafamentos, Acidentes, Obstáculos e Cortes)
    let activeTrafficLevel: 1 | 2 | 3 | 4 = 1;
    for (const inc of this.trafficIncidents) {
      const dist = calcularDistanciaMetros(lat, lon, inc.lat, inc.lng);
      if (dist > 950) {
        this.announcedIds.delete(inc.id);
        continue;
      }

      const incLevel =
        inc.nivelTransito ??
        (inc.severidade === 'critica'
          ? 4
          : inc.severidade === 'alta'
            ? 3
            : 2);
      if (incLevel > activeTrafficLevel) {
        activeTrafficLevel = incLevel;
      }

      const bearingToInc = calcularBearingGraus(lat, lon, inc.lat, inc.lng);
      const isAhead =
        !hasReliableHeading ||
        angularDifferenceDeg(headingDeg as number, bearingToInc) <= 55;

      if (!isAhead || dist > 800) continue;

      const bannerPrefix =
        inc.tipo === 'acidente'
          ? 'ACIDENTE NA VIA'
          : inc.tipo === 'corte_estrada'
            ? 'VIA CORTADA'
            : inc.tipo === 'engarrafamento'
              ? incLevel >= 4
                ? 'ENGARRAFAMENTO PARADO'
                : 'TRÂNSITO LENTO'
              : inc.tipo === 'obras'
                ? 'OBRAS NA VIA'
                : 'OBSTÁCULO NA VIA';

      if (bestBannerPriority > 3 && dist < bestBannerDistance) {
        bestBannerPriority = 3;
        bestBannerDistance = dist;
        bestBanner = {
          title: `${bannerPrefix} • ${inc.via}`,
          distanceMeters: dist,
          speedLimitKmh: zoneSpeedLimit ?? 80,
        };
      }

      if (!this.announcedIds.has(inc.id) && !voiceTrigger && dist <= 800) {
        this.announcedIds.add(inc.id);
        const roundedDist = Math.max(50, Math.round(dist / 50) * 50);
        let spokenPhrase = `Atenção, trânsito congestionado a ${roundedDist} metros.`;

        if (inc.tipo === 'acidente') {
          spokenPhrase = `Perigo, acidente reportado na via a ${roundedDist} metros.`;
        } else if (inc.tipo === 'corte_estrada') {
          spokenPhrase = `Atenção, estrada cortada à frente a ${roundedDist} metros.`;
        } else if (inc.tipo === 'obras' || inc.tipo === 'perigo_via') {
          spokenPhrase = `Atenção, obstáculo na faixa de rodagem a ${roundedDist} metros.`;
        } else if (inc.tipo === 'engarrafamento') {
          spokenPhrase =
            incLevel >= 4
              ? `Atenção, engarrafamento parado a ${roundedDist} metros.`
              : `Atenção, trânsito congestionado a ${roundedDist} metros.`;
        }

        voiceTrigger = {
          id: inc.id,
          alertType: 'TRAFFIC_HAZARD',
          title: `${bannerPrefix} • ${inc.via}`,
          distanceMeters: dist,
          spokenText: spokenPhrase,
        };
      }
    }

    // 5. Avaliar Alertas Meteorológicos Críticos (Gelo, Vento Forte, Chuva Intensa, Mudança Súbita)
    const weatherEvent = weatherService.consumeTriggerableAlert(activeWeather, nowMs);
    if (
      activeWeather &&
      activeWeather.hazardTitle &&
      activeWeather.hazardSeverity !== 'NONE' &&
      nowMs - activeWeather.timestampMs <= 10 * 60 * 1000
    ) {
      const wxPriority = activeWeather.hazardSeverity === 'CRITICAL' ? 2 : 4;
      if (bestBannerPriority > wxPriority) {
        bestBannerPriority = wxPriority;
        bestBanner = {
          title: activeWeather.hazardTitle,
          distanceMeters: 0,
          speedLimitKmh: zoneSpeedLimit ?? 80,
        };
      }
    }

    if (weatherEvent && !voiceTrigger) {
      voiceTrigger = {
        id: weatherEvent.id,
        alertType: 'WEATHER_HAZARD',
        title: weatherEvent.title,
        distanceMeters: 0,
        spokenText: weatherEvent.spokenText,
      };
    }

    return {
      activeBanner: bestBanner,
      currentZoneSpeedLimitKmh: zoneSpeedLimit,
      newVoiceAlertToTrigger: voiceTrigger,
      activeTrafficLevel,
      currentWeather: activeWeather,
      newWeatherAlertEvent: weatherEvent,
    };
  }
}

export const tacticalSafetyMonitor = new TacticalSafetyMonitor();
