import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  CONFIGURACAO_BLACKBOX_PADRAO,
  type ConfiguracaoBlackbox,
  type HabitoVia,
  type LocalGuardado,
  type PontoTelemetria,
  type RadarPessoalDB,
  type ResumoViagemBlackbox,
} from '../types/blackbox';
import { calcularDistanciaMetros } from '../data/pontosNegrosPT';

interface MotoAtlasBlackboxDB extends DBSchema {
  viagens: {
    key: string;
    value: ResumoViagemBlackbox;
    indexes: { 'por-data': string };
  };
  pontos_telemetria: {
    key: number;
    value: PontoTelemetria;
    indexes: { 'por-viagem': string; 'por-viagem-ts': [string, number] };
  };
  radares_pessoais: {
    key: string;
    value: RadarPessoalDB;
  };
  locais_guardados: {
    key: string;
    value: LocalGuardado;
    indexes: { 'por-categoria': string; 'por-data': string };
  };
  habitos_vias: {
    key: string;
    value: HabitoVia;
  };
  configuracoes: {
    key: string;
    value: ConfiguracaoBlackbox;
  };
}

const DB_NAME = 'motoatlas_blackbox_core_v1';
const DB_VERSION = 1;
const CONFIG_KEY = 'perfil_principal';

let dbPromise: Promise<IDBPDatabase<MotoAtlasBlackboxDB>> | null = null;

function getDB(): Promise<IDBPDatabase<MotoAtlasBlackboxDB>> {
  if (!dbPromise) {
    dbPromise = openDB<MotoAtlasBlackboxDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('viagens')) {
          const viagensStore = db.createObjectStore('viagens', { keyPath: 'id' });
          viagensStore.createIndex('por-data', 'dataInicioISO');
        }

        if (!db.objectStoreNames.contains('pontos_telemetria')) {
          const pontosStore = db.createObjectStore('pontos_telemetria', {
            keyPath: 'id',
            autoIncrement: true,
          });
          pontosStore.createIndex('por-viagem', 'viagemId');
          pontosStore.createIndex('por-viagem-ts', ['viagemId', 'timestampMs']);
        }

        if (!db.objectStoreNames.contains('radares_pessoais')) {
          db.createObjectStore('radares_pessoais', { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains('locais_guardados')) {
          const locaisStore = db.createObjectStore('locais_guardados', { keyPath: 'id' });
          locaisStore.createIndex('por-categoria', 'categoria');
          locaisStore.createIndex('por-data', 'dataAtualizacaoISO');
        }

        if (!db.objectStoreNames.contains('habitos_vias')) {
          db.createObjectStore('habitos_vias', { keyPath: 'viaNormalizada' });
        }

        if (!db.objectStoreNames.contains('configuracoes')) {
          db.createObjectStore('configuracoes');
        }
      },
    });
  }
  return dbPromise;
}

/* ============================================================================
 * 1. CONFIGURAÇÕES DA BLACKBOX
 * ========================================================================== */

export async function carregarConfiguracaoBlackbox(): Promise<ConfiguracaoBlackbox> {
  try {
    const db = await getDB();
    const saved = await db.get('configuracoes', CONFIG_KEY);
    return { ...CONFIGURACAO_BLACKBOX_PADRAO, ...(saved || {}) };
  } catch {
    return { ...CONFIGURACAO_BLACKBOX_PADRAO };
  }
}

export async function guardarConfiguracaoBlackbox(
  parcial: Partial<ConfiguracaoBlackbox>
): Promise<ConfiguracaoBlackbox> {
  const atual = await carregarConfiguracaoBlackbox();
  const atualizada: ConfiguracaoBlackbox = { ...atual, ...parcial };
  const db = await getDB();
  await db.put('configuracoes', atualizada, CONFIG_KEY);
  return atualizada;
}

/* ============================================================================
 * 2. SESSÕES DE VIAGEM & TELEMETRIA CAIXA NEGRA
 * ========================================================================== */

