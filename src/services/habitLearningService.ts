/**
 * MotoAtlas 3 — Serviço de ETA Inteligente e Aprendizagem Local de Corredores (Ponto 2.3)
 *
 * Arquitetura obrigatória:
 * - 100% Local-First (IndexedDB dedicado `motoatlas_habit_learning_v3`, sem bases de dados externas).
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8.
 * - Indexa viagens concluídas por grelha geográfica de origem/destino (~500 m) + dia da semana
 *   (útil vs fim de semana) + faixa horária.
 * - Pondera o tempo teórico (ajustado ao perfil Urban Rider vs Touring, malas, passageiro,
 *   nível de agilidade urbana e congestionamento) com a mediana das durações reais registadas
 *   anteriormente nesse corredor.
 */

import type {
  MotoAtlasSettings,
  MotorcycleUsageMode,
  UrbanAgilityLevel,
} from '../types/settings';

export type DayCategory = 'WEEKDAY' | 'WEEKEND';

export type TimeSlotId =
  | 'NIGHT_00_06'
  | 'MORNING_RUSH_07_10'
  | 'MIDDAY_10_16'
  | 'EVENING_RUSH_17_20'
  | 'EVENING_20_24';

export type RoadCategory = 'URBAN' | 'SUBURBAN' | 'HIGHWAY' | 'MOUNTAIN_TWISTY';

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface CorridorBucketKey {
  corridorId: string;
  originCell: string;
  destinationCell: string;
  dayCategory: DayCategory;
  timeSlot: TimeSlotId;
  riderProfileMode: MotorcycleUsageMode;
}

export interface RecordedCorridorSample {
  rideId: string;
  recordedAtISO: string;
  durationSeconds: number;
  distanceMeters: number;
  avgSpeedKmh: number;
  theoreticalDurationSeconds?: number;
  hasSidePanniers: boolean;
  hasPassenger: boolean;
}

export interface CorridorHistoryRecord extends CorridorBucketKey {
  updatedAtISO: string;
  sampleCount: number;
  medianDurationSeconds: number;
  medianSpeedKmh: number;
  samples: RecordedCorridorSample[];
}

export interface SmartEtaInput {
  origin: GeoPoint;
  destination: GeoPoint;
  distanceMeters: number;
  theoreticalDurationSeconds: number;
  dominantRoadCategory?: RoadCategory;
  trafficCongestionLevel?: 0 | 1 | 2 | 3; // 0=livre, 1=ligeiro, 2=moderado, 3=intenso/fila
  departureDate?: Date;
  settings: MotoAtlasSettings;
}

export interface SmartEtaEstimate {
  estimatedDurationSeconds: number;
  estimatedArrivalISO: string;
  profileAdjustedSeconds: number;
  historicalMedianSeconds: number | null;
  appliedMultiplier: number;
  historicalWeight: number;
  sampleCount: number;
  corridorId: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  explanationPt: string;
}

const HABIT_DB_NAME = 'motoatlas_habit_learning_v3';
const HABIT_DB_VERSION = 1;
const CORRIDOR_STORE_NAME = 'corridor_history';
const MAX_SAMPLES_PER_BUCKET = 25;

// Grelha geográfica de ~500 m (0.0045° lat ≈ 500 m; 0.0057° lon ≈ 500 m à latitude de Portugal ~39°N)
const LAT_GRID_STEP = 0.0045;
const LON_GRID_STEP = 0.0057;

function openHabitDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB indisponível neste contexto.'));
      return;
    }

    const request = window.indexedDB.open(HABIT_DB_NAME, HABIT_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CORRIDOR_STORE_NAME)) {
        const store = db.createObjectStore(CORRIDOR_STORE_NAME, {
          keyPath: 'corridorId',
        });
        store.createIndex('by_cells', ['originCell', 'destinationCell'], {
          unique: false,
        });
        store.createIndex('by_updatedAt', 'updatedAtISO', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Falha ao abrir IndexedDB de aprendizagem.'));
  });
}

/**
 * Converte coordenadas WGS84 numa célula de grelha de ~500 m x 500 m.
 */
export function encodeGeoCell500m(point: GeoPoint): string {
  const latIdx = Math.floor(point.lat / LAT_GRID_STEP);
  const lonIdx = Math.floor(point.lon / LON_GRID_STEP);
  return `${latIdx}:${lonIdx}`;
}

export function classifyDayCategory(date: Date): DayCategory {
  const day = date.getDay(); // 0 = Domingo, 6 = Sábado
  return day === 0 || day === 6 ? 'WEEKEND' : 'WEEKDAY';
}

