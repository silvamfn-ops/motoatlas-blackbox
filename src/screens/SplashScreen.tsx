/**
 * MotoAtlas 3 — Ecrã Inicial (SplashScreen)
 * - Logótipo oficial da aplicação carregado diretamente da pasta `public/`
 *   (`icon-512.png` -> `icon-512.jpg` -> `logos/motoatlas.png` -> fallback vetorial);
 * - Cartão "PERFIL DE MOTA" sincronizado em tempo real com `BikeProfileTab`
 *   (`localStorage` + `settings.motorcycle` + `public/logos/<marca>.png` / logótipo personalizado);
 * - Exporta `SplashBootResult` compatível com `App.tsx`;
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BrandEmblemSvg,
  loadCustomBrandLogosMap,
  MOTORCYCLE_BRANDS_CATALOG,
  type MotorcycleBrandId,
} from '../components/brands/MotorcycleBrandIcons';
import { getAppSettings } from '../db/localDatabase';
import { loadBikeProfileFromLocalStorage } from '../services/bikeProfileStorageService';
import {
  inicializarProtocoloPMTiles,
  obterRegioesOfflineGuardadas,
} from '../services/offlineMapStorageService';
import {
  DEFAULT_MOTOATLAS_SETTINGS,
  type MotoAtlasSettings,
} from '../types/settings';

export interface SplashBootResult {
  settings: MotoAtlasSettings;
  offlineMapsCount: number;
  activePmtilesFileName: string | null;
  bootDurationMs: number;
  completedAtISO: string;
}

export interface SplashScreenProps {
  settings?: MotoAtlasSettings;
  onComplete?: (result: SplashBootResult) => void;
  onFinish?: (result: SplashBootResult) => void;
  offlineMapsCount?: number;
  statusMessage?: string;
  durationMs?: number;
}

function getBaseUrl(): string {
  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const base = metaEnv?.BASE_URL || './';
  return base.endsWith('/') ? base : `${base}/`;
}

function resolveBrandId(brandId?: string, brandName?: string): MotorcycleBrandId {
  if (brandId) {
    const byId = MOTORCYCLE_BRANDS_CATALOG.find((b) => b.id === brandId);
    if (byId) return byId.id;
  }
  const normalized = (brandName || '').trim().toLowerCase();
  if (normalized) {
    const byName = MOTORCYCLE_BRANDS_CATALOG.find(
      (b) =>
        b.name.toLowerCase() === normalized ||
        b.id.toLowerCase() === normalized ||
        normalized.includes(b.id.replace('_', ' '))
    );
    if (byName) return byName.id;
  }
  return 'custom';
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  settings: externalSettings,
  onComplete,
  onFinish,
  offlineMapsCount: externalMapsCount,
  statusMessage,
  durationMs = 2200,
}) => {
  const baseUrl = useMemo(() => getBaseUrl(), []);
  const startedAtRef = useRef<number>(Date.now());
  const finishedRef = useRef<boolean>(false);

  const [loadedSettings, setLoadedSettings] = useState<MotoAtlasSettings>(
    externalSettings ?? DEFAULT_MOTOATLAS_SETTINGS
  );
  const [detectedMapsCount, setDetectedMapsCount] = useState<number>(() => {
    if (typeof externalMapsCount === 'number') return externalMapsCount;
    return obterRegioesOfflineGuardadas().length;
  });

  // Candidatos na pasta `public/` para o logótipo principal da aplicação
  const appLogoCandidates = useMemo(
    () => [
      `${baseUrl}icon-512.png`,
      `${baseUrl}icon-512.jpg`,
      `${baseUrl}logos/motoatlas.png`,
      `${baseUrl}apple-touch-icon.png`,
    ],
    [baseUrl]
  );

  const [logoCandidateIdx, setLogoCandidateIdx] = useState<number>(0);
  const [progressPct, setProgressPct] = useState<number>(20);

  useEffect(() => {
    if (externalSettings) {
      setLoadedSettings(externalSettings);
    }
  }, [externalSettings]);

  // Inicializa protocolo PMTiles e carrega definições locais durante o boot
  useEffect(() => {
    let active = true;
    Promise.all([
      getAppSettings().catch(() => externalSettings ?? DEFAULT_MOTOATLAS_SETTINGS),
      inicializarProtocoloPMTiles().catch(() => obterRegioesOfflineGuardadas()),
    ]).then(([dbSettings, regions]) => {
      if (!active) return;
      setLoadedSettings(externalSettings ?? dbSettings);
      const count =
        typeof externalMapsCount === 'number'
          ? externalMapsCount
          : regions.length > 0
            ? regions.length
            : (externalSettings ?? dbSettings).cartography?.availableRegions?.length ?? 0;
      setDetectedMapsCount(count);
    });
    return () => {
      active = false;
    };
  }, [externalSettings, externalMapsCount]);

  // Lê o perfil visual guardado nas Definições da Mota (`localStorage`) com fallback para `loadedSettings.motorcycle`
  const bikeDisplay = useMemo(() => {
    const stored = loadBikeProfileFromLocalStorage(loadedSettings?.motorcycle);
    const customLogos = loadCustomBrandLogosMap();

    const effectiveBrand =
      (loadedSettings?.motorcycle?.brandId === 'custom' &&
      loadedSettings?.motorcycle?.customBrandName
        ? loadedSettings.motorcycle.customBrandName
        : loadedSettings?.motorcycle?.brand) ||
      stored.brand ||
      'Yamaha';

    const effectiveModel =
      loadedSettings?.motorcycle?.model !== undefined &&
      loadedSettings?.motorcycle?.model !== ''
        ? loadedSettings.motorcycle.model
        : stored.model || 'MT-07';

    const effectiveBrandId = resolveBrandId(
      loadedSettings?.motorcycle?.brandId || stored.brandId,
      effectiveBrand
    );

    const effectiveColor =
      loadedSettings?.motorcycle?.accentColorHex || stored.bikeColorHex || '#00E5FF';

    const effectiveCustomLogo =
      customLogos[effectiveBrandId] || customLogos[stored.brandId] || null;

    return {
      brandId: effectiveBrandId,
      brand: effectiveBrand,
      model: effectiveModel,
      colorHex: effectiveColor,
      customLogoUrl: effectiveCustomLogo,
    };
  }, [loadedSettings?.motorcycle]);

  const emitComplete = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    const result: SplashBootResult = {
      settings: loadedSettings,
      offlineMapsCount: detectedMapsCount,
      activePmtilesFileName:
        loadedSettings?.cartography?.activePmtilesFileName ?? null,
      bootDurationMs: Math.max(1, Date.now() - startedAtRef.current),
      completedAtISO: new Date().toISOString(),
    };

    onComplete?.(result);
    onFinish?.(result);
  };

  useEffect(() => {
    const step1 = window.setTimeout(() => setProgressPct(65), 240);
    const step2 = window.setTimeout(() => setProgressPct(100), 750);
    const finishTimer = window.setTimeout(() => {
      emitComplete();
    }, durationMs);

    return () => {
      window.clearTimeout(step1);
      window.clearTimeout(step2);
      window.clearTimeout(finishTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durationMs]);

  const activeAppLogoSrc =
    logoCandidateIdx < appLogoCandidates.length
      ? appLogoCandidates[logoCandidateIdx]
      : null;

  const computedStatusText =
    statusMessage ||
    (detectedMapsCount > 0
      ? `${detectedMapsCount} mapa(s) offline pronto(s)`
      : 'Sistemas de telemetria prontos');

  return (
    <div
      onClick={emitComplete}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') emitComplete();
      }}
      className="min-h-screen w-full flex flex-col items-center justify-between px-6 py-10 text-white select-none cursor-pointer"
      style={{
        background:
          'radial-gradient(circle at 50% 34%, #111E2E 0%, #0A0E14 68%, #070A0F 100%)',
      }}
    >
      {/* Topo */}
      <div className="pt-2 text-center">
        <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.26em] text-slate-300/90">
          TELEMETRIC BLACKBOX SYSTEM
        </p>
      </div>

      {/* Bloco Central: Logótipo Oficial da App + Título + Cartão da Mota */}
      <div className="w-full max-w-sm flex flex-col items-center text-center my-auto">
        {/* Ícone Principal da Aplicação (`public/icon-512.png` / `public/icon-512.jpg`) */}
        <div className="relative mb-6">
          <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-[28px] bg-[#0D131D] border-2 border-amber-400/50 shadow-[0_0_40px_rgba(245,158,11,0.22)] overflow-hidden flex items-center justify-center">
            {activeAppLogoSrc ? (
              <img
                src={activeAppLogoSrc}
                alt="MotoAtlas Blackbox"
                onError={() => setLogoCandidateIdx((prev) => prev + 1)}
                className="w-full h-full object-cover"
              />
            ) : (
              <svg viewBox="0 0 80 80" className="w-20 h-20" fill="none">
                <circle
                  cx="40"
                  cy="40"
                  r="30"
                  stroke="#EAB308"
                  strokeWidth="3"
                />
                <path
                  d="M22 52L34 26L40 39L46 26L58 52"
                  stroke="#EAB308"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polygon points="40,14 44,23 36,23" fill="#EAB308" />
              </svg>
            )}
          </div>

          <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 px-3.5 py-0.5 rounded-full bg-white text-[#0A0E14] text-[11px] font-black tracking-wider shadow-md">
            V3.0
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white mt-1">
          MotoAtlas <span className="text-emerald-400">3</span>
        </h1>
        <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.2em] text-slate-300 mt-1.5">
          NAVEGAÇÃO TÁTICA &amp; CAIXA NEGRA
        </p>

        {/* Cartão do Motociclo Sincronizado com Definições da Mota */}
        <div
          className="w-full mt-7 p-3.5 rounded-2xl bg-[#111A28]/90 border border-slate-700/80 shadow-[0_10px_30px_rgba(0,0,0,0.45)] flex items-center gap-4 text-left"
          style={{ borderColor: `${bikeDisplay.colorHex}55` }}
        >
          <div
            className="w-20 h-14 rounded-xl bg-[#0A0E14] border flex items-center justify-center p-1.5 shrink-0"
            style={{ borderColor: bikeDisplay.colorHex }}
          >
            <BrandEmblemSvg
              brandId={bikeDisplay.brandId}
              color={bikeDisplay.colorHex}
              customLogoUrl={bikeDisplay.customLogoUrl}
              className="w-11 h-11"
            />
          </div>

          <div className="min-w-0 flex-1">
            <span className="block text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-400">
              PERFIL DE MOTA
            </span>
            <p className="text-base sm:text-lg font-black uppercase tracking-wide text-white truncate leading-tight mt-0.5">
              {bikeDisplay.brand}
            </p>
            <p className="text-xs sm:text-sm font-bold text-slate-300 truncate">
              {bikeDisplay.model}
            </p>
          </div>
        </div>
      </div>

      {/* Rodapé: Barra de Progresso & Estado Offline */}
      <div className="w-full max-w-xs pb-4 flex flex-col items-center gap-2.5">
        <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-300 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="text-xs font-extrabold tracking-wide text-slate-200">
          {computedStatusText}
        </p>
      </div>
    </div>
  );
};

export default SplashScreen;
