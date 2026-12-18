import React, { useEffect, useState } from 'react';
import {
  getAppSettings,
  openLocalDatabase,
  recoverInterruptedSessions,
} from '../db/localDatabase';
import type { MotoAtlasSettings } from '../types/settings';

export interface SplashBootResult {
  settings: MotoAtlasSettings;
  offlineMaps: string[];
  recoveredSessionsCount: number;
}

export interface SplashScreenProps {
  onFinish: (result?: SplashBootResult) => void;
  durationMs?: number;
}

type MotoBrandKey =
  | 'honda'
  | 'yamaha'
  | 'bmw'
  | 'suzuki'
  | 'kawasaki'
  | 'triumph'
  | 'ducati'
  | 'ktm'
  | 'aprilia'
  | 'benelli'
  | 'cfmoto'
  | 'generic';

function resolveMotoBrandKey(rawBrand?: string): MotoBrandKey {
  if (!rawBrand) return 'generic';
  const normalized = rawBrand.trim().toLowerCase();
  if (normalized.includes('honda')) return 'honda';
  if (normalized.includes('yamaha')) return 'yamaha';
  if (normalized.includes('bmw')) return 'bmw';
  if (normalized.includes('suzuki')) return 'suzuki';
  if (normalized.includes('kawasaki')) return 'kawasaki';
  if (normalized.includes('triumph')) return 'triumph';
  if (normalized.includes('ducati')) return 'ducati';
  if (normalized.includes('ktm')) return 'ktm';
  if (normalized.includes('aprilia')) return 'aprilia';
  if (normalized.includes('benelli')) return 'benelli';
  if (normalized.includes('cfmoto') || normalized.includes('cf moto')) return 'cfmoto';
  return 'generic';
}