export function classifyTimeSlot(date: Date): TimeSlotId {
  const hour = date.getHours();
  if (hour >= 0 && hour < 7) return 'NIGHT_00_06';
  if (hour >= 7 && hour < 10) return 'MORNING_RUSH_07_10';
  if (hour >= 10 && hour < 17) return 'MIDDAY_10_16';
  if (hour >= 17 && hour < 20) return 'EVENING_RUSH_17_20';
  return 'EVENING_20_24';
}

export function buildCorridorBucketKey(
  origin: GeoPoint,
  destination: GeoPoint,
  date: Date,
  riderProfileMode: MotorcycleUsageMode
): CorridorBucketKey {
  const originCell = encodeGeoCell500m(origin);
  const destinationCell = encodeGeoCell500m(destination);
  const dayCategory = classifyDayCategory(date);
  const timeSlot = classifyTimeSlot(date);
  const corridorId = `${originCell}->${destinationCell}|${dayCategory}|${timeSlot}|${riderProfileMode}`;

  return {
    corridorId,
    originCell,
    destinationCell,
    dayCategory,
    timeSlot,
    riderProfileMode,
  };
}

/**
 * Calcula a mediana exata de um conjunto numérico (robusta a semáforos isolados ou paragens).
 */
export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

/**
 * Calcula o multiplicador de duração teórica (< 1.0 = mais rápido que o carro padrão;
 * > 1.0 = mais conservador) com base no perfil da mota, malas, passageiro,
 * agilidade urbana e congestionamento atual.
 */
export function computeMotorcycleDurationMultiplier(params: {
  riderProfileMode: MotorcycleUsageMode;
  urbanAgility: UrbanAgilityLevel;
  hasSidePanniers: boolean;
  hasPassenger: boolean;
  roadCategory: RoadCategory;
  congestionLevel: 0 | 1 | 2 | 3;
}): number {
  const {
    riderProfileMode,
    urbanAgility,
    hasSidePanniers,
    hasPassenger,
    roadCategory,
    congestionLevel,
  } = params;

  // Base de ganho de agilidade de motociclo face a automóvel ligeiro
  let multiplier = 1.0;

  if (roadCategory === 'URBAN' || roadCategory === 'SUBURBAN') {
    if (riderProfileMode === 'URBAN') {
      // Urban Rider aproveita filtragem segura em corredores congestionados
      if (urbanAgility === 'AGILE') {
        multiplier = congestionLevel >= 2 ? 0.76 : 0.85;
      } else if (urbanAgility === 'MODERATE') {
        multiplier = congestionLevel >= 2 ? 0.84 : 0.91;
      } else {
        // CONSERVATIVE
        multiplier = 0.96;
      }
    } else {
      // TOURING em ambiente urbano: ritmo mais fluido mas menos agressivo entre filas
      multiplier = congestionLevel >= 2 ? 0.92 : 0.96;
    }
  } else if (roadCategory === 'HIGHWAY') {
    // Em autoestrada/IC o ritmo é próximo do limite legal, com ligeira vantagem em nós congestionados
    multiplier = congestionLevel >= 2 ? 0.90 : 0.97;
  } else if (roadCategory === 'MOUNTAIN_TWISTY') {
    // Estradas sinuosas: Urban solo é ágil; Touring carregado privilegia fluidez e margem
    multiplier = riderProfileMode === 'URBAN' ? 0.94 : 1.03;
  }

  // Penalizações físicas realistas: malas laterais aumentam largura na filtragem urbana;
  // passageiro exige travagens e acelerações mais progressivas.
  if (hasSidePanniers) {
    multiplier += roadCategory === 'URBAN' || roadCategory === 'SUBURBAN' ? 0.06 : 0.02;
  }
  if (hasPassenger) {
    multiplier += 0.04;
  }

  // Limites de segurança para evitar previsões irrealistas
  return Math.max(0.70, Math.min(1.18, Number(multiplier.toFixed(3))));
}

/**
 * Regista uma viagem concluída na memória local de corredores (`IndexedDB`) e atualiza
 * a mediana histórica do corredor.
 */
