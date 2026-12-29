/**
 * MotoAtlas 3 — Contratos de Dados da Caixa Negra Telemétrica (`MotoAtlasBlackBoxLog v3.0.0`)
 * Etapa 5C: Homogeneização exata entre os contratos v3.0.0 e os tipos legados
 * importados por `localDbService.ts` e `telemetryEngineService.ts`.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import type {
  BlackBoxRouteMode,
  PerfilCondutorMota,
} from '../services/routingService';

export type { BlackBoxRouteMode, PerfilCondutorMota };

/**
 * Perfis normalizados no schema JSON `MotoAtlasBlackBoxLog v3.0.0`
 */
export type CanonicalBlackBoxRiderProfile =
  | 'URBAN_RIDER'
  | 'TOURING'
  | 'STANDARD';

/**
 * Modos de rota normalizados no schema JSON `MotoAtlasBlackBoxLog v3.0.0`
 */
export type CanonicalBlackBoxRouteMode =
  | 'FAST'
  | 'NO_TOLLS'
  | 'NATIONALS'
  | 'TOURING';

/**
 * Estados transacionais da Máquina de Estados de Sincronização (Secção 2.4)
 */
export type BlackBoxSyncStatus =
  | 'RECORDING'
  | 'READY_TO_SYNC'
  | 'UPLOADING'
  | 'VERIFIED';

export interface BlackBoxBikeMetadata {
  brand: string;
  model: string;
}

export interface BlackBoxRideSummary {
  startTime: string;
  endTime: string;
  durationSeconds: number;
  distanceMeters: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  maxLeanLeftDeg: number;
  maxLeanRightDeg: number;
  initialEtaSeconds: number;
  etaAccuracyDeltaSeconds: number;
}

export interface BlackBoxEnvironmentSnapshot {
  timestamp: string;
  weather: {
    tempC: number;
    windKmh: number;
    windGustKmh: number;
    precipitationMm: number;
    conditionCode: string;
  };
  traffic: {
    congestionLevel: number;
    flowSpeedKmh: number;
    freeFlowSpeedKmh: number;
  };
}

export interface BlackBoxAppAlert {
  timestamp: string;
  type: string;
  severity: 'CRITICAL' | 'MANEUVER' | 'INFO';
  lat: number;
  lon: number;
  speedAtAlertKmh: number;
  speedLimitKmh: number | null;
  spokenText: string;
}

export interface BlackBoxTelemetryPoint {
  /** Tempo relativo em segundos inteiros desde `summary.startTime` (1 Hz) */
  t: number;
  lat: number;
  lon: number;
  alt: number | null;
  speedKmh: number;
  heading: number | null;
  leanAngleDeg: number;
  accelLongG: number;
  accelLatG: number;
  roadName: string;
  speedLimitKmh: number | null;
  trafficLevel: number;
}

/**
 * Contrato JSON oficial `MotoAtlasBlackBoxLog v3.0.0` (Secção 3)
 */
export interface MotoAtlasBlackBoxLog {
  schemaVersion: '3.0.0';
  appVersion: string;
  rideId: string;
  riderProfile: CanonicalBlackBoxRiderProfile | PerfilCondutorMota;
  routeMode: CanonicalBlackBoxRouteMode | BlackBoxRouteMode;
  bike: BlackBoxBikeMetadata;
  summary: BlackBoxRideSummary;
  environmentSnapshots: BlackBoxEnvironmentSnapshot[];
  appAlerts: BlackBoxAppAlert[];
  telemetryTrack: BlackBoxTelemetryPoint[];
}

export interface StoredBlackBoxSessionRecord {
  rideId: string;
  syncStatus: BlackBoxSyncStatus;
  createdAtISO: string;
  updatedAtISO: string;
  driveFileId?: string;
  driveVerifiedAtISO?: string;
  log: MotoAtlasBlackBoxLog;
}

/* ============================================================================
 * Compatibilidade Retroativa com `localDbService.ts` e `telemetryEngineService.ts`
 * ========================================================================== */

export type TipoEventoTelemetria =
  | 'NORMAL'
  | 'ACELERACAO_FORTE'
  | 'TRAVAGEM_BRUSCA'
  | 'INCLINACAO_ELEVADA'
  | 'EXCESSO_VELOCIDADE'
  | 'ALERTA_RADAR'
  | 'PONTO_NEGRO'
  | 'PARAGEM'
  | 'INICIO_VIAGEM'
  | 'FIM_VIAGEM'
  | (string & {});

export interface ConfiguracaoBlackbox {
  id?: string;
  gravacaoAutomatica: boolean;
  frequenciaHz: number;
  perfilCondutor: PerfilCondutorMota;
  marcaMota: string;
  modeloMota: string;
  offsetInclinacaoGraus: number;
  preAquecimentoBluetoothMs: number;
  alertasVozAtivos: boolean;
  alertasRadarAtivos: boolean;
  alertasPontosNegrosAtivos: boolean;
  sincronizacaoDriveAtiva: boolean;
  apenasWifiDrive: boolean;
  retencaoDias: number;
  [key: string]: any;
}

