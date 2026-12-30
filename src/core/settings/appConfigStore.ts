import { RiderProfile } from '../../types/state';

export type BloodType = 'O+' | 'O-' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'N/D';

export type BikeLoadoutConfig =
  | 'SOLO'
  | 'TOPCASE'
  | 'PANNIERS'
  | 'FULL_LUGGAGE'
  | 'FULL_LUGGAGE_PASSENGER';

export interface PilotIceProfile {
  callsign: string;
  fullName: string;
  bloodType: BloodType;
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
  medicalNotes: string;
}

export interface BikeSetupConfig {
  defaultRiderProfile: RiderProfile;
  loadout: BikeLoadoutConfig;
  brand: string;
  model: string;
  tankRangeKm: number;
}

export interface ApiKeysVault {
  geminiApiKey: string;
  tomtomApiKey: string;
  googleClientId: string;
  driveFolderName: string;
  driveFolderId: string;
  driveWebhookUrl: string;
  driveWebhookSecret: string;
  autoSyncOnFinish: boolean;
}

export interface MotoAtlasExtendedConfig {
  pilot: PilotIceProfile;
  bike: BikeSetupConfig;
  vault: ApiKeysVault;
}

const STORAGE_KEY = 'motoatlas_v4_extended_config';

const DEFAULT_CONFIG: MotoAtlasExtendedConfig = {
  pilot: {
    callsign: 'Silva Rider',
    fullName: '',
    bloodType: 'O+',
    emergencyContactName: '',
    emergencyContactRelation: 'Cônjuge / Familiar',
    emergencyContactPhone: '',
    medicalNotes: '',
  },
  bike: {
    defaultRiderProfile: 'URBAN_RIDER',
    loadout: 'SOLO',
    brand: 'Honda',
    model: 'NC750X (2024)',
    tankRangeKm: 360,
  },
  vault: {
    geminiApiKey: '',
    tomtomApiKey: '',
    googleClientId: '',
    driveFolderName: 'MotoAtlas_Logs',
    driveFolderId: '1taINSGKvFfb2DDXlvJmQCZx3qTmnt-oh',
    driveWebhookUrl: '',
    driveWebhookSecret: 'MOTOATLAS_SEGREDO_2026',
    autoSyncOnFinish: true,
  },
};

export function loadExtendedConfig(): MotoAtlasExtendedConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      pilot: { ...DEFAULT_CONFIG.pilot, ...(parsed.pilot || {}) },
      bike: { ...DEFAULT_CONFIG.bike, ...(parsed.bike || {}) },
      vault: {
        ...DEFAULT_CONFIG.vault,
        ...(parsed.vault || {}),
        driveFolderId:
          parsed.vault?.driveFolderId ||
          localStorage.getItem('motoatlas_drive_folder_id') ||
          DEFAULT_CONFIG.vault.driveFolderId,
        driveFolderName:
          parsed.vault?.driveFolderName ||
          localStorage.getItem('motoatlas_drive_folder_name') ||
          DEFAULT_CONFIG.vault.driveFolderName,
      },
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveExtendedConfig(next: MotoAtlasExtendedConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    if (next.vault.geminiApiKey) {
      localStorage.setItem('motoatlas_gemini_api_key', next.vault.geminiApiKey);
    } else {
      localStorage.removeItem('motoatlas_gemini_api_key');
    }
    if (next.vault.tomtomApiKey) {
      localStorage.setItem('motoatlas_tomtom_api_key', next.vault.tomtomApiKey);
    } else {
      localStorage.removeItem('motoatlas_tomtom_api_key');
    }
    if (next.vault.googleClientId) {
      localStorage.setItem('motoatlas_google_client_id', next.vault.googleClientId);
    }
    localStorage.setItem('motoatlas_drive_folder_name', next.vault.driveFolderName || 'MotoAtlas_Logs');
    if (next.vault.driveFolderId) {
      localStorage.setItem('motoatlas_drive_folder_id', next.vault.driveFolderId);
    }
    window.dispatchEvent(new CustomEvent('motoatlas:config-updated', { detail: next }));
  } catch {
    // ignore storage quota errors
  }
}

export function updatePilotConfig(patch: Partial<PilotIceProfile>): MotoAtlasExtendedConfig {
  const current = loadExtendedConfig();
  const next: MotoAtlasExtendedConfig = {
    ...current,
    pilot: { ...current.pilot, ...patch },
  };
  saveExtendedConfig(next);
  return next;
}

export function updateBikeConfig(patch: Partial<BikeSetupConfig>): MotoAtlasExtendedConfig {
  const current = loadExtendedConfig();
  const next: MotoAtlasExtendedConfig = {
    ...current,
    bike: { ...current.bike, ...patch },
  };
  saveExtendedConfig(next);
  return next;
}

export function updateVaultConfig(patch: Partial<ApiKeysVault>): MotoAtlasExtendedConfig {
  const current = loadExtendedConfig();
  const next: MotoAtlasExtendedConfig = {
    ...current,
    vault: { ...current.vault, ...patch },
  };
  saveExtendedConfig(next);
  return next;
}

export const LOADOUT_OPTIONS: {
  id: BikeLoadoutConfig;
  title: string;
  subtitle: string;
  etaFactor: string;
  windWarning: string;
}[] = [
  {
    id: 'SOLO',
    title: 'Só Condutor (Sem Malas)',
    subtitle: 'Configuração ágil de dia-a-dia, centro de gravidade baixo e largura mínima.',
    etaFactor: 'ETA Base (1.00x)',
    windWarning: 'Sensibilidade vento normal',
  },
  {
    id: 'TOPCASE',
    title: 'Com Topcase',
    subtitle: 'Mala traseira montada; mantém largura estreita para filtragem urbana.',
    etaFactor: 'ETA +1%',
    windWarning: 'Turbulência traseira leve',
  },
  {
    id: 'PANNIERS',
    title: 'Com Malas Laterais',
    subtitle: 'Maior largura traseira (atenção em corredores apertados) e arrasto aerodinâmico.',
    etaFactor: 'ETA +3%',
    windWarning: 'Alerta vento lateral reforçado',
  },
  {
    id: 'FULL_LUGGAGE',
    title: 'Malas Laterais + Topcase',
    subtitle: 'Configuração completa de viagem / expedição sem passageiro.',
    etaFactor: 'ETA +4%',
    windWarning: 'Alerta vento lateral alto',
  },
  {
    id: 'FULL_LUGGAGE_PASSENGER',
    title: 'Malas Laterais + Topcase + Passageiro',
    subtitle: 'Carga máxima em viagem a dois; suaviza curvas, travagens e subidas no ETA.',
    etaFactor: 'ETA +7%',
    windWarning: 'Máxima proteção vento/inclinação',
  },
];
