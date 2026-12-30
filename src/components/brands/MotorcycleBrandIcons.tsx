import React from 'react';

export type MotorcycleBrandId =
  | 'yamaha'
  | 'honda'
  | 'bmw'
  | 'ktm'
  | 'ducati'
  | 'triumph'
  | 'kawasaki'
  | 'suzuki'
  | 'aprilia'
  | 'moto_guzzi'
  | 'royal_enfield'
  | 'cfmoto'
  | 'benelli'
  | 'husqvarna'
  | 'harley_davidson'
  | 'custom';

export type BikeSilhouetteStyleId =
  | 'NAKED_ROADSTER'
  | 'ADVENTURE_TOURING'
  | 'SPORT_SUPERSPORT'
  | 'SPORT_TOURER'
  | 'SCRAMBLER_CLASSIC'
  | 'CRUISER_CUSTOM';

export interface MotorcycleBrandCatalogItem {
  id: MotorcycleBrandId;
  name: string;
  country: string;
  accentColor: string;
  popularModels: string[];
  defaultSilhouette: BikeSilhouetteStyleId;
}

export const MOTORCYCLE_BRANDS_CATALOG: MotorcycleBrandCatalogItem[] = [
  {
    id: 'honda',
    name: 'Honda',
    country: 'JP',
    accentColor: '#EF4444',
    popularModels: ['NC750X', 'Africa Twin CRF1100L', 'Transalp XL750', 'CB750 Hornet', 'NT1100', 'CB650R'],
    defaultSilhouette: 'ADVENTURE_TOURING',
  },
  {
    id: 'yamaha',
    name: 'Yamaha',
    country: 'JP',
    accentColor: '#3B82F6',
    popularModels: ['MT-07', 'MT-09', 'Tracer 9 GT', 'Ténéré 700', 'XSR900', 'R7'],
    defaultSilhouette: 'NAKED_ROADSTER',
  },
  {
    id: 'bmw',
    name: 'BMW Motorrad',
    country: 'DE',
    accentColor: '#38BDF8',
    popularModels: ['R 1300 GS', 'R 1250 GS Adventure', 'F 900 XR', 'F 850 GS', 'S 1000 XR', 'R nineT'],
    defaultSilhouette: 'ADVENTURE_TOURING',
  },
  {
    id: 'ktm',
    name: 'KTM',
    country: 'AT',
    accentColor: '#F97316',
    popularModels: ['890 Adventure R', '1290 Super Adventure S', '790 Duke', '890 Duke R', '390 Adventure'],
    defaultSilhouette: 'ADVENTURE_TOURING',
  },
  {
    id: 'ducati',
    name: 'Ducati',
    country: 'IT',
    accentColor: '#DC2626',
    popularModels: ['Multistrada V4 S', 'Monster', 'DesertX', 'Scrambler Icon', 'Hypermotard 950'],
    defaultSilhouette: 'SPORT_TOURER',
  },
  {
    id: 'triumph',
    name: 'Triumph',
    country: 'UK',
    accentColor: '#E2E8F0',
    popularModels: ['Tiger 900 GT Pro', 'Tiger 1200', 'Street Triple 765', 'Trident 660', 'Bonneville T120'],
    defaultSilhouette: 'ADVENTURE_TOURING',
  },
  {
    id: 'kawasaki',
    name: 'Kawasaki',
    country: 'JP',
    accentColor: '#22C55E',
    popularModels: ['Z900', 'Z650', 'Versys 650', 'Versys 1000', 'Ninja 1000SX', 'Eliminator 500'],
    defaultSilhouette: 'NAKED_ROADSTER',
  },
  {
    id: 'suzuki',
    name: 'Suzuki',
    country: 'JP',
    accentColor: '#2563EB',
    popularModels: ['V-Strom 800DE', 'V-Strom 650XT', 'GSX-8S', 'GSX-S1000GT', 'SV650'],
    defaultSilhouette: 'ADVENTURE_TOURING',
  },
  {
    id: 'aprilia',
    name: 'Aprilia',
    country: 'IT',
    accentColor: '#F43F5E',
    popularModels: ['Tuareg 660', 'Tuono 660', 'RS 660', 'Tuono V4'],
    defaultSilhouette: 'SPORT_SUPERSPORT',
  },
  {
    id: 'moto_guzzi',
    name: 'Moto Guzzi',
    country: 'IT',
    accentColor: '#EAB308',
    popularModels: ['V85 TT', 'V100 Mandello', 'V7 Stone', 'Stelvio'],
    defaultSilhouette: 'ADVENTURE_TOURING',
  },
  {
    id: 'royal_enfield',
    name: 'Royal Enfield',
    country: 'IN',
    accentColor: '#D97706',
    popularModels: ['Himalayan 450', 'Interceptor 650', 'Super Meteor 650', 'Guerrilla 450'],
    defaultSilhouette: 'SCRAMBLER_CLASSIC',
  },
  {
    id: 'cfmoto',
    name: 'CFMOTO',
    country: 'CN',
    accentColor: '#06B6D4',
    popularModels: ['800MT Explore', '450MT', '700CL-X', '800NK'],
    defaultSilhouette: 'ADVENTURE_TOURING',
  },
  {
    id: 'benelli',
    name: 'Benelli',
    country: 'IT',
    accentColor: '#10B981',
    popularModels: ['TRK 702X', 'TRK 502X', 'Leoncino 800', '752S'],
    defaultSilhouette: 'ADVENTURE_TOURING',
  },
  {
    id: 'husqvarna',
    name: 'Husqvarna',
    country: 'SE',
    accentColor: '#FACC15',
    popularModels: ['Norden 901', 'Svartpilen 401', 'Vitpilen 701'],
    defaultSilhouette: 'ADVENTURE_TOURING',
  },
  {
    id: 'harley_davidson',
    name: 'Harley-Davidson',
    country: 'US',
    accentColor: '#FB923C',
    popularModels: ['Pan America 1250', 'Sportster S', 'Nightster', 'Street Glide'],
    defaultSilhouette: 'CRUISER_CUSTOM',
  },
  {
    id: 'custom',
    name: 'Outra Marca',
    country: 'GL',
    accentColor: '#00E5FF',
    popularModels: ['Custom / Touring', 'Naked', 'Trail / Enduro'],
    defaultSilhouette: 'NAKED_ROADSTER',
  },
];

