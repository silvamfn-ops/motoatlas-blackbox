/**
 * MotoAtlas 3 — Ecrã Inicial (SplashScreen)
 * - Logótipo oficial da aplicação carregado diretamente da pasta `public/`
 *   (`icon-512.png` -> `icon-512.jpg` -> `logos/motoatlas.png` -> fallback vetorial);
 * - Cartão "PERFIL DE MOTA" sincronizado em tempo real com `BikeProfileTab`
 *   (`localStorage` + `settings.motorcycle` + `public/logos/<marca>.png` / logótipo personalizado);
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  BrandEmblemSvg,
  loadCustomBrandLogosMap,
  MOTORCYCLE_BRANDS_CATALOG,
  type MotorcycleBrandId,
} from '../components/brands/MotorcycleBrandIcons';
import { loadBikeProfileFromLocalStorage } from '../services/bikeProfileStorageService';
import { obterRegioesOfflineGuardadas } from '../services/offlineMapStorageService';
import type { MotoAtlasSettings } from '../types/settings';

export interface SplashScreenProps {
  settings?: MotoAtlasSettings;
  onComplete?: () => void;
  onFinish?: () => void;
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
  settings,
  onComplete,
  onFinish,
  offlineMapsCount,
  statusMessage,
  durationMs = 2400,
}) => {
  const baseUrl = useMemo(() => getBaseUrl(), []);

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
  const [progressPct, setProgressPct] = useState<number>(18);

  // Lê o perfil visual guardado nas Definições da Mota (`localStorage`) com fallback para `settings.motorcycle`
  const bikeDisplay = useMemo(() => {
    const stored = loadBikeProfileFromLocalStorage(settings?.motorcycle);
    const customLogos = loadCustomBrandLogosMap();

    const effectiveBrand =
      (settings?.motorcycle?.brandId === 'custom' && settings?.motorcycle?.customBrandName
        ? settings?.motorcycle?.customBrandName
        : settings?.motorcycle?.brand) ||
      stored.brand ||
      'Yamaha';

    const effectiveModel =
      settings?.motorcycle?.model !== undefined && settings?.motorcycle?.model !== ''
        ? settings?.motorcycle?.model
        : stored.model || 'MT-07';

    const effectiveBrandId = resolveBrandId(
      settings?.motorcycle?.brandId || stored.brandId,
      effectiveBrand
    );

    const effectiveColor =
      settings?.motorcycle?.accentColorHex || stored.bikeColorHex || '#00E5FF';

    const effectiveCustomLogo =
      customLogos[effectiveBrandId] || customLogos[stored.brandId] || null;

    return {
      brandId: effectiveBrandId,
      brand: effectiveBrand,
      model: effectiveModel,
      colorHex: effectiveColor,
      customLogoUrl: effectiveCustomLogo,
    };
  }, [settings?.motorcycle]);

  const mapsReadyCount = useMemo(() => {
    if (typeof offlineMapsCount === 'number') return offlineMapsCount;
    const savedRegions = obterRegioesOfflineGuardadas();
    if (savedRegions.length > 0) return savedRegions.length;
    return settings?.cartography?.availableRegions?.length ?? 0;
  }, [offlineMapsCount, settings?.cartography?.availableRegions]);

  useEffect(() => {
    const step1 = window.setTimeout(() => setProgressPct(62), 260);
    const step2 = window.setTimeout(() => setProgressPct(100), 780);

    const finishTimer = window.setTimeout(() => {
      onComplete?.();
      onFinish?.();
    }, durationMs);

    return () => {
      window.clearTimeout(step1);
      window.clearTimeout(step2);
      window.clearTimeout(finishTimer);
    };
  }, [durationMs, onComplete, onFinish]);

  const handleSkipSplash = () => {
    onComplete?.();
    onFinish?.();
  };

  const activeAppLogoSrc =
    logoCandidateIdx < appLogoCandidates.length
      ? appLogoCandidates[logoCandidateIdx]
      : null;

  const computedStatusText =
    statusMessage ||
    (mapsReadyCount > 0
      ? `${mapsReadyCount} mapa(s) offline pronto(s)`
      : 'Sistemas de telemetria prontos');

  return (
    <div
      onClick={handleSkipSplash}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleSkipSplash();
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