export async function iniciarSessaoViagem(params: {
  titulo?: string;
  origemNome?: string;
  destinoNome?: string;
  perfilCondutor: ConfiguracaoBlackbox['perfilCondutor'];
  viasPrincipais?: string[];
}): Promise<ResumoViagemBlackbox> {
  const agora = new Date();
  const id = `trip_${agora.getTime()}_${Math.random().toString(36).slice(2, 6)}`;
  const dataFormatada = agora.toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const novaViagem: ResumoViagemBlackbox = {
    id,
    titulo: params.titulo?.trim() || `Registo ${dataFormatada}`,
    origemNome: params.origemNome?.trim() || 'Posição GPS Inicial',
    destinoNome: params.destinoNome?.trim() || 'Condução Livre',
    dataInicioISO: agora.toISOString(),
    estado: 'em_curso',
    perfilCondutor: params.perfilCondutor,
    distanciaTotalKm: 0,
    duracaoSegundos: 0,
    velocidadeMaximaKmh: 0,
    velocidadeMediaKmh: 0,
    altitudeMinM: null,
    altitudeMaxM: null,
    ganhoElevacaoM: 0,
    totalPontos: 0,
    eventosCriticosCount: 0,
    viasPrincipais: params.viasPrincipais || [],
    arquivadoDrive: false,
  };

  const db = await getDB();
  await db.put('viagens', novaViagem);
  return novaViagem;
}

export async function registarPontoTelemetria(
  ponto: Omit<PontoTelemetria, 'id'>,
  ultimoPontoAnterior?: PontoTelemetria | null
): Promise<{
  pontoGuardado: PontoTelemetria;
  resumoAtualizado: ResumoViagemBlackbox | null;
}> {
  const db = await getDB();
  const idGerado = await db.add('pontos_telemetria', ponto as PontoTelemetria);
  const pontoGuardado: PontoTelemetria = { ...ponto, id: idGerado };

  const viagem = await db.get('viagens', ponto.viagemId);
  if (!viagem) {
    return { pontoGuardado, resumoAtualizado: null };
  }

  let deltaKm = 0;
  let deltaElevacao = 0;
  if (ultimoPontoAnterior) {
    const distM = calcularDistanciaMetros(
      ultimoPontoAnterior.lat,
      ultimoPontoAnterior.lng,
      ponto.lat,
      ponto.lng
    );
    if (distM >= 1 && distM <= 250) {
      deltaKm = distM / 1000;
    }
    if (
      typeof ponto.altitudeM === 'number' &&
      typeof ultimoPontoAnterior.altitudeM === 'number'
    ) {
      const diffAlt = ponto.altitudeM - ultimoPontoAnterior.altitudeM;
      if (diffAlt > 1.5 && diffAlt < 40) {
        deltaElevacao = diffAlt;
      }
    }
  }

  const distanciaTotalKm = Number((viagem.distanciaTotalKm + deltaKm).toFixed(3));
  const inicioMs = new Date(viagem.dataInicioISO).getTime();
  const duracaoSegundos = Math.max(
    viagem.duracaoSegundos,
    Math.round((ponto.timestampMs - inicioMs) / 1000)
  );

  const velocidadeMaximaKmh = Math.max(
    viagem.velocidadeMaximaKmh,
    Math.round(ponto.velocidadeKmh)
  );
  const velocidadeMediaKmh =
    duracaoSegundos > 5
      ? Math.round((distanciaTotalKm / (duracaoSegundos / 3600)) * 10) / 10
      : Math.round(ponto.velocidadeKmh);

  const altitudeMinM =
    typeof ponto.altitudeM === 'number'
      ? viagem.altitudeMinM === null
        ? Math.round(ponto.altitudeM)
        : Math.min(viagem.altitudeMinM, Math.round(ponto.altitudeM))
      : viagem.altitudeMinM;

  const altitudeMaxM =
    typeof ponto.altitudeM === 'number'
      ? viagem.altitudeMaxM === null
        ? Math.round(ponto.altitudeM)
        : Math.max(viagem.altitudeMaxM, Math.round(ponto.altitudeM))
      : viagem.altitudeMaxM;

  const isEventoCritico =
    ponto.evento === 'travagem_brusca' ||
    ponto.evento === 'inclinacao_elevada' ||
    ponto.evento === 'excesso_velocidade';

  const resumoAtualizado: ResumoViagemBlackbox = {
    ...viagem,
    distanciaTotalKm,
    duracaoSegundos,
    velocidadeMaximaKmh,
    velocidadeMediaKmh,
    altitudeMinM,
    altitudeMaxM,
    ganhoElevacaoM: Math.round(viagem.ganhoElevacaoM + deltaElevacao),
    totalPontos: viagem.totalPontos + 1,
    eventosCriticosCount: viagem.eventosCriticosCount + (isEventoCritico ? 1 : 0),
  };

  await db.put('viagens', resumoAtualizado);
  return { pontoGuardado, resumoAtualizado };
}

