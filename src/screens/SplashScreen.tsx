import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BrandEmblemSvg,
  loadStoredBikeVisualProfile,
} from '../components/brands/MotorcycleBrandIcons';

export interface SplashScreenProps {
  onComplete: () => void;
  durationMs?: number;
}

function getBaseUrl(): string {
  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const base = metaEnv?.BASE_URL || './';
  return base.endsWith('/') ? base : `${base}/`;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onComplete,
  durationMs = 1500,
}) => {
  const baseUrl = useMemo(() => getBaseUrl(), []);
  const finishedRef = useRef<boolean>(false);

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
  const [progressPct, setProgressPct] = useState<number>(25);

  const bikeDisplay = useMemo(() => loadStoredBikeVisualProfile(), []);

  const emitComplete = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onComplete();
  };

  useEffect(() => {
    const step1 = window.setTimeout(() => setProgressPct(70), 220);
    const step2 = window.setTimeout(() => setProgressPct(100), 650);
    const finishTimer = window.setTimeout(emitComplete, durationMs);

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

  return (
    <div
      onClick={emitComplete}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') emitComplete();
      }}
      className="h-full w-full flex flex-col items-center justify-between px-6 py-8 text-white select-none cursor-pointer"
      style={{
        background:
          'radial-gradient(circle at 50% 34%, #111E2E 0%, #0A0E14 68%, #070A0F 100%)',
      }}
    >
      <div className="pt-1 text-center">
        <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.26em] text-slate-300/90">
          TELEMETRIC BLACKBOX SYSTEM
        </p>
      </div>

      <div className="w-full max-w-sm flex flex-col items-center text-center my-auto">
        <div className="relative mb-5">
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-[26px] bg-[#0D131D] border-2 border-amber-400/50 shadow-[0_0_40px_rgba(245,158,11,0.22)] overflow-hidden flex items-center justify-center">
            {activeAppLogoSrc ? (
              <img
                src={activeAppLogoSrc}
                alt="MotoAtlas Blackbox"
                onError={() => setLogoCandidateIdx((prev) => prev + 1)}
                className="w-full h-full object-cover"
              />
            ) : (
              <svg viewBox="0 0 80 80" className="w-16 h-16" fill="none">
                <circle cx="40" cy="40" r="30" stroke="#EAB308" strokeWidth="3" />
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
            V4.0
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white mt-1">
          MotoAtlas <span className="text-[#00E5FF]">BlackBox</span>
        </h1>
        <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.2em] text-slate-300 mt-1.5">
          NAVEGAÇÃO TÁTICA &amp; CAIXA NEGRA
        </p>

        {/* Cartão de Perfil de Mota */}
        <div
          className="w-full mt-6 p-3.5 rounded-2xl bg-[#111A28]/90 border shadow-[0_10px_30px_rgba(0,0,0,0.45)] flex items-center gap-4 text-left"
          style={{ borderColor: `${bikeDisplay.bikeColorHex}55` }}
        >
          <div
            className="w-16 h-14 rounded-xl bg-[#0A0E14] border flex items-center justify-center p-1.5 shrink-0"
            style={{ borderColor: bikeDisplay.bikeColorHex }}
          >
            <BrandEmblemSvg
              brandId={bikeDisplay.brandId}
              color={bikeDisplay.bikeColorHex}
              className="w-10 h-10"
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

      <div className="w-full max-w-xs pb-2 flex flex-col items-center gap-2">
        <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-[#00E5FF] to-amber-300 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="text-xs font-extrabold tracking-wide text-slate-200">
          Sistemas de telemetria prontos · iOS 15 Ready
        </p>
      </div>
    </div>
  );
};

export default SplashScreen;
