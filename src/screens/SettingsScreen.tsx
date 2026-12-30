import React, { useState } from 'react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { rideStore, useRideStore } from '../store/rideStore';
import { PilotSettingsTab } from '../components/settings/PilotSettingsTab';
import { BikeProfileTab } from '../components/settings/BikeProfileTab';
import { BlackboxVaultTab } from '../components/settings/BlackboxVaultTab';
import { OfflineMapsManager } from '../components/settings/OfflineMapsManager';

interface SettingsScreenProps {
  BikeTabSlot?: React.ReactNode;
  OfflineMapsTabSlot?: React.ReactNode;
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  onForceDriveSync: () => Promise<void>;
}

type SettingsTab = 'PILOT' | 'BIKE' | 'BLACKBOX' | 'AUDIO' | 'MAPS';

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  onGoogleLogin,
  onGoogleLogout,
  onForceDriveSync,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('PILOT');
  const audioSettings = useRideStore((s) => s.audioSettings);

  const handleTestVoice = () => {
    intercomAudioEngine.unlockAudioSession();
    intercomAudioEngine.enqueue({
      id: `voice_test_${Date.now()}`,
      priority: 1,
      text: 'Teste de intercomunicador. Em 300 metros, na rotunda, sai na segunda saída.',
      expiresAt: Date.now() + 6000,
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 h-[100dvh] w-full flex flex-col overflow-y-auto overflow-x-hidden text-white select-none"
      style={{ backgroundColor: '#0A0E14', WebkitOverflowScrolling: 'touch' }}
    >
      {/* Cabeçalho Fixo Estilo v3 */}
      <header
        style={{ backgroundColor: '#0A0E14' }}
        className="sticky top-0 z-30 px-4 pt-4 pb-3 bg-[#0A0E14] border-b border-slate-800 shrink-0"
      >
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">
              Definições <span className="text-emerald-400">MotoAtlas</span>
            </h1>
            <p className="text-xs text-slate-400">
              Interface Tática · Gravação Automática Local
            </p>
          </div>

          <button
            type="button"
            onClick={() => rideStore.setScreen('PLANNING')}
            className="min-h-[52px] px-5 rounded-2xl bg-emerald-500 active:bg-emerald-400 text-[#0A0E14] font-black text-sm tracking-wide shadow-[0_0_20px_rgba(16,185,129,0.28)]"
          >
            CONCLUÍDO ✓
          </button>
        </div>

        {/* 5 Separadores táteis para luvas */}
        <nav className="max-w-3xl mx-auto mt-3 grid grid-cols-5 gap-1.5 sm:gap-2">
          {(
            [
              { id: 'PILOT', label: 'Piloto' },
              { id: 'BIKE', label: 'Mota' },
              { id: 'BLACKBOX', label: 'BlackBox' },
              { id: 'AUDIO', label: 'Voz & BT' },
              { id: 'MAPS', label: 'Mapas' },
            ] as { id: SettingsTab; label: string }[]
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[54px] px-1.5 rounded-2xl border-2 font-black text-[11px] sm:text-sm tracking-tight transition-all ${
                  active
                    ? 'bg-emerald-500 border-emerald-300 text-[#0A0E14] shadow-[0_0_20px_rgba(16,185,129,0.28)]'
                    : 'bg-[#111722] border-slate-800 text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 pb-24 space-y-4">
        {activeTab === 'PILOT' && (
          <PilotSettingsTab
            onGoogleLogin={onGoogleLogin}
            onGoogleLogout={onGoogleLogout}
          />
        )}

        {activeTab === 'BIKE' && <BikeProfileTab />}

        {activeTab === 'BLACKBOX' && (
          <BlackboxVaultTab
            onGoogleLogin={onGoogleLogin}
            onGoogleLogout={onGoogleLogout}
            onForceDriveSync={onForceDriveSync}
          />
        )}

        {activeTab === 'AUDIO' && (
          <div
            style={{ backgroundColor: '#111722' }}
            className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-5"
          >
            <div>
              <h2 className="text-base font-black text-white">
                Intercomunicador Bluetooth (iOS 15)
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Ajusta o pré-aquecimento de áudio para evitar cortes na primeira sílaba no capacete.
              </p>
            </div>

            <div>
              <div className="flex justify-between text-sm font-black mb-2">
                <span>Buffer Pré-Aquecimento Bluetooth</span>
                <span className="text-[#00E5FF] tabular-nums">
                  {audioSettings.bluetoothPreWarmMs} ms
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={800}
                step={50}
                value={audioSettings.bluetoothPreWarmMs}
                onChange={(e) =>
                  rideStore.updateAudioSettings({ bluetoothPreWarmMs: Number(e.target.value) })
                }
                className="w-full h-10 accent-[#00E5FF]"
              />
            </div>

            <div>
              <div className="flex justify-between text-sm font-black mb-2">
                <span>Velocidade da Voz (pt-PT)</span>
                <span className="text-[#00E5FF] tabular-nums">
                  {audioSettings.voiceRate.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.85}
                max={1.25}
                step={0.05}
                value={audioSettings.voiceRate}
                onChange={(e) =>
                  rideStore.updateAudioSettings({ voiceRate: Number(e.target.value) })
                }
                className="w-full h-10 accent-[#00E5FF]"
              />
            </div>

            <button
              type="button"
              onClick={handleTestVoice}
              className="w-full min-h-[54px] rounded-2xl bg-emerald-500 active:bg-emerald-400 text-[#0A0E14] font-black text-sm uppercase tracking-wider"
            >
              TESTAR VOZ NO CAPACETE
            </button>
          </div>
        )}

        {activeTab === 'MAPS' && <OfflineMapsManager />}
      </main>
    </div>
  );
};