export async function finalizarSessaoViagem(
  viagemId: string,
  destinoFinalNome?: string
): Promise<ResumoViagemBlackbox | null> {
  const db = await getDB();
  const viagem = await db.get('viagens', viagemId);
  if (!viagem) return null;

  const concluida: ResumoViagemBlackbox = {
    ...viagem,
    estado: 'concluida',
    dataFimISO: new Date().toISOString(),
    destinoNome: destinoFinalNome?.trim() || viagem.destinoNome,
  };

  await db.put('viagens', concluida);
  return concluida;
}

export async function marcarViagemArquivadaDrive(
  viagemId: string,
  nomeFicheiroGpx: string
): Promise<void> {
  const db = await getDB();
  const viagem = await db.get('viagens', viagemId);
  if (!viagem) return;
  await db.put('viagens', {
    ...viagem,
    arquivadoDrive: true,
    nomeFicheiroGpx,
  });
}

export async function listarViagensGuardadas(): Promise<ResumoViagemBlackbox[]> {
  const db = await getDB();
  const todas = await db.getAllFromIndex('viagens', 'por-data');
  return todas.reverse();
}

export async function obterPontosDaViagem(viagemId: string): Promise<PontoTelemetria[]> {
  const db = await getDB();
  return db.getAllFromIndex('pontos_telemetria', 'por-viagem', viagemId);
}

export async function eliminarViagem(viagemId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['viagens', 'pontos_telemetria'], 'readwrite');
  await tx.objectStore('viagens').delete(viagemId);

  const index = tx.objectStore('pontos_telemetria').index('por-viagem');
  let cursor = await index.openCursor(viagemId);
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.done;
}

export async function gerarGpxDaViagem(viagemId: string): Promise<{
  fileName: string;
  xmlContent: string;
} | null> {
  const db = await getDB();
  const viagem = await db.get('viagens', viagemId);
  if (!viagem) return null;

  const pontos = await obterPontosDaViagem(viagemId);
  if (pontos.length === 0) return null;

  const dataSlug = viagem.dataInicioISO.slice(0, 16).replace(/[:T]/g, '-');
  const tituloSlug = viagem.titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
  const fileName = `MotoAtlas_${dataSlug}_${tituloSlug || 'Registo'}.gpx`;

  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const trkpts = pontos
    .map((p) => {
      const eleTag =
        typeof p.altitudeM === 'number' ? `<ele>${p.altitudeM.toFixed(1)}</ele>` : '';
      const timeTag = `<time>${new Date(p.timestampMs).toISOString()}</time>`;
      const descTag =
        p.evento !== 'normal'
          ? `<desc>${escapeXml(p.nota || p.evento)}</desc>`
          : '';
      const extTag = `<extensions><speed_kmh>${p.velocidadeKmh.toFixed(
        1
      )}</speed_kmh><course>${Math.round(p.rumoGraus)}</course><event>${
        p.evento
      }</event></extensions>`;
      return `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">${eleTag}${timeTag}${descTag}${extTag}</trkpt>`;
    })
    .join('\n');

  const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MotoAtlas Blackbox" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(viagem.titulo)}</name>
    <desc>${escapeXml(
      `${viagem.origemNome} -> ${viagem.destinoNome} | ${viagem.distanciaTotalKm} km | Max ${viagem.velocidadeMaximaKmh} km/h`
    )}</desc>
    <time>${viagem.dataInicioISO}</time>
  </metadata>
  <trk>
    <name>${escapeXml(viagem.titulo)}</name>
    <type>motorcycle_${viagem.perfilCondutor}</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;

  return { fileName, xmlContent };
}

/* ============================================================================
 * 3. RADARES PESSOAIS MARCADOS PELO CONDUTOR
 * ========================================================================== */

export async function listarRadaresPessoais(): Promise<RadarPessoalDB[]> {
  const db = await getDB();
  return db.getAll('radares_pessoais');
}