export const BIKE_COLOR_SWATCHES: Array<{ id: string; label: string; hex: string }> = [
  { id: 'cyan_tactical', label: 'Ciano Tático', hex: '#00E5FF' },
  { id: 'emerald_gp', label: 'Verde GP', hex: '#10B981' },
  { id: 'yamaha_blue', label: 'Azul Racing', hex: '#3B82F6' },
  { id: 'ducati_red', label: 'Vermelho Corsa', hex: '#EF4444' },
  { id: 'ktm_orange', label: 'Laranja Rally', hex: '#F97316' },
  { id: 'amber_gold', label: 'Amarelo Solar', hex: '#FBBF24' },
  { id: 'stealth_white', label: 'Branco Ártico', hex: '#F8FAFC' },
  { id: 'titanium_silver', label: 'Titânio', hex: '#94A3B8' },
];

export interface StoredBikeVisualProfile {
  brandId: MotorcycleBrandId;
  brand: string;
  model: string;
  bikeColorHex: string;
  silhouette: BikeSilhouetteStyleId;
}

export const BIKE_VISUAL_PROFILE_KEY = 'motoatlas_v4_bike_profile';

export function loadStoredBikeVisualProfile(): StoredBikeVisualProfile {
  try {
    const raw = localStorage.getItem(BIKE_VISUAL_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        brandId: parsed.brandId || 'honda',
        brand: parsed.brand || 'Honda',
        model: parsed.model || localStorage.getItem('motoatlas_bike_model') || 'NC750X (2024)',
        bikeColorHex: parsed.bikeColorHex || '#3B82F6',
        silhouette: parsed.silhouette || 'ADVENTURE_TOURING',
      };
    }
  } catch {
    // Fallback
  }
  return {
    brandId: 'honda',
    brand: 'Honda',
    model: localStorage.getItem('motoatlas_bike_model') || 'NC750X (2024)',
    bikeColorHex: '#3B82F6',
    silhouette: 'ADVENTURE_TOURING',
  };
}

