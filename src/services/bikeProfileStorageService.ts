/**
 * MotoAtlas 3 — Persistência Local do Perfil da Mota & Exportação BlackBox v3.0
 *
 * Premissas Inegociáveis cumpridas:
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8 (`localStorage` + fallback seguro).
 * - Sincroniza perfeitamente com `MotoAtlasSettings.motorcycle` (`riderProfileMode: 'URBAN' | 'TOURING'`)
 *   e produz os campos exatos exigidos pelo contrato `MotoAtlasBlackBoxLog v3.0` (Secção 3):
 *   `bike: { brand, model }` e `riderProfile: 'URBAN_RIDER' | 'TOURING'`.
 */

import type {
  BikeSilhouetteStyleId,
  MotorcycleBrandId,
} from '../components/brands/MotorcycleBrandIcons';
import type { MotorcycleSettings, RiderProfileMode } from '../types/settings';

export const BIKE_PROFILE_STORAGE_KEY = 'motoatlas3_bike_profile_v1';

export type BlackBoxRiderProfile = 'URBAN_RIDER' | 'TOURING';

export interface StoredBikeVisualProfile {
  brandId: MotorcycleBrandId;
  brand: string;
  model: string;
  riderProfile: BlackBoxRiderProfile;
  silhouetteStyle: BikeSilhouetteStyleId;
  bikeColorHex: string;
  updatedAtISO: string;
}

export interface BlackBoxV3BikeMetadata {
  riderProfile: BlackBoxRiderProfile;
  bike: {
    brand: string;
    model: string;
  };
}

export const DEFAULT_STORED_BIKE_PROFILE: StoredBikeVisualProfile = {
  brandId: 'yamaha',
  brand: 'Yamaha',
  model: 'MT-07',
  riderProfile: 'URBAN_RIDER',
  silhouetteStyle: 'NAKED_ROADSTER',
  bikeColorHex: '#00E5FF',
  updatedAtISO: new Date(0).toISOString(),
};

export function toSettingsRiderProfileMode(profile: BlackBoxRiderProfile): RiderProfileMode {
  return profile === 'TOURING' ? 'TOURING' : 'URBAN';
}

export function fromSettingsRiderProfileMode(mode?: string): BlackBoxRiderProfile {
  return mode === 'TOURING' ? 'TOURING' : 'URBAN_RIDER';
}

export function loadBikeProfileFromLocalStorage(
  fallbackSettings?: MotorcycleSettings
): StoredBikeVisualProfile {
  try {
    const raw = window.localStorage.getItem(BIKE_PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredBikeVisualProfile>;
      if (parsed && typeof parsed.brand === 'string') {
        return {
          brandId: parsed.brandId || 'custom',
          brand: parsed.brand || fallbackSettings?.brand || 'Yamaha',
          model: parsed.model ?? fallbackSettings?.model ?? 'MT-07',
          riderProfile:
            parsed.riderProfile === 'TOURING' ? 'TOURING' : 'URBAN_RIDER',
          silhouetteStyle: parsed.silhouetteStyle || 'NAKED_ROADSTER',
          bikeColorHex: parsed.bikeColorHex || '#00E5FF',
          updatedAtISO: parsed.updatedAtISO || new Date().toISOString(),
        };
      }
    }
  } catch {
    // ignora em modo privado
  }

  if (fallbackSettings) {
    return {
      ...DEFAULT_STORED_BIKE_PROFILE,
      brand: fallbackSettings.brand || 'Yamaha',
      model: fallbackSettings.model || 'MT-07',
      riderProfile: fromSettingsRiderProfileMode(fallbackSettings.riderProfileMode),
      bikeColorHex: fallbackSettings.accentColorHex || '#00E5FF',
    };
  }

  return DEFAULT_STORED_BIKE_PROFILE;
}

export function saveBikeProfileToLocalStorage(
  profile: StoredBikeVisualProfile
): StoredBikeVisualProfile {
  const normalized: StoredBikeVisualProfile = {
    ...profile,
    brand: profile.brand.trim() || 'Motociclo',
    model: profile.model.trim() || 'Modelo',
    riderProfile: profile.riderProfile === 'TOURING' ? 'TOURING' : 'URBAN_RIDER',
    updatedAtISO: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(
      BIKE_PROFILE_STORAGE_KEY,
      JSON.stringify(normalized)
    );
  } catch {
    // ignora quota/modo privado
  }

  return normalized;
}

/**
 * Devolve os metadados exatamente no formato exigido pelo contrato
 * `MotoAtlasBlackBoxLog v3.0` (Secção 3 da Especificação Técnica).
 */
export function buildBlackBoxV3BikeMetadata(
  profile?: StoredBikeVisualProfile
): BlackBoxV3BikeMetadata {
  const active = profile ?? loadBikeProfileFromLocalStorage();
  return {
    riderProfile: active.riderProfile === 'TOURING' ? 'TOURING' : 'URBAN_RIDER',
    bike: {
      brand: active.brand.trim() || 'Motociclo',
      model: active.model.trim() || 'MotoAtlas Rider',
    },
  };
}