export async function adicionarRadarPessoal(params: {
  lat: number;
  lng: number;
  limiteKmh: number;
  via?: string;
  local?: string;
  direcaoGraus?: number;
}): Promise<RadarPessoalDB> {
  const db = await getDB();
  const novo: RadarPessoalDB = {
    id: `rad-pessoal-${Date.now()}`,
    via: params.via?.trim() || 'Radar Pessoal',
    local:
      params.local?.trim() ||
      `Marcado em ${new Date().toLocaleDateString('pt-PT')}`,
    tipo: 'pessoal',
    limiteKmh: params.limiteKmh > 0 ? params.limiteKmh : 80,
    lat: params.lat,
    lng: params.lng,
    raioAlertaMetros: 550,
    dataCriacaoISO: new Date().toISOString(),
    direcaoGraus: params.direcaoGraus,
  };
  await db.put('radares_pessoais', novo);
  return novo;
}

export async function removerRadarPessoal(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('radares_pessoais', id);
}

/* ============================================================================
 * 4. LOCAIS GUARDADOS (CASA, TRABALHO, FAVORITOS, RECENTES)
 * ========================================================================== */

export async function listarLocaisGuardados(): Promise<LocalGuardado[]> {
  const db = await getDB();
  const todos = await db.getAllFromIndex('locais_guardados', 'por-data');
  return todos.reverse();
}

export async function guardarLocalFavorito(params: {
  id?: string;
  nome: string;
  subtitulo?: string;
  lat: number;
  lng: number;
  categoria: LocalGuardado['categoria'];
}): Promise<LocalGuardado> {
  const db = await getDB();
  const id =
    params.categoria === 'casa'
      ? 'local_casa'
      : params.categoria === 'trabalho'
      ? 'local_trabalho'
      : params.id || `local_${params.lat.toFixed(4)}_${params.lng.toFixed(4)}`;

  const existente = await db.get('locais_guardados', id);
  const registo: LocalGuardado = {
    id,
    nome: params.nome.trim(),
    subtitulo: params.subtitulo?.trim(),
    lat: params.lat,
    lng: params.lng,
    categoria: params.categoria,
    dataAtualizacaoISO: new Date().toISOString(),
    contagemUso: (existente?.contagemUso || 0) + 1,
  };

  await db.put('locais_guardados', registo);
  return registo;
}

export async function removerLocalGuardado(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('locais_guardados', id);
}

/* ============================================================================
 * 5. APRENDIZAGEM DE HÁBITOS DE VIAS PARA O COPILOTO IA
 * ========================================================================== */

export async function registarPassagemVias(
  vias: string[],
  velocidadeMediaKmh: number
): Promise<void> {
  if (!vias || vias.length === 0) return;
  const db = await getDB();
  const tx = db.transaction('habitos_vias', 'readwrite');
  const store = tx.objectStore('habitos_vias');
  const agoraISO = new Date().toISOString();

  for (const viaRaw of vias) {
    const viaNorm = viaRaw.trim().toUpperCase();
    if (viaNorm.length < 2) continue;
    const prev = await store.get(viaNorm);
    const n = (prev?.contagemPassagens || 0) + 1;
    const velNova = prev
      ? Math.round((prev.velocidadeMediaKmh * prev.contagemPassagens + velocidadeMediaKmh) / n)
      : Math.round(velocidadeMediaKmh);

    await store.put({
      viaNormalizada: viaNorm,
      contagemPassagens: n,
      ultimaPassagemISO: agoraISO,
      velocidadeMediaKmh: velNova,
    });
  }
  await tx.done;
}

export async function obterResumoHabitosParaIA(): Promise<{
  viasPreferidas: string[];
  contextoPrompt: string;
}> {
  try {
    const db = await getDB();
    const todos = await db.getAll('habitos_vias');
    if (todos.length === 0) {
      return { viasPreferidas: [], contextoPrompt: '' };
    }
    const top = todos
      .sort((a, b) => b.contagemPassagens - a.contagemPassagens)
      .slice(0, 6);
    const viasPreferidas = top.map((h) => h.viaNormalizada);
    const contextoPrompt = `Vias habituais do condutor: ${top
      .map((h) => `${h.viaNormalizada} (${h.contagemPassagens}x)`)
      .join(', ')}.`;
    return { viasPreferidas, contextoPrompt };
  } catch {
    return { viasPreferidas: [], contextoPrompt: '' };
  }
}
