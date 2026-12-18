import { calcularDistanciaMetros } from './pontosNegrosPT';

export interface RadarSINCRO {
  id: string;
  via: string;
  local: string;
  tipo: 'fixo' | 'velocidade_media' | 'osm_dinamico' | 'pessoal';
  limiteKmh: number;
  lat: number;
  lng: number;
  raioAlertaMetros: number;
}

export const RADARES_SINCRO_PT: RadarSINCRO[] = [
  {
    id: 'rad-ic19-cacem',
    via: 'IC19',
    local: 'Cacém / Rinchoa (Km 11.4)',
    tipo: 'fixo',
    limiteKmh: 80,
    lat: 38.7745,
    lng: -9.3185,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-ic19-queluz',
    via: 'IC19',
    local: 'Queluz / Palácio (Km 6.2)',
    tipo: 'fixo',
    limiteKmh: 80,
    lat: 38.7542,
    lng: -9.2545,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-a5-oeiras',
    via: 'A5',
    local: 'Estádio Nacional / Oeiras',
    tipo: 'fixo',
    limiteKmh: 100,
    lat: 38.7085,
    lng: -9.2612,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-en6-marginal-carcavelos',
    via: 'EN6 (Marginal)',
    local: 'Carcavelos / Parede',
    tipo: 'fixo',
    limiteKmh: 70,
    lat: 38.6824,
    lng: -9.3352,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-2circ-campo-grande',
    via: '2.ª Circular',
    local: 'Campo Grande / Aeroporto',
    tipo: 'fixo',
    limiteKmh: 80,
    lat: 38.7618,
    lng: -9.1525,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-ic17-cril-olival',
    via: 'IC17 (CRIL)',
    local: 'Olival Basto / Túnel do Grilo',
    tipo: 'fixo',
    limiteKmh: 80,
    lat: 38.7924,
    lng: -9.1642,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-a1-alverca',
    via: 'A1',
    local: 'Alverca / Vila Franca (Velocidade Média)',
    tipo: 'velocidade_media',
    limiteKmh: 120,
    lat: 38.8952,
    lng: -9.0385,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-ponte-vasco-gama',
    via: 'A12 (Ponte Vasco da Gama)',
    local: 'Tabuleiro Sul / Montijo (Velocidade Média)',
    tipo: 'velocidade_media',
    limiteKmh: 120,
    lat: 38.7421,
    lng: -9.0412,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-a2-fogos-almada',
    via: 'A2',
    local: 'Almada / Fogueteiro (Km 7.5)',
    tipo: 'fixo',
    limiteKmh: 100,
    lat: 38.6345,
    lng: -9.1582,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-en10-coina',
    via: 'EN10',
    local: 'Coina / Penalva (Velocidade Média)',
    tipo: 'velocidade_media',
    limiteKmh: 90,
    lat: 38.5842,
    lng: -9.0415,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-ic1-alcacer',
    via: 'IC1',
    local: 'Alcácer do Sal / Palma (Velocidade Média)',
    tipo: 'velocidade_media',
    limiteKmh: 90,
    lat: 38.4312,
    lng: -8.5645,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-ic1-canal-caveira',
    via: 'IC1',
    local: 'Canal Caveira / Grândola',
    tipo: 'fixo',
    limiteKmh: 90,
    lat: 38.1045,
    lng: -8.5321,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-en125-faro-olhao',
    via: 'EN125',
    local: 'Faro / Marim (Olhão)',
    tipo: 'fixo',
    limiteKmh: 70,
    lat: 37.0345,
    lng: -7.8612,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-en125-albufeira',
    via: 'EN125',
    local: 'Ferreiras / Albufeira',
    tipo: 'fixo',
    limiteKmh: 70,
    lat: 37.1245,
    lng: -8.2412,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-a22-loule',
    via: 'A22 (Via do Infante)',
    local: 'Loulé / Quarteira',
    tipo: 'fixo',
    limiteKmh: 120,
    lat: 37.1185,
    lng: -8.0412,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-a8-loures-malveira',
    via: 'A8',
    local: 'Loures / Túnel de Montachique',
    tipo: 'fixo',
    limiteKmh: 100,
    lat: 38.8645,
    lng: -9.1842,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-ic2-benedita',
    via: 'IC2',
    local: 'Benedita / Turquel',
    tipo: 'fixo',
    limiteKmh: 70,
    lat: 39.4312,
    lng: -8.9745,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-a1-coimbra-sul',
    via: 'A1',
    local: 'Condeixa / Coimbra Sul (Km 188)',
    tipo: 'fixo',
    limiteKmh: 120,
    lat: 40.1345,
    lng: -8.4812,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-ip3-penacova',
    via: 'IP3',
    local: 'Penacova / Barragem da Aguieira',
    tipo: 'fixo',
    limiteKmh: 80,
    lat: 40.3112,
    lng: -8.2145,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-vci-porto-freixo',
    via: 'VCI (A20)',
    local: 'Ponte do Freixo / Antas',
    tipo: 'fixo',
    limiteKmh: 80,
    lat: 41.1512,
    lng: -8.5812,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-a28-matosinhos',
    via: 'A28',
    local: 'Leça da Palmeira / Perafita',
    tipo: 'fixo',
    limiteKmh: 100,
    lat: 41.2145,
    lng: -8.7012,
    raioAlertaMetros: 600,
  },
];

