import { extrairPontosAmostragem, RotaCandidata } from './aiRouteService';
import { avaliarTransitoNaRota, IncidenteTransito } from './trafficService';
import {
  calcularBearingGraus,
  calcularDistanciaMetros,
  detetarPontosNegrosNaRota,
  PontoNegroANSR,
} from '../data/pontosNegrosPT';
import {
  detetarRadaresNaRota,
  RadarSINCRO,
  RADARES_SINCRO_PT,
} from '../data/radaresPT';

export type PerfilCondutorMota = 'urban' | 'standard' | 'touring';

export const PERFIS_CONDUTOR_CONFIG: Record<
  PerfilCondutorMota,
  {
    id: PerfilCondutorMota;
    nome: string;
    icone: string;
    fatorAtrasoTransito: number;
    resumoCurto: string;
    descricao: string;
  }
> = {
  urban: {
    id: 'urban',
    nome: 'Urban Rider',
    icone: '⚡',
    fatorAtrasoTransito: 0.35,
    resumoCurto: 'Filtra trânsito • Eixos diretos',
    descricao:
      'Mota ágil sem malas laterais. Atravessa filas de trânsito com facilidade (considera ~35% do atraso automóvel) e mantém eixos diretos tipo Waze.',
  },
  standard: {
    id: 'standard',
    nome: 'Standard',
    icone: '🏍️',
    fatorAtrasoTransito: 0.6,
    resumoCurto: 'Equilíbrio diário • Top-case',
    descricao:
      'Uso misto diário com filtragem moderada (~60% do atraso automóvel). Mantém eixos principais e só desvia em congestionamentos severos.',
  },
  touring: {
    id: 'touring',
    nome: 'Touring',
    icone: '🧳',
    fatorAtrasoTransito: 0.92,
    resumoCurto: 'Malas laterais / Passageiro',
    descricao:
      'Condução com malas laterais, bagagem ou passageiro (~92% do atraso automóvel). Evita filas apertadas e privilegia fluidez e conforto.',
  },
};

export interface LocalPonto {
  nome: string;
  subtitulo?: string;
  lat: number;
  lng: number;
  fonte?: 'google' | 'osm';
  categoria?: string;
  offRoad?: boolean;
}

export interface OpcoesPesquisaLocal {
  googleApiKey?: string;
  posicaoAtual?: { lat: number; lng: number } | null;
}

export interface FaixaVia {
  direcao: 'left' | 'slight left' | 'straight' | 'slight right' | 'right' | 'uturn';
  ativa: boolean;
}

export interface PassoNavegacao {
  instrucao: string;
  rua: string;
  distanciaMetros: number;
  tipoManobra: string;
  modificador?: string;
  saidaRotunda?: number;
  anguloSaidaRotunda?: number;
  coordenada: [number, number];
  limiteViaKmh: number;
  faixas: FaixaVia[];
}

export interface RotaCompleta extends RotaCandidata {
  coordenadas: Array<[number, number]>;
  tipoVia: 'rapida' | 'sem_portagens' | 'sinuosa';
  passos: PassoNavegacao[];
  pontosNegrosRota: PontoNegroANSR[];
  radaresRota: RadarSINCRO[];
  incidentesTransitoRota: IncidenteTransito[];
  nivelTransito: 'livre' | 'moderado' | 'lento' | 'parado';
  aproximacaoOffRoad?: {
    pontoEstrada: [number, number];
    pontoDestino: [number, number];
    distanciaMetros: number;
    azimuteGraus: number;
  };
}

async function pesquisarGooglePlacesPOI(
  query: string,
  googleApiKey: string,
  posicaoAtual?: { lat: number; lng: number } | null
): Promise<LocalPonto[]> {
  if (!googleApiKey.trim()) return [];
  try {
    const bodyPayload: Record<string, any> = {
      textQuery: query.trim(),
      languageCode: 'pt-PT',
      maxResultCount: 6,
    };

    if (posicaoAtual && Number.isFinite(posicaoAtual.lat) && Number.isFinite(posicaoAtual.lng)) {
      bodyPayload.locationBias = {
        circle: {
          center: {
            latitude: posicaoAtual.lat,
            longitude: posicaoAtual.lng,
          },
          radius: 50000.0,
        },
      };
    }

    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': googleApiKey.trim(),
        'X-Goog-FieldMask':
          'places.displayName,places.formattedAddress,places.location,places.primaryTypeDisplayName',
      },
      body: JSON.stringify(bodyPayload),
    });

    if (!res.ok) return [];
    const data = await res.json();
    const places = Array.isArray(data?.places) ? data.places : [];

    return places
      .filter((p: any) => p?.location && typeof p.location.latitude === 'number')
      .map((p: any) => ({
        nome: p.displayName?.text || query.trim(),
        subtitulo: p.formattedAddress || '',
        lat: p.location.latitude,
        lng: p.location.longitude,
        fonte: 'google' as const,
        categoria: p.primaryTypeDisplayName?.text || undefined,
      }));
  } catch {
    return [];
  }
}

