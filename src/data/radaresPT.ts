import { calcularDistanciaMetros } from './pontosNegrosPT';

export interface RadarSINCRO {
  id: string;
  via: string;
  local: string;
  tipo: 'fixo' | 'velocidade_media' | 'osm_dinamico' | 'pessoal';
  ambiente?: 'urbano' | 'via_rapida' | 'autoestrada';
  limiteKmh: number;
  lat: number;
  lng: number;
  raioAlertaMetros: number;
  /** Coordenadas do pórtico final e extensão aproximada quando tipo === 'velocidade_media' */
  fimLat?: number;
  fimLng?: number;
  extensaoMetros?: number;
  sentido?: string;
}

const OSM_RADARS_CACHE_KEY = 'motoatlas3_osm_radars_cache_v1';

export const RADARES_SINCRO_PT: RadarSINCRO[] = [
  // =========================================================================
  // 1. REDE NACIONAL DE VELOCIDADE MÉDIA (SINCRO / ANSR)
  // =========================================================================
  {
    id: 'rad-ic19-vm-sintra-lisboa',
    via: 'IC19',
    local: 'Velocidade Média: Rinchoa / Cacém → Queluz (Sentido Lisboa)',
    tipo: 'velocidade_media',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 38.7745,
    lng: -9.3185,
    fimLat: 38.7542,
    fimLng: -9.2545,
    extensaoMetros: 6200,
    sentido: 'Sintra → Lisboa',
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-ic19-vm-lisboa-sintra',
    via: 'IC19',
    local: 'Velocidade Média: Queluz → Cacém / Rinchoa (Sentido Sintra)',
    tipo: 'velocidade_media',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 38.7548,
    lng: -9.2552,
    fimLat: 38.7749,
    fimLng: -9.3192,
    extensaoMetros: 6200,
    sentido: 'Lisboa → Sintra',
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-a1-vm-alverca-norte',
    via: 'A1',
    local: 'Velocidade Média: Alverca → Vila Franca de Xira (Sentido Norte)',
    tipo: 'velocidade_media',
    ambiente: 'autoestrada',
    limiteKmh: 120,
    lat: 38.8952,
    lng: -9.0385,
    fimLat: 38.9485,
    fimLng: -8.9942,
    extensaoMetros: 7100,
    sentido: 'Sul → Norte',
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-a1-vm-santarem-sul',
    via: 'A1',
    local: 'Velocidade Média: Santarém → Cartaxo (Sentido Sul)',
    tipo: 'velocidade_media',
    ambiente: 'autoestrada',
    limiteKmh: 120,
    lat: 39.2145,
    lng: -8.7242,
    fimLat: 39.1482,
    fimLng: -8.7915,
    extensaoMetros: 9400,
    sentido: 'Norte → Sul',
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-a1-vm-mealhada-norte',
    via: 'A1',
    local: 'Velocidade Média: Coimbra Norte → Mealhada (Sentido Norte)',
    tipo: 'velocidade_media',
    ambiente: 'autoestrada',
    limiteKmh: 120,
    lat: 40.2645,
    lng: -8.4612,
    fimLat: 40.3712,
    fimLng: -8.4685,
    extensaoMetros: 11800,
    sentido: 'Sul → Norte',
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-a12-vm-vasco-gama-sul',
    via: 'A12 (Ponte Vasco da Gama)',
    local: 'Velocidade Média: Sacavém → Montijo (Tabuleiro Sul)',
    tipo: 'velocidade_media',
    ambiente: 'autoestrada',
    limiteKmh: 120,
    lat: 38.7785,
    lng: -9.0865,
    fimLat: 38.7185,
    fimLng: -8.9842,
    extensaoMetros: 11500,
    sentido: 'Lisboa → Montijo',
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-a12-vm-vasco-gama-norte',
    via: 'A12 (Ponte Vasco da Gama)',
    local: 'Velocidade Média: Montijo → Sacavém (Tabuleiro Norte)',
    tipo: 'velocidade_media',
    ambiente: 'autoestrada',
    limiteKmh: 120,
    lat: 38.7192,
    lng: -8.9850,
    fimLat: 38.7790,
    fimLng: -9.0872,
    extensaoMetros: 11500,
    sentido: 'Montijo → Lisboa',
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-en10-vm-coina-penalva',
    via: 'EN10',
    local: 'Velocidade Média: Coina → Penalva / Barreiro',
    tipo: 'velocidade_media',
    ambiente: 'via_rapida',
    limiteKmh: 90,
    lat: 38.5842,
    lng: -9.0415,
    fimLat: 38.6185,
    fimLng: -9.0242,
    extensaoMetros: 4200,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-en10-vm-montijo-porto-alto',
    via: 'EN10',
    local: 'Velocidade Média: Montijo → Porto Alto (Reta do Cabo)',
    tipo: 'velocidade_media',
    ambiente: 'via_rapida',
    limiteKmh: 90,
    lat: 38.7412,
    lng: -8.9345,
    fimLat: 38.8645,
    fimLng: -8.8842,
    extensaoMetros: 14200,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-ic1-vm-alcacer-palma',
    via: 'IC1',
    local: 'Velocidade Média: Palma → Alcácer do Sal',
    tipo: 'velocidade_media',
    ambiente: 'via_rapida',
    limiteKmh: 90,
    lat: 38.4685,
    lng: -8.5912,
    fimLat: 38.4112,
    fimLng: -8.5521,
    extensaoMetros: 7200,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-ic2-vm-rio-maior-benedita',
    via: 'IC2',
    local: 'Velocidade Média: Rio Maior → Benedita',
    tipo: 'velocidade_media',
    ambiente: 'via_rapida',
    limiteKmh: 90,
    lat: 39.3545,
    lng: -8.9412,
    fimLat: 39.4235,
    fimLng: -8.9612,
    extensaoMetros: 7900,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-a25-vm-agueda-aveiro',
    via: 'A25',
    local: 'Velocidade Média: Angeja → Estarreja / Aveiro',
    tipo: 'velocidade_media',
    ambiente: 'autoestrada',
    limiteKmh: 120,
    lat: 40.6912,
    lng: -8.5645,
    fimLat: 40.6545,
    fimLng: -8.6242,
    extensaoMetros: 6600,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-a29-vm-espinho-ovar',
    via: 'A29',
    local: 'Velocidade Média: Espinho → Esmoriz / Ovar',
    tipo: 'velocidade_media',
    ambiente: 'autoestrada',
    limiteKmh: 100,
    lat: 40.9945,
    lng: -8.6312,
    fimLat: 40.9215,
    fimLng: -8.6245,
    extensaoMetros: 8200,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-a42-vm-pacos-ferreira',
    via: 'A42',
    local: 'Velocidade Média: Paços de Ferreira → Lousada',
    tipo: 'velocidade_media',
    ambiente: 'autoestrada',
    limiteKmh: 100,
    lat: 41.2745,
    lng: -8.3612,
    fimLat: 41.2812,
    fimLng: -8.2845,
    extensaoMetros: 6800,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-en109-vm-figueira-foz',
    via: 'EN109',
    local: 'Velocidade Média: Figueira da Foz → Leirosa',
    tipo: 'velocidade_media',
    ambiente: 'via_rapida',
    limiteKmh: 90,
    lat: 40.1145,
    lng: -8.8512,
    fimLat: 40.0545,
    fimLng: -8.8742,
    extensaoMetros: 6900,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-en206-vm-fafe-guimaraes',
    via: 'EN206',
    local: 'Velocidade Média: Fafe → Guimarães',
    tipo: 'velocidade_media',
    ambiente: 'via_rapida',
    limiteKmh: 90,
    lat: 41.4485,
    lng: -8.1912,
    fimLat: 41.4412,
    fimLng: -8.2745,
    extensaoMetros: 7100,
    raioAlertaMetros: 600,
  },

  // =========================================================================
  // 2. RADARES FIXOS URBANOS — LISBOA (CML & ACESSOS)
  // =========================================================================
  {
    id: 'rad-lx-2circ-campo-grande',
    via: '2.ª Circular (Lisboa)',
    local: 'Campo Grande / Aeroporto',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 38.7618,
    lng: -9.1525,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-lx-2circ-benfica',
    via: '2.ª Circular (Lisboa)',
    local: 'Estádio da Luz / Benfica',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 38.7528,
    lng: -9.1852,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-lx-eixo-ns-pina-manique',
    via: 'Eixo Norte-Sul (Lisboa)',
    local: 'Monsanto / Pina Manique',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 38.7365,
    lng: -9.1812,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-lx-eixo-ns-telheiras',
    via: 'Eixo Norte-Sul (Lisboa)',
    local: 'Telheiras / Lumiar',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 38.7662,
    lng: -9.1675,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-lx-av-lusiada',
    via: 'Av. Lusíada (Lisboa)',
    local: 'Colombo / Carnide',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.7554,
    lng: -9.1892,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-lx-av-liberdade',
    via: 'Av. da Liberdade (Lisboa)',
    local: 'Tivoli / Marquês de Pombal',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.7215,
    lng: -9.1468,
    raioAlertaMetros: 300,
  },
  {
    id: 'rad-lx-tunel-marques',
    via: 'Túnel do Marquês (Lisboa)',
    local: 'Saída Amoreiras / A5',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.7242,
    lng: -9.1565,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-lx-av-india',
    via: 'Av. da Índia (Lisboa)',
    local: 'Belém / Alcântara',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.6985,
    lng: -9.1945,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-lx-av-brasilia',
    via: 'Av. Brasília (Lisboa)',
    local: 'Docas / Rocha Conde de Óbidos',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.7024,
    lng: -9.1712,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-lx-av-infante-d-henrique',
    via: 'Av. Infante D. Henrique (Lisboa)',
    local: 'Santa Apolónia / Xabregas',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.7212,
    lng: -9.1154,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-lx-av-gago-coutinho',
    via: 'Av. Alm. Gago Coutinho (Lisboa)',
    local: 'Areeiro / Rotunda do Relógio',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.7495,
    lng: -9.1318,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-lx-av-eua',
    via: 'Av. Estados Unidos da América (Lisboa)',
    local: 'Alvalade / Entrecampos',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.7482,
    lng: -9.1445,
    raioAlertaMetros: 300,
  },
  {
    id: 'rad-lx-av-marechal-gomes-costa',
    via: 'Av. Mal. Gomes da Costa (Lisboa)',
    local: 'Olivais / Parque das Nações',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.7635,
    lng: -9.1065,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-lx-av-padre-cruz',
    via: 'Av. Padre Cruz (Lisboa)',
    local: 'Cidade Universitária / Lumiar',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 38.7625,
    lng: -9.1585,
    raioAlertaMetros: 320,
  },

  // =========================================================================
  // 3. RADARES FIXOS URBANOS — PORTO (CMP & VCI)
  // =========================================================================
  {
    id: 'rad-opo-vci-freixo',
    via: 'VCI / A20 (Porto)',
    local: 'Ponte do Freixo / Antas',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 41.1512,
    lng: -8.5812,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-opo-vci-francos',
    via: 'VCI / A20 (Porto)',
    local: 'Nó de Francos / Bessa',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 41.1612,
    lng: -8.6425,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-opo-vci-arrabida',
    via: 'VCI / A1 (Porto)',
    local: 'Acesso Ponte da Arrábida / Campo Alegre',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 41.1515,
    lng: -8.6412,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-opo-av-boavista',
    via: 'Av. da Boavista (Porto)',
    local: 'Foco / Parque da Cidade',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 41.1642,
    lng: -8.6585,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-opo-circunvalacao-hospital',
    via: 'Estrada da Circunvalação (Porto)',
    local: 'Hospital São João / Asprela',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 41.1812,
    lng: -8.6045,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-opo-circunvalacao-montevideu',
    via: 'Estrada da Circunvalação (Porto)',
    local: 'Matosinhos / Castelo do Queijo',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 41.1715,
    lng: -8.6852,
    raioAlertaMetros: 320,
  },
  {
    id: 'rad-opo-av-aep',
    via: 'Av. AEP (Porto / Matosinhos)',
    local: 'NorteShopping / Leça',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 70,
    lat: 41.1825,
    lng: -8.6542,
    raioAlertaMetros: 420,
  },
  {
    id: 'rad-opo-via-norte',
    via: 'Via Norte / EN14 (Porto / Maia)',
    local: 'São Mamede de Infesta / Padrão da Légua',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 70,
    lat: 41.1924,
    lng: -8.6185,
    raioAlertaMetros: 420,
  },
  {
    id: 'rad-opo-av-mal-gomes-costa',
    via: 'Av. Mal. Gomes da Costa (Porto)',
    local: 'Serralves / Foz do Douro',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 41.1585,
    lng: -8.6645,
    raioAlertaMetros: 300,
  },
  {
    id: 'rad-opo-tunel-ceuta',
    via: 'Túnel de Ceuta (Porto)',
    local: 'Trindade / Praça Filipa de Lencastre',
    tipo: 'fixo',
    ambiente: 'urbano',
    limiteKmh: 50,
    lat: 41.1495,
    lng: -8.6112,
    raioAlertaMetros: 300,
  },

  // =========================================================================
  // 4. OUTROS RADARES FIXOS SINCRO (GRANDE LISBOA, SUL, CENTRO E NORTE)
  // =========================================================================
  {
    id: 'rad-ic19-cacem',
    via: 'IC19',
    local: 'Cacém / Rinchoa (Km 11.4)',
    tipo: 'fixo',
    ambiente: 'via_rapida',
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
    ambiente: 'via_rapida',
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
    ambiente: 'autoestrada',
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
    ambiente: 'urbano',
    limiteKmh: 70,
    lat: 38.6824,
    lng: -9.3352,
    raioAlertaMetros: 420,
  },
  {
    id: 'rad-ic17-cril-olival',
    via: 'IC17 (CRIL)',
    local: 'Olival Basto / Túnel do Grilo',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 38.7924,
    lng: -9.1642,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-a2-fogos-almada',
    via: 'A2',
    local: 'Almada / Fogueteiro (Km 7.5)',
    tipo: 'fixo',
    ambiente: 'autoestrada',
    limiteKmh: 100,
    lat: 38.6345,
    lng: -9.1582,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-ic1-canal-caveira',
    via: 'IC1',
    local: 'Canal Caveira / Grândola',
    tipo: 'fixo',
    ambiente: 'via_rapida',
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
    ambiente: 'via_rapida',
    limiteKmh: 70,
    lat: 37.0345,
    lng: -7.8612,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-en125-albufeira',
    via: 'EN125',
    local: 'Ferreiras / Albufeira',
    tipo: 'fixo',
    ambiente: 'via_rapida',
    limiteKmh: 70,
    lat: 37.1245,
    lng: -8.2412,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-a22-loule',
    via: 'A22 (Via do Infante)',
    local: 'Loulé / Quarteira',
    tipo: 'fixo',
    ambiente: 'autoestrada',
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
    ambiente: 'autoestrada',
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
    ambiente: 'via_rapida',
    limiteKmh: 70,
    lat: 39.4312,
    lng: -8.9745,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-a1-coimbra-sul',
    via: 'A1',
    local: 'Condeixa / Coimbra Sul (Km 188)',
    tipo: 'fixo',
    ambiente: 'autoestrada',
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
    ambiente: 'via_rapida',
    limiteKmh: 80,
    lat: 40.3112,
    lng: -8.2145,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-a28-matosinhos',
    via: 'A28',
    local: 'Leça da Palmeira / Perafita',
    tipo: 'fixo',
    ambiente: 'autoestrada',
    limiteKmh: 100,
    lat: 41.2145,
    lng: -8.7012,
    raioAlertaMetros: 600,
  },
];

