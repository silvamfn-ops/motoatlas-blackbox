import React from 'react';
import type {
  BikeBrandId,
  MotorcycleSettings,
  MotorcycleUsageMode,
} from '../../types/settings';

export interface BikeTabProps {
  motorcycle: MotorcycleSettings;
  onChange: (patch: Partial<MotorcycleSettings>) => void;
}

const BRAND_CATALOG: Array<{ id: BikeBrandId; label: string; accent: string }> = [
  { id: 'HONDA', label: 'Honda', accent: 'border-red-500 text-red-300 bg-red-500/15' },
  { id: 'YAMAHA', label: 'Yamaha', accent: 'border-blue-500 text-blue-300 bg-blue-500/15' },
  { id: 'BMW', label: 'BMW', accent: 'border-sky-400 text-sky-200 bg-sky-500/15' },
  { id: 'SUZUKI', label: 'Suzuki', accent: 'border-rose-500 text-rose-300 bg-rose-500/15' },
  { id: 'KAWASAKI', label: 'Kawasaki', accent: 'border-green-500 text-green-300 bg-green-500/15' },
  { id: 'TRIUMPH', label: 'Triumph', accent: 'border-slate-300 text-white bg-slate-500/20' },
  { id: 'DUCATI', label: 'Ducati', accent: 'border-red-600 text-red-200 bg-red-600/20' },
  { id: 'KTM', label: 'KTM', accent: 'border-orange-500 text-orange-300 bg-orange-500/15' },
  { id: 'APRILIA', label: 'Aprilia', accent: 'border-pink-500 text-pink-300 bg-pink-500/15' },
  { id: 'BENELLI', label: 'Benelli', accent: 'border-emerald-500 text-emerald-300 bg-emerald-500/15' },
  { id: 'CFMOTO', label: 'CFMOTO', accent: 'border-cyan-500 text-cyan-300 bg-cyan-500/15' },
  { id: 'OTHER', label: 'Outra', accent: 'border-amber-400 text-amber-200 bg-amber-500/15' },
];

