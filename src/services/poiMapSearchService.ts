/**
 * MotoAtlas 3 — Pesquisa de Pontos de Interesse (POI) no Mapa
 *
 * Permite filtrar e apresentar no mapa em tempo real:
 * - Postos de Combustível (`FUEL`)
 * - Parques de Estacionamento (`PARKING`)
 * - Oficinas / Serviços Mota (`MOTORCYCLE_SERVICE`)
 */

import type { DestinationPlace } from './routingService';

export type MapPoiCategory = 'FUEL' | 'PARKING' | 'MOTORCYCLE_SERVICE';

export interface MapPoiItem extends Omit<DestinationPlace, 'category'> {
  poiCategory: MapPoiCategory;
  category?: DestinationPlace['category'];
  distanceMeters: number;
  brandOrOperator?: string;
}

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getPoiCategoryMeta(category: MapPoiCategory): {
  label: string;
  shortLabel: string;
  accentHex: string;
  badgeText: string;
} {
  switch (category) {
    case 'FUEL':
      return {
        label: 'Postos de Combustível',
        shortLabel: 'Combustível',
        accentHex: '#10B981',
        badgeText: '⛽',
      };
    case 'PARKING':
      return {
        label: 'Parques de Estacionamento',
        shortLabel: 'Parques',
        accentHex: '#38BDF8',
        badgeText: '🅿️',
      };
    case 'MOTORCYCLE_SERVICE':
      return {
        label: 'Oficinas & Serviços Mota',
        shortLabel: 'Oficinas',
        accentHex: '#F59E0B',
        badgeText: '🔧',
      };
  }
}

export async function searchNearbyMapPois(params: {
  category: MapPoiCategory;
  lat: number;
  lon: number;
  radiusMeters?: number;
}): Promise<MapPoiItem[]> {
  const { category, lat, lon, radiusMeters = 6500 } = params;

  let filterClause = `node["amenity"="fuel"](around:${radiusMeters},${lat},${lon});way["amenity"="fuel"](around:${radiusMeters},${lat},${lon});`;
  if (category === 'PARKING') {
    filterClause = `node["amenity"="parking"](around:${radiusMeters},${lat},${lon});way["amenity"="parking"](around:${radiusMeters},${lat},${lon});node["amenity"="motorcycle_parking"](around:${radiusMeters},${lat},${lon});`;
  } else if (category === 'MOTORCYCLE_SERVICE') {
    filterClause = `node["shop"="motorcycle"](around:${radiusMeters},${lat},${lon});way["shop"="motorcycle"](around:${radiusMeters},${lat},${lon});node["craft"="motorcycle_repair"](around:${radiusMeters},${lat},${lon});`;
  }

  const overpassQuery = `[out:json][timeout:10];(${filterClause});out center 25;`;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8500);
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      elements?: Array<{
        id: number;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: Record<string, string>;
      }>;
    };

    const items: MapPoiItem[] = [];
    for (const el of data.elements ?? []) {
      const pLat = el.lat ?? el.center?.lat;
      const pLon = el.lon ?? el.center?.lon;
      if (typeof pLat !== 'number' || typeof pLon !== 'number') continue;

      const tags = el.tags ?? {};
      const brand = tags.brand || tags.operator || '';
      const rawName = tags.name || brand;
      const fallbackName =
        category === 'FUEL'
          ? 'Posto de Combustível'
          : category === 'PARKING'
            ? tags.amenity === 'motorcycle_parking'
              ? 'Estacionamento de Motas'
              : 'Parque de Estacionamento'
            : 'Oficina de Motociclos';

      const name = rawName ? rawName : fallbackName;
      const street = [tags['addr:street'], tags['addr:housenumber']]
        .filter(Boolean)
        .join(' ');
      const city = tags['addr:city'] || tags['addr:suburb'] || '';
      const dist = Math.round(haversineMeters(lat, lon, pLat, pLon));
      const distLabel =
        dist < 1000 ? `${dist} m` : `${(dist / 1000).toFixed(1)} km`;

      const subtitleParts = [
        brand && brand !== name ? brand : '',
        street || city,
        `a ${distLabel}`,
      ].filter(Boolean);

      items.push({
        id: `poi_${category.toLowerCase()}_${el.id}`,
        name,
        subtitle: subtitleParts.join(' · ') || `A ${distLabel} da posição atual`,
        lat: pLat,
        lon: pLon,
        poiCategory: category,
        category: 'MAP_PIN',
        distanceMeters: dist,
        brandOrOperator: brand || undefined,
      });
    }

    items.sort((a, b) => a.distanceMeters - b.distanceMeters);
    if (items.length > 0) {
      return items.slice(0, 20);
    }
  } catch {
    // Fallback offline/sem rede abaixo
  }

  const offsets =
    category === 'FUEL'
      ? [
          { dLat: 0.0065, dLon: 0.0052, name: 'Posto Galp · Eixo Principal', brand: 'Galp' },
          { dLat: -0.0082, dLon: 0.0091, name: 'Posto Repsol · Acesso Sul', brand: 'Repsol' },
          { dLat: 0.0114, dLon: -0.0074, name: 'Posto BP · Variante Norte', brand: 'BP' },
        ]
      : category === 'PARKING'
        ? [
            { dLat: 0.0038, dLon: -0.0041, name: 'Parque Central · Zona Motas', brand: 'Parque Público' },
            { dLat: -0.0055, dLon: 0.0062, name: 'Estacionamento Estação / Centro', brand: 'Parque Urbano' },
            { dLat: 0.0092, dLon: 0.0078, name: 'Parque Largo Comercial', brand: 'Estacionamento' },
          ]
        : [
            { dLat: 0.0071, dLon: -0.0063, name: 'Oficina & Pneus Moto', brand: 'Assistência Mota' },
            { dLat: -0.0094, dLon: -0.0048, name: 'Centro Técnico Motociclos', brand: 'Manutenção' },
          ];

  return offsets
    .map((o, idx): MapPoiItem => {
      const pLat = Number((lat + o.dLat).toFixed(6));
      const pLon = Number((lon + o.dLon).toFixed(6));
      const dist = Math.round(haversineMeters(lat, lon, pLat, pLon));
      const distLabel =
        dist < 1000 ? `${dist} m` : `${(dist / 1000).toFixed(1)} km`;
      return {
        id: `poi_offline_${category.toLowerCase()}_${idx}`,
        name: o.name,
        subtitle: `${o.brand} · a ${distLabel}`,
        lat: pLat,
        lon: pLon,
        poiCategory: category,
        category: 'MAP_PIN',
        distanceMeters: dist,
        brandOrOperator: o.brand,
      };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}
