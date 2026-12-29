export interface RadarPoint {
  id: string;
  type: 'FIXED' | 'MOBILE' | 'AVERAGE_SPEED';
  lat: number;
  lon: number;
  endLat?: number;
  endLon?: number;
  zoneLengthM?: number;
  heading?: number;
  speedLimit: number;
  road: string;
}

export const RADARES_PT: RadarPoint[] = [
  {
    id: 'IC19_01',
    type: 'FIXED',
    lat: 38.7562,
    lon: -9.2891,
    heading: 95,
    speedLimit: 80,
    road: 'IC19 Sintra-Lisboa',
  },
  {
    id: 'A5_01',
    type: 'FIXED',
    lat: 38.7185,
    lon: -9.2244,
    heading: 85,
    speedLimit: 100,
    road: 'A5 Estádio Nacional',
  },
  {
    id: '2CIRC_01',
    type: 'FIXED',
    lat: 38.7604,
    lon: -9.1528,
    heading: 90,
    speedLimit: 80,
    road: '2ª Circular Campo Grande',
  },
  {
    id: 'A1_AVG_01',
    type: 'AVERAGE_SPEED',
    lat: 38.8942,
    lon: -9.0351,
    endLat: 38.9612,
    endLon: -8.9895,
    zoneLengthM: 8400,
    heading: 30,
    speedLimit: 120,
    road: 'A1 Vila Franca - Carregado',
  },
  {
    id: 'IC8_AVG_01',
    type: 'AVERAGE_SPEED',
    lat: 39.9145,
    lon: -8.6212,
    endLat: 39.9489,
    endLon: -8.5541,
    zoneLengthM: 6900,
    heading: 60,
    speedLimit: 90,
    road: 'IC8 Pombal - Ansião',
  },
];
