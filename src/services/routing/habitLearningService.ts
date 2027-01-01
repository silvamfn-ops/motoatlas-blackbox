import { HabitProfileRecord, localDatabase } from '../../db/localDatabase';
import { RiderProfile } from '../../types/state';

export type HabitRoadCategory = 'URBAN' | 'REGIONAL' | 'HIGHWAY';

const MIN_FACTOR = 0.8;
const MAX_FACTOR = 1.3;

function clampFactor(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 1.0;
  return Math.max(MIN_FACTOR, Math.min(MAX_FACTOR, v));
}

export class HabitLearningService {
  private memoryCache = new Map<string, HabitProfileRecord>();

  public makeKey(profile: RiderProfile, roadCategory: HabitRoadCategory): string {
    return `${profile}:${roadCategory}`;
  }

  public async getCalibrationFactor(
    profile: RiderProfile,
    roadCategory: HabitRoadCategory
  ): Promise<number> {
    const key = this.makeKey(profile, roadCategory);
    const cached = this.memoryCache.get(key);
    if (cached && cached.samples >= 2) {
      return clampFactor(cached.paceFactor);
    }
    try {
      const record = await localDatabase.getHabitProfile(key);
      if (record) {
        this.memoryCache.set(key, record);
        if (record.samples >= 2) {
          return clampFactor(record.paceFactor);
        }
      }
    } catch {
      // Offline / IndexedDB indisponível: fallback neutro 1.0
    }
    return 1.0;
  }

  public async recordCompletedTrip(params: {
    profile: RiderProfile;
    roadCategory: HabitRoadCategory;
    plannedDurationS: number;
    actualDurationS: number;
  }): Promise<void> {
    if (params.plannedDurationS < 120 || params.actualDurationS < 60) return;
    const rawRatio = params.actualDurationS / params.plannedDurationS;
    const clampedRatio = clampFactor(rawRatio);
    const key = this.makeKey(params.profile, params.roadCategory);

    const existing =
      this.memoryCache.get(key) ?? (await localDatabase.getHabitProfile(key).catch(() => null));

    const prevSamples = existing?.samples ?? 0;
    const prevFactor = existing?.paceFactor ?? 1.0;
    const nextSamples = prevSamples + 1;
    const alpha = Math.min(0.45, 1 / Math.min(nextSamples, 6));
    const nextFactor = clampFactor(prevFactor * (1 - alpha) + clampedRatio * alpha);

    const updated: HabitProfileRecord = {
      key,
      riderProfile: params.profile,
      roadCategory: params.roadCategory,
      samples: nextSamples,
      paceFactor: Number(nextFactor.toFixed(3)),
      updatedAt: new Date().toISOString(),
    };

    this.memoryCache.set(key, updated);
    await localDatabase.upsertHabitProfile(updated).catch(() => {});
  }
}

export const habitLearningService = new HabitLearningService();
