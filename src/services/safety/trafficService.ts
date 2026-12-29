import {
  calcularDistanciaMetros,
  distanciaMinimaARotaMetros,
} from '../data/pontosNegrosPT';

export type TipoIncidenteTransito =
  | 'acidente'
  | 'engarrafamento'
  | 'corte_estrada'
  | 'obras'
  | 'perigo_via';

export type NivelTransitoSegmento = 1 | 2 | 3 | 4;

export interface IncidenteTransito {
  id: string;
  tipo: TipoIncidenteTransito;
  titulo: string;
  descricao: string;
  via: string;
  lat: number;
  lng: number;
  fimLat?: number;
  fimLng?: number;
  coordenadasTrecho?: Array<[number, number]>; // [lon, lat]
  atrasoMin: number;
  severidade: 'baixa' | 'media' | 'alta' | 'critica';
  nivelTransito: NivelTransitoSegmento;
  fonte: 'TomTom Live' | 'DGT / IP';
}

export interface ResumoTransitoRota {
  atrasoTotalMin: number;
  incidentes: IncidenteTransito[];
  nivelFluxo: 'livre' | 'moderado' | 'lento' | 'parado';
  routeTrafficGeoJson: GeoJSON.FeatureCollection;
  incidentMarkersGeoJson: GeoJSON.FeatureCollection;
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
      return { tipo: 'perigo_via', titulo: 'Obstáculo / Veículo Imobilizado na Via' };
    case 6:
      return { tipo: 'engarrafamento', titulo: 'Engarrafamento / Trânsito Lento' };
    case 7:
    case 8:
      return { tipo: 'corte_estrada', titulo: 'Estrada Cortada / Via Fechada' };
    case 9:
      return { tipo: 'obras', titulo: 'Obras / Condicionamento na Via' };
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

function calcularNivelTransito(
  tipo: TipoIncidenteTransito,
  severidade: IncidenteTransito['severidade'],
  atrasoMin: number
): NivelTransitoSegmento {
  if (tipo === 'corte_estrada' || severidade === 'critica' || atrasoMin >= 12) {
    return 4; // Engarrafamento / Parado (#EF4444)
  }
  if (
    tipo === 'acidente' ||
    severidade === 'alta' ||
    atrasoMin >= 5
  ) {
    return 3; // Congestionado (#F97316)
  }
  if (
    tipo === 'engarrafamento' ||
    tipo === 'obras' ||
    tipo === 'perigo_via' ||
    severidade === 'media' ||
    atrasoMin >= 1
  ) {
    return 2; // Trânsito Lento (#FACC15)
  }
  return 1; // Livre (#00E5FF)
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
 * Constrói um GeoJSON segmentado por nível de trânsito (1..4) para colorir a borda
 * da linha da rota (amarelo, laranja, vermelho) mantendo o núcleo ciano/branco.
 * Nota: `routeCoordsLonLat` está no formato MapLibre `[lon, lat]`.
 */
export function construirGeoJsonRotaComTransito(
  routeCoordsLonLat?: Array<[number, number]>,
  incidentes: IncidenteTransito[] = []
): GeoJSON.FeatureCollection {
  if (!Array.isArray(routeCoordsLonLat) || routeCoordsLonLat.length < 2) {
    return {
      type: 'FeatureCollection',
      features: [],
    };
  }

  // Sem incidentes ativos: único LineString com trafficLevel = 1 (borda ciano padrão)
  if (!incidentes || incidentes.length === 0) {
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { trafficLevel: 1 },
          geometry: {
            type: 'LineString',
            coordinates: routeCoordsLonLat,
          },
        },
      ],
    };
  }

  const segmentLevels: NivelTransitoSegmento[] = new Array(
    routeCoordsLonLat.length - 1
  ).fill(1);

  for (let i = 0; i < routeCoordsLonLat.length - 1; i += 1) {
    const [lon1, lat1] = routeCoordsLonLat[i];
    const [lon2, lat2] = routeCoordsLonLat[i + 1];
    const midLat = (lat1 + lat2) / 2;
    const midLon = (lon1 + lon2) / 2;

    let maxLevel: NivelTransitoSegmento = 1;

    for (const inc of incidentes) {
      const raioInfluenciaMetros =
        inc.tipo === 'engarrafamento' || inc.tipo === 'corte_estrada' ? 450 : 260;

      let dist = calcularDistanciaMetros(midLat, midLon, inc.lat, inc.lng);

      if (
        typeof inc.fimLat === 'number' &&
        typeof inc.fimLng === 'number'
      ) {
        const distFim = calcularDistanciaMetros(
          midLat,
          midLon,
          inc.fimLat,
          inc.fimLng
        );
        if (distFim < dist) dist = distFim;
      }

      if (
        Array.isArray(inc.coordenadasTrecho) &&
        inc.coordenadasTrecho.length >= 2
      ) {
        for (let k = 0; k < inc.coordenadasTrecho.length; k += 2) {
          const [tLon, tLat] = inc.coordenadasTrecho[k];
          const dPt = calcularDistanciaMetros(midLat, midLon, tLat, tLon);
          if (dPt < dist) dist = dPt;
        }
      }

      if (dist <= raioInfluenciaMetros && inc.nivelTransito > maxLevel) {
        maxLevel = inc.nivelTransito;
      }
    }

    segmentLevels[i] = maxLevel;
  }

  // Agrupa segmentos consecutivos com o mesmo trafficLevel para manter o GeoJSON leve no WebGL
  const features: GeoJSON.Feature[] = [];
  let currentLevel: NivelTransitoSegmento = segmentLevels[0];
  let currentCoords: Array<[number, number]> = [
    routeCoordsLonLat[0],
    routeCoordsLonLat[1],
  ];

  for (let i = 1; i < segmentLevels.length; i += 1) {
    const lvl = segmentLevels[i];
    const nextCoord = routeCoordsLonLat[i + 1];
    if (lvl === currentLevel) {
      currentCoords.push(nextCoord);
    } else {
      features.push({
        type: 'Feature',
        properties: { trafficLevel: currentLevel },
        geometry: {
          type: 'LineString',
          coordinates: currentCoords,
        },
      });
      currentLevel = lvl;
      currentCoords = [routeCoordsLonLat[i], nextCoord];
    }
  }

  features.push({
    type: 'Feature',
    properties: { trafficLevel: currentLevel },
    geometry: {
      type: 'LineString',
      coordinates: currentCoords,
    },
  });

  return {
    type: 'FeatureCollection',
    features,
  };
}