export const CONFIGURACAO_BLACKBOX_PADRAO: ConfiguracaoBlackbox = {
  id: 'default',
  gravacaoAutomatica: true,
  frequenciaHz: 1,
  perfilCondutor: 'URBAN_RIDER',
  marcaMota: 'Yamaha',
  modeloMota: 'MT-07',
  offsetInclinacaoGraus: 0,
  preAquecimentoBluetoothMs: 400,
  alertasVozAtivos: true,
  alertasRadarAtivos: true,
  alertasPontosNegrosAtivos: true,
  sincronizacaoDriveAtiva: true,
  apenasWifiDrive: true,
  retencaoDias: 7,
};

export interface PontoTelemetriaCompleto {
  id?: any;
  viagemId?: string;
  timestamp?: number;
  timestampISO?: string;
  t?: number;
  lat: number;
  lon?: number;
  lng: number;
  altitude?: number | null;
  velocidadeKmh: number;
  rumo?: number | null;
  precisaoMetros?: number | null;
  inclinacaoGraus?: number;
  aceleracaoLongG?: number;
  aceleracaoLatG?: number;
  nomeVia?: string;
  limiteVelocidadeKmh?: number | null;
  evento?: TipoEventoTelemetria;
  [key: string]: any;
}

export type PontoTelemetria =
  | PontoTelemetriaCompleto
  | { id: number; [key: string]: any };

export interface ResumoViagemBlackbox {
  id: string;
  viagemId?: string;
  titulo: string;
  origemNome: string;
  destinoNome: string;
  dataInicio?: string;
  dataInicioISO: string;
  dataFim?: string;
  dataFimISO?: string;
  estado: string;
  perfilCondutor: PerfilCondutorMota;
  distanciaTotalKm: number;
  distanciaMetros?: number;
  duracaoSegundos: number;
  duracaoTotalSegundos?: number;
  velocidadeMediaKmh: number;
  velocidadeMaximaKmh: number;
  ganhoElevacaoMetros?: number;
  inclinacaoMaxEsquerdaGraus?: number;
  inclinacaoMaxDireitaGraus?: number;
  totalPontos: number;
  numeroAlertasEmitidos?: number;
  totalAlertas?: number;
  estadoSync?: BlackBoxSyncStatus | 'PENDENTE' | 'SINCRONIZADO' | 'ERRO';
  driveFileId?: string;
  arquivadoDrive: boolean;
  [key: string]: any;
}

export interface LocalGuardado {
  id: string;
  nome: string;
  subtitulo?: string;
  descricao?: string;
  lat?: number;
  lon?: number;
  lng?: number;
  coord?: {
    lat: number;
    lon: number;
  };
  categoria?: 'CASA' | 'TRABALHO' | 'FAVORITO' | 'RECENTE' | (string & {});
  criadoEm?: string;
  usadoEm?: string;
  ultimaUtilizacaoISO?: string;
  contagemUso?: number;
  [key: string]: any;
}

export interface HabitoVia {
  id?: string;
  viaNormalizada: string;
  corredorKey?: string;
  origemLat?: number;
  origemLon?: number;
  destinoLat?: number;
  destinoLon?: number;
  diaSemana?: number;
  faixaHoraria?: string;
  contagemPassagens: number;
  ultimaPassagemISO: string;
  velocidadeMediaKmh: number;
  duracaoMedianaSegundos?: number;
  amostras?: number;
  atualizadoEm?: string;
  [key: string]: any;
}

export interface RadarPessoalDB {
  id: string;
  via?: string;
  local?: string;
  tipo: 'pessoal' | 'FIXO' | 'MOVEL' | 'VELOCIDADE_MEDIA' | 'PONTO_NEGRO' | (string & {});
  limiteKmH?: number;
  limiteVelocidadeKmh?: number | null;
  lat: number;
  lng?: number;
  lon?: number;
  raioAlertaMetros?: number;
  direcaoGraus?: number;
  descricao?: string;
  dataCriacaoISO?: string;
  criadoEm?: string;
  confirmacoes?: number;
  [key: string]: any;
}

export type RadarPessoalDb = RadarPessoalDB;

/* ============================================================================
 * Contratos Unificados da Máquina de Estados de Sincronização (Secção 2.4 / 3)
 * (Anteriormente duplicados em `src/types/blackboxLog.ts`)
 * ========================================================================== */

export type BlackBoxSyncState =
  | 'RECORDING'
  | 'READY_TO_SYNC'
  | 'UPLOADING'
  | 'VERIFIED'
  | 'SYNC_ERROR';

export type BlackBoxBikeInfo = BlackBoxBikeMetadata;
export type BlackBoxSummary = BlackBoxRideSummary;
export type BlackBoxWeatherSnapshot = BlackBoxEnvironmentSnapshot['weather'];
export type BlackBoxTrafficSnapshot = BlackBoxEnvironmentSnapshot['traffic'];
export type BlackBoxTelemetryPointV3 = BlackBoxTelemetryPoint;
export type MotoAtlasBlackBoxLogV3 = MotoAtlasBlackBoxLog;

export interface StoredBlackBoxRideRecord {
  rideId: string;
  state: BlackBoxSyncState;
  createdAtISO: string;
  updatedAtISO: string;
  verifiedAtISO: string | null;
  eligibleForPurgeAfterISO: string | null;
  driveFolderId: string | null;
  driveJsonFileId: string | null;
  driveGpxFileId: string | null;
  uploadedByteSize: number;
  lastError: string | null;
  retryCount: number;
  includeGpxExport: boolean;
  payload: MotoAtlasBlackBoxLogV3;
}