// Pesquisa dinâmica de radares OSM (Portugal, Espanha e Europa) na bounding box da rota
export async function procurarRadaresOSMNaRota(
  coordenadasRota: Array<[number, number]>
): Promise<RadarSINCRO[]> {
  if (!coordenadasRota || coordenadasRota.length < 2) return [];

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (let i = 0; i < coordenadasRota.length; i += 3) {
    const [lat, lng] = coordenadasRota[i];
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }

  // Margem de ~5 km
  const pad = 0.045;
  const bbox = `${(minLat - pad).toFixed(4)},${(minLng - pad).toFixed(4)},${(
    maxLat + pad
  ).toFixed(4)},${(maxLng + pad).toFixed(4)}`;

  const query = `[out:json][timeout:8];node["highway"="speed_camera"](${bbox});out body 120;`;

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const elements = data.elements || [];

    const dynamicRadares: RadarSINCRO[] = [];
    for (const el of elements) {
      if (!el.lat || !el.lon) continue;
      const maxspeedRaw = el.tags?.maxspeed || '';
      const parsedSpeed = parseInt(String(maxspeedRaw).replace(/\D/g, ''), 10);
      const limiteKmh = !Number.isNaN(parsedSpeed) && parsedSpeed > 20 ? parsedSpeed : 90;
      const via = el.tags?.ref || el.tags?.name || 'Radar PT/ES';
      const local = el.tags?.description || el.tags?.['addr:city'] || 'Radar OSM Verificado';

      dynamicRadares.push({
        id: `osm-rad-${el.id}`,
        via,
        local,
        tipo: 'osm_dinamico',
        limiteKmh,
        lat: el.lat,
        lng: el.lon,
        raioAlertaMetros: 550,
      });
    }
    return dynamicRadares;
  } catch {
    return [];
  }
}

export function detetarRadaresNaRota(
  coordenadasRota: Array<[number, number]>,
  listaCompleta: RadarSINCRO[] = RADARES_SINCRO_PT
): RadarSINCRO[] {
  if (!coordenadasRota || coordenadasRota.length === 0) return [];
  const encontrados: RadarSINCRO[] = [];

  for (const rad of listaCompleta) {
    for (let i = 0; i < coordenadasRota.length; i += 3) {
      const [lat, lng] = coordenadasRota[i];
      if (calcularDistanciaMetros(lat, lng, rad.lat, rad.lng) <= 230) {
        encontrados.push(rad);
        break;
      }
    }
  }
  return encontrados;
}