/**
 * Constrói GeoJSON de pontos para marcadores táticos de acidentes, obras e obstáculos.
 */
export function construirGeoJsonMarcadoresIncidentes(
  incidentes: IncidenteTransito[]
): GeoJSON.FeatureCollection {
  if (!Array.isArray(incidentes) || incidentes.length === 0) {
    return {
      type: 'FeatureCollection',
      features: [],
    };
  }

  return {
    type: 'FeatureCollection',
    features: incidentes.map((inc) => ({
      type: 'Feature',
      properties: {
        id: inc.id,
        tipo: inc.tipo,
        titulo: inc.titulo,
        via: inc.via,
        severidade: inc.severidade,
        nivelTransito: inc.nivelTransito,
        simbolo:
          inc.tipo === 'acidente'
            ? '💥'
            : inc.tipo === 'corte_estrada'
              ? '⛔'
              : inc.tipo === 'obras'
                ? '🚧'
                : inc.tipo === 'engarrafamento'
                  ? '🚦'
                  : '⚠️',
      },
      geometry: {
        type: 'Point',
        coordinates: [inc.lng, inc.lat],
      },
    })),
  };
}

/**
 * Consulta incidentes de trânsito em tempo real via TomTom Traffic Incidents v5
 * para uma bounding box, filtrando ocorrências próximas à rota ou raio ativo.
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
    const rawList: Array<Record<string, unknown>> = Array.isArray(data?.incidents)
      ? data.incidents
      : [];
    const resultados: IncidenteTransito[] = [];

    for (const item of rawList) {
      const props = (item?.properties || {}) as Record<string, unknown>;
      const geom = (item?.geometry || {}) as Record<string, unknown>;
      let lat = 0;
      let lng = 0;
      let fimLat: number | undefined;
      let fimLng: number | undefined;
      let coordenadasTrecho: Array<[number, number]> | undefined;

      if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
        lng = Number(geom.coordinates[0]);
        lat = Number(geom.coordinates[1]);
      } else if (
        geom.type === 'LineString' &&
        Array.isArray(geom.coordinates) &&
        geom.coordinates.length > 0
      ) {
        const coordsArr = geom.coordinates as Array<[number, number]>;
        const first = coordsArr[0];
        const last = coordsArr[coordsArr.length - 1];
        lng = Number(first[0]);
        lat = Number(first[1]);
        fimLng = Number(last[0]);
        fimLat = Number(last[1]);
        coordenadasTrecho = coordsArr
          .filter((c) => Array.isArray(c) && c.length >= 2)
          .map((c) => [Number(c[0]), Number(c[1])]);
      }

      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        (lat === 0 && lng === 0)
      ) {
        continue;
      }

      const iconCat =
        typeof props.iconCategory === 'number' ? props.iconCategory : undefined;
      const magDelay =
        typeof props.magnitudeOfDelay === 'number'
          ? props.magnitudeOfDelay
          : undefined;

      const { tipo, titulo } = mapearCategoriaTomTom(iconCat);
      const severidade = mapearSeveridadeTomTom(magDelay);
      const roadNumbers = Array.isArray(props.roadNumbers)
        ? (props.roadNumbers as string[])
        : [];
      const via = roadNumbers.length > 0 ? roadNumbers.join('/') : 'Via Local';

      const eventsArr = Array.isArray(props.events)
        ? (props.events as Array<{ description?: string }>)
        : [];
      const descEvento = eventsArr[0]?.description || titulo;
      const fromStr = typeof props.from === 'string' ? props.from : '';
      const toStr = typeof props.to === 'string' ? props.to : '';
      const trecho =
        fromStr && toStr
          ? `${fromStr} → ${toStr}`
          : fromStr || toStr || '';

      const atrasoSeg = typeof props.delay === 'number' ? props.delay : 0;
      const atrasoMin = Math.max(0, Math.round(atrasoSeg / 60));
      const nivelTransito = calcularNivelTransito(tipo, severidade, atrasoMin);

      resultados.push({
        id: String(props.id || `${lat.toFixed(4)}_${lng.toFixed(4)}_${tipo}`),
        tipo,
        titulo,
        descricao: trecho ? `${descEvento} (${trecho})` : descEvento,
        via,
        lat,
        lng,
        fimLat,
        fimLng,
        coordenadasTrecho,
        atrasoMin,
        severidade,
        nivelTransito,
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
 * Avalia trânsito, acidentes e cortes ao longo de uma rota candidata (`[lat, lng]`).
 */