export function saveStoredBikeVisualProfile(profile: StoredBikeVisualProfile): void {
  try {
    localStorage.setItem(BIKE_VISUAL_PROFILE_KEY, JSON.stringify(profile));
    localStorage.setItem('motoatlas_bike_model', `${profile.brand} ${profile.model}`.trim());
  } catch {
    // Ignora
  }
}

export function resolvePublicBrandLogoUrl(brandId: MotorcycleBrandId): string | null {
  if (brandId === 'custom') return null;
  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const base = metaEnv?.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}logos/${brandId}.png`;
}

export const BrandEmblemSvg: React.FC<{
  brandId: MotorcycleBrandId;
  color?: string;
  className?: string;
}> = ({ brandId, color = '#00E5FF', className = 'w-9 h-9' }) => {
  const [pngFailed, setPngFailed] = React.useState(false);

  React.useEffect(() => {
    setPngFailed(false);
  }, [brandId]);

  const publicPngUrl = resolvePublicBrandLogoUrl(brandId);
  if (publicPngUrl && !pngFailed) {
    return (
      <img
        src={publicPngUrl}
        alt={brandId}
        onError={() => setPngFailed(true)}
        className={`${className} object-contain`}
      />
    );
  }

  switch (brandId) {
    case 'yamaha':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <circle cx="24" cy="24" r="20" stroke={color} strokeWidth="2.6" />
          <path
            d="M24 7v17M24 24L9.5 32.5M24 24l14.5 8.5M20 11v8M28 11v8M11 27l7 4M15 34l7-4M37 27l-7 4M33 34l-7-4"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'honda':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <rect x="6" y="8" width="36" height="32" rx="7" stroke={color} strokeWidth="2.6" />
          <path
            d="M15 14l2.2 20M33 14l-2.2 20M16.5 24h15"
            stroke={color}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'bmw':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <circle cx="24" cy="24" r="20" stroke={color} strokeWidth="2.6" />
          <circle cx="24" cy="24" r="12" stroke={color} strokeWidth="2" />
          <path d="M24 12v24M12 24h24" stroke={color} strokeWidth="2" />
          <path d="M24 12a12 12 0 0 1 12 12H24V12z" fill={color} fillOpacity="0.65" />
          <path d="M12 24a12 12 0 0 0 12 12V24H12z" fill={color} fillOpacity="0.65" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <circle cx="24" cy="24" r="18" stroke={color} strokeWidth="2.4" />
          <path
            d="M24 12l3.5 8.5L36 24l-8.5 3.5L24 36l-3.5-8.5L12 24l8.5-3.5L24 12z"
            stroke={color}
            strokeWidth="2.2"
          />
        </svg>
      );
  }
};

export const BikeSilhouetteSvg: React.FC<{
  styleId: BikeSilhouetteStyleId;
  color: string;
  className?: string;
}> = ({ styleId, color, className = 'w-28 h-16' }) => {
  switch (styleId) {
    case 'ADVENTURE_TOURING':
      return (
        <svg viewBox="0 0 140 76" className={className} fill="none">
          <circle cx="28" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <circle cx="28" cy="54" r="5" fill={color} />
          <circle cx="112" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <circle cx="112" cy="54" r="5" fill={color} />
          <rect x="16" y="28" width="18" height="14" rx="3" fill={color} fillOpacity="0.3" stroke={color} strokeWidth="2" />
          <path
            d="M28 54L46 34h26l14-12 14 4-4-12 8-4M86 22l26 32M46 34l18 18h20l12-16"
            stroke={color}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M98 18l16 6-10 4" fill={color} />
        </svg>
      );
    case 'SPORT_SUPERSPORT':
      return (
        <svg viewBox="0 0 140 76" className={className} fill="none">
          <circle cx="28" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <circle cx="28" cy="54" r="5" fill={color} />
          <circle cx="112" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <circle cx="112" cy="54" r="5" fill={color} />
          <path
            d="M22 32l24 6h22l28-14 14 10-16 14H52L28 54M96 24l16 30"
            stroke={color}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 140 76" className={className} fill="none">
          <circle cx="28" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <circle cx="28" cy="54" r="5" fill={color} />
          <circle cx="112" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <circle cx="112" cy="54" r="5" fill={color} />
          <path
            d="M22 33l24 5h24l18-11 10-7M88 27l24 27M28 54l18-16m6 0l12 15h22l10-16"
            stroke={color}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
};
