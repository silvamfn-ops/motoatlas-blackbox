import React, { useState } from 'react';
import {
  BloodType,
  PilotIceProfile,
  loadExtendedConfig,
  updatePilotConfig,
} from '../../core/settings/appConfigStore';
import { useRideStore } from '../../store/rideStore';

interface PilotSettingsTabProps {
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
}

const BLOOD_TYPES: BloodType[] = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'N/D'];

export const PilotSettingsTab: React.FC<PilotSettingsTabProps> = ({
  onGoogleLogin,
  onGoogleLogout,
}) => {
  const [pilot, setPilot] = useState<PilotIceProfile>(() => loadExtendedConfig().pilot);
  const [savedToast, setSavedToast] = useState(false);

  const googleAuth = useRideStore((s) => s.googleAuth);

  const handlePatch = (patch: Partial<PilotIceProfile>) => {
    const updated = updatePilotConfig(patch);
    setPilot(updated.pilot);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1600);
  };

  return (
    <div className="space-y-4">
      {/* Cartão 1: Identificação do Motociclista */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-white">
              Identificação do Motociclista
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Gravado automaticamente nos metadados da Caixa Negra e no ecrã de arranque.
            </p>
          </div>
          {savedToast && (
            <span className="px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-[10px] font-black uppercase">
              GUARDADO ✓
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
              NOME / ALCUNHA (CALLSIGN)
            </label>
            <input
              type="text"
              value={pilot.callsign}
              onChange={(e) => handlePatch({ callsign: e.target.value })}
              placeholder="Ex.: Silva Rider"
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] outline-none text-sm font-bold text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
              NOME COMPLETO (REGISTO)
            </label>
            <input
              type="text"
              value={pilot.fullName}
              onChange={(e) => handlePatch({ fullName: e.target.value })}
              placeholder="Nome e apelido"
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] outline-none text-sm font-bold text-white"
            />
          </div>
        </div>
      </div>

      {/* Cartão 2: Ficha Médica & Emergência (ICE / SOS) */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-[#FF2A4B]/55 space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-white">
              Ficha Médica &amp; Emergência (ICE)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Acesso rápido para equipas de socorro em caso de imobilização ou incidente.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-[#FF2A4B] text-white text-xs font-black tracking-wider">
            SOS
          </span>
        </div>

        <div>
          <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-2">
            GRUPO SANGUÍNEO
          </label>
          <div className="grid grid-cols-3 gap-2">
            {BLOOD_TYPES.map((bt) => {
              const selected = pilot.bloodType === bt;
              return (
                <button
                  key={bt}
                  type="button"
                  onClick={() => handlePatch({ bloodType: bt })}
                  style={{ backgroundColor: selected ? '#2B0C14' : '#0A0E14' }}
                  className={`min-h-[48px] rounded-2xl border-2 font-black text-sm transition-all ${
                    selected
                      ? 'bg-[#2B0C14] border-[#FF2A4B] text-white shadow-[0_0_16px_rgba(255,42,75,0.35)]'
                      : 'bg-[#0A0E14] border-slate-800 text-slate-300'
                  }`}
                >
                  {bt}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
              NOME CONTACTO EMERGÊNCIA
            </label>
            <input
              type="text"
              value={pilot.emergencyContactName}
              onChange={(e) => handlePatch({ emergencyContactName: e.target.value })}
              placeholder="Nome do contacto"
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#FF2A4B] outline-none text-sm font-bold text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
              GRAU / RELAÇÃO
            </label>
            <input
              type="text"
              value={pilot.emergencyContactRelation}
              onChange={(e) => handlePatch({ emergencyContactRelation: e.target.value })}
              placeholder="Ex.: Esposa, Pai, Irmão"
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#FF2A4B] outline-none text-sm font-bold text-white"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
          <div className="flex-1">
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
              TELEFONE EMERGÊNCIA (ICE)
            </label>
            <input
              type="tel"
              value={pilot.emergencyContactPhone}
              onChange={(e) => handlePatch({ emergencyContactPhone: e.target.value })}
              placeholder="+351 9XX XXX XXX"
              style={{ backgroundColor: '#0A0E14' }}
              className="w-full min-h-[50px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#FF2A4B] outline-none text-sm font-bold text-white tabular-nums"
            />
          </div>

          {pilot.emergencyContactPhone.trim().length > 3 && (
            <a
              href={`tel:${pilot.emergencyContactPhone.replace(/\s+/g, '')}`}
              className="min-h-[50px] px-4 rounded-2xl bg-[#FF2A4B] text-white font-black text-xs uppercase tracking-wider flex items-center justify-center shrink-0"
            >
              LIGAR ICE
            </a>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
            ALERGIAS / NOTAS MÉDICAS
          </label>
          <input
            type="text"
            value={pilot.medicalNotes}
            onChange={(e) => handlePatch({ medicalNotes: e.target.value })}
            placeholder="Ex.: Sem alergias conhecidas"
            style={{ backgroundColor: '#0A0E14' }}
            className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#FF2A4B] outline-none text-sm font-bold text-white"
          />
        </div>
      </div>

      {/* Cartão 3: Perfil & Conta Google Associada */}
      <div
        style={{ backgroundColor: '#111722' }}
        className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3"
      >
        <div>
          <h2 className="text-base font-black text-white">
            Perfil Google do Piloto
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Associa a tua conta Google para sincronização automática de percursos GPX e logs na nuvem.
          </p>
        </div>

        {googleAuth.isAuthenticated ? (
          <div
            style={{ backgroundColor: '#0A0E14' }}
            className="p-3.5 rounded-2xl bg-[#0A0E14] border border-emerald-400/60 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
                CONTA GOOGLE LIGADA
              </div>
              <div className="text-sm font-black text-white truncate mt-0.5">
                {googleAuth.userEmail}
              </div>
            </div>
            <button
              type="button"
              onClick={onGoogleLogout}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#2A1017] border border-[#FF2A4B]/70 text-[#FF2A4B] font-black text-xs uppercase shrink-0"
            >
              Desligar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onGoogleLogin}
            className="w-full min-h-[54px] rounded-2xl bg-white active:bg-slate-200 text-[#0A0E14] font-black text-sm uppercase tracking-wider"
          >
            ASSOCIAR CONTA GOOGLE
          </button>
        )}
      </div>
    </div>
  );
};
