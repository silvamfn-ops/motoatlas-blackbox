import React, { useState } from 'react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { rideStore, useRideStore } from '../store/rideStore';

interface SettingsScreenProps {
  BikeTabSlot: React.ReactNode;
  OfflineMapsTabSlot: React.ReactNode;
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  onForceDriveSync: () => Promise<void>;
}

type SettingsTab = 'GOOGLE' | 'BIKE' | 'MAPS' | 'AUDIO';

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  BikeTabSlot,
  OfflineMapsTabSlot,
  onGoogleLogin,
  onGoogleLogout,
  onForceDriveSync,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('GOOGLE');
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
    <div className="flex flex-col h-full w-full bg-[#090D16] text-slate-100 p-4 select-none">
      <header className="flex items-center justify-between mb-4">
        <h1 className="text-lg font-black tracking-wide text-white">CONFIGURAÇÕES</h1>
        <button
          type="button"
          onClick={() => rideStore.setScreen('PLANNING')}
          className="h-12 px-5 rounded-xl bg-cyan-500 active:bg-cyan-400 text-slate-950 font-black text-sm"
        >
          CONCLUÍDO
        </button>
      </header>

      <nav className="grid grid-cols-4 gap-2 mb-4">
        {(
          [
            { id: 'GOOGLE', label: 'Google Drive' },
            { id: 'AUDIO', label: 'Voz & BT' },
            { id: 'BIKE', label: 'Mota & IMU' },
            { id: 'MAPS', label: 'Mapas' },
          ] as { id: SettingsTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`h-12 rounded-xl font-bold text-xs border ${
              activeTab === tab.id
                ? 'bg-cyan-950 border-cyan-400 text-cyan-300'
                : 'bg-slate-900 border-slate-800 text-slate-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <main className="flex-1 overflow-y-auto space-y-4">
        {activeTab === 'GOOGLE' && (
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white">Conta Google & Caixa Negra</h2>
              <p className="text-xs text-slate-400 mt-1">
                Os logs de telemetria (.json e .gpx) são guardados localmente em IndexedDB e
                sincronizados automaticamente com a pasta MotoAtlas_Logs no teu Google Drive.
              </p>
            </div>

            {googleAuth.isAuthenticated ? (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-sm">
                  <div className="text-emerald-400 font-bold">Sessão Ativa</div>
                  <div className="text-slate-200">{googleAuth.userEmail}</div>
                  <div className="text-xs text-slate-400 mt-1">
                    Logs pendentes de envio: {googleAuth.pendingSyncCount}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={isSyncing}
                  className="w-full h-14 rounded-xl bg-cyan-500 text-slate-950 font-black text-sm disabled:opacity-50"
                >
                  {isSyncing ? 'A SINCRONIZAR...' : 'SINCRONIZAR LOGS AGORA'}
                </button>

                <button
                  type="button"
                  onClick={onGoogleLogout}
                  className="w-full h-12 rounded-xl bg-slate-800 border border-slate-700 text-red-400 font-bold text-sm"
                >
                  Terminar Sessão Google
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onGoogleLogin}
                className="w-full h-14 rounded-xl bg-white text-slate-950 font-black text-sm"
              >
                ENTRAR COM CONTA GOOGLE
              </button>
            )}
          </div>
        )}

        {activeTab === 'AUDIO' && (
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-5">
            <div>
              <h2 className="text-base font-bold text-white">Intercomunicador Bluetooth (iOS 15)</h2>
              <p className="text-xs text-slate-400 mt-1">
                Ajusta o pré-aquecimento de áudio para evitar cortes na primeira sílaba no capacete.
              </p>
            </div>

            <div>
              <div className="flex justify-between text-sm font-bold mb-2">
                <span>Buffer Pré-Aquecimento Bluetooth</span>
                <span className="text-cyan-400">{audioSettings.bluetoothPreWarmMs} ms</span>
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
                className="w-full h-8 accent-cyan-400"
              />
            </div>

            <div>
              <div className="flex justify-between text-sm font-bold mb-2">
                <span>Velocidade da Voz (pt-PT)</span>
                <span className="text-cyan-400">{audioSettings.voiceRate.toFixed(2)}x</span>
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
                className="w-full h-8 accent-cyan-400"
              />
            </div>

            <button
              type="button"
              onClick={handleTestVoice}
              className="w-full h-14 rounded-xl bg-emerald-500 active:bg-emerald-400 text-slate-950 font-black text-sm"
            >
              TESTAR VOZ NO CAPACETE
            </button>
          </div>
        )}

        {activeTab === 'BIKE' && BikeTabSlot}
        {activeTab === 'MAPS' && OfflineMapsTabSlot}
      </main>
    </div>
  );
};
