import React, { useEffect, useState } from 'react';
import {
  carregarConfiguracaoBlackbox,
  listarRadaresPessoais,
} from '../services/localDbService';

export interface DadosInicializacaoSplash {
  marcaMota: string;
  modeloMota: string;
  mapasOfflineDisponiveis: string[];
  totalRadaresPessoais: number;
}

export interface SplashScreenProps {
  onFinish: (dados?: DadosInicializacaoSplash) => void;
  duracaoMinimaMs?: number;
}

type MarcaNormalizada =
  | 'honda'
  | 'yamaha'
  | 'bmw'
  | 'suzuki'
  | 'kawasaki'
  | 'triumph'
  | 'ducati'
  | 'ktm'
  | 'aprilia'
  | 'generica';

function normalizarMarcaMota(marcaRaw?: string): MarcaNormalizada {
  if (!marcaRaw) return 'generica';
  const m = marcaRaw.trim().toLowerCase();
  if (m.includes('honda')) return 'honda';
  if (m.includes('yamaha')) return 'yamaha';
  if (m.includes('bmw')) return 'bmw';
  if (m.includes('suzuki')) return 'suzuki';
  if (m.includes('kawasaki')) return 'kawasaki';
  if (m.includes('triumph')) return 'triumph';
  if (m.includes('ducati')) return 'ducati';
  if (m.includes('ktm')) return 'ktm';
  if (m.includes('aprilia')) return 'aprilia';
  return 'generica';
}

const EmblemaMarcaMotaSVG: React.FC<{ marca: MarcaNormalizada; nomeOriginal: string }> = ({
  marca,
  nomeOriginal,
}) => {
  switch (marca) {
    case 'honda':
      return (
        <svg viewBox="0 0 120 48" className="h-10 w-auto" aria-label="Honda">
          <rect
            x="4"
            y="4"
            width="112"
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

    default:
      return (
        <svg
          viewBox="0 0 64 64"
          className="h-11 w-11"
          aria-label={nomeOriginal || 'Motociclo'}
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

async function verificarMapasOfflineDisponiveis(): Promise<string[]> {
  const encontrados: string[] = [];

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const nomesCaches = await window.caches.keys();
      for (const nomeCache of nomesCaches) {
        const cache = await window.caches.open(nomeCache);
        const requests = await cache.keys();
        for (const req of requests) {
          if (req.url.toLowerCase().includes('.pmtiles')) {
            const ficheiro = req.url.split('/').pop() || req.url;
            if (!encontrados.includes(ficheiro)) {
              encontrados.push(ficheiro);
            }
          }
        }
      }
    } catch {
      // ignora restrições de sandbox
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem('motoatlas_offline_pmtiles');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const nome = typeof item === 'string' ? item : item?.nome || item?.fileName;
            if (nome && !encontrados.includes(nome)) {
              encontrados.push(nome);
            }
          }
        }
      }
    } catch {
      // ignora JSON inválido
    }
  }

  return encontrados;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onFinish,
  duracaoMinimaMs = 1800,
}) => {
  const [marcaMota, setMarcaMota] = useState<string>('');
  const [modeloMota, setModeloMota] = useState<string>('');
  const [estadoTexto, setEstadoTexto] = useState<string>('A inicializar caixa negra...');
  const [progresso, setProgresso] = useState<number>(15);

  useEffect(() => {
    let cancelado = false;

    const temporizadorMinimo = new Promise<void>((resolve) => {
      window.setTimeout(resolve, duracaoMinimaMs);
    });

    const animacaoProgresso = window.setInterval(() => {
      setProgresso((prev) => (prev < 92 ? prev + 14 : prev));
    }, 240);

    async function executarBoot(): Promise<DadosInicializacaoSplash> {
      try {
        const cfg = await carregarConfiguracaoBlackbox();
        const cfgAny = cfg as unknown as Record<string, unknown>;
        const marcaGuardada =
          typeof cfgAny.marcaMota === 'string'
            ? cfgAny.marcaMota
            : typeof cfgAny.motoMarca === 'string'
            ? cfgAny.motoMarca
            : '';
        const modeloGuardado =
          typeof cfgAny.modeloMota === 'string'
            ? cfgAny.modeloMota
            : typeof cfgAny.motoModelo === 'string'
            ? cfgAny.motoModelo
            : '';

        if (!cancelado) {
          setMarcaMota(marcaGuardada);
          setModeloMota(modeloGuardado);
          setEstadoTexto('A verificar mapas offline (.pmtiles)...');
          setProgresso(55);
        }

        const [radaresPessoais, mapasOffline] = await Promise.all([
          listarRadaresPessoais().catch(() => []),
          verificarMapasOfflineDisponiveis(),
        ]);

        if (!cancelado) {
          setEstadoTexto(
            mapasOffline.length > 0
              ? `${mapasOffline.length} mapa(s) offline pronto(s)`
              : 'Sistema telemétrico pronto'
          );
          setProgresso(100);
        }

        return {
          marcaMota: marcaGuardada,
          modeloMota: modeloGuardado,
          mapasOfflineDisponiveis: mapasOffline,
          totalRadaresPessoais: radaresPessoais.length,
        };
      } catch {
        return {
          marcaMota: '',
          modeloMota: '',
          mapasOfflineDisponiveis: [],
          totalRadaresPessoais: 0,
        };
      }
    }

    Promise.all([executarBoot(), temporizadorMinimo]).then(([dadosBoot]) => {
      window.clearInterval(animacaoProgresso);
      if (!cancelado) {
        onFinish(dadosBoot);
      }
    });

    return () => {
      cancelado = true;
      window.clearInterval(animacaoProgresso);
    };
  }, [duracaoMinimaMs, onFinish]);

  const marcaNormalizada = normalizarMarcaMota(marcaMota);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-between px-6 py-12 text-white select-none"
      style={{ backgroundColor: '#0A0E14' }}
    >
      <div className="text-[11px] font-bold tracking-[0.25em] uppercase text-slate-500">
        TELEMETRIC BLACKBOX SYSTEM
      </div>

      <div className="flex flex-col items-center text-center gap-6">
        <div className="relative flex items-center justify-center w-28 h-28 rounded-3xl bg-[#111722] border border-emerald-500/30 shadow-[0_0_45px_rgba(16,185,129,0.2)]">
          <svg
            viewBox="0 0 80 80"
            className="w-20 h-20"
            aria-label="Logótipo MotoAtlas 3"
          >
            <defs>
              <linearGradient id="ma3Grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#34D399" />
                <stop offset="100%" stopColor="#059669" />
              </linearGradient>
            </defs>
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              stroke="url(#ma3Grad)"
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

        <div className="mt-2 flex items-center gap-3.5 px-5 py-3 rounded-2xl bg-[#111722] border border-slate-800/90 shadow-lg">
          <EmblemaMarcaMotaSVG marca={marcaNormalizada} nomeOriginal={marcaMota} />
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

      <div className="w-full max-w-xs flex flex-col items-center gap-2.5">
        <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
          <div
            className="h-full bg-emerald-400 transition-all duration-200 ease-out"
            style={{ width: `${progresso}%` }}
          />
        </div>
        <span className="text-xs font-medium text-slate-400 tracking-wide">
          {estadoTexto}
        </span>
      </div>
    </div>
  );
};

export default SplashScreen;
