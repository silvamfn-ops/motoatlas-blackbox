/**
 * MotoAtlas v4 — Pesquisa de Pontos de Interesse (POI) por proximidade
 * Consulta multi-mirror Overpass API + cache geográfica local (100% offline-safe),
 * sem coordenadas sintéticas fictícias.
 */

export type MapPoiCategory = 'FUEL' | 'PARKING' | 'MOTORCYCLE_SERVICE';

export interface MapPoiItem {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  poiCategory: MapPoiCategory;
  distanceMeters: number;
  brandOrOperator?: string;
  openingHours?: string;
  address?: string;
  fuelSummary?: string;
}

const POI_CACHE_KEY = 'motoatlas_poi_cache_v4';
const POI_CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 14 dias

interface CachedPoiRecord {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  poiCategory: MapPoiCategory;
  brandOrOperator?: string;
  openingHours?: string;
  address?: string;
  fuelSummary?: string;
  cachedAt: number;
}

const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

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

export function formatPoiDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

export function detectPoiCategoryFromQuery(query: string): MapPoiCategory | null {
  const q = query.toLowerCase();
  if (
    q.includes('combust') ||
    q.includes('fuel') ||
    q.includes('gasolina') ||
    q.includes('gasóleo') ||
    q.includes('posto')
  ) {
    return 'FUEL';
  }
  if (q.includes('estacion') || q.includes('parque') || q.includes('parking')) {
    return 'PARKING';
  }
  if (
    q.includes('oficina') ||
    q.includes('mecân') ||
    q.includes('mecan') ||
    q.includes('pneus') ||
    q.includes('repair')
  ) {
    return 'MOTORCYCLE_SERVICE';
  }
  return null;
}

function buildFuelSummary(tags: Record<string, string>): string | undefined {
  const fuels: string[] = [];
  if (tags['fuel:octane_95'] === 'yes') fuels.push('95');
  if (tags['fuel:octane_98'] === 'yes') fuels.push('98');
  if (tags['fuel:diesel'] === 'yes' || tags['fuel:HGV_diesel'] === 'yes') fuels.push('Gasóleo');
  if (tags['fuel:lpg'] === 'yes') fuels.push('GPL');
  return fuels.length > 0 ? fuels.join(' · ') : undefined;
}

function readCachedPois(): CachedPoiRecord[] {
  try {
    const raw = localStorage.getItem(POI_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CachedPoiRecord[];
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (item) =>
        item &&
        typeof item.lat === 'number' &&
        typeof item.lon === 'number' &&
        now - (item.cachedAt || 0) <= POI_CACHE_MAX_AGE_MS
    );
  } catch {
    return [];
  }
}

function savePoisToCache(items: MapPoiItem[]): void {
  if (items.length === 0) return;
  try {
    const existing = readCachedPois();
    const byId = new Map<string, CachedPoiRecord>();
    for (const oldItem of existing) {
      byId.set(oldItem.id, oldItem);
    }
    const now = Date.now();
    for (const item of items) {
      byId.set(item.id, {
        id: item.id,
        name: item.name,
        subtitle: item.subtitle,
        lat: item.lat,
        lon: item.lon,
        poiCategory: item.poiCategory,
        brandOrOperator: item.brandOrOperator,
        openingHours: item.openingHours,
        address: item.address,
        fuelSummary: item.fuelSummary,
        cachedAt: now,
      });
    }
    const trimmed = Array.from(byId.values())
      .sort((a, b) => b.cachedAt - a.cachedAt)
      .slice(0, 400);
    localStorage.setItem(POI_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignorar quota excedida em Safari privado
  }
}

function getCachedPoisNear(
  category: MapPoiCategory,
  lat: number,
  lon: number,
  radiusMeters: number
): MapPoiItem[] {
  const cached = readCachedPois();
  const matches: MapPoiItem[] = [];
  for (const c of cached) {
    if (c.poiCategory !== category) continue;
    const dist = Math.round(haversineMeters(lat, lon, c.lat, c.lon));
    if (dist <= radiusMeters) {
      matches.push({
        id: c.id,
        name: c.name,
        subtitle: c.address || c.brandOrOperator || `A ${formatPoiDistance(dist)} (Offline)`,
        lat: c.lat,
        lon: c.lon,
        poiCategory: c.poiCategory,
        distanceMeters: dist,
        brandOrOperator: c.brandOrOperator,
        openingHours: c.openingHours,
        address: c.address,
        fuelSummary: c.fuelSummary,
      });
    }
  }
  matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return matches.slice(0, 20);
}

async function queryOverpassMirrors(
  overpassQuery: string,
  timeoutMs = 7000
): Promise<{
  elements?: Array<{
    id: number;
    lat?: number;
    lon?: number;
    center?: { lat: number; lon: number };
    tags?: Record<string, string>;
  }>;
} | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  for (const endpoint of OVERPASS_MIRRORS) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: controller?.signal,
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        elements?: Array<{
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };
      if (Array.isArray(json.elements)) {
        return json;
      }
    } catch {
      // Tentar o próximo mirror
    } finally {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    }
  }

  return null;
}