export async function recordCompletedRideForHabitLearning(params: {
  rideId: string;
  origin: GeoPoint;
  destination: GeoPoint;
  startTimeISO: string;
  durationSeconds: number;
  distanceMeters: number;
  theoreticalDurationSeconds?: number;
  settings: MotoAtlasSettings;
}): Promise<CorridorHistoryRecord | null> {
  const {
    rideId,
    origin,
    destination,
    startTimeISO,
    durationSeconds,
    distanceMeters,
    theoreticalDurationSeconds,
    settings,
  } = params;

  // Ignora deslocações curtíssimas ou testes estáticos (< 90s ou < 800m)
  if (durationSeconds < 90 || distanceMeters < 800) {
    return null;
  }

  const startDate = new Date(startTimeISO);
  const validDate = Number.isNaN(startDate.getTime()) ? new Date() : startDate;

  const bucketKey = buildCorridorBucketKey(
    origin,
    destination,
    validDate,
    settings.motorcycle.riderProfileMode
  );

  const avgSpeedKmh = Number(((distanceMeters / 1000) / (durationSeconds / 3600)).toFixed(1));

  const newSample: RecordedCorridorSample = {
    rideId,
    recordedAtISO: new Date().toISOString(),
    durationSeconds: Math.round(durationSeconds),
    distanceMeters: Math.round(distanceMeters),
    avgSpeedKmh,
    theoreticalDurationSeconds:
      typeof theoreticalDurationSeconds === 'number'
        ? Math.round(theoreticalDurationSeconds)
        : undefined,
    hasSidePanniers: settings.motorcycle.hasSidePanniers,
    hasPassenger: settings.motorcycle.hasPassenger,
  };

  try {
    const db = await openHabitDatabase();

    return await new Promise<CorridorHistoryRecord>((resolve, reject) => {
      const tx = db.transaction(CORRIDOR_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CORRIDOR_STORE_NAME);
      const getReq = store.get(bucketKey.corridorId);

      getReq.onsuccess = () => {
        const existing = getReq.result as CorridorHistoryRecord | undefined;
        const previousSamples = existing
          ? existing.samples.filter((s) => s.rideId !== rideId)
          : [];

        const mergedSamples = [newSample, ...previousSamples].slice(0, MAX_SAMPLES_PER_BUCKET);
        const medianDurationSeconds = Math.round(
          computeMedian(mergedSamples.map((s) => s.durationSeconds))
        );
        const medianSpeedKmh = Number(
          computeMedian(mergedSamples.map((s) => s.avgSpeedKmh)).toFixed(1)
        );

        const updatedRecord: CorridorHistoryRecord = {
          ...bucketKey,
          updatedAtISO: new Date().toISOString(),
          sampleCount: mergedSamples.length,
          medianDurationSeconds,
          medianSpeedKmh,
          samples: mergedSamples,
        };

        const putReq = store.put(updatedRecord);
        putReq.onsuccess = () => resolve(updatedRecord);
        putReq.onerror = () =>
          reject(putReq.error ?? new Error('Erro ao gravar corredor no IndexedDB.'));
      };

      getReq.onerror = () =>
        reject(getReq.error ?? new Error('Erro ao ler corredor no IndexedDB.'));
    });
  } catch {
    return null;
  }
}

/**
 * Consulta o histórico local de um corredor em `IndexedDB` (tenta primeiro a faixa horária exata;
 * se não houver amostras suficientes, procura o mesmo par origem/destino no mesmo tipo de dia).
 */
export async function lookupCorridorHistory(
  origin: GeoPoint,
  destination: GeoPoint,
  date: Date,
  riderProfileMode: MotorcycleUsageMode
): Promise<{
  record: CorridorHistoryRecord | null;
  exactTimeSlotMatch: boolean;
}> {
  const exactKey = buildCorridorBucketKey(origin, destination, date, riderProfileMode);

  try {
    const db = await openHabitDatabase();

    return await new Promise((resolve) => {
      const tx = db.transaction(CORRIDOR_STORE_NAME, 'readonly');
      const store = tx.objectStore(CORRIDOR_STORE_NAME);
      const exactReq = store.get(exactKey.corridorId);

      exactReq.onsuccess = () => {
        const exactHit = exactReq.result as CorridorHistoryRecord | undefined;
        if (exactHit && exactHit.sampleCount > 0) {
          resolve({ record: exactHit, exactTimeSlotMatch: true });
          return;
        }

        // Fallback: procura outras faixas horárias no mesmo corredor (originCell + destinationCell)
        const cellsIndex = store.index('by_cells');
        const range = IDBKeyRange.only([exactKey.originCell, exactKey.destinationCell]);
        const allReq = cellsIndex.getAll(range);

        allReq.onsuccess = () => {
          const candidates = (allReq.result as CorridorHistoryRecord[]) || [];
          const sameDayAndProfile = candidates.filter(
            (c) =>
              c.dayCategory === exactKey.dayCategory &&
              c.riderProfileMode === riderProfileMode &&
              c.sampleCount > 0
          );

          if (sameDayAndProfile.length > 0) {
            sameDayAndProfile.sort((a, b) => b.sampleCount - a.sampleCount);
            resolve({ record: sameDayAndProfile[0], exactTimeSlotMatch: false });
            return;
          }

          resolve({ record: null, exactTimeSlotMatch: false });
        };

        allReq.onerror = () => resolve({ record: null, exactTimeSlotMatch: false });
      };

      exactReq.onerror = () => resolve({ record: null, exactTimeSlotMatch: false });
    });
  } catch {
    return { record: null, exactTimeSlotMatch: false };
  }
}