async function pesquisarNominatimOSM(query: string): Promise<LocalPonto[]> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
      query
    )}&limit=6&addressdetails=1`;
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'pt-PT,pt' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.map((item: any) => {
      const partes = item.display_name.split(',');
      return {
        nome: partes[0].trim(),
        subtitulo: partes.slice(1, 4).join(', ').trim(),
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
        fonte: 'osm' as const,
      };
    });
  } catch {
    return [];
  }
}

export async function pesquisarLocal(
  query: string,
  opcoes?: OpcoesPesquisaLocal
): Promise<LocalPonto[]> {
  if (!query || query.trim().length < 2) return [];

  const chaveGoogle = opcoes?.googleApiKey?.trim() || '';
  if (chaveGoogle) {
    const resultadosGoogle = await pesquisarGooglePlacesPOI(
      query,
      chaveGoogle,
      opcoes?.posicaoAtual
    );
    if (resultadosGoogle.length > 0) {
      return resultadosGoogle;
    }
  }

  return pesquisarNominatimOSM(query);
}

export function isManobraRotunda(type?: string, modifier?: string): boolean {
  const t = (type || '').toLowerCase();
  const m = (modifier || '').toLowerCase();
  return (
    t.includes('roundabout') ||
    t.includes('rotary') ||
    m.includes('roundabout') ||
    m.includes('rotary')
  );
}

function traduzirManobraOSRM(type?: string, modifier?: string, exit?: number): string {
  if (type === 'arrive') return 'Chegada ao destino';
  if (type === 'depart') return 'Iniciar marcha';
  if (isManobraRotunda(type, modifier)) {
    if (typeof exit === 'number' && exit > 0) {
      return `Na rotunda, sair na ${exit}.ª saída`;
    }
    return 'Entrar na rotunda';
  }
  if (type === 'off ramp') {
    if (modifier?.includes('left')) return 'Sair à esquerda';
    return 'Sair à direita';
  }
  if (type === 'fork') {
    if (modifier?.includes('left')) return 'Manter à esquerda na bifurcação';
    return 'Manter à direita na bifurcação';
  }
  if (modifier?.includes('sharp left')) return 'Curva fechada à esquerda';
  if (modifier?.includes('sharp right')) return 'Curva fechada à direita';
  if (modifier?.includes('slight left')) return 'Manter à esquerda';
  if (modifier?.includes('slight right')) return 'Manter à direita';
  if (modifier?.includes('left')) return 'Virar à esquerda';
  if (modifier?.includes('right')) return 'Virar à direita';
  if (modifier?.includes('uturn')) return 'Inversão de marcha';
  return 'Seguir em frente';
}

function estimarLimiteViaPortugal(ref?: string, name?: string): number {
  const texto = `${ref || ''} ${name || ''}`.toUpperCase();
  if (/\bA\d+\b/.test(texto) || texto.includes('AUTOESTRADA') || texto.includes('AUTOVÍA')) return 120;
  if (/\bIC\d+\b/.test(texto) || /\bIP\d+\b/.test(texto)) return 100;
  if (/\bN\d+\b/.test(texto) || /\bEN\d+\b/.test(texto) || /\bER\d+\b/.test(texto)) return 90;
  return 50;
}

function normalizarDirecaoFaixa(ind?: string): FaixaVia['direcao'] {
  if (!ind) return 'straight';
  if (ind.includes('slight left')) return 'slight left';
  if (ind.includes('slight right')) return 'slight right';
  if (ind.includes('left')) return 'left';
  if (ind.includes('right')) return 'right';
  if (ind.includes('uturn')) return 'uturn';
  return 'straight';
}

function extrairFaixasPasso(step: any): FaixaVia[] {
  const intersections = step.intersections || [];
  for (let i = intersections.length - 1; i >= 0; i--) {
    const lanes = intersections[i]?.lanes;
    if (Array.isArray(lanes) && lanes.length > 1) {
      return lanes.map((l: any) => ({
        direcao: normalizarDirecaoFaixa(l.indications?.[0]),
        ativa: Boolean(l.valid),
      }));
    }
  }

  const type = step.maneuver?.type || '';
  const mod = step.maneuver?.modifier || '';
  const textoVia = `${step.ref || ''} ${step.name || ''}`.toUpperCase();
  const isViaMultifaixa =
    /\b(A\d+|IC\d+|IP\d+|2\.ª CIRCULAR|CRIL|CREL|VCI)\b/.test(textoVia) ||
    type === 'off ramp' ||
    type === 'fork';

  if (isViaMultifaixa) {
    if (mod.includes('right') || type === 'off ramp') {
      return [
        { direcao: 'straight', ativa: false },
        { direcao: 'straight', ativa: false },
        { direcao: 'straight', ativa: false },
        { direcao: 'slight right', ativa: true },
      ];
    }
    if (mod.includes('left')) {
      return [
        { direcao: 'slight left', ativa: true },
        { direcao: 'straight', ativa: false },
        { direcao: 'straight', ativa: false },
      ];
    }
    return [
      { direcao: 'straight', ativa: true },
      { direcao: 'straight', ativa: true },
      { direcao: 'straight', ativa: false },
    ];
  }

  if (mod.includes('left')) {
    return [
      { direcao: 'left', ativa: true },
      { direcao: 'straight', ativa: false },
    ];
  }
  if (mod.includes('right')) {
    return [
      { direcao: 'straight', ativa: false },
      { direcao: 'right', ativa: true },
    ];
  }

  // Fallback inteligente para rotundas de 2 faixas quando o OSRM não devolve dados explícitos de faixas:
  // 1.ª saída -> via da direita; 2.ª saída -> ambas; 3.ª+ saída -> via da esquerda/interior.
  if (isManobraRotunda(type, mod)) {
    const exitN = Number(step.maneuver?.exit ?? step.exit ?? 0);
    if (exitN === 1) {
      return [
        { direcao: 'straight', ativa: false },
        { direcao: 'slight right', ativa: true },
      ];
    }
    if (exitN >= 3) {
      return [
        { direcao: 'slight left', ativa: true },
        { direcao: 'straight', ativa: false },
      ];
    }
    return [
      { direcao: 'straight', ativa: true },
      { direcao: 'straight', ativa: true },
    ];
  }

  return [{ direcao: 'straight', ativa: true }];
}

// Calcula índice de sinuosidade (0 a 100) medindo variações angulares acumuladas por km
function calcularIndiceSinuosidade(coords: Array<[number, number]>, distanciaKm: number): number {
  if (coords.length < 6 || distanciaKm <= 0) return 10;
  let anguloAcumulado = 0;
  let prevBearing = calcularBearingGraus(coords[0][0], coords[0][1], coords[2][0], coords[2][1]);

  for (let i = 2; i < coords.length - 2; i += 2) {
    const b = calcularBearingGraus(coords[i][0], coords[i][1], coords[i + 2][0], coords[i + 2][1]);
    let diff = Math.abs(b - prevBearing);
    if (diff > 180) diff = 360 - diff;
    if (diff > 8 && diff < 140) {
      anguloAcumulado += diff;
    }
    prevBearing = b;
  }

  const grausPorKm = anguloAcumulado / Math.max(1, distanciaKm);
  return Math.min(99, Math.max(12, Math.round((grausPorKm / 45) * 100)));
}

export async function calcularRotasAlternativas(
  origem: LocalPonto,
  destino: LocalPonto,
  paragemIntermedia?: LocalPonto | null,
  listaRadaresBase: RadarSINCRO[] = RADARES_SINCRO_PT,
  tomtomApiKey = '',
  perfilCondutor: PerfilCondutorMota = 'standard'
): Promise<RotaCompleta[]> {
  const fatorTransitoMota =
    PERFIS_CONDUTOR_CONFIG[perfilCondutor]?.fatorAtrasoTransito ?? 0.6;
  const horaPartida = new Date();
  const rotas: RotaCompleta[] = [];

  const coordsParam = paragemIntermedia
    ? `${origem.lng},${origem.lat};${paragemIntermedia.lng},${paragemIntermedia.lat};${destino.lng},${destino.lat}`
    : `${origem.lng},${origem.lat};${destino.lng},${destino.lat}`;

  const urlPrincipal = `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=geojson&alternatives=3&steps=true`;

  // Valhalla OpenStreetMap Routing suporta nativamente costing="motorcycle" com use_tolls e use_highways
  const valhallaLocations = paragemIntermedia
    ? [
        { lat: origem.lat, lon: origem.lng, type: 'break' },
        { lat: paragemIntermedia.lat, lon: paragemIntermedia.lng, type: 'through' },
        { lat: destino.lat, lon: destino.lng, type: 'break' },
      ]
    : [
        { lat: origem.lat, lon: origem.lng, type: 'break' },
        { lat: destino.lat, lon: destino.lng, type: 'break' },
      ];

  const pedirValhallaMota = async (opcoesCosting: Record<string, number>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const resp = await fetch('https://valhalla1.openstreetmap.de/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          locations: valhallaLocations,
          costing: 'motorcycle',
          costing_options: {
            motorcycle: opcoesCosting,
          },
          directions_options: {
            units: 'kilometers',
            language: 'pt-PT',
          },
        }),
      });
      if (!resp.ok) throw new Error(`Valhalla HTTP ${resp.status}`);
      return await resp.json();
    } finally {
      clearTimeout(timer);
    }
  };

  const [resPrincipal, resValhallaSemPortagens, resValhallaTouring] = await Promise.allSettled([
    fetch(urlPrincipal).then((r) => r.json()),
    pedirValhallaMota({ use_tolls: 0.0, use_highways: 0.45, use_trails: 0.0 }),
    pedirValhallaMota({ use_tolls: 0.0, use_highways: 0.05, use_trails: 0.45 }),
  ]);

  const processarRotaOSRM = (
    route: any,
    id: string,
    labelPrefix: string,
    temPortagens: boolean,
    tipoVia: 'rapida' | 'sem_portagens' | 'sinuosa'
  ): RotaCompleta => {
    const coordsLatLng: Array<[number, number]> = route.geometry.coordinates.map(
      (c: [number, number]) => [c[1], c[0]]
    );
    const coordsObj = coordsLatLng.map(([lat, lng]) => ({ lat, lng }));
    const distanciaKm = Math.max(1, Math.round(route.distance / 1000));
    const tempoEstimadoMin = Math.max(1, Math.round(route.duration / 60));
    const indiceSinuosidade = calcularIndiceSinuosidade(coordsLatLng, distanciaKm);

    const stepsRaw = (route.legs || []).flatMap((leg: any) => leg.steps || []);

    const passos: PassoNavegacao[] = stepsRaw.map((s: any, idx: number) => {
      const mType = s.maneuver?.type || 'straight';
      const mMod = s.maneuver?.modifier;
      let exitNum: number | undefined =
        typeof s.maneuver?.exit === 'number' && s.maneuver.exit > 0
          ? s.maneuver.exit
          : typeof s.exit === 'number' && s.exit > 0
          ? s.exit
          : undefined;

      if (isManobraRotunda(mType, mMod) && !exitNum && stepsRaw[idx + 1]) {
        const nextStep = stepsRaw[idx + 1];
        if (isManobraRotunda(nextStep.maneuver?.type, nextStep.maneuver?.modifier)) {
          const nextExit = nextStep.maneuver?.exit ?? nextStep.exit;
          if (typeof nextExit === 'number' && nextExit > 0) {
            exitNum = nextExit;
          }
        }
      }

      const tipoNormalizado = isManobraRotunda(mType, mMod) ? 'roundabout' : mType;

      // Calcula o ângulo real da saída da rotunda relativamente ao sentido de entrada (0° = em frente, +90° = direita, -90° = esquerda, 180° = inversão)
      let anguloSaidaRotunda: number | undefined = undefined;
      if (tipoNormalizado === 'roundabout') {
        const bBefore = typeof s.maneuver?.bearing_before === 'number' ? s.maneuver.bearing_before : undefined;
        let bAfter = typeof s.maneuver?.bearing_after === 'number' ? s.maneuver.bearing_after : undefined;

        // Se o passo seguinte for `exit roundabout`, o bearing_after desse passo dá o rumo exato da saída!
        const nextS = stepsRaw[idx + 1];
        if (nextS && isManobraRotunda(nextS.maneuver?.type, nextS.maneuver?.modifier)) {
          if (typeof nextS.maneuver?.bearing_after === 'number') {
            bAfter = nextS.maneuver.bearing_after;
          }
        }

        if (typeof bBefore === 'number' && typeof bAfter === 'number') {
          let rel = ((bAfter - bBefore + 540) % 360) - 180;
          // Evita ângulos demasiado próximos da entrada (180°) para manter legibilidade gráfica
          if (Math.abs(rel) > 165) rel = rel >= 0 ? 155 : -155;
          anguloSaidaRotunda = Math.round(rel);
        }
      }

      return {
        instrucao: traduzirManobraOSRM(tipoNormalizado, mMod, exitNum),
        rua: s.name || s.ref || 'Via sem nome',
        distanciaMetros: Math.round(s.distance || 0),
        tipoManobra: tipoNormalizado,
        modificador: mMod,
        saidaRotunda: exitNum,
        anguloSaidaRotunda,
        coordenada: [
          s.maneuver?.location?.[1] || origem.lat,
          s.maneuver?.location?.[0] || origem.lng,
        ],
        limiteViaKmh: estimarLimiteViaPortugal(s.ref, s.name),
        faixas: extrairFaixasPasso(s),
      };
    });

    const vias = Array.from(
      new Set(
        stepsRaw
          .map((s: any) => s.ref || s.name)
          .filter((n: string) => n && n.length > 1)
      )
    ).slice(0, 3);

    const prefixoParagem = paragemIntermedia ? `Via ${paragemIntermedia.nome} • ` : '';
    const resumoVias =
      vias.length > 0 ? `${prefixoParagem}Via ${vias.join(', ')}` : `${prefixoParagem}${labelPrefix}`;

    const pontosNegrosRota = detetarPontosNegrosNaRota(coordsLatLng);
    const radaresRota = detetarRadaresNaRota(coordsLatLng, listaRadaresBase);
    const viasPontosNegros = Array.from(new Set(pontosNegrosRota.map((p) => p.via)));

    const ultimoCoord = coordsLatLng[coordsLatLng.length - 1];
    const distOffRoadM = ultimoCoord
      ? Math.round(calcularDistanciaMetros(ultimoCoord[0], ultimoCoord[1], destino.lat, destino.lng))
      : 0;
    const temAproximacaoOffRoad = Boolean(ultimoCoord && (destino.offRoad || distOffRoadM > 35) && distOffRoadM > 5);
    const aproximacaoOffRoad =
      temAproximacaoOffRoad && ultimoCoord
        ? {
            pontoEstrada: ultimoCoord,
            pontoDestino: [destino.lat, destino.lng] as [number, number],
            distanciaMetros: distOffRoadM,
            azimuteGraus: Math.round(
              calcularBearingGraus(ultimoCoord[0], ultimoCoord[1], destino.lat, destino.lng)
            ),
          }
        : undefined;

    const viasTexto = vias.join(' ').toUpperCase();
    const detetouAutoestradaPortagem =
      temPortagens && /\bA(1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|22|23|24|25|28|29|33|41|42)\b/.test(viasTexto);

    return {
      id,
      resumo: aproximacaoOffRoad
        ? `${resumoVias} + ${aproximacaoOffRoad.distanciaMetros}m Off-Road (${aproximacaoOffRoad.azimuteGraus}°)`
        : resumoVias,
      distanciaKm,
      tempoEstimadoMin,
      atrasoTransitoMin: 0,
      temPortagens: detetouAutoestradaPortagem,
      indiceSinuosidade,
      incidentes: [],
      coordenadas: coordsLatLng,
      tipoVia,
      passos,
      pontosNegrosRota,
      radaresRota,
      incidentesTransitoRota: [],
      nivelTransito: 'livre',
      pontosNegrosCount: pontosNegrosRota.length,
      pontosNegrosVias: viasPontosNegros,
      pontosAmostragem: extrairPontosAmostragem(coordsObj, tempoEstimadoMin, horaPartida),
      aproximacaoOffRoad,
    };
  };

  const decodificarPolyline6 = (encoded: string): Array<[number, number]> => {
    const coords: Array<[number, number]> = [];
    let index = 0;
    let lat = 0;
    let lng = 0;
    while (index < encoded.length) {
      let b: number;
      let shift = 0;
      let result = 0;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const dlat = result & 1 ? ~(result >> 1) : result >> 1;
      lat += dlat;

      shift = 0;
      result = 0;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const dlng = result & 1 ? ~(result >> 1) : result >> 1;
      lng += dlng;

      coords.push([lat / 1e6, lng / 1e6]);
    }
    return coords;
  };

  const mapearManobraValhalla = (typeCode: number): { tipo: string; mod?: string } => {
    switch (typeCode) {
      case 1:
      case 2:
      case 3:
        return { tipo: 'depart' };
      case 4:
      case 5:
      case 6:
        return { tipo: 'arrive' };
      case 7:
      case 8:
        return { tipo: 'continue', mod: 'straight' };
      case 9:
        return { tipo: 'turn', mod: 'slight right' };
      case 10:
        return { tipo: 'turn', mod: 'right' };
      case 11:
        return { tipo: 'turn', mod: 'sharp right' };
      case 12:
      case 13:
        return { tipo: 'turn', mod: 'uturn' };
      case 14:
        return { tipo: 'turn', mod: 'sharp left' };
      case 15:
        return { tipo: 'turn', mod: 'left' };
      case 16:
        return { tipo: 'turn', mod: 'slight left' };
      case 18:
      case 20:
        return { tipo: 'off ramp', mod: 'right' };
      case 19:
      case 21:
        return { tipo: 'off ramp', mod: 'left' };
      case 23:
        return { tipo: 'fork', mod: 'right' };
      case 24:
        return { tipo: 'fork', mod: 'left' };
      case 26:
      case 27:
        return { tipo: 'roundabout' };
      default:
        return { tipo: 'turn', mod: 'straight' };
    }
  };

  const processarRotaValhalla = (
    trip: any,
    id: string,
    labelPrefix: string,
    tipoVia: 'sem_portagens' | 'sinuosa'
  ): RotaCompleta | null => {
    const legs = Array.isArray(trip?.legs) ? trip.legs : [];
    if (legs.length === 0) return null;

    const coordsLatLng: Array<[number, number]> = [];
    for (const leg of legs) {
      if (typeof leg.shape === 'string' && leg.shape.length > 0) {
        const pts = decodificarPolyline6(leg.shape);
        if (coordsLatLng.length > 0 && pts.length > 0) {
          coordsLatLng.push(...pts.slice(1));
        } else {
          coordsLatLng.push(...pts);
        }
      }
    }
    if (coordsLatLng.length < 2) return null;

    const coordsObj = coordsLatLng.map(([lat, lng]) => ({ lat, lng }));
    const distRawKm = typeof trip.summary?.length === 'number' ? trip.summary.length : 1;
    const durRawSec = typeof trip.summary?.time === 'number' ? trip.summary.time : 60;
    const distanciaKm = Math.max(1, Math.round(distRawKm));
    const tempoEstimadoMin = Math.max(1, Math.round(durRawSec / 60));
    const indiceSinuosidade = calcularIndiceSinuosidade(coordsLatLng, distanciaKm);

    const passos: PassoNavegacao[] = [];
    const nomesViasSet = new Set<string>();

    for (const leg of legs) {
      const legCoords = typeof leg.shape === 'string' ? decodificarPolyline6(leg.shape) : coordsLatLng;
      const maneuvers = Array.isArray(leg.maneuvers) ? leg.maneuvers : [];
      for (const m of maneuvers) {
        const { tipo, mod } = mapearManobraValhalla(Number(m.type ?? 8));
        const exitNum =
          typeof m.roundabout_exit_count === 'number' && m.roundabout_exit_count > 0
            ? m.roundabout_exit_count
            : undefined;
        const streetArr = Array.isArray(m.street_names) ? m.street_names : [];
        const beginStreetArr = Array.isArray(m.begin_street_names) ? m.begin_street_names : [];
        const ruaNome = streetArr[0] || beginStreetArr[0] || 'Via sem nome';
        if (ruaNome && ruaNome !== 'Via sem nome' && ruaNome.length > 1) {
          nomesViasSet.add(ruaNome);
        }
        const shapeIdx = Math.min(
          Math.max(0, Number(m.begin_shape_index ?? 0)),
          Math.max(0, legCoords.length - 1)
        );
        const coordPasso: [number, number] = legCoords[shapeIdx] || [origem.lat, origem.lng];
        const distM = Math.round((Number(m.length ?? 0)) * 1000);
        const instrucao =
          typeof m.instruction === 'string' && m.instruction.trim().length > 0
            ? m.instruction.trim()
            : traduzirManobraOSRM(tipo, mod, exitNum);

        passos.push({
          instrucao,
          rua: ruaNome,
          distanciaMetros: distM,
          tipoManobra: tipo,
          modificador: mod,
          saidaRotunda: exitNum,
          coordenada: coordPasso,
          limiteViaKmh: estimarLimiteViaPortugal(ruaNome, ruaNome),
          faixas: extrairFaixasPasso({
            maneuver: { type: tipo, modifier: mod, exit: exitNum },
            name: ruaNome,
          }),
        });
      }
    }

    const vias = Array.from(nomesViasSet).slice(0, 3);
    const prefixoParagem = paragemIntermedia ? `Via ${paragemIntermedia.nome} • ` : '';
    const resumoVias =
      vias.length > 0 ? `${prefixoParagem}Via ${vias.join(', ')}` : `${prefixoParagem}${labelPrefix}`;

    const pontosNegrosRota = detetarPontosNegrosNaRota(coordsLatLng);
    const radaresRota = detetarRadaresNaRota(coordsLatLng, listaRadaresBase);
    const viasPontosNegros = Array.from(new Set(pontosNegrosRota.map((p) => p.via)));

    const ultimoCoord = coordsLatLng[coordsLatLng.length - 1];
    const distOffRoadM = ultimoCoord
      ? Math.round(calcularDistanciaMetros(ultimoCoord[0], ultimoCoord[1], destino.lat, destino.lng))
      : 0;
    const temAproximacaoOffRoad = Boolean(
      ultimoCoord && (destino.offRoad || distOffRoadM > 35) && distOffRoadM > 5
    );
    const aproximacaoOffRoad =
      temAproximacaoOffRoad && ultimoCoord
        ? {
            pontoEstrada: ultimoCoord,
            pontoDestino: [destino.lat, destino.lng] as [number, number],
            distanciaMetros: distOffRoadM,
            azimuteGraus: Math.round(
              calcularBearingGraus(ultimoCoord[0], ultimoCoord[1], destino.lat, destino.lng)
            ),
          }
        : undefined;

    return {
      id,
      resumo: aproximacaoOffRoad
        ? `${resumoVias} + ${aproximacaoOffRoad.distanciaMetros}m Off-Road (${aproximacaoOffRoad.azimuteGraus}°)`
        : resumoVias,
      distanciaKm,
      tempoEstimadoMin,
      atrasoTransitoMin: 0,
      temPortagens: false,
      indiceSinuosidade,
      incidentes: [],
      coordenadas: coordsLatLng,
      tipoVia,
      passos,
      pontosNegrosRota,
      radaresRota,
      incidentesTransitoRota: [],
      nivelTransito: 'livre',
      pontosNegrosCount: pontosNegrosRota.length,
      pontosNegrosVias: viasPontosNegros,
      pontosAmostragem: extrairPontosAmostragem(coordsObj, tempoEstimadoMin, horaPartida),
      aproximacaoOffRoad,
    };
  };

  // Fallback OSRM com waypoint de desvio lateral caso o Valhalla esteja indisponível
  const calcularDesvioOSRMFallback = async (
    fatorLateral: number,
    id: string,
    label: string,
    tipoVia: 'sem_portagens' | 'sinuosa'
  ): Promise<RotaCompleta | null> => {
    try {
      const midLat = (origem.lat + destino.lat) / 2;
      const midLng = (origem.lng + destino.lng) / 2;
      const dLat = destino.lat - origem.lat;
      const dLng = destino.lng - origem.lng;
      const viaLat = midLat - dLng * fatorLateral;
      const viaLng = midLng + dLat * fatorLateral;
      const coordsAlt = paragemIntermedia
        ? `${origem.lng},${origem.lat};${paragemIntermedia.lng},${paragemIntermedia.lat};${viaLng.toFixed(5)},${viaLat.toFixed(5)};${destino.lng},${destino.lat}`
        : `${origem.lng},${origem.lat};${viaLng.toFixed(5)},${viaLat.toFixed(5)};${destino.lng},${destino.lat}`;
      const urlAlt = `https://router.project-osrm.org/route/v1/driving/${coordsAlt}?overview=full&geometries=geojson&steps=true`;
      const resp = await fetch(urlAlt);
      if (!resp.ok) return null;
      const json = await resp.json();
      if (Array.isArray(json?.routes) && json.routes.length > 0) {
        return processarRotaOSRM(json.routes[0], id, label, false, tipoVia);
      }
      return null;
    } catch {
      return null;
    }
  };

  const rotasBrutasOSRM: any[] = [];
  if (resPrincipal.status === 'fulfilled' && Array.isArray(resPrincipal.value?.routes)) {
    rotasBrutasOSRM.push(...resPrincipal.value.routes);
  }

  // 1. Rota Rápida (OSRM principal)
  if (rotasBrutasOSRM.length > 0) {
    rotas.push(processarRotaOSRM(rotasBrutasOSRM[0], 'rota_rapida', 'Trajeto Mais Rápido', true, 'rapida'));
  }

  // 2. Rota Sem Portagens (Valhalla Motorcycle use_tolls=0 -> fallback alternativa OSRM / desvio)
  let rotaSemPortagensPronta: RotaCompleta | null = null;
  if (
    resValhallaSemPortagens.status === 'fulfilled' &&
    resValhallaSemPortagens.value?.trip
  ) {
    rotaSemPortagensPronta = processarRotaValhalla(
      resValhallaSemPortagens.value.trip,
      'rota_sem_portagens',
      'Sem Portagens / Nacionais',
      'sem_portagens'
    );
  }
  if (!rotaSemPortagensPronta) {
    const altSemPortagemOSRM = rotasBrutasOSRM.slice(1).find((r) => {
      const steps = (r.legs || []).flatMap((l: any) => l.steps || []);
      const viasStr = steps.map((s: any) => `${s.ref || ''} ${s.name || ''}`).join(' ').toUpperCase();
      return !/A(1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|22|23|24|25|28|29|33|41|42)/.test(viasStr);
    });
    if (altSemPortagemOSRM) {
      rotaSemPortagensPronta = processarRotaOSRM(
        altSemPortagemOSRM,
        'rota_sem_portagens',
        'Sem Portagens / Nacionais',
        false,
        'sem_portagens'
      );
    } else {
      rotaSemPortagensPronta = await calcularDesvioOSRMFallback(
        0.14,
        'rota_sem_portagens',
        'Sem Portagens / Nacionais',
        'sem_portagens'
      );
    }
  }
  if (rotaSemPortagensPronta) {
    rotas.push(rotaSemPortagensPronta);
  }

  // 3. Rota Sinuosa / Touring (Valhalla Motorcycle curvy -> fallback alternativa OSRM / desvio oposto)
  let rotaSinuosaPronta: RotaCompleta | null = null;
  if (
    resValhallaTouring.status === 'fulfilled' &&
    resValhallaTouring.value?.trip
  ) {
    rotaSinuosaPronta = processarRotaValhalla(
      resValhallaTouring.value.trip,
      'rota_sinuosa',
      'Estradas Nacionais / Touring',
      'sinuosa'
    );
  }
  if (!rotaSinuosaPronta) {
    if (rotasBrutasOSRM.length > 2) {
      rotaSinuosaPronta = processarRotaOSRM(
        rotasBrutasOSRM[2],
        'rota_sinuosa',
        'Estradas Nacionais / Touring',
        false,
        'sinuosa'
      );
    } else {
      rotaSinuosaPronta = await calcularDesvioOSRMFallback(
        -0.18,
        'rota_sinuosa',
        'Estradas Nacionais / Touring',
        'sinuosa'
      );
    }
  }
  if (rotaSinuosaPronta) {
    rotas.push(rotaSinuosaPronta);
  }

  if (tomtomApiKey.trim() && rotas.length > 0) {
    await Promise.all(
      rotas.map(async (r) => {
        const resumoTransito = await avaliarTransitoNaRota(tomtomApiKey, r.coordenadas);
        const atrasoAjustadoMota = Math.round(
          resumoTransito.atrasoTotalMin * fatorTransitoMota
        );
        r.atrasoTransitoMin = atrasoAjustadoMota;
        r.tempoEstimadoMin += atrasoAjustadoMota;
        r.incidentesTransitoRota = resumoTransito.incidentes;
        r.nivelTransito = resumoTransito.nivelFluxo;
        r.incidentes = resumoTransito.incidentes.map(
          (inc) =>
            `${inc.titulo} (${inc.via}): ${inc.descricao}${
              inc.atrasoMin > 0
                ? ` [+${Math.max(1, Math.round(inc.atrasoMin * fatorTransitoMota))}m mota / +${inc.atrasoMin}m carro]`
                : ''
            }`
        );
      })
    );
  }

  return rotas;
}
