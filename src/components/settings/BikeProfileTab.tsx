import React, { useState } from 'react';
import {
  BikeLoadoutConfig,
  BikeSetupConfig,
  LOADOUT_OPTIONS,
  loadExtendedConfig,
  updateBikeConfig,
} from '../../core/settings/appConfigStore';
import { rideStore, useRideStore } from '../../store/rideStore';
import { RiderProfile } from '../../types/state';

const MOTORCYCLE_BRANDS: {
  brand: string;
  models: { name: string; rangeKm: number }[];
}[] = [
  {
    brand: 'Honda',
    models: [
      { name: 'NC750X (2024)', rangeKm: 360 },
      { name: 'Africa Twin CRF1100L', rangeKm: 420 },
      { name: 'NT1100 Tourer', rangeKm: 400 },
      { name: 'Transalp XL750', rangeKm: 350 },
      { name: 'CB500X / NX500', rangeKm: 430 },
    ],
  },
  {
    brand: 'Yamaha',
    models: [
      { name: 'Tracer 9 GT', rangeKm: 340 },
      { name: 'Tracer 7', rangeKm: 360 },
      { name: 'Ténéré 700', rangeKm: 350 },
      { name: 'FJR 1300', rangeKm: 410 },
    ],
  },
  {
    brand: 'BMW Motorrad',
    models: [
      { name: 'R 1300 GS', rangeKm: 380 },
      { name: 'R 1250 GS Adventure', rangeKm: 520 },
      { name: 'F 900 XR', rangeKm: 320 },
      { name: 'F 850 GS', rangeKm: 340 },
    ],
  },
  {
    brand: 'KTM / Triumph / Suzuki',
    models: [
      { name: 'Suzuki V-Strom 800DE', rangeKm: 380 },
      { name: 'Suzuki V-Strom 650XT', rangeKm: 420 },
      { name: 'Triumph Tiger 900 GT', rangeKm: 370 },
      { name: 'KTM 890 Adventure', rangeKm: 390 },
    ],
  },
];

const RIDING_PROFILES: {
  id: RiderProfile;
  title: string;
  badge: string;
  description: string;
}[] = [
  {
    id: 'STANDARD',
    title: 'Standard (Misto)',
    badge: 'EQUILIBRADO',
    description: 'Condução regular em estrada e cidade, tempos de viagem padrão.',
  },
  {
    id: 'URBAN_RIDER',
    title: 'Urban Rider',
    badge: 'CIDADE / TRÂNSITO',
    description:
      'Agilidade em trânsito urbano/suburbano (IC19, A5, Eixo N-S) e ETA dinâmico de mota.',
  },
  {
    id: 'TOURING',
    title: 'Touring / Expedição',
    badge: 'LONGA DISTÂNCIA',
    description:
      'Condução em viagem, estradas nacionais, curvas panorâmicas e etapas de longa distância.',
  },
];

