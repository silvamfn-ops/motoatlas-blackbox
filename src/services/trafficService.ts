import { calcularDistanciaMetros, distanciaMinimaARotaMetros } from '../data/pontosNegrosPT';

export type TipoIncidenteTransito =
  | 'acidente'
  | 'engarrafamento'
  | 'corte_estrada'
  | 'obras'
  | 'perigo_via';

export interface IncidenteTransito {
  id: string;
  tipo: TipoIncidenteTransito;
  titulo: string;
  descricao: string;
  via: string;
  lat: number;
  lng: number;
  atrasoMin: number;
  severidade: 'baixa' | 'media' | 'alta' | 'critica';
  fonte: 'TomTom Live' | 'DGT / IP';
}

export interface ResumoTransitoRota {
  atrasoTotalMin: number;
  incidentes: IncidenteTransito[];
  nivelFluxo: 'livre' | 'moderado' | 'lento' | 'parado';
}

function mapearCategoriaTomTom(iconCategory?: number): {
  tipo: TipoIncidenteTransito;
  titulo: string;
} {
  switch (iconCategory) {
    case 1:
      return { tipo: 'acidente', titulo: 'Acidente na Via' };
    case 2:
    case 11:
      return { tipo: 'perigo_via', titulo: 'Condições Adversas / Nevoeiro' };
    case 3:
    case 4:
    case 5:
    case 10:
      return { tipo: 'perigo_via', titulo: 'Perigo / Obstáculo na Faixa' };
    case 6:
      return { tipo: 'engarrafamento', titulo: 'Engarrafamento / Trânsito Lento' };
    case 7:
    case 8:
      return { tipo: 'corte_estrada', titulo: 'Estrada Cortada / Via Fechada' };
    case 9:
      return { tipo: 'obras', titulo: 'Obras / Condicionamento' };
    default:
      return { tipo: 'perigo_via', titulo: 'Ocorrência de Trânsito' };
  }
}

function mapearSeveridadeTomTom(magnitude?: number): IncidenteTransito['severidade'] {
  if (magnitude === 4) return 'critica';
  if (magnitude === 3) return 'alta';
  if (magnitude === 2) return 'media';
  return 'baixa';
}

function calcularBoundingBox(
  coordenadas: Array<[number, number]>,
  margemGraus = 0.04
): { minLat: number; minLng: number; maxLat: number; maxLng: number } | null {
  if (!coordenadas || coordenadas.length === 0) return null;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const [lat, lng] of coordenadas) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }

  return {
    minLat: minLat - margemGraus,
    minLng: minLng - margemGraus,
    maxLat: maxLat + margemGraus,
    maxLng: maxLng + margemGraus,
  };
}

/**
 * Consulta incidentes de trânsito em tempo real via TomTom Traffic Incidents v5
 * para uma bounding box, filtrando apenas ocorrências próximas à rota ou raio ativo.
 */
