import React, { useState } from 'react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { rideStore, useRideStore } from '../store/rideStore';
import { OfflineMapsManager } from '../components/settings/OfflineMapsManager';

interface SettingsScreenProps {
  BikeTabSlot: React.ReactNode;
  OfflineMapsTabSlot?: React.ReactNode;
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  onForceDriveSync: () => Promise<void>;
}

type SettingsTab = 'GOOGLE' | 'BIKE' | 'MAPS' | 'AUDIO';

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  BikeTabSlot,
  onGoogleLogin,
  onGoogleLogout,
  onForceDriveSync,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('BIKE');
  const [isSyncing, setIsSyncing] = useState(false);

  const googleAuth = useRideStore((s) => s.googleAuth);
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

  const handleSyncNow = async () => {
    setIsSyncing(true);
    try {
      await onForceDriveSync();
    } finally {
      setIsSyncing(false);
    }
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

        {/* Separadores de 56px para luvas */}
        <nav className="max-w-3xl mx-auto mt-3 grid grid-cols-4 gap-2">
          {(
            [
              { id: 'BIKE', label: 'Motociclo' },
              { id: 'AUDIO', label: 'Voz & BT' },
              { id: 'GOOGLE', label: 'BlackBox' },
              { id: 'MAPS', label: 'Mapas' },
            ] as { id: SettingsTab; label: string }[]
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[56px] px-2 rounded-2xl border-2 font-black text-xs sm:text-sm tracking-wide transition-all ${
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
        {activeTab === 'BIKE' && BikeTabSlot}

        {activeTab === 'AUDIO' && (
          <div className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-5">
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

        {activeTab === 'GOOGLE' && (
          <div className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-4">
            <div>
              <h2 className="text-base font-black text-white">
                Conta Google &amp; Caixa Negra
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Os logs de telemetria (.json e .gpx) são guardados localmente em IndexedDB e
                sincronizados com a pasta MotoAtlas_Logs no teu Google Drive.
              </p>
            </div>

            {googleAuth.isAuthenticated ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/50 text-sm">
                  <div className="text-emerald-300 font-black">Sessão Ativa</div>
                  <div className="text-slate-100 font-bold">{googleAuth.userEmail}</div>
                  <div className="text-xs text-slate-300 mt-1 tabular-nums">
                    Logs pendentes de envio: {googleAuth.pendingSyncCount}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={isSyncing}
                  className="w-full min-h-[54px] rounded-2xl bg-[#00E5FF] text-[#0A0E14] font-black text-sm uppercase tracking-wider disabled:opacity-50"
                >
                  {isSyncing ? 'A SINCRONIZAR...' : 'SINCRONIZAR LOGS AGORA'}
                </button>

                <button
                  type="button"
                  onClick={onGoogleLogout}
                  className="w-full min-h-[50px] rounded-2xl bg-[#0A0E14] border border-slate-700 text-[#FF2A4B] font-black text-sm"
                >
                  Terminar Sessão Google
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onGoogleLogin}
                className="w-full min-h-[54px] rounded-2xl bg-white text-[#0A0E14] font-black text-sm uppercase tracking-wider"
              >
                ENTRAR COM CONTA GOOGLE
              </button>
            )}
          </div>
        )}

        {activeTab === 'MAPS' && <OfflineMapsManager />}
      </main>
    </div>
  );
};