const MotoBrandBadgeSVG: React.FC<{ brand: MotoBrandKey; label: string }> = ({
  brand,
  label,
}) => {
  switch (brand) {
    case 'honda':
      return (
        <svg viewBox="0 0 120 48" className="h-10 w-auto" aria-label="Honda">
          <rect
            x="3"
            y="4"
            width="114"
            height="40"
            rx="10"
            fill="#141B24"
            stroke="#EF4444"
            strokeWidth="2"
          />
          <path
            d="M34 13 L40 13 L43 23 L77 23 L80 13 L86 13 L82 35 L76 35 L77 27 L43 27 L44 35 L38 35 Z"
            fill="#EF4444"
          />
        </svg>
      );

    case 'yamaha':
      return (
        <svg viewBox="0 0 64 64" className="h-11 w-11" aria-label="Yamaha">
          <circle cx="32" cy="32" r="28" fill="#141B24" stroke="#3B82F6" strokeWidth="2.5" />
          <circle cx="32" cy="32" r="22" fill="none" stroke="#60A5FA" strokeWidth="1.2" />
          <path
            d="M32 11 L32 32 M32 32 L14 43 M32 32 L50 43"
            stroke="#93C5FD"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="32" cy="32" r="3.5" fill="#EFF6FF" />
        </svg>
      );

    case 'bmw':
      return (
        <svg viewBox="0 0 64 64" className="h-11 w-11" aria-label="BMW Motorrad">
          <circle cx="32" cy="32" r="28" fill="#0F172A" stroke="#E2E8F0" strokeWidth="2.5" />
          <circle cx="32" cy="32" r="19" fill="#1E293B" stroke="#94A3B8" strokeWidth="1.5" />
          <path d="M32 13 A19 19 0 0 1 51 32 L32 32 Z" fill="#38BDF8" />
          <path d="M32 51 A19 19 0 0 1 13 32 L32 32 Z" fill="#38BDF8" />
          <path d="M32 13 A19 19 0 0 0 13 32 L32 32 Z" fill="#F8FAFC" />
          <path d="M32 51 A19 19 0 0 0 51 32 L32 32 Z" fill="#F8FAFC" />
        </svg>
      );

    case 'suzuki':
      return (
        <svg viewBox="0 0 64 64" className="h-11 w-11" aria-label="Suzuki">
          <polygon
            points="32,8 52,22 38,32 52,42 32,56 12,42 26,32 12,22"
            fill="#EF4444"
            stroke="#FCA5A5"
            strokeWidth="1.5"
          />
        </svg>
      );

    case 'kawasaki':
      return (
        <svg viewBox="0 0 64 64" className="h-11 w-11" aria-label="Kawasaki">
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="12"
            fill="#111916"
            stroke="#22C55E"
            strokeWidth="2.5"
          />
          <path
            d="M20 16 V48 M20 32 L44 16 M27 28 L45 48"
            stroke="#4ADE80"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'triumph':
      return (
        <svg viewBox="0 0 124 48" className="h-10 w-auto" aria-label="Triumph">
          <polygon
            points="62,4 118,24 62,44 6,24"
            fill="#141B24"
            stroke="#E2E8F0"
            strokeWidth="2"
          />
          <text
            x="62"
            y="28"
            textAnchor="middle"
            fill="#F8FAFC"
            fontSize="12"
            fontWeight="800"
            letterSpacing="2"
          >
            TRIUMPH
          </text>
        </svg>
      );

    case 'ducati':
      return (
        <svg viewBox="0 0 64 64" className="h-11 w-11" aria-label="Ducati">
          <path
            d="M14 10 H50 V34 C50 46 32 55 32 55 C32 55 14 46 14 34 Z"
            fill="#DC2626"
            stroke="#F8FAFC"
            strokeWidth="2"
          />
          <path
            d="M18 32 Q32 22 46 30"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'ktm':
      return (
        <svg viewBox="0 0 116 48" className="h-10 w-auto" aria-label="KTM">
          <rect
            x="4"
            y="6"
            width="108"
            height="36"
            rx="8"
            fill="#1A120B"
            stroke="#F97316"
            strokeWidth="2"
          />
          <text
            x="58"
            y="30"
            textAnchor="middle"
            fill="#FB923C"
            fontSize="18"
            fontWeight="900"
            fontStyle="italic"
            letterSpacing="2"
          >
            KTM
          </text>
        </svg>
      );

    case 'aprilia':
      return (
        <svg viewBox="0 0 116 48" className="h-10 w-auto" aria-label="Aprilia">
          <rect
            x="4"
            y="6"
            width="108"
            height="36"
            rx="8"
            fill="#181116"
            stroke="#E11D48"
            strokeWidth="2"
          />
          <text
            x="58"
            y="29"
            textAnchor="middle"
            fill="#FB7185"
            fontSize="14"
            fontWeight="800"
            letterSpacing="1.5"
          >
            aprilia
          </text>
        </svg>
      );

    case 'benelli':
      return (
        <svg viewBox="0 0 120 48" className="h-10 w-auto" aria-label="Benelli">
          <rect
            x="4"
            y="6"
            width="112"
            height="36"
            rx="18"
            fill="#101A15"
            stroke="#10B981"
            strokeWidth="2"
          />
          <text
            x="60"
            y="29"
            textAnchor="middle"
            fill="#34D399"
            fontSize="13"
            fontWeight="800"
            letterSpacing="1.5"
          >
            BENELLI
          </text>
        </svg>
      );

    case 'cfmoto':
      return (
        <svg viewBox="0 0 124 48" className="h-10 w-auto" aria-label="CFMOTO">
          <rect
            x="4"
            y="6"
            width="116"
            height="36"
            rx="8"
            fill="#0F172A"
            stroke="#06B6D4"
            strokeWidth="2"
          />
          <text
            x="62"
            y="29"
            textAnchor="middle"
            fill="#22D3EE"
            fontSize="13"
            fontWeight="900"
            letterSpacing="1.5"
          >
            CFMOTO
          </text>
        </svg>
      );

    default:
      return (
        <svg
          viewBox="0 0 64 64"
          className="h-11 w-11"
          aria-label={label || 'Motociclo'}
        >
          <circle
            cx="32"
            cy="32"
            r="27"
            fill="#111822"
            stroke="#10B981"
            strokeWidth="2"
          />
          <circle cx="19" cy="41" r="6.5" fill="none" stroke="#34D399" strokeWidth="2.4" />
          <circle cx="45" cy="41" r="6.5" fill="none" stroke="#34D399" strokeWidth="2.4" />
          <path
            d="M19 41 L28 29 L38 29 L45 41 M28 29 L24 22 H31 M38 29 L41 22 H46"
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
};

async function detectAvailableOfflineMaps(
  settings: MotoAtlasSettings
): Promise<string[]> {
  const maps: string[] = [];

  if (
    settings.cartography.activePmtilesFileName &&
    settings.cartography.activePmtilesFileName.trim()
  ) {
    maps.push(settings.cartography.activePmtilesFileName.trim());
  }

  for (const region of settings.cartography.availableRegions) {
    if (region.fileName && !maps.includes(region.fileName)) {
      maps.push(region.fileName);
    }
  }

  // Verificar ficheiros .pmtiles guardados na Cache API (Service Worker / iOS Safari)
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cacheNames = await window.caches.keys();
      for (const name of cacheNames) {
        const cache = await window.caches.open(name);
        const requests = await cache.keys();
        for (const req of requests) {
          if (req.url.toLowerCase().includes('.pmtiles')) {
            const fileName = decodeURIComponent(req.url.split('/').pop() || req.url);
            if (!maps.includes(fileName)) {
              maps.push(fileName);
            }
          }
        }
      }
    } catch {
      // ignora em contextos restritos
    }
  }

  // Verificar índice local de mapas offline registados
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem('motoatlas_offline_pmtiles');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const entry of parsed) {
            const fileName =
              typeof entry === 'string' ? entry : entry?.name || entry?.fileName;
            if (fileName && !maps.includes(fileName)) {
              maps.push(fileName);
            }
          }
        }
      }
    } catch {
      // ignora JSON inválido
    }
  }

  return maps;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onFinish,
  durationMs = 1800,
}) => {
  const [marcaMota, setMarcaMota] = useState<string>('');
  const [modeloMota, setModeloMota] = useState<string>('');
  const [statusLabel, setStatusLabel] = useState<string>('A inicializar IndexedDB...');
  const [progressPct, setProgressPct] = useState<number>(18);

  useEffect(() => {
    let cancelled = false;

    const minDelayPromise = new Promise<void>((resolve) => {
      window.setTimeout(resolve, durationMs);
    });

    const progressTimer = window.setInterval(() => {
      setProgressPct((prev) => (prev < 92 ? prev + 14 : prev));
    }, 240);

    async function runBootSequence(): Promise<SplashBootResult | undefined> {
      try {
        // 1. Inicializar IndexedDB (motoatlas_blackbox_v3)
        await openLocalDatabase();

        // 2. Ler definições guardadas (MotoAtlasSettings v3.0.0)
        const settings = await getAppSettings();
        const resolvedBrand =
          settings.motorcycle.brand === 'OTHER'
            ? settings.motorcycle.customBrandName || 'OTHER'
            : settings.motorcycle.brand;

        if (!cancelled) {
          setMarcaMota(resolvedBrand);
          setModeloMota(settings.motorcycle.model);
          setStatusLabel('A verificar sessões e mapas offline (.pmtiles)...');
          setProgressPct(60);
        }

        // 3. Recuperar sessões interrompidas e verificar mapas offline disponíveis
        const [recoveredSessions, offlineMaps] = await Promise.all([
          recoverInterruptedSessions(),
          detectAvailableOfflineMaps(settings),
        ]);

        if (!cancelled) {
          if (recoveredSessions.length > 0) {
            setStatusLabel(
              `${recoveredSessions.length} sessão(ões) recuperada(s) · ${offlineMaps.length} mapa(s) offline`
            );
          } else if (offlineMaps.length > 0) {
            setStatusLabel(`${offlineMaps.length} mapa(s) offline pronto(s)`);
          } else {
            setStatusLabel('Sistema telemétrico pronto');
          }
          setProgressPct(100);
        }

        return {
          settings,
          offlineMaps,
          recoveredSessionsCount: recoveredSessions.length,
        };
      } catch {
        if (!cancelled) {
          setStatusLabel('Modo de arranque rápido');
          setProgressPct(100);
        }
        return undefined;
      }
    }

    Promise.all([runBootSequence(), minDelayPromise]).then(([bootResult]) => {
      window.clearInterval(progressTimer);
      if (!cancelled) {
        onFinish(bootResult);
      }
    });

    return () => {
      cancelled = true;
      window.clearInterval(progressTimer);
    };
  }, [durationMs, onFinish]);

  const brandKey = resolveMotoBrandKey(marcaMota);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-between px-6 py-12 text-white select-none"
      style={{ backgroundColor: '#0A0E14' }}
    >
      {/* Cabeçalho técnico */}
      <div className="text-[11px] font-bold tracking-[0.26em] uppercase text-slate-500">
        TELEMETRIC BLACKBOX SYSTEM
      </div>

      {/* Centro: Logótipo MotoAtlas 3 + Emblema Dinâmico da Marca da Mota */}
      <div className="flex flex-col items-center text-center gap-6">
        <div className="relative flex items-center justify-center w-28 h-28 rounded-3xl bg-[#111722] border border-emerald-500/35 shadow-[0_0_48px_rgba(16,185,129,0.22)]">
          <svg
            viewBox="0 0 80 80"
            className="w-20 h-20"
            aria-label="Logótipo MotoAtlas 3"
          >
            <defs>
              <linearGradient id="motoAtlas3Grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#34D399" />
                <stop offset="100%" stopColor="#059669" />
              </linearGradient>
            </defs>
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              stroke="url(#motoAtlas3Grad)"
              strokeWidth="2.2"
              strokeDasharray="160 18"
            />
            <path
              d="M20 52 L26 26 L40 43 L54 26 L60 52"
              fill="none"
              stroke="#F8FAFC"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polygon points="40,14 45,24 40,21 35,24" fill="#10B981" />
          </svg>

          <span className="absolute -bottom-2.5 px-2.5 py-0.5 rounded-full bg-emerald-500 text-[#0A0E14] text-[10px] font-black tracking-widest uppercase">
            V3.0
          </span>
        </div>

        <div>
          <h1 className="text-3xl font-black tracking-tight text-white">
            MotoAtlas <span className="text-emerald-400">3</span>
          </h1>
          <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
            Navegação Tática &amp; Caixa Negra
          </p>
        </div>

        {/* Emblema SVG Dinâmico da Marca da Mota Guardada em app_settings */}
        <div className="mt-2 flex items-center gap-3.5 px-5 py-3 rounded-2xl bg-[#111722] border border-slate-800/90 shadow-lg">
          <MotoBrandBadgeSVG brand={brandKey} label={marcaMota} />
          <div className="text-left">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
              Perfil de Mota
            </div>
            <div className="text-sm font-extrabold text-slate-100">
              {marcaMota ? marcaMota.toUpperCase() : 'MOTOATLAS RIDER'}
            </div>
            {modeloMota && (
              <div className="text-xs font-medium text-emerald-400">{modeloMota}</div>
            )}
          </div>
        </div>
      </div>

      {/* Barra de progresso (1.8s) */}
      <div className="w-full max-w-xs flex flex-col items-center gap-2.5">
        <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
          <div
            className="h-full bg-emerald-400 transition-all duration-200 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="text-xs font-medium text-slate-400 tracking-wide">
          {statusLabel}
        </span>
      </div>
    </div>
  );
};

export default SplashScreen;
