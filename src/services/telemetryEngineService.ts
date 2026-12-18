import type {
  ConfiguracaoBlackbox,
  PontoTelemetria,
  ResumoViagemBlackbox,
  TipoEventoTelemetria,
} from '../types/blackbox';
import {
  finalizarSessaoViagem,
  iniciarSessaoViagem,
  registarPontoTelemetria,
} from './localDbService';
import {
  calcularBearingGraus,
  calcularDistanciaMetros,
  type PontoNegroANSR,
} from '../data/pontosNegrosPT';
import type { RadarSINCRO } from '../data/radaresPT';
import type { IncidenteTransito } from './trafficService';
import { voiceCopilot } from './voiceCopilotService';

export interface EstadoTelemetriaVivo {
  gpsAtivo: boolean;
  erroGps: string | null;
  lat: number | null;
  lng: number | null;
  velocidadeKmh: number;
  rumoGraus: number;
  altitudeM: number | null;
  precisaoM: number;
  inclinacaoGraus: number;
  aceleracaoLongitudinalG: number;
  aceleracaoLateralG: number;
  gravando: boolean;
  viagemAtiva: ResumoViagemBlackbox | null;
  radarProximo: { radar: RadarSINCRO; distanciaMetros: number } | null;
  pontoNegroProximo: { pontoNegro: PontoNegroANSR; distanciaMetros: number } | null;
  incidenteProximo: { incidente: IncidenteTransito; distanciaMetros: number } | null;
}

export interface ContextoAlertasAtivos {
  radares: RadarSINCRO[];
  pontosNegros: PontoNegroANSR[];
  incidentes: IncidenteTransito[];
  limiteViaAtualKmh?: number;
  coordenadasRotaAtiva?: Array<[number, number]>;
}

type ListenerEstado = (estado: EstadoTelemetriaVivo) => void;

function diferencaAngularGraus(a: number, b: number): number {
  let diff = Math.abs(a - b) % 360;
  if (diff > 180) diff = 360 - diff;
  return diff;
}

class TelemetryEngineService {
  private watchId: number | null = null;
  private listeners = new Set<ListenerEstado>();
  private ultimoPontoGuardado: PontoTelemetria | null = null;
  private ultimaAmostraRaw: {
    lat: number;
    lng: number;
    velocidadeMs: number;
    rumo: number;
    ts: number;
  } | null = null;

  private inclinacaoSensorGraus = 0;
  private sensorOrientacaoAtivo = false;
  private contadorSegundosParado = 0;

  private config: ConfiguracaoBlackbox | null = null;
  private contextoAlertas: ContextoAlertasAtivos = {
    radares: [],
    pontosNegros: [],
    incidentes: [],
  };

  private estado: EstadoTelemetriaVivo = {
    gpsAtivo: false,
    erroGps: null,
    lat: null,
    lng: null,
    velocidadeKmh: 0,
    rumoGraus: 0,
    altitudeM: null,
    precisaoM: 999,
    inclinacaoGraus: 0,
    aceleracaoLongitudinalG: 0,
    aceleracaoLateralG: 0,
    gravando: false,
    viagemAtiva: null,
    radarProximo: null,
    pontoNegroProximo: null,
    incidenteProximo: null,
  };