export async function searchNearbyMapPois(params: {
  category: MapPoiCategory;
  lat: number;
  lon: number;
  radiusMeters?: number;
}): Promise<MapPoiItem[]> {
  const { category, lat, lon, radiusMeters = 20000 } = params;

  let filterClause = `node["amenity"="fuel"](around:${radiusMeters},${lat},${lon});way["amenity"="fuel"](around:${radiusMeters},${lat},${lon});`;
  if (category === 'PARKING') {
    filterClause = `node["amenity"="parking"](around:${radiusMeters},${lat},${lon});way["amenity"="parking"](around:${radiusMeters},${lat},${lon});node["amenity"="motorcycle_parking"](around:${radiusMeters},${lat},${lon});`;
  } else if (category === 'MOTORCYCLE_SERVICE') {
    filterClause = `node["shop"="motorcycle"](around:${radiusMeters},${lat},${lon});way["shop"="motorcycle"](around:${radiusMeters},${lat},${lon});node["craft"="motorcycle_repair"](around:${radiusMeters},${lat},${lon});`;
  }

  const overpassQuery = `[out:json][timeout:10];(${filterClause});out center 35;`;
  const data = await queryOverpassMirrors(overpassQuery, 7500);

  if (data && Array.isArray(data.elements)) {
    const items: MapPoiItem[] = [];
    for (const el of data.elements) {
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

      const name = rawName || fallbackName;
      const street = [tags['addr:street'], tags['addr:housenumber']]
        .filter(Boolean)
        .join(' ');
      const city = tags['addr:city'] || tags['addr:village'] || tags['addr:town'] || tags['addr:suburb'] || '';
      const address = [street, city].filter(Boolean).join(', ') || undefined;
      const openingHours = tags.opening_hours || undefined;
      const fuelSummary = category === 'FUEL' ? buildFuelSummary(tags) : undefined;

      const dist = Math.round(haversineMeters(lat, lon, pLat, pLon));
      const distLabel = formatPoiDistance(dist);

      items.push({
        id: `poi_${category.toLowerCase()}_${el.id}`,
        name,
        subtitle: address || (brand && brand !== name ? brand : `A ${distLabel}`),
        lat: pLat,
        lon: pLon,
        poiCategory: category,
        distanceMeters: dist,
        brandOrOperator: brand || undefined,
        openingHours,
        address,
        fuelSummary,
      });
    }

    items.sort((a, b) => a.distanceMeters - b.distanceMeters);
    if (items.length > 0) {
      savePoisToCache(items);
      return items.slice(0, 20);
    }
  }

  return getCachedPoisNear(category, lat, lon, radiusMeters);
}

export interface NamedPlaceSuggestion {
  id: string;
  name: string;
  categoryLabel: string;
  address: string;
  lat: number;
  lon: number;
  distanceMeters: number;
  source: 'OSM_POI' | 'NOMINATIM';
}