export async function avaliarTransitoNaRota(
  tomtomApiKey: string,
  coordenadasLatLng: Array<[number, number]>
): Promise<ResumoTransitoRota> {
  const coordsLonLat: Array<[number, number]> = coordenadasLatLng.map(
    ([lat, lng]) => [lng, lat]
  );

  if (!tomtomApiKey.trim() || coordenadasLatLng.length === 0) {
    return {
      atrasoTotalMin: 0,
      incidentes: [],
      nivelFluxo: 'livre',
      routeTrafficGeoJson: construirGeoJsonRotaComTransito(coordsLonLat, []),
      incidentMarkersGeoJson: construirGeoJsonMarcadoresIncidentes([]),
    };
  }

  const bbox = calcularBoundingBox(coordenadasLatLng, 0.035);
  if (!bbox) {
    return {
      atrasoTotalMin: 0,
      incidentes: [],
      nivelFluxo: 'livre',
      routeTrafficGeoJson: construirGeoJsonRotaComTransito(coordsLonLat, []),
      incidentMarkersGeoJson: construirGeoJsonMarcadoresIncidentes([]),
    };
  }

  const todosIncidentes = await consultarIncidentesTomTom(tomtomApiKey, bbox);

  // Filtrar incidentes que estejam efetivamente no traçado da rota (<= 75m do eixo da via)
  const incidentesNaRota = todosIncidentes.filter((inc) => {
    if (distanciaMinimaARotaMetros(inc.lat, inc.lng, coordenadasLatLng) <= 75) {
      return true;
    }
    if (
      typeof inc.fimLat === 'number' &&
      typeof inc.fimLng === 'number' &&
      distanciaMinimaARotaMetros(inc.fimLat, inc.fimLng, coordenadasLatLng) <= 75
    ) {
      return true;
    }
    return false;
  });

  const atrasoTotalMin = incidentesNaRota.reduce(
    (acc, inc) => acc + inc.atrasoMin,
    0
  );
  const temCorte = incidentesNaRota.some((i) => i.tipo === 'corte_estrada');
  const temAcidente = incidentesNaRota.some((i) => i.tipo === 'acidente');

  let nivelFluxo: ResumoTransitoRota['nivelFluxo'] = 'livre';
  if (temCorte || atrasoTotalMin >= 20) nivelFluxo = 'parado';
  else if (temAcidente || atrasoTotalMin >= 8) nivelFluxo = 'lento';
  else if (atrasoTotalMin >= 3 || incidentesNaRota.length > 0)
    nivelFluxo = 'moderado';

  return {
    atrasoTotalMin,
    incidentes: incidentesNaRota,
    nivelFluxo,
    routeTrafficGeoJson: construirGeoJsonRotaComTransito(
      coordsLonLat,
      incidentesNaRota
    ),
    incidentMarkersGeoJson:
      construirGeoJsonMarcadoresIncidentes(incidentesNaRota),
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

export interface AvaliacaoDinamicaTransitoEmViagem {
  shouldOfferReroute: boolean;
  reasonSummary: string;
  spokenAlertText: string;
  addedDelayMin: number;
  blockingAhead: boolean;
  nearestIncidentDistanceMeters: number | null;
}

/**
 * Avalia em tempo real (estilo Waze) se surgiu um corte de estrada, acidente grave ou
 * agravamento súbito de trânsito (>= +6 min) à frente da posição atual da mota na rota ativa.
 */
export function avaliarNecessidadeRecalculoTransito(params: {
  incidentesAtuais: IncidenteTransito[];
  riderLat: number;
  riderLon: number;
  baselineDelayMin: number;
}): AvaliacaoDinamicaTransitoEmViagem {
  const { incidentesAtuais, riderLat, riderLon, baselineDelayMin } = params;

  if (!incidentesAtuais || incidentesAtuais.length === 0) {
    return {
      shouldOfferReroute: false,
      reasonSummary: '',
      spokenAlertText: '',
      addedDelayMin: 0,
      blockingAhead: false,
      nearestIncidentDistanceMeters: null,
    };
  }

  let totalDelayNow = 0;
  let blockingIncident: IncidenteTransito | null = null;
  let nearestDist = Infinity;

  for (const inc of incidentesAtuais) {
    const dist = calcularDistanciaMetros(riderLat, riderLon, inc.lat, inc.lng);
    // Ignora incidentes já ultrapassados ou muito distantes (> 18 km)
    if (dist > 18000) continue;

    totalDelayNow += inc.atrasoMin;
    if (dist < nearestDist) {
      nearestDist = dist;
    }

    if (
      (inc.tipo === 'corte_estrada' || inc.severidade === 'critica') &&
      dist >= 120 &&
      dist <= 12000
    ) {
      blockingIncident = inc;
    }
  }

  const addedDelayMin = Math.max(0, totalDelayNow - Math.max(0, baselineDelayMin));

  if (blockingIncident) {
    const distKm = (nearestDist / 1000).toFixed(1).replace('.', ',');
    const viaLabel = blockingIncident.via || 'na via à frente';
    return {
      shouldOfferReroute: true,
      reasonSummary: `Via cortada / bloqueio (${viaLabel}) a ${distKm} km`,
      spokenAlertText: `Atenção, via cortada em ${viaLabel} a ${distKm} quilómetros. A recalcular alternativa mais rápida.`,
      addedDelayMin,
      blockingAhead: true,
      nearestIncidentDistanceMeters: Math.round(nearestDist),
    };
  }

  if (addedDelayMin >= 6) {
    return {
      shouldOfferReroute: true,
      reasonSummary: `Agravamento de trânsito (+${addedDelayMin} min) à frente`,
      spokenAlertText: `Atenção, agravamento de trânsito de ${addedDelayMin} minutos à frente. A verificar alternativa mais rápida.`,
      addedDelayMin,
      blockingAhead: false,
      nearestIncidentDistanceMeters: Number.isFinite(nearestDist)
        ? Math.round(nearestDist)
        : null,
    };
  }

  return {
    shouldOfferReroute: false,
    reasonSummary: '',
    spokenAlertText: '',
    addedDelayMin,
    blockingAhead: false,
    nearestIncidentDistanceMeters: Number.isFinite(nearestDist)
      ? Math.round(nearestDist)
      : null,
  };
}