  public subscrever(listener: ListenerEstado): () => void {
    this.listeners.add(listener);
    listener({ ...this.estado });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitir(): void {
    const snapshot = { ...this.estado };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  public obterEstado(): EstadoTelemetriaVivo {
    return { ...this.estado };
  }

  public atualizarConfiguracao(config: ConfiguracaoBlackbox): void {
    this.config = config;
    voiceCopilot.configurar({
      vozAtiva: config.vozAtiva,
      velocidadeFala: config.vozVelocidadeFala,
    });
  }

  public atualizarContextoAlertas(contexto: Partial<ContextoAlertasAtivos>): void {
    this.contextoAlertas = { ...this.contextoAlertas, ...contexto };
  }

  public async ativarSensoresInclinacao(): Promise<void> {
    if (this.sensorOrientacaoAtivo || typeof window === 'undefined') return;
    try {
      const DeviceOrientationEventAny = window.DeviceOrientationEvent as any;
      if (
        DeviceOrientationEventAny &&
        typeof DeviceOrientationEventAny.requestPermission === 'function'
      ) {
        const perm = await DeviceOrientationEventAny.requestPermission();
        if (perm !== 'granted') return;
      }

      window.addEventListener('deviceorientation', this.onDeviceOrientation, true);
      this.sensorOrientacaoAtivo = true;
    } catch {
      // fallback
    }
  }

  private onDeviceOrientation = (ev: DeviceOrientationEvent): void => {
    const isLandscape = window.innerWidth > window.innerHeight;
    const rawTilt = isLandscape ? ev.beta : ev.gamma;
    if (typeof rawTilt === 'number' && Number.isFinite(rawTilt)) {
      const clamped = Math.max(-55, Math.min(55, Math.round(rawTilt)));
      this.inclinacaoSensorGraus = clamped;
    }
  };

  public iniciarGPS(): void {
    if (this.watchId !== null) return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      this.estado.erroGps = 'Geolocalização não suportada neste navegador.';
      this.emitir();
      return;
    }

    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        void this.processarPosicaoGPS(pos);
      },
      (err) => {
        this.estado.gpsAtivo = false;
        this.estado.erroGps =
          err.code === 1
            ? 'Permissão de localização recusada no dispositivo.'
            : 'A aguardar sinal de satélite GPS...';
        this.emitir();
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 10_000,
      }
    );
  }

  public pararGPS(): void {
    if (this.watchId !== null && typeof navigator !== 'undefined') {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this.estado.gpsAtivo = false;
    this.emitir();
  }

  public async iniciarGravacaoCaixaNegra(params?: {
    titulo?: string;
    origemNome?: string;
    destinoNome?: string;
    viasPrincipais?: string[];
  }): Promise<ResumoViagemBlackbox> {
    if (this.estado.gravando && this.estado.viagemAtiva) {
      return this.estado.viagemAtiva;
    }

    const perfil = this.config?.perfilCondutor ?? 'urban';
    const novaViagem = await iniciarSessaoViagem({
      titulo: params?.titulo,
      origemNome: params?.origemNome,
      destinoNome: params?.destinoNome,
      perfilCondutor: perfil,
      viasPrincipais: params?.viasPrincipais,
    });

    this.ultimoPontoGuardado = null;
    this.contadorSegundosParado = 0;
    this.estado.gravando = true;
    this.estado.viagemAtiva = novaViagem;
    this.emitir();

    voiceCopilot.falar('Caixa negra ativa.', 'baixa', {
      chaveDeduplicacao: 'blackbox_start',
      cooldownMs: 15_000,
    });

    return novaViagem;
  }

  public async pararGravacaoCaixaNegra(
    destinoFinalNome?: string
  ): Promise<ResumoViagemBlackbox | null> {
    if (!this.estado.gravando || !this.estado.viagemAtiva) return null;
    const concluida = await finalizarSessaoViagem(
      this.estado.viagemAtiva.id,
      destinoFinalNome
    );
    this.estado.gravando = false;
    this.estado.viagemAtiva = null;
    this.ultimoPontoGuardado = null;
    this.emitir();

    voiceCopilot.falar('Registo guardado.', 'baixa', {
      chaveDeduplicacao: 'blackbox_stop',
      cooldownMs: 15_000,
    });

    return concluida;
  }

  public async marcarEventoManual(nota: string): Promise<void> {
    if (!this.estado.gravando || !this.estado.viagemAtiva) return;
    if (this.estado.lat === null || this.estado.lng === null) return;

    const ponto: Omit<PontoTelemetria, 'id'> = {
      viagemId: this.estado.viagemAtiva.id,
      timestampMs: Date.now(),
      lat: this.estado.lat,
      lng: this.estado.lng,
      altitudeM: this.estado.altitudeM,
      velocidadeKmh: this.estado.velocidadeKmh,
      rumoGraus: this.estado.rumoGraus,
      precisaoM: this.estado.precisaoM,
      aceleracaoLongitudinalG: this.estado.aceleracaoLongitudinalG,
      aceleracaoLateralG: this.estado.aceleracaoLateralG,
      inclinacaoEstimadaGraus: this.estado.inclinacaoGraus,
      limiteViaKmh: this.contextoAlertas.limiteViaAtualKmh,
      evento: 'marcacao_manual',
      nota,
    };

    const res = await registarPontoTelemetria(ponto, this.ultimoPontoGuardado);
    this.ultimoPontoGuardado = res.pontoGuardado;
    if (res.resumoAtualizado) {
      this.estado.viagemAtiva = res.resumoAtualizado;
      this.emitir();
    }
  }

  private async processarPosicaoGPS(pos: GeolocationPosition): Promise<void> {
    const { latitude, longitude, altitude, speed, heading, accuracy } = pos.coords;
    const agoraMs = pos.timestamp || Date.now();

    let velocidadeMs = typeof speed === 'number' && speed >= 0 ? speed : 0;
    let rumo =
      typeof heading === 'number' && Number.isFinite(heading) && heading >= 0
        ? Math.round(heading)
        : this.estado.rumoGraus;

    let accelLongG = 0;
    let accelLatG = 0;

    if (this.ultimaAmostraRaw) {
      const dtSeg = (agoraMs - this.ultimaAmostraRaw.ts) / 1000;
      if (dtSeg >= 0.4 && dtSeg <= 10) {
        const distM = calcularDistanciaMetros(
          this.ultimaAmostraRaw.lat,
          this.ultimaAmostraRaw.lng,
          latitude,
          longitude
        );

        if ((speed === null || speed === undefined) && distM > 1.5) {
          velocidadeMs = distM / dtSeg;
        }

        if ((heading === null || heading === undefined || Number.isNaN(heading)) && distM > 2.5) {
          rumo = calcularBearingGraus(
            this.ultimaAmostraRaw.lat,
            this.ultimaAmostraRaw.lng,
            latitude,
            longitude
          );
        }

        const dv = velocidadeMs - this.ultimaAmostraRaw.velocidadeMs;
        accelLongG = Number((dv / dtSeg / 9.80665).toFixed(2));

        let dHeading = rumo - this.ultimaAmostraRaw.rumo;
        if (dHeading > 180) dHeading -= 360;
        if (dHeading < -180) dHeading += 360;
        const omegaRad = ((dHeading * Math.PI) / 180) / dtSeg;
        accelLatG = Number(((velocidadeMs * omegaRad) / 9.80665).toFixed(2));
      }
    }

    const velocidadeKmh = Math.round(velocidadeMs * 3.6);
    const inclinacaoCalculada = Math.round((Math.atan(accelLatG) * 180) / Math.PI);
    const inclinacaoFinal = this.sensorOrientacaoAtivo
      ? this.inclinacaoSensorGraus
      : Math.max(-52, Math.min(52, inclinacaoCalculada));

    this.ultimaAmostraRaw = {
      lat: latitude,
      lng: longitude,
      velocidadeMs,
      rumo,
      ts: agoraMs,
    };

    this.estado.gpsAtivo = true;
    this.estado.erroGps = null;
    this.estado.lat = latitude;
    this.estado.lng = longitude;
    this.estado.velocidadeKmh = velocidadeKmh;
    this.estado.rumoGraus = rumo;
    this.estado.altitudeM = typeof altitude === 'number' ? Math.round(altitude) : null;
    this.estado.precisaoM = Math.round(accuracy || 0);
    this.estado.aceleracaoLongitudinalG = accelLongG;
    this.estado.aceleracaoLateralG = accelLatG;
    this.estado.inclinacaoGraus = inclinacaoFinal;

    if (
      !this.estado.gravando &&
      this.config?.gravacaoAutomaticaIgnicao &&
      velocidadeKmh >= 14 &&
      accuracy <= 45
    ) {
      await this.iniciarGravacaoCaixaNegra();
    }

    if (this.estado.gravando && velocidadeKmh < 3) {
      this.contadorSegundosParado += 1;
      if (
        this.config?.gravacaoAutomaticaIgnicao &&
        this.contadorSegundosParado >= 240 &&
        (this.estado.viagemAtiva?.distanciaTotalKm || 0) > 0.3
      ) {
        await this.pararGravacaoCaixaNegra();
      }
    } else {
      this.contadorSegundosParado = 0;
    }

    const eventoDetetado = this.avaliarAlertasEEventos(
      latitude,
      longitude,
      velocidadeKmh,
      rumo,
      accelLongG,
      inclinacaoFinal
    );

    if (this.estado.gravando && this.estado.viagemAtiva) {
      const intervaloMinMs = (this.config?.intervaloGravacaoSegundos || 1) * 1000;
      const passouTempo =
        !this.ultimoPontoGuardado ||
        agoraMs - this.ultimoPontoGuardado.timestampMs >= intervaloMinMs;

      if (passouTempo || eventoDetetado !== 'normal') {
        const res = await registarPontoTelemetria(
          {
            viagemId: this.estado.viagemAtiva.id,
            timestampMs: agoraMs,
            lat: latitude,
            lng: longitude,
            altitudeM: this.estado.altitudeM,
            velocidadeKmh,
            rumoGraus: rumo,
            precisaoM: this.estado.precisaoM,
            aceleracaoLongitudinalG: accelLongG,
            aceleracaoLateralG: accelLatG,
            inclinacaoEstimadaGraus: inclinacaoFinal,
            limiteViaKmh: this.contextoAlertas.limiteViaAtualKmh,
            evento: eventoDetetado,
          },
          this.ultimoPontoGuardado
        );
        this.ultimoPontoGuardado = res.pontoGuardado;
        if (res.resumoAtualizado) {
          this.estado.viagemAtiva = res.resumoAtualizado;
        }
      }
    }

    this.emitir();
  }

  private avaliarAlertasEEventos(
    lat: number,
    lng: number,
    velocidadeKmh: number,
    rumoGraus: number,
    accelLongG: number,
    inclinacaoGraus: number
  ): TipoEventoTelemetria {
    let evento: TipoEventoTelemetria = 'normal';

    if (accelLongG <= -0.48 && velocidadeKmh > 15) {
      evento = 'travagem_brusca';
    } else if (accelLongG >= 0.45 && velocidadeKmh > 15) {
      evento = 'aceleracao_forte';
    } else if (Math.abs(inclinacaoGraus) >= 34 && velocidadeKmh > 25) {
      evento = 'inclinacao_elevada';
    }

    let radarMaisProximo: { radar: RadarSINCRO; distanciaMetros: number } | null = null;
    if (this.config?.alertarRadares !== false) {
      for (const rad of this.contextoAlertas.radares) {
        const dist = calcularDistanciaMetros(lat, lng, rad.lat, rad.lng);
        if (dist <= rad.raioAlertaMetros) {
          const azimuteParaRadar = calcularBearingGraus(lat, lng, rad.lat, rad.lng);
          const alinhadoFrente =
            velocidadeKmh < 8 || diferencaAngularGraus(rumoGraus, azimuteParaRadar) <= 65;

          if (alinhadoFrente) {
            if (!radarMaisProximo || dist < radarMaisProximo.distanciaMetros) {
              radarMaisProximo = { radar: rad, distanciaMetros: dist };
            }
          }
        }
      }
    }
    this.estado.radarProximo = radarMaisProximo;

    if (radarMaisProximo && velocidadeKmh >= 15) {
      evento = 'alerta_radar';
      voiceCopilot.anunciarRadar({
        radarId: radarMaisProximo.radar.id,
        tipo: radarMaisProximo.radar.tipo,
        limiteKmh: radarMaisProximo.radar.limiteKmh,
        distanciaMetros: radarMaisProximo.distanciaMetros,
        velocidadeAtualKmh: velocidadeKmh,
      });
    }

    let pnMaisProximo: { pontoNegro: PontoNegroANSR; distanciaMetros: number } | null = null;
    if (this.config?.alertarPontosNegros !== false) {
      for (const pn of this.contextoAlertas.pontosNegros) {
        const dist = calcularDistanciaMetros(lat, lng, pn.lat, pn.lng);
        if (dist <= pn.raioAlertaMetros) {
          const azimuteParaPn = calcularBearingGraus(lat, lng, pn.lat, pn.lng);
          const alinhadoFrente =
            velocidadeKmh < 8 || diferencaAngularGraus(rumoGraus, azimuteParaPn) <= 70;
          if (alinhadoFrente) {
            if (!pnMaisProximo || dist < pnMaisProximo.distanciaMetros) {
              pnMaisProximo = { pontoNegro: pn, distanciaMetros: dist };
            }
          }
        }
      }
    }
    this.estado.pontoNegroProximo = pnMaisProximo;

    if (pnMaisProximo && velocidadeKmh >= 20) {
      if (evento === 'normal') evento = 'alerta_ponto_negro';
      voiceCopilot.anunciarPontoNegro({
        pontoNegroId: pnMaisProximo.pontoNegro.id,
        riscoMotociclistas: pnMaisProximo.pontoNegro.riscoMotociclistas,
        distanciaMetros: pnMaisProximo.distanciaMetros,
      });
    }

    let incMaisProximo: { incidente: IncidenteTransito; distanciaMetros: number } | null = null;
    for (const inc of this.contextoAlertas.incidentes) {
      const dist = calcularDistanciaMetros(lat, lng, inc.lat, inc.lng);
      if (dist <= 900) {
        const azimuteParaInc = calcularBearingGraus(lat, lng, inc.lat, inc.lng);
        if (velocidadeKmh < 8 || diferencaAngularGraus(rumoGraus, azimuteParaInc) <= 65) {
          if (!incMaisProximo || dist < incMaisProximo.distanciaMetros) {
            incMaisProximo = { incidente: inc, distanciaMetros: dist };
          }
        }
      }
    }
    this.estado.incidenteProximo = incMaisProximo;

    if (incMaisProximo && velocidadeKmh >= 15) {
      voiceCopilot.anunciarIncidenteTransito({
        incidenteId: incMaisProximo.incidente.id,
        titulo: incMaisProximo.incidente.titulo,
        distanciaMetros: incMaisProximo.distanciaMetros,
      });
    }

    const limiteAtivo =
      radarMaisProximo?.radar.limiteKmh ?? this.contextoAlertas.limiteViaAtualKmh;
    const margem = this.config?.margemExcessoKmh ?? 10;

    if (
      this.config?.alertarExcessoVelocidade !== false &&
      typeof limiteAtivo === 'number' &&
      limiteAtivo > 0 &&
      velocidadeKmh > limiteAtivo + margem
    ) {
      evento = 'excesso_velocidade';
      voiceCopilot.anunciarExcessoVelocidade(velocidadeKmh, limiteAtivo);
    }

    return evento;
  }
}

export const telemetryEngine = new TelemetryEngineService();