export const BikeProfileTab: React.FC = () => {
  const [bike, setBike] = useState<BikeSetupConfig>(() => loadExtendedConfig().bike);
  const [searchFilter, setSearchFilter] = useState('');
  const activeStoreProfile = useRideStore((s) => s.riderProfile);

  const handleSelectDefaultProfile = (profile: RiderProfile) => {
    const updated = updateBikeConfig({ defaultRiderProfile: profile });
    setBike(updated.bike);
    rideStore.setRiderProfile(profile);
  };

  const handleSelectLoadout = (loadout: BikeLoadoutConfig) => {
    const updated = updateBikeConfig({ loadout });
    setBike(updated.bike);
  };

  const handleSelectBrandModel = (brand: string, model: string, rangeKm: number) => {
    const updated = updateBikeConfig({ brand, model, tankRangeKm: rangeKm });
    setBike(updated.bike);
  };

  const selectedBrandObj =
    MOTORCYCLE_BRANDS.find((b) => b.brand === bike.brand) || MOTORCYCLE_BRANDS[0];

  const filteredBrands = MOTORCYCLE_BRANDS.filter(
    (b) =>
      b.brand.toLowerCase().includes(searchFilter.toLowerCase()) ||
      b.models.some((m) => m.name.toLowerCase().includes(searchFilter.toLowerCase()))
  );

  return (
    <div className="space-y-4">
      {/* Cartão 1: Motociclo Ativo */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-[#00E5FF]/60 flex items-center justify-between gap-3"
      >
        <div>
          <div className="text-[10px] font-black uppercase tracking-[0.16em] text-[#00E5FF]">
            MOTOCICLO ATIVO
          </div>
          <div className="text-lg font-black text-white uppercase mt-0.5">
            {bike.brand} {bike.model}
          </div>
          <div className="text-xs font-bold text-slate-300 mt-1">
            Autonomia est.: <span className="text-emerald-300">{bike.tankRangeKm} km</span> ·{' '}
            <span className="text-cyan-200">
              {LOADOUT_OPTIONS.find((l) => l.id === bike.loadout)?.title}
            </span>
          </div>
        </div>
      </div>

      {/* Cartão 2: Perfil de Condução Predefinido */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3"
      >
        <div>
          <h2 className="text-base font-black text-white">
            Perfil de Condução Predefinido
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Define o modo aplicado ao iniciar a app e exportado no campo{' '}
            <code className="text-cyan-300">riderProfile</code> da Caixa Negra.
          </p>
        </div>

        <div className="space-y-2.5">
          {RIDING_PROFILES.map((prof) => {
            const isSelected =
              bike.defaultRiderProfile === prof.id || activeStoreProfile === prof.id;
            return (
              <button
                key={prof.id}
                type="button"
                onClick={() => handleSelectDefaultProfile(prof.id)}
                style={{ backgroundColor: isSelected ? '#0E2430' : '#0A0E14' }}
                className={`w-full p-3.5 rounded-2xl border-2 text-left transition-all ${
                  isSelected
                    ? 'bg-[#0E2430] border-[#00E5FF] shadow-[0_0_18px_rgba(0,229,255,0.2)]'
                    : 'bg-[#0A0E14] border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white uppercase">
                    {prof.title}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase ${
                      isSelected
                        ? 'bg-[#00E5FF] text-[#0A0E14]'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {isSelected ? 'ATIVO' : prof.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {prof.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cartão 3: Configuração de Carga & Passageiro */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3"
      >
        <div>
          <h2 className="text-base font-black text-white">
            Configuração de Carga &amp; Passageiro
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Ajusta o cálculo de ETA, alertas de vento lateral e largura para filtragem urbana.
          </p>
        </div>

        <div className="space-y-2.5">
          {LOADOUT_OPTIONS.map((opt) => {
            const isSelected = bike.loadout === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectLoadout(opt.id)}
                style={{ backgroundColor: isSelected ? '#0C261E' : '#0A0E14' }}
                className={`w-full p-3.5 rounded-2xl border-2 text-left transition-all ${
                  isSelected
                    ? 'bg-[#0C261E] border-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.2)]'
                    : 'bg-[#0A0E14] border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white">{opt.title}</span>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase shrink-0 ${
                      isSelected
                        ? 'bg-emerald-400 text-[#0A0E14]'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {opt.etaFactor}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {opt.subtitle}
                </p>
                <div className="text-[11px] font-bold text-cyan-300 mt-1.5">
                  {opt.windWarning}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cartão 4: Selecionar Marca e Modelo */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3"
      >
        <div>
          <h2 className="text-base font-black text-white">
            Marca &amp; Modelo do Motociclo
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Seleciona a mota para calibrar autonomia e metadados da telemetria.
          </p>
        </div>

        <input
          type="text"
          value={searchFilter}
          onChange={(e) => setSearchFilter(e.target.value)}
          placeholder="Filtrar marca ou modelo (ex.: NC750X, GS, Tracer)..."
          style={{ backgroundColor: '#0A0E14' }}
          className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] outline-none text-sm font-bold text-white"
        />

        <div className="grid grid-cols-2 gap-2">
          {filteredBrands.map((b) => {
            const active = bike.brand === b.brand;
            return (
              <button
                key={b.brand}
                type="button"
                onClick={() =>
                  handleSelectBrandModel(b.brand, b.models[0].name, b.models[0].rangeKm)
                }
                style={{ backgroundColor: active ? '#0E2430' : '#0A0E14' }}
                className={`min-h-[52px] px-3 rounded-2xl border-2 font-black text-xs sm:text-sm transition-all ${
                  active
                    ? 'bg-[#0E2430] border-[#00E5FF] text-white'
                    : 'bg-[#0A0E14] border-slate-800 text-slate-300'
                }`}
              >
                {b.brand}
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-slate-800 space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            MODELOS {selectedBrandObj.brand.toUpperCase()}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {selectedBrandObj.models.map((m) => {
              const activeModel = bike.model === m.name;
              return (
                <button
                  key={m.name}
                  type="button"
                  onClick={() =>
                    handleSelectBrandModel(selectedBrandObj.brand, m.name, m.rangeKm)
                  }
                  style={{ backgroundColor: activeModel ? '#0C261E' : '#0A0E14' }}
                  className={`min-h-[48px] px-3.5 rounded-2xl border text-left flex items-center justify-between gap-2 ${
                    activeModel
                      ? 'bg-[#0C261E] border-emerald-400 text-white'
                      : 'bg-[#0A0E14] border-slate-800 text-slate-300'
                  }`}
                >
                  <span className="text-xs font-black truncate">{m.name}</span>
                  <span className="text-[11px] font-bold text-emerald-300 shrink-0 tabular-nums">
                    ~{m.rangeKm} km
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
