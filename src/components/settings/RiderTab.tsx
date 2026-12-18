import React from 'react';
import type {
  BloodType,
  RiderSettings,
  UrbanAgilityLevel,
} from '../../types/settings';

export interface RiderTabProps {
  rider: RiderSettings;
  onChange: (patch: Partial<RiderSettings>) => void;
}

const BLOOD_TYPES: Array<{ id: BloodType; label: string }> = [
  { id: 'O+', label: 'O+' },
  { id: 'O-', label: 'O−' },
  { id: 'A+', label: 'A+' },
  { id: 'A-', label: 'A−' },
  { id: 'B+', label: 'B+' },
  { id: 'B-', label: 'B−' },
  { id: 'AB+', label: 'AB+' },
  { id: 'AB-', label: 'AB−' },
  { id: 'UNKNOWN', label: 'N/D' },
];

const AGILITY_OPTIONS: Array<{
  id: UrbanAgilityLevel;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'CONSERVATIVE',
    title: 'Conservador',
    subtitle: 'Fluxo normal de faixa, sem filtragem entre filas.',
  },
  {
    id: 'MODERATE',
    title: 'Equilibrado',
    subtitle: 'Filtragem segura apenas em trânsito parado ou lento.',
  },
  {
    id: 'AGILE',
    title: 'Ágil Urbano',
    subtitle: 'Otimiza ETA com filtragem ativa em corredores congestionados.',
  },
];

export const RiderTab: React.FC<RiderTabProps> = ({ rider, onChange }) => {
  const currentBlood = rider.bloodType ?? 'UNKNOWN';
  const currentAgility = rider.urbanFilteringAgility ?? 'MODERATE';

  return (
    <div className="space-y-6">
      {/* Identificação do Piloto */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-4">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            Identificação do Motociclista
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Gravado nos metadados da Caixa Negra e no ecrã de arranque.
          </p>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
            Nome / Alcunha (Callsign)
          </label>
          <input
            type="text"
            value={rider.riderAlias}
            onChange={(e) => onChange({ riderAlias: e.target.value })}
            placeholder="Ex.: Silva Rider"
            className="w-full min-h-[54px] px-4 rounded-xl bg-[#0A0E14] border-2 border-slate-700 focus:border-emerald-400 text-base font-bold text-white outline-none transition-colors"
          />
        </div>
      </section>

      {/* Ficha ICE (In Case of Emergency) */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-rose-500/30 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-rose-400">
              Ficha Médica &amp; Emergência (ICE)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Acesso rápido em caso de imobilização ou incidente.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs font-black text-rose-300">
            SOS
          </span>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
            Grupo Sanguíneo
          </label>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {BLOOD_TYPES.map((bt) => {
              const active = currentBlood === bt.id;
              return (
                <button
                  key={bt.id}
                  type="button"
                  onClick={() => onChange({ bloodType: bt.id })}
                  className={`min-h-[52px] rounded-xl font-black text-base border-2 transition-all active:scale-[0.98] ${
                    active
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.22)]'
                      : 'bg-[#0A0E14] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {bt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
              Nome Contacto Emergência
            </label>
            <input
              type="text"
              value={rider.emergencyContactName ?? ''}
              onChange={(e) => onChange({ emergencyContactName: e.target.value })}
              placeholder="Ex.: Ana (Esposa)"
              className="w-full min-h-[54px] px-4 rounded-xl bg-[#0A0E14] border-2 border-slate-700 focus:border-rose-400 text-base font-bold text-white outline-none transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
              Telefone Emergência
            </label>
            <input
              type="tel"
              value={rider.emergencyContactPhone ?? ''}
              onChange={(e) => onChange({ emergencyContactPhone: e.target.value })}
              placeholder="+351 910 000 000"
              className="w-full min-h-[54px] px-4 rounded-xl bg-[#0A0E14] border-2 border-slate-700 focus:border-rose-400 text-base font-bold text-white outline-none transition-colors"
            />
          </div>
        </div>
      </section>

      {/* Nível de Agilidade no Trânsito Urbano */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            Agilidade no Trânsito Urbano (ETA IA)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Ajusta o cálculo de tempo estimado em corredores congestionados.
          </p>
        </div>

        <div className="space-y-2.5">
          {AGILITY_OPTIONS.map((opt) => {
            const active = currentAgility === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ urbanFilteringAgility: opt.id })}
                className={`w-full min-h-[64px] px-4 py-3 rounded-xl border-2 text-left flex items-center justify-between gap-3 transition-all active:scale-[0.99] ${
                  active
                    ? 'bg-emerald-500/15 border-emerald-400 text-white'
                    : 'bg-[#0A0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="text-base font-extrabold">{opt.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{opt.subtitle}</div>
                </div>
                <div
                  className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    active ? 'border-emerald-400 bg-emerald-400' : 'border-slate-600'
                  }`}
                >
                  {active && <span className="w-2.5 h-2.5 rounded-full bg-[#0A0E14]" />}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default RiderTab;