export async function consultarIncidentesTomTom(
  tomtomApiKey: string,
  bbox: { minLat: number; minLng: number; maxLat: number; maxLng: number }
): Promise<IncidenteTransito[]> {
  const key = tomtomApiKey.trim();
  if (!key) return [];

  const bboxStr = `${bbox.minLng.toFixed(5)},${bbox.minLat.toFixed(5)},${bbox.maxLng.toFixed(
    5
  )},${bbox.maxLat.toFixed(5)}`;

  const fields = encodeURIComponent(
    '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description,code},from,to,length,delay,roadNumbers}}}'
  );

  const url = `https://api.tomtom.com/traffic/services/5/incidentDetails?key=${encodeURIComponent(
    key
  )}&bbox=${bboxStr}&fields=${fields}&language=pt-PT&timeValidityFilter=present`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const data = await res.json();
    const rawList: any[] = data?.incidents || [];
    const resultados: IncidenteTransito[] = [];

    for (const item of rawList) {
      const props = item?.properties || {};
      const geom = item?.geometry || {};
      let lat = 0;
      let lng = 0;

      if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
        lng = Number(geom.coordinates[0]);
        lat = Number(geom.coordinates[1]);
      } else if (
        geom.type === 'LineString' &&
        Array.isArray(geom.coordinates) &&
        geom.coordinates.length > 0
      ) {
        const mid = geom.coordinates[Math.floor(geom.coordinates.length / 2)];
        lng = Number(mid[0]);
        lat = Number(mid[1]);
      }

      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
        continue;
      }

      const { tipo, titulo } = mapearCategoriaTomTom(props.iconCategory);
      const severidade = mapearSeveridadeTomTom(props.magnitudeOfDelay);
      const via =
        Array.isArray(props.roadNumbers) && props.roadNumbers.length > 0
          ? props.roadNumbers.join('/')
          : 'Via Local';

      const descEvento =
        Array.isArray(props.events) && props.events[0]?.description
          ? props.events[0].description
          : titulo;
      const trecho =
        props.from && props.to
          ? `${props.from} → ${props.to}`
          : props.from || props.to || '';

      const atrasoSeg = typeof props.delay === 'number' ? props.delay : 0;
      const atrasoMin = Math.max(0, Math.round(atrasoSeg / 60));

      resultados.push({
        id: String(props.id || `${lat.toFixed(4)}_${lng.toFixed(4)}_${tipo}`),
        tipo,
        titulo,
        descricao: trecho ? `${descEvento} (${trecho})` : descEvento,
        via,
        lat,
        lng,
        atrasoMin,
        severidade,
        fonte: 'TomTom Live',
      });
    }

    return resultados;
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

/**
 * Avalia trânsito, acidentes e cortes ao longo de uma rota candidata.
 */
export async function avaliarTransitoNaRota(
  tomtomApiKey: string,
  coordenadas: Array<[number, number]>
): Promise<ResumoTransitoRota> {
  if (!tomtomApiKey.trim() || coordenadas.length === 0) {
    return {
      atrasoTotalMin: 0,
      incidentes: [],
      nivelFluxo: 'livre',
    };
  }

  const bbox = calcularBoundingBox(coordenadas, 0.035);
  if (!bbox) {
    return { atrasoTotalMin: 0, incidentes: [], nivelFluxo: 'livre' };
  }

  const todosIncidentes = await consultarIncidentesTomTom(tomtomApiKey, bbox);

  // Filtrar apenas incidentes que estejam efetivamente no traçado da rota (<= 65m do eixo da via)
  const incidentesNaRota = todosIncidentes.filter(
    (inc) => distanciaMinimaARotaMetros(inc.lat, inc.lng, coordenadas) <= 65
  );

  const atrasoTotalMin = incidentesNaRota.reduce((acc, inc) => acc + inc.atrasoMin, 0);
  const temCorte = incidentesNaRota.some((i) => i.tipo === 'corte_estrada');
  const temAcidente = incidentesNaRota.some((i) => i.tipo === 'acidente');

  let nivelFluxo: ResumoTransitoRota['nivelFluxo'] = 'livre';
  if (temCorte || atrasoTotalMin >= 20) nivelFluxo = 'parado';
  else if (temAcidente || atrasoTotalMin >= 8) nivelFluxo = 'lento';
  else if (atrasoTotalMin >= 3 || incidentesNaRota.length > 0) nivelFluxo = 'moderado';

  return {
    atrasoTotalMin,
    incidentes: incidentesNaRota,
    nivelFluxo,
  };
}

/**
 * Consulta incidentes num raio em torno da mota (útil na Condução Livre e alertas em tempo real).
 */
export async function consultarIncidentesEmRaio(
  tomtomApiKey: string,
  lat: number,
  lng: number,
  raioKm = 12
): Promise<IncidenteTransito[]> {
  if (!tomtomApiKey.trim()) return [];
  const delta = raioKm / 111;
  const incidentes = await consultarIncidentesTomTom(tomtomApiKey, {
    minLat: lat - delta,
    maxLat: lat + delta,
    minLng: lng - delta,
    maxLng: lng + delta,
  });
  return incidentes.filter(
    (inc) => calcularDistanciaMetros(lat, lng, inc.lat, inc.lng) <= raioKm * 1000
  );
}