export const BikeTab: React.FC<BikeTabProps> = ({ motorcycle, onChange }) => {
  const estimatedRangeKm =
    motorcycle.avgConsumptionL100km > 0
      ? Math.round((motorcycle.tankCapacityLiters / motorcycle.avgConsumptionL100km) * 100)
      : 0;

  const adjustTank = (delta: number) => {
    const next = Math.max(4, Math.min(45, Number((motorcycle.tankCapacityLiters + delta).toFixed(1))));
    onChange({ tankCapacityLiters: next });
  };

  const adjustConsumption = (delta: number) => {
    const next = Math.max(1.5, Math.min(18, Number((motorcycle.avgConsumptionL100km + delta).toFixed(1))));
    onChange({ avgConsumptionL100km: next });
  };

  const selectOperationMode = (mode: MotorcycleUsageMode) => {
    if (mode === 'TOURING') {
      onChange({
        riderProfileMode: 'TOURING',
        hasSidePanniers: true,
      });
    } else {
      onChange({
        riderProfileMode: 'URBAN',
        hasSidePanniers: false,
        hasPassenger: false,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Seletor da Marca da Mota (Atualiza dinamicamente o SplashScreen) */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            Marca do Motociclo (Emblema no Splash)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Define o emblema SVG apresentado no arranque do MotoAtlas 3.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {BRAND_CATALOG.map((item) => {
            const active = motorcycle.brand === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange({ brand: item.id })}
                className={`min-h-[56px] px-2 rounded-xl border-2 font-black text-sm tracking-wide transition-all active:scale-[0.97] ${
                  active
                    ? `${item.accent} shadow-md`
                    : 'bg-[#0A0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {motorcycle.brand === 'OTHER' && (
          <div className="pt-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Nome da Marca Personalizada
            </label>
            <input
              type="text"
              value={motorcycle.customBrandName ?? ''}
              onChange={(e) => onChange({ customBrandName: e.target.value })}
              placeholder="Ex.: Moto Guzzi, Royal Enfield..."
              className="w-full min-h-[54px] px-4 rounded-xl bg-[#0A0E14] border-2 border-slate-700 focus:border-emerald-400 text-base font-bold text-white outline-none"
            />
          </div>
        )}

        <div className="pt-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
            Modelo da Mota
          </label>
          <input
            type="text"
            value={motorcycle.model}
            onChange={(e) => onChange({ model: e.target.value })}
            placeholder="Ex.: NC750X DCT / R 1250 GS / Tracer 9"
            className="w-full min-h-[54px] px-4 rounded-xl bg-[#0A0E14] border-2 border-slate-700 focus:border-emerald-400 text-base font-bold text-white outline-none"
          />
        </div>
      </section>

      {/* Depósito e Consumo Médio com botões +/- largos para luvas */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              Autonomia &amp; Combustível
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Cálculo automático de consumo e reserva na Caixa Negra.
            </p>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-right">
            <div className="text-[10px] font-bold uppercase text-emerald-300">Autonomia</div>
            <div className="text-base font-black text-white">~{estimatedRangeKm} km</div>
          </div>
        </div>

        {/* Capacidade do Depósito (L) */}
        <div className="p-3.5 rounded-xl bg-[#0A0E14] border border-slate-800">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
            Capacidade do Depósito (Litros)
          </div>
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => adjustTank(-0.5)}
              aria-label="Diminuir capacidade do depósito"
              className="w-16 h-14 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-2xl font-black text-white border border-slate-700"
            >
              −
            </button>
            <div className="text-center">
              <span className="text-2xl font-black text-white">
                {motorcycle.tankCapacityLiters.toFixed(1)}
              </span>
              <span className="text-sm font-bold text-emerald-400 ml-1">L</span>
            </div>
            <button
              type="button"
              onClick={() => adjustTank(0.5)}
              aria-label="Aumentar capacidade do depósito"
              className="w-16 h-14 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-2xl font-black text-white border border-slate-700"
            >
              +
            </button>
          </div>
        </div>

        {/* Consumo Médio (L/100km) */}
        <div className="p-3.5 rounded-xl bg-[#0A0E14] border border-slate-800">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
            Consumo Médio (L / 100 km)
          </div>
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => adjustConsumption(-0.1)}
              aria-label="Diminuir consumo médio"
              className="w-16 h-14 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-2xl font-black text-white border border-slate-700"
            >
              −
            </button>
            <div className="text-center">
              <span className="text-2xl font-black text-white">
                {motorcycle.avgConsumptionL100km.toFixed(1)}
              </span>
              <span className="text-sm font-bold text-emerald-400 ml-1">L/100km</span>
            </div>
            <button
              type="button"
              onClick={() => adjustConsumption(0.1)}
              aria-label="Aumentar consumo médio"
              className="w-16 h-14 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-2xl font-black text-white border border-slate-700"
            >
              +
            </button>
          </div>
        </div>
      </section>

      {/* Modo de Operação: Urban Rider vs Touring com Malas */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            Perfil de Condução &amp; Configuração
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Adapta largura de filtragem urbana e limites dinâmicos de curva.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => selectOperationMode('URBAN')}
            className={`min-h-[76px] p-4 rounded-xl border-2 text-left transition-all active:scale-[0.98] ${
              motorcycle.riderProfileMode === 'URBAN'
                ? 'bg-emerald-500/15 border-emerald-400 text-white shadow-[0_0_24px_rgba(16,185,129,0.18)]'
                : 'bg-[#0A0E14] border-slate-800 text-slate-300'
            }`}
          >
            <div className="text-base font-black">Urban Rider</div>
            <div className="text-xs text-slate-400 mt-1">
              Solo sem malas laterais · Filtragem ágil no trânsito
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectOperationMode('TOURING')}
            className={`min-h-[76px] p-4 rounded-xl border-2 text-left transition-all active:scale-[0.98] ${
              motorcycle.riderProfileMode === 'TOURING'
                ? 'bg-amber-500/15 border-amber-400 text-white shadow-[0_0_24px_rgba(245,158,11,0.18)]'
                : 'bg-[#0A0E14] border-slate-800 text-slate-300'
            }`}
          >
            <div className="text-base font-black">Touring com Malas</div>
            <div className="text-xs text-slate-400 mt-1">
              Malas laterais / carga · Maior largura e suavidade
            </div>
          </button>
        </div>

        {/* Interruptores extra para Malas Laterais e Passageiro */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onChange({ hasSidePanniers: !motorcycle.hasSidePanniers })}
            className={`min-h-[54px] px-3.5 rounded-xl border-2 font-bold text-sm flex items-center justify-between transition-all ${
              motorcycle.hasSidePanniers
                ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                : 'bg-[#0A0E14] border-slate-800 text-slate-400'
            }`}
          >
            <span>Malas Laterais</span>
            <span className="font-black">{motorcycle.hasSidePanniers ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ hasPassenger: !motorcycle.hasPassenger })}
            className={`min-h-[54px] px-3.5 rounded-xl border-2 font-bold text-sm flex items-center justify-between transition-all ${
              motorcycle.hasPassenger
                ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                : 'bg-[#0A0E14] border-slate-800 text-slate-400'
            }`}
          >
            <span>Passageiro</span>
            <span className="font-black">{motorcycle.hasPassenger ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </section>
    </div>
  );
};

export default BikeTab;
