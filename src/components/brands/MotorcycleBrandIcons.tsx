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
    id: 'yamaha',
    name: 'Yamaha',
    country: 'JP',
    accentColor: '#3B82F6',
    popularModels: ['MT-07', 'MT-09', 'Tracer 9 GT', 'Ténéré 700', 'XSR900', 'R7'],
    defaultSilhouette: 'NAKED_ROADSTER',
  },
  {
    id: 'honda',
    name: 'Honda',
    country: 'JP',
    accentColor: '#EF4444',
    popularModels: ['CB650R', 'CB750 Hornet', 'Africa Twin CRF1100L', 'Transalp XL750', 'NT1100', 'NC750X'],
    defaultSilhouette: 'ADVENTURE_TOURING',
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

export const CUSTOM_BRAND_LOGOS_STORAGE_KEY = 'motoatlas3_custom_brand_logos_v1';

export function loadCustomBrandLogosMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(CUSTOM_BRAND_LOGOS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveCustomBrandLogoDataUrl(brandId: string, dataUrl: string): void {
  try {
    const current = loadCustomBrandLogosMap();
    current[brandId] = dataUrl;
    window.localStorage.setItem(CUSTOM_BRAND_LOGOS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignora quota/modo privado
  }
}

export function removeCustomBrandLogoDataUrl(brandId: string): void {
  try {
    const current = loadCustomBrandLogosMap();
    delete current[brandId];
    window.localStorage.setItem(CUSTOM_BRAND_LOGOS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignora
  }
}

export function resolvePublicBrandLogoUrl(brandId: MotorcycleBrandId): string | null {
  if (brandId === 'custom') return null;
  const base =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}logos/${brandId}.png`;
}

export const BrandEmblemSvg: React.FC<{
  brandId: MotorcycleBrandId;
  color?: string;
  className?: string;
  customLogoUrl?: string | null;
  preferVectorOnly?: boolean;
}> = ({
  brandId,
  color = '#00E5FF',
  className = 'w-9 h-9',
  customLogoUrl,
  preferVectorOnly = false,
}) => {
  const [pngFailed, setPngFailed] = React.useState(false);

  React.useEffect(() => {
    setPngFailed(false);
  }, [brandId, customLogoUrl]);

  if (!preferVectorOnly) {
    const customMap = typeof window !== 'undefined' ? loadCustomBrandLogosMap() : {};
    const resolvedCustom = customLogoUrl || customMap[brandId] || null;
    if (resolvedCustom) {
      return (
        <img
          src={resolvedCustom}
          alt={brandId}
          className={`${className} object-contain rounded-md`}
        />
      );
    }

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
    case 'ktm':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <polygon points="6,14 42,10 38,36 10,38" stroke={color} strokeWidth="2.5" fill={color} fillOpacity="0.12" />
          <text
            x="24"
            y="28"
            textAnchor="middle"
            fill={color}
            fontSize="12"
            fontWeight="900"
            fontFamily="sans-serif"
          >
            KTM
          </text>
        </svg>
      );
    case 'ducati':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <path
            d="M10 8h28v18c0 9-14 15-14 15S10 35 10 26V8z"
            stroke={color}
            strokeWidth="2.6"
            fill={color}
            fillOpacity="0.12"
          />
          <path d="M13 26c6-6 16-6 22-12" stroke={color} strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'triumph':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <path d="M8 16h32M24 16v20M14 34c4 3 16 3 20 0" stroke={color} strokeWidth="3" strokeLinecap="round" />
          <circle cx="24" cy="24" r="19" stroke={color} strokeWidth="2" strokeDasharray="4 3" />
        </svg>
      );
    case 'kawasaki':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <path
            d="M14 10v28M14 24l18-14M20 20l14 18"
            stroke={color}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'suzuki':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <path
            d="M31 12L15 20l18 8-16 8"
            stroke={color}
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'aprilia':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <path d="M24 9L11 38h6l3-7h8l3 7h6L24 9z" stroke={color} strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M21 25h6" stroke={color} strokeWidth="2.6" />
        </svg>
      );
    case 'moto_guzzi':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <path
            d="M5 18c8 0 13 4 19 9 6-5 11-9 19-9-4 7-10 12-19 14-9-2-15-7-19-14z"
            stroke={color}
            strokeWidth="2.5"
            fill={color}
            fillOpacity="0.18"
          />
          <circle cx="24" cy="16" r="3" fill={color} />
        </svg>
      );
    case 'royal_enfield':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <circle cx="24" cy="24" r="19" stroke={color} strokeWidth="2.4" />
          <path d="M15 30V18h7a4 4 0 0 1 0 8h-7m5 0l4 4M28 18h7m-7 6h6m-6 6h7" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'cfmoto':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <polygon points="24,6 41,16 41,32 24,42 7,32 7,16" stroke={color} strokeWidth="2.6" />
          <path d="M18 19l-5 5 5 5M30 19l5 5-5 5" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'benelli':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <ellipse cx="24" cy="24" rx="19" ry="14" stroke={color} strokeWidth="2.6" />
          <path d="M17 17v14h7a4 4 0 0 0 0-7h-7m7 0a3.5 3.5 0 0 0 0-7h-7" stroke={color} strokeWidth="2.5" />
        </svg>
      );
    case 'husqvarna':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <circle cx="24" cy="24" r="19" stroke={color} strokeWidth="2.6" />
          <path d="M17 14v20M31 14v20M17 24h14M21 11v4M24 10v5M27 11v4" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'harley_davidson':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <path d="M10 12h28l-3 24-11 5-11-5-3-24z" stroke={color} strokeWidth="2.4" />
          <rect x="6" y="20" width="36" height="8" rx="2" fill="#0A0E14" stroke={color} strokeWidth="2.4" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <circle cx="24" cy="24" r="18" stroke={color} strokeWidth="2.4" />
          <path d="M24 12l3.5 8.5L36 24l-8.5 3.5L24 36l-3.5-8.5L12 24l8.5-3.5L24 12z" stroke={color} strokeWidth="2.2" />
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
          {/* Malas laterais Touring + Bico Trail + Pára-brisas alto */}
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
          <path d="M74 28l22-6 12 10-20 12z" fill={color} fillOpacity="0.28" />
        </svg>
      );
    case 'SPORT_TOURER':
      return (
        <svg viewBox="0 0 140 76" className={className} fill="none">
          <circle cx="28" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <circle cx="112" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <rect x="18" y="30" width="16" height="12" rx="4" stroke={color} strokeWidth="2.2" />
          <path
            d="M28 54l18-18h26l22-14 10-8M94 22l18 32M48 36l16 16h24l10-16"
            stroke={color}
            strokeWidth="3.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'SCRAMBLER_CLASSIC':
      return (
        <svg viewBox="0 0 140 76" className={className} fill="none">
          <circle cx="28" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <circle cx="112" cy="54" r="15" stroke="#CBD5E1" strokeWidth="4" />
          <path
            d="M24 38h46l18-8 8-8M88 30l24 24M28 54l18-16m6 0l12 14h22l8-14"
            stroke={color}
            strokeWidth="3.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <ellipse cx="76" cy="30" rx="12" ry="6" fill={color} fillOpacity="0.35" stroke={color} strokeWidth="2" />
        </svg>
      );
    case 'CRUISER_CUSTOM':
      return (
        <svg viewBox="0 0 140 76" className={className} fill="none">
          <circle cx="26" cy="55" r="14" stroke="#CBD5E1" strokeWidth="4" />
          <circle cx="114" cy="55" r="14" stroke="#CBD5E1" strokeWidth="4" />
          <path
            d="M22 42h36l24-12 14-12M92 26l22 29M26 55l20-13m12 0l14 12h24l6-14"
            stroke={color}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'NAKED_ROADSTER':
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
          <path d="M68 27l18-4 6 9-18 6z" fill={color} fillOpacity="0.32" />
        </svg>
      );
  }
};