/**
 * Calcula o ETA Inteligente ponderando:
 * 1) Tempo teórico do motor de routing ajustado ao perfil da mota, malas, passageiro e agilidade urbana;
 * 2) Mediana histórica real registada no IndexedDB para o corredor, dia da semana e faixa horária.
 */
export async function estimateSmartMotorcycleEta(
  input: SmartEtaInput
): Promise<SmartEtaEstimate> {
  const {
    origin,
    destination,
    distanceMeters,
    theoreticalDurationSeconds,
    dominantRoadCategory = 'URBAN',
    trafficCongestionLevel = 1,
    departureDate = new Date(),
    settings,
  } = input;

  const riderProfileMode = settings.motorcycle.riderProfileMode;
  const urbanAgility = settings.rider.urbanFilteringAgility ?? 'MODERATE';

  const appliedMultiplier = computeMotorcycleDurationMultiplier({
    riderProfileMode,
    urbanAgility,
    hasSidePanniers: settings.motorcycle.hasSidePanniers,
    hasPassenger: settings.motorcycle.hasPassenger,
    roadCategory: dominantRoadCategory,
    congestionLevel: trafficCongestionLevel,
  });

  const safeTheoretical = Math.max(1, theoreticalDurationSeconds);
  const profileAdjustedSeconds = Math.round(safeTheoretical * appliedMultiplier);

  const bucketKey = buildCorridorBucketKey(
    origin,
    destination,
    departureDate,
    riderProfileMode
  );

  const { record: historyRecord, exactTimeSlotMatch } = await lookupCorridorHistory(
    origin,
    destination,
    departureDate,
    riderProfileMode
  );

  let historicalMedianSeconds: number | null = null;
  let historicalWeight = 0;
  let sampleCount = 0;
  let finalSeconds = profileAdjustedSeconds;
  let confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  let explanationPt = '';

  if (historyRecord && historyRecord.sampleCount > 0) {
    sampleCount = historyRecord.sampleCount;

    // Escala distância se a variante de rota escolhida diferir ligeiramente da mediana gravada
    const medianRecordedDist = computeMedian(
      historyRecord.samples.map((s) => s.distanceMeters)
    );
    const distanceRatio =
      medianRecordedDist > 0 && distanceMeters > 0
        ? Math.max(0.75, Math.min(1.35, distanceMeters / medianRecordedDist))
        : 1.0;

    historicalMedianSeconds = Math.round(
      historyRecord.medianDurationSeconds * distanceRatio
    );

    // Peso progressivo da experiência local:
    // 1 viagem -> 35% histórico; 3 viagens -> 60%; >= 5 viagens na mesma faixa -> 80% histórico
    const baseWeight = Math.min(0.80, 0.25 + sampleCount * 0.11);
    historicalWeight = Number(
      (exactTimeSlotMatch ? baseWeight : baseWeight * 0.7).toFixed(2)
    );

    finalSeconds = Math.round(
      historicalMedianSeconds * historicalWeight +
        profileAdjustedSeconds * (1 - historicalWeight)
    );

    confidence = sampleCount >= 4 && exactTimeSlotMatch ? 'HIGH' : 'MEDIUM';
    explanationPt = `ETA IA (${riderProfileMode === 'URBAN' ? 'Urban Rider' : 'Touring'}): ${Math.round(
      historicalWeight * 100
    )}% baseado na mediana de ${sampleCount} viagem(ns) neste corredor.`;
  } else {
    confidence = 'LOW';
    explanationPt = `ETA Perfil ${
      riderProfileMode === 'URBAN' ? 'Urban Rider' : 'Touring'
    } (fator ${appliedMultiplier.toFixed(2)}x · sem histórico prévio neste corredor).`;
  }

  const arrivalDate = new Date(departureDate.getTime() + finalSeconds * 1000);

  return {
    estimatedDurationSeconds: finalSeconds,
    estimatedArrivalISO: arrivalDate.toISOString(),
    profileAdjustedSeconds,
    historicalMedianSeconds,
    appliedMultiplier,
    historicalWeight,
    sampleCount,
    corridorId: bucketKey.corridorId,
    confidence,
    explanationPt,
  };
}