export function carregarCacheRadaresOSM(): RadarSINCRO[] {
  try {
    const raw = window.localStorage.getItem(OSM_RADARS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function guardarCacheRadaresOSM(novos: RadarSINCRO[]): void {
  if (!novos || novos.length === 0) return;
  try {
    const existentes = carregarCacheRadaresOSM();
    const mapa = new Map<string, RadarSINCRO>();
    for (const item of existentes) mapa.set(item.id, item);
    for (const item of novos) mapa.set(item.id, item);
    // Limitar cache a 500 radares mais recentes para não pesar no localStorage
    const listaFinal = Array.from(mapa.values()).slice(-500);
    window.localStorage.setItem(OSM_RADARS_CACHE_KEY, JSON.stringify(listaFinal));
  } catch {
    // ignora quota excedida
  }
}

async function executarOverpassBBox(bbox: string): Promise<RadarSINCRO[]> {
  const query = `[out:json][timeout:8];(node["highway"="speed_camera"](${bbox});relation["enforcement"="average_speed"](${bbox}););out center body 180;`;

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
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (!lat || !lon) continue;

      const isAvgSpeed =
        el.tags?.enforcement === 'average_speed' ||
        el.tags?.['camera:type'] === 'average_speed';
      const maxspeedRaw = el.tags?.maxspeed || '';
      const parsedSpeed = parseInt(String(maxspeedRaw).replace(/\D/g, ''), 10);
      const limiteKmh =
        !Number.isNaN(parsedSpeed) && parsedSpeed > 20 ? parsedSpeed : 50;
      const isUrban = limiteKmh <= 50 && !isAvgSpeed;
      const via = el.tags?.ref || el.tags?.name || 'Radar Urbano / Nacional';
      const local =
        el.tags?.description ||
        el.tags?.['addr:city'] ||
        (isAvgSpeed ? 'Controlo Velocidade Média' : 'Radar Fixo Verificado');

      dynamicRadares.push({
        id: `osm-rad-${el.type}-${el.id}`,
        via,
        local,
        tipo: isAvgSpeed ? 'velocidade_media' : 'osm_dinamico',
        ambiente: isUrban ? 'urbano' : 'via_rapida',
        limiteKmh,
        lat,
        lng: lon,
        extensaoMetros: isAvgSpeed ? 4500 : undefined,
        raioAlertaMetros: isAvgSpeed ? 600 : isUrban ? 320 : 520,
      });
    }
    guardarCacheRadaresOSM(dynamicRadares);
    return dynamicRadares;
  } catch {
    return [];
  }
}

// Pesquisa dinâmica de radares fixos e de velocidade média OSM na bounding box da rota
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

  const pad = 0.045;
  const bbox = `${(minLat - pad).toFixed(4)},${(minLng - pad).toFixed(4)},${(
    maxLat + pad
  ).toFixed(4)},${(maxLng + pad).toFixed(4)}`;

  return executarOverpassBBox(bbox);
}

// Pesquisa dinâmica num raio em torno da mota (útil em Condução Livre e arranque em Lisboa/Porto)
export async function procurarRadaresOSMEmRaio(
  lat: number,
  lng: number,
  raioKm = 15
): Promise<RadarSINCRO[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
  const delta = raioKm / 111;
  const bbox = `${(lat - delta).toFixed(4)},${(lng - delta).toFixed(4)},${(
    lat + delta
  ).toFixed(4)},${(lng + delta).toFixed(4)}`;

  return executarOverpassBBox(bbox);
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
