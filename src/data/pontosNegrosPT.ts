export interface PontoNegroANSR {
  id: string;
  via: string;
  zona: string;
  concelho: string;
  lat: number;
  lng: number;
  raioAlertaMetros: number;
  riscoMotociclistas: string;
}

export const PONTOS_NEGROS_ANSR: PontoNegroANSR[] = [
  {
    id: 'zaag-ic19-rinchoa',
    via: 'IC19',
    zona: 'Nó de Rinchoa / Rio de Mouro (Km 11–13)',
    concelho: 'Sintra',
    lat: 38.7782,
    lng: -9.3315,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Entrecruzamento intenso e travagens bruscas',
  },
  {
    id: 'zaag-ic19-queluz',
    via: 'IC19',
    zona: 'Curva de Queluz / Palácio (Km 6–8)',
    concelho: 'Sintra',
    lat: 38.7556,
    lng: -9.2572,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Curva rápida com piso polido e tráfego denso',
  },
  {
    id: 'zaag-en249-mem-martins',
    via: 'EN249',
    zona: 'Reta de Mem Martins / Algueirão',
    concelho: 'Sintra',
    lat: 38.7955,
    lng: -9.3422,
    raioAlertaMetros: 550,
    riscoMotociclistas: 'Cruzamentos múltiplos e saídas sem visibilidade',
  },
  {
    id: 'zaag-en9-sintra-malveira',
    via: 'EN9',
    zona: 'Troço Sintra – Malveira da Serra',
    concelho: 'Sintra / Cascais',
    lat: 38.7634,
    lng: -9.4312,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Curvas cegas, humidade na serra e ciclistas',
  },
  {
    id: 'zaag-en6-marginal-caxias',
    via: 'EN6 (Marginal)',
    zona: 'Curva de Caxias / Paço de Arcos',
    concelho: 'Oeiras',
    lat: 38.6989,
    lng: -9.2778,
    raioAlertaMetros: 550,
    riscoMotociclistas: 'Piso escorregadio com maresia e mudanças de via',
  },
  {
    id: 'zaag-2circular-benfica',
    via: '2.ª Circular',
    zona: 'Nó de Benfica / Estádio da Luz',
    concelho: 'Lisboa',
    lat: 38.7524,
    lng: -9.1885,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Mudanças de faixa repentinas e juntas de dilatação',
  },
  {
    id: 'zaag-ic17-cril-sacavem',
    via: 'IC17 (CRIL)',
    zona: 'Nó de Sacavém / Moscavide',
    concelho: 'Loures',
    lat: 38.7865,
    lng: -9.1112,
    raioAlertaMetros: 600,
    riscoMotociclistas: 'Acesso complexo A1/Vasco da Gama e vento lateral',
  },
  {
    id: 'zaag-en10-sacavem-alverca',
    via: 'EN10',
    zona: 'Troço Sacavém – Santa Iria / Póvoa',
    concelho: 'Loures / Vila Franca de Xira',
    lat: 38.8351,
    lng: -9.0835,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Cruzamentos urbanos e tráfego pesado',
  },
  {
    id: 'zaag-a2-fogos-almada',
    via: 'A2',
    zona: 'Portagens Ponte 25 de Abril / Nó Almada',
    concelho: 'Almada',
    lat: 38.6652,
    lng: -9.1731,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Vento lateral forte e filas repentinas',
  },
  {
    id: 'zaag-en378-sesimbra',
    via: 'EN378',
    zona: 'Troço Fernão Ferro – Santana',
    concelho: 'Sesimbra',
    lat: 38.5542,
    lng: -9.1045,
    raioAlertaMetros: 600,
    riscoMotociclistas: 'Cruzamentos de nível e areia na berma',
  },
  {
    id: 'zaag-en10-arrabida-setubal',
    via: 'EN10 / N379-1',
    zona: 'Serra da Arrábida / Outão',
    concelho: 'Setúbal',
    lat: 38.4912,
    lng: -8.9765,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Curvas fechadas sem visibilidade e gravilha',
  },
  {
    id: 'zaag-ic1-alcacer',
    via: 'IC1',
    zona: 'Troço Palma – Alcácer do Sal',
    concelho: 'Alcácer do Sal',
    lat: 38.4112,
    lng: -8.5521,
    raioAlertaMetros: 750,
    riscoMotociclistas: 'Ultrapassagens de risco e pesados',
  },
  {
    id: 'zaag-ic1-grandola-mimosa',
    via: 'IC1',
    zona: 'Troço Grândola – Mimosa / Canal Caveira',
    concelho: 'Grândola',
    lat: 38.1325,
    lng: -8.5418,
    raioAlertaMetros: 750,
    riscoMotociclistas: 'Curvas rápidas com piso ondulado e pesados',
  },
  {
    id: 'zaag-n261-melides-santo-andre',
    via: 'EN261',
    zona: 'Troço Comporta – Melides – Santo André',
    concelho: 'Grândola / Santiago do Cacém',
    lat: 38.1468,
    lng: -8.7654,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Areia no asfalto e acessos a praias',
  },
  {
    id: 'zaag-ip8-sines-santiago',
    via: 'IP8 / A26',
    zona: 'Nó de Santiago do Cacém / Sines',
    concelho: 'Santiago do Cacém',
    lat: 38.0154,
    lng: -8.7245,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Tráfego industrial pesado e rotundas rápidas',
  },
  {
    id: 'zaag-n120-cercal-milfontes',
    via: 'EN120 / EN390',
    zona: 'Cruzamento Cercal – Vila Nova de Milfontes',
    concelho: 'Odemira',
    lat: 37.7685,
    lng: -8.7421,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Curvas encadeadas e cruzamentos rurais',
  },
  {
    id: 'zaag-n120-odemira-aljezur',
    via: 'EN120',
    zona: 'Curvas de São Teotónio / Odeceixe',
    concelho: 'Odemira / Aljezur',
    lat: 37.4821,
    lng: -8.7612,
    raioAlertaMetros: 700,
    riscoMotociclistas: 'Curvas cegas em serra e humidade matinal',
  },
  {
    id: 'zaag-en125-albufeira-boliqueime',
    via: 'EN125',
    zona: 'Troço Guia – Albufeira – Boliqueime',
    concelho: 'Albufeira',
    lat: 37.1145,
    lng: -8.2156,
    raioAlertaMetros: 700,
    riscoMotociclistas: 'Cruzamentos frequentes e inversões de marcha',
  },
  {
    id: 'zaag-en125-portimao-lagoa',
    via: 'EN125',
    zona: 'Troço Lagoa – Ponte do Arade / Portimão',
    concelho: 'Lagoa / Portimão',
    lat: 37.1392,
    lng: -8.5012,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Tráfego intenso e travagens bruscas',
  },
  {
    id: 'zaag-en2-serra-caldeirao',
    via: 'EN2',
    zona: 'Serra do Caldeirão (Barranco do Velho)',
    concelho: 'Loulé',
    lat: 37.2398,
    lng: -7.9345,
    raioAlertaMetros: 700,
    riscoMotociclistas: 'Curvas muito fechadas e mudança de aderência',
  },
  {
    id: 'zaag-ic2-rio-maior-alcobaça',
    via: 'IC2 / EN1',
    zona: 'Troço Rio Maior – Benedita – Alcobaça',
    concelho: 'Rio Maior / Alcobaça',
    lat: 39.4235,
    lng: -8.9612,
    raioAlertaMetros: 750,
    riscoMotociclistas: 'Cruza zonas urbanas com tráfego pesado',
  },
  {
    id: 'zaag-ic2-pombal-condeixa',
    via: 'IC2 / EN1',
    zona: 'Troço Pombal – Redinha – Condeixa',
    concelho: 'Pombal / Condeixa-a-Nova',
    lat: 40.0254,
    lng: -8.5612,
    raioAlertaMetros: 750,
    riscoMotociclistas: 'Elevada sinistralidade frontal e cruzamentos',
  },
  {
    id: 'zaag-en109-figueira-aveiro',
    via: 'EN109',
    zona: 'Troço Figueira da Foz – Mira – Vagos',
    concelho: 'Mira / Vagos',
    lat: 40.4215,
    lng: -8.7412,
    raioAlertaMetros: 700,
    riscoMotociclistas: 'Retas longas com cruzamentos sem visibilidade',
  },
  {
    id: 'zaag-ip3-penacova-santa-comba',
    via: 'IP3',
    zona: 'Troço Penacova – Raiva – Santa Comba Dão',
    concelho: 'Penacova',
    lat: 40.2812,
    lng: -8.2456,
    raioAlertaMetros: 750,
    riscoMotociclistas: 'Curvas sinuosas junto ao Mondego e piso húmido',
  },
  {
    id: 'zaag-en339-serra-estrela',
    via: 'EN339',
    zona: 'Subida Covilhã – Penhas da Saúde / Torre',
    concelho: 'Covilhã',
    lat: 40.3052,
    lng: -7.5612,
    raioAlertaMetros: 700,
    riscoMotociclistas: 'Gelo/humidade, vento forte e curvas em gancho',
  },
  {
    id: 'zaag-vci-porto-francos',
    via: 'VCI (A20)',
    zona: 'Nó de Francos / Ponte da Arrábida',
    concelho: 'Porto',
    lat: 41.1585,
    lng: -8.6412,
    raioAlertaMetros: 650,
    riscoMotociclistas: 'Entrecruzamento crítico e pavimento escorregadio',
  },
  {
    id: 'zaag-en14-maia-famalicao',
    via: 'EN14',
    zona: 'Troço Maia – Trofa – Vila Nova de Famalicão',
    concelho: 'Trofa / Famalicão',
    lat: 41.3345,
    lng: -8.5612,
    raioAlertaMetros: 700,
    riscoMotociclistas: 'Tráfego urbano intenso e rotundas sucessivas',
  },
  {
    id: 'zaag-en222-regua-pinhao',
    via: 'EN222',
    zona: 'Troço Peso da Régua – Pinhão (Douro)',
    concelho: 'Peso da Régua / Alijó',
    lat: 41.1685,
    lng: -7.6512,
    raioAlertaMetros: 700,
    riscoMotociclistas: 'Curvas fechadas sem rails inferiores e gravilha',
  },
];