function classifyOsmTags(tags: Record<string, string>): string {
  const amenity = tags.amenity || '';
  const shop = tags.shop || '';
  const tourism = tags.tourism || '';
  const leisure = tags.leisure || '';
  if (amenity === 'cafe' || shop === 'bakery' || shop === 'pastry') return 'Café · Pastelaria';
  if (amenity === 'restaurant' || amenity === 'fast_food') return 'Restaurante';
  if (amenity === 'fuel') return 'Combustível';
  if (amenity === 'parking' || amenity === 'motorcycle_parking') return 'Estacionamento';
  if (shop === 'motorcycle' || tags.craft === 'motorcycle_repair') return 'Oficina Motos';
  if (amenity === 'pharmacy' || amenity === 'hospital' || amenity === 'clinic') return 'Saúde · Farmácia';
  if (tourism === 'hotel' || tourism === 'guest_house' || tourism === 'camp_site') return 'Alojamento';
  if (shop === 'supermarket' || shop === 'convenience') return 'Supermercado';
  if (tourism === 'viewpoint' || tourism === 'attraction' || leisure === 'park') return 'Ponto Turístico';
  return 'Ponto de Interesse';
}

function escapeOverpassRegex(input: string): string {
  return input.replace(/[\\^$.*+?()[\]{}|"]/g, '\\$&');
}

function extractCorePoiNameTokens(rawQuery: string): { coreName: string; localityHint: string } {
  const cleaned = rawQuery.trim();
  // Separar pistas de localidade como "em Milfontes", ", Milfontes", "perto de ..."
  const locMatch = cleaned.match(/\b(?:em|na|no|perto de|junto a)\s+([A-Za-zÀ-ÿ0-9\s-]+)$/i);
  let localityHint = '';
  let withoutLoc = cleaned;
  if (locMatch && locMatch[1]) {
    localityHint = locMatch[1].trim();
    withoutLoc = cleaned.slice(0, locMatch.index).trim();
  } else if (cleaned.includes(',')) {
    const parts = cleaned.split(',');
    withoutLoc = parts[0].trim();
    localityHint = parts.slice(1).join(' ').trim();
  }

  // Remover prefixos genéricos comuns em PT/ES ("croissanteria ", "pastelaria ", "restaurante ", "café ", "hotel ", "posto ", "oficina ")
  const stripped = withoutLoc
    .replace(
      /^(?:croissanteria|pastelaria|padaria|caf[eé]|restaurante|marisqueira|tasca|hotel|alojamento|residencial|posto|bomba|oficina|farm[aá]cia|supermercado|praia|miradouro)\s+/i,
      ''
    )
    .trim();

  return {
    coreName: stripped.length >= 2 ? stripped : withoutLoc,
    localityHint,
  };
}

export async function searchNamedPoisAndPlaces(params: {
  query: string;
  originLat: number;
  originLon: number;
  signal?: AbortSignal;
}): Promise<NamedPlaceSuggestion[]> {
  const clean = params.query.trim();
  if (clean.length < 2) return [];

  const { originLat, originLon, signal } = params;
  const { coreName, localityHint } = extractCorePoiNameTokens(clean);

  // 1) Consulta Nominatim (moradas, localidades e POIs indexados com viés na posição atual)
  const nominatimPromise = (async (): Promise<NamedPlaceSuggestion[]> => {
    try {
      const dLon = 0.45;
      const dLat = 0.35;
      const viewbox = `${(originLon - dLon).toFixed(4)},${(originLat + dLat).toFixed(4)},${(originLon + dLon).toFixed(4)},${(originLat - dLat).toFixed(4)}`;
      const qNominatim = localityHint ? `${coreName} ${localityHint}` : clean;
      const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&namedetails=1&limit=8&countrycodes=pt,es&viewbox=${viewbox}&q=${encodeURIComponent(
        qNominatim
      )}`;
      const res = await fetch(url, {
        headers: { 'Accept-Language': 'pt-PT' },
        signal,
      });
      if (!res.ok) return [];
      const data = (await res.json()) as Array<{
        place_id: number;
        lat: string;
        lon: string;
        display_name: string;
        class?: string;
        type?: string;
        namedetails?: Record<string, string>;
        address?: Record<string, string>;
      }>;

      return data.map((item) => {
        const lat = parseFloat(item.lat);
        const lon = parseFloat(item.lon);
        const dist = Math.round(haversineMeters(originLat, originLon, lat, lon));
        const addr = item.address ?? {};
        const primaryName =
          item.namedetails?.name ||
          item.display_name.split(',')[0]?.trim() ||
          clean;
        const locality =
          addr.village ||
          addr.town ||
          addr.city ||
          addr.municipality ||
          addr.suburb ||
          '';
        const road = [addr.road, addr.house_number].filter(Boolean).join(' ');
        const addressLine =
          [road, locality].filter(Boolean).join(', ') ||
          item.display_name
            .split(',')
            .slice(1, 3)
            .map((s) => s.trim())
            .join(', ');

        return {
          id: `nom_${item.place_id}`,
          name: primaryName,
          categoryLabel:
            item.class === 'amenity' || item.class === 'shop' || item.class === 'tourism'
              ? 'Ponto de Interesse'
              : 'Local / Morada',
          address: addressLine || 'Portugal / Espanha',
          lat,
          lon,
          distanceMeters: dist,
          source: 'NOMINATIM',
        };
      });
    } catch {
      return [];
    }
  })();

  // 2) Consulta Overpass por nome de POI num raio de 40 km (apanha cafés, croissanterias, restaurantes, lojas, oficinas, etc.)
  const overpassPromise = (async (): Promise<NamedPlaceSuggestion[]> => {
    if (coreName.length < 3) return [];
    try {
      const safeRegex = escapeOverpassRegex(coreName);
      const radiusM = 40000;
      const q = `[out:json][timeout:7];(
        node["name"~"${safeRegex}",i]["amenity"](around:${radiusM},${originLat},${originLon});
        way["name"~"${safeRegex}",i]["amenity"](around:${radiusM},${originLat},${originLon});
        node["name"~"${safeRegex}",i]["shop"](around:${radiusM},${originLat},${originLon});
        way["name"~"${safeRegex}",i]["shop"](around:${radiusM},${originLat},${originLon});
        node["name"~"${safeRegex}",i]["tourism"](around:${radiusM},${originLat},${originLon});
        way["name"~"${safeRegex}",i]["tourism"](around:${radiusM},${originLat},${originLon});
      );out center 15;`;

      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: `data=${encodeURIComponent(q)}`,
        signal,
      });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        elements?: Array<{
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };

      const out: NamedPlaceSuggestion[] = [];
      for (const el of data.elements ?? []) {
        const lat = el.lat ?? el.center?.lat;
        const lon = el.lon ?? el.center?.lon;
        if (typeof lat !== 'number' || typeof lon !== 'number') continue;
        const tags = el.tags ?? {};
        const name = tags.name || coreName;
        const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
        const city = tags['addr:city'] || tags['addr:village'] || tags['addr:town'] || tags['addr:suburb'] || '';
        const dist = Math.round(haversineMeters(originLat, originLon, lat, lon));
        out.push({
          id: `ovp_${el.id}`,
          name,
          categoryLabel: classifyOsmTags(tags),
          address: [street, city].filter(Boolean).join(', ') || `A ${formatPoiDistance(dist)}`,
          lat,
          lon,
          distanceMeters: dist,
          source: 'OSM_POI',
        });
      }
      return out;
    } catch {
      return [];
    }
  })();

  const [overpassItems, nominatimItems] = await Promise.all([
    overpassPromise,
    nominatimPromise,
  ]);

  // Deduplicar por proximidade (< 60 m e nome semelhante) dando prioridade aos POIs do Overpass
  const merged: NamedPlaceSuggestion[] = [];
  for (const item of [...overpassItems, ...nominatimItems]) {
    const dup = merged.some(
      (existing) =>
        existing.name.toLowerCase() === item.name.toLowerCase() &&
        haversineMeters(existing.lat, existing.lon, item.lat, item.lon) < 80
    );
    if (!dup) {
      merged.push(item);
    }
  }

  // Se o utilizador escreveu pista de localidade (ex: "Milfontes"), priorizar resultados que correspondam à localidade ou mais próximos
  merged.sort((a, b) => {
    if (localityHint) {
      const hintLow = localityHint.toLowerCase();
      const aMatch = `${a.name} ${a.address}`.toLowerCase().includes(hintLow) ? 0 : 1;
      const bMatch = `${b.name} ${b.address}`.toLowerCase().includes(hintLow) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    return a.distanceMeters - b.distanceMeters;
  });

  return merged.slice(0, 10);
}
