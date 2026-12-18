import type { PerfilCondutorMota } from '../services/routingService';
import type { RadarSINCRO } from '../data/radaresPT';

export type TipoEventoTelemetria =
  | 'normal'
  | 'travagem_brusca'
  | 'aceleracao_forte'
  | 'inclinacao_elevada'
  | 'excesso_velocidade'
  | 'marcacao_manual'
  | 'alerta_radar'
  | 'alerta_ponto_negro';

export interface PontoTelemetria {
  id?: number;
  viagemId: string;
  timestampMs: number;
  lat: number;
  lng: number;
  altitudeM: number | null;
  velocidadeKmh: number;
  rumoGraus: number;
  precisaoM: number;
  aceleracaoLongitudinalG?: number;
  aceleracaoLateralG?: number;
  inclinacaoEstimadaGraus?: number;
  limiteViaKmh?: number;
  evento: TipoEventoTelemetria;
  nota?: string;
}

export interface ResumoViagemBlackbox {
  id: string;
  titulo: string;
  origemNome: string;
  destinoNome: string;
  dataInicioISO: string;
  dataFimISO?: string;
  estado: 'em_curso' | 'concluida';
  perfilCondutor: PerfilCondutorMota;
  distanciaTotalKm: number;
  duracaoSegundos: number;
  velocidadeMaximaKmh: number;
  velocidadeMediaKmh: number;
  altitudeMinM: number | null;
  altitudeMaxM: number | null;
  ganhoElevacaoM: number;
  totalPontos: number;
  eventosCriticosCount: number;
  viasPrincipais: string[];
  arquivadoDrive: boolean;
  nomeFicheiroGpx?: string;
}

export interface LocalGuardado {
  id: string;
  nome: string;
  subtitulo?: string;
  lat: number;
  lng: number;
  categoria: 'casa' | 'trabalho' | 'favorito' | 'recente' | 'combustivel' | 'oficina';
  dataAtualizacaoISO: string;
  contagemUso: number;
}

export interface HabitoVia {
  viaNormalizada: string;
  contagemPassagens: number;
  ultimaPassagemISO: string;
  velocidadeMediaKmh: number;
}

export interface ConfiguracaoBlackbox {
  perfilCondutor: PerfilCondutorMota;
  geminiApiKey: string;
  tomtomApiKey: string;
  googlePlacesApiKey: string;
  googleDriveClientId: string;
  pastaDriveGpx: string;
  vozAtiva: boolean;
  vozVelocidadeFala: number;
  alertarRadares: boolean;
  alertarPontosNegros: boolean;
  alertarExcessoVelocidade: boolean;
  margemExcessoKmh: number;
  gravacaoAutomaticaIgnicao: boolean;
  intervaloGravacaoSegundos: number;
  manterEcraAtivo: boolean;
  estiloMapa: 'noite' | 'dia' | 'carta_militar';
  perspetivaMapa: '2d' | '3d_simples' | 'bird_view' | 'carta_militar';
}

export const CONFIGURACAO_BLACKBOX_PADRAO: ConfiguracaoBlackbox = {
  perfilCondutor: 'urban',
  geminiApiKey: '',
  tomtomApiKey: '',
  googlePlacesApiKey: '',
  googleDriveClientId: '',
  pastaDriveGpx: 'MotoAtlas_Logs',
  vozAtiva: true,
  vozVelocidadeFala: 1.05,
  alertarRadares: true,
  alertarPontosNegros: true,
  alertarExcessoVelocidade: true,
  margemExcessoKmh: 10,
  gravacaoAutomaticaIgnicao: true,
  intervaloGravacaoSegundos: 1,
  manterEcraAtivo: true,
  estiloMapa: 'noite',
  perspetivaMapa: '3d_simples',
};

export type RadarPessoalDB = RadarSINCRO & {
  dataCriacaoISO: string;
  direcaoGraus?: number;
};