export function calcularDistanciaMetros(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function calcularBearingGraus(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (Math.round(toDeg(Math.atan2(y, x))) + 360) % 360;
}

export function analisarProximidadeRota(
  lat: number,
  lng: number,
  coordenadasRota: Array<[number, number]>
): { distanciaMetros: number; rumoSegmentoGraus: number } {
  if (!coordenadasRota || coordenadasRota.length === 0) {
    return { distanciaMetros: 0, rumoSegmentoGraus: 0 };
  }
  if (coordenadasRota.length === 1) {
    return {
      distanciaMetros: calcularDistanciaMetros(lat, lng, coordenadasRota[0][0], coordenadasRota[0][1]),
      rumoSegmentoGraus: 0,
    };
  }

  let minDist = Infinity;
  let bestBearing = 0;
  const cosLat = Math.cos((lat * Math.PI) / 180);

  for (let i = 0; i < coordenadasRota.length - 1; i++) {
    const [lat1, lng1] = coordenadasRota[i];
    const [lat2, lng2] = coordenadasRota[i + 1];

    const ax = (lng1 - lng) * cosLat;
    const ay = lat1 - lat;
    const bx = (lng2 - lng) * cosLat;
    const by = lat2 - lat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    }
    const projLat = lat1 + t * (lat2 - lat1);
    const projLng = lng1 + t * (lng2 - lng1);

    const d = calcularDistanciaMetros(lat, lng, projLat, projLng);
    if (d < minDist) {
      minDist = d;
      bestBearing = calcularBearingGraus(lat1, lng1, lat2, lng2);
    }
  }

  return { distanciaMetros: minDist, rumoSegmentoGraus: bestBearing };
}

export function distanciaMinimaARotaMetros(
  lat: number,
  lng: number,
  coordenadasRota: Array<[number, number]>
): number {
  return analisarProximidadeRota(lat, lng, coordenadasRota).distanciaMetros;
}

export function detetarPontosNegrosNaRota(
  coordenadasRota: Array<[number, number]>
): PontoNegroANSR[] {
  if (!coordenadasRota || coordenadasRota.length === 0) return [];
  const encontrados: PontoNegroANSR[] = [];

  for (const pn of PONTOS_NEGROS_ANSR) {
    for (let i = 0; i < coordenadasRota.length; i += 3) {
      const [lat, lng] = coordenadasRota[i];
      if (calcularDistanciaMetros(lat, lng, pn.lat, pn.lng) <= 250) {
        encontrados.push(pn);
        break;
      }
    }
  }
  return encontrados;
}
