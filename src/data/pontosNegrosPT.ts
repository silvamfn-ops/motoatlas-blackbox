export interface BlackspotPoint {
  id: string;
  name: string;
  road: string;
  lat: number;
  lon: number;
  radiusM: number;
  heading?: number;
  severity: 'HIGH' | 'CRITICAL';
  reason: string;
}

export const PONTOS_NEGROS_PT: BlackspotPoint[] = [
  {
    id: 'PN_IC19_01',
    name: 'Nó de Queluz / Ranholas',
    road: 'IC19',
    lat: 38.7634,
    lon: -9.2618,
    radiusM: 450,
    heading: 95,
    severity: 'CRITICAL',
    reason: 'Convergência intensa e travagens bruscas',
  },
  {
    id: 'PN_A5_01',
    name: 'Saída Linda-a-Velha / Miraflores',
    road: 'A5',
    lat: 38.7165,
    lon: -9.2361,
    radiusM: 500,
    heading: 85,
    severity: 'HIGH',
    reason: 'Corte de faixa e retenções frequentes',
  },
  {
    id: 'PN_2CIRC_01',
    name: 'Curva do Estádio da Luz / Benfica',
    road: '2.ª Circular',
    lat: 38.7556,
    lon: -9.1889,
    radiusM: 420,
    heading: 90,
    severity: 'CRITICAL',
    reason: 'Acumulação de colisões em via rápida',
  },
  {
    id: 'PN_EN120_01',
    name: 'Acesso Sul a Vila Nova de Milfontes',
    road: 'EN 120',
    lat: 37.7102,
    lon: -8.7785,
    radiusM: 400,
    severity: 'HIGH',
    reason: 'Transição urbana com visibilidade limitada',
  },
  {
    id: 'PN_EN390_01',
    name: 'Troço de Ligação Milfontes — Brunheiras',
    road: 'EN 390',
    lat: 37.7345,
    lon: -8.7421,
    radiusM: 450,
    severity: 'HIGH',
    reason: 'Curvas encadeadas sem berma contínua',
  },
  {
    id: 'PN_N261_01',
    name: 'Variante de Santiago do Cacém',
    road: 'N261',
    lat: 38.0148,
    lon: -8.6894,
    radiusM: 550,
    severity: 'CRITICAL',
    reason: 'Ultrapassagens em zona de cruzamento',
  },
  {
    id: 'PN_A2_01',
    name: 'Nó de Palmela / Marateca',
    road: 'A2',
    lat: 38.6114,
    lon: -8.8315,
    radiusM: 500,
    heading: 160,
    severity: 'HIGH',
    reason: 'Ventos laterais e convergência de faixas',
  },
  {
    id: 'PN_IC1_01',
    name: 'Curvas de Messejana / Aljustrel',
    road: 'IC1',
    lat: 37.8421,
    lon: -8.2345,
    radiusM: 520,
    heading: 170,
    severity: 'HIGH',
    reason: 'Piso irregular e ultrapassagens em faixa única',
  },
  {
    id: 'PN_A6_CAIA',
    name: 'Aproximação à Fronteira do Caia',
    road: 'A6 / E90',
    lat: 38.8982,
    lon: -7.0684,
    radiusM: 550,
    heading: 80,
    severity: 'HIGH',
    reason: 'Transição de fluxo pesado transfronteiriço',
  },
];
