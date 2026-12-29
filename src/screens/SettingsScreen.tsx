// src/screens/SettingsScreen.tsx
import React, { useState } from 'react';
import { AudioPriority, intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { rideStore, useRideSelector } from '../store/rideStore';
import { BlackboxGoogleDrivePanel } from '../components/settings/BlackboxGoogleDrivePanel';
import { BikeProfileTab } from '../components/settings/BikeProfileTab';
import { OfflineMapsTab } from '../components/settings/OfflineMapsTab';

type SettingsTab = 'CLOUD' | 'BIKE_IMU' | 'MAPS_AUDIO';

export const SettingsScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('CLOUD');
  const settings = useRideSelector((s) => s.settings);

  const handleTestBluetoothVoice = () => {
    intercomAudioEngine.unlockAudioSession();
    intercomAudioEngine.enqueue({
      id: `voice_test_${Date.now()}`,
      priority: AudioPriority.CRITICAL,
      text: 'Teste de intercomunicador concluído. Em 400 metros, na rotunda, sai na segunda saída.',
      ttlMs: 10000,
    });
  };

  return (
    <div className="flex flex-col h-full bg-zinc-950 text-zinc-100 p-4 select-none">
      <header className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold">Configurações</h1>
        <button
          type="button"
          onClick={() => rideStore.setState({ currentScreen: 'PLANNING' })}
          className="h-12 px-5 rounded-xl bg-amber-500 text-zinc-950 font-extrabold text-sm active:bg-amber-400"
        >
          ✓ Concluir
        </button>
      </header>

      <nav className="grid grid-cols-3 gap-2 mb-4">
        <button
          type="button"
          onClick={() => setActiveTab('CLOUD')}
          className={`h-12 rounded-xl font-bold text-xs border ${
            activeTab === 'CLOUD'
              ? 'bg-zinc-800 border-amber-500 text-amber-400'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
          }`}
        >
          ☁️ Google & Sync
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('BIKE_IMU')}
          className={`h-12 rounded-xl font-bold text-xs border ${
            activeTab === 'BIKE_IMU'
              ? 'bg-zinc-800 border-amber-500 text-amber-400'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
          }`}
        >
          🏍️ Mota & IMU
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('MAPS_AUDIO')}
          className={`h-12 rounded-xl font-bold text-xs border ${
            activeTab === 'MAPS_AUDIO'
              ? 'bg-zinc-800 border-amber-500 text-amber-400'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
          }`}
        >
          🗺️ Mapas & Voz
        </button>
      </nav>

      <div className="flex-1 overflow-y-auto space-y-4 pb-6">
        {activeTab === 'CLOUD' && <BlackboxGoogleDrivePanel />}
        {activeTab === 'BIKE_IMU' && <BikeProfileTab />}

        {activeTab === 'MAPS_AUDIO' && (
          <div className="space-y-4">
            <section className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-base">Orientações por Voz (PT-PT)</h2>
                  <p className="text-xs text-zinc-400">Estilo Waze com cancelamento de atraso</p>
                </div>
                <button
                  type="button"
                  onClick={() => rideStore.updateSettings({ voiceEnabled: !settings.voiceEnabled })}
                  className={`h-11 px-4 rounded-xl font-bold text-sm ${
                    settings.voiceEnabled
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {settings.voiceEnabled ? 'ATIVADO' : 'MUDO'}
                </button>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span>Pre-Warm Bluetooth (Abertura de Canal)</span>
                  <span className="text-amber-400">{settings.bluetoothPreWarmMs} ms</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={800}
                  step={50}
                  value={settings.bluetoothPreWarmMs}
                  onChange={(e) =>
                    rideStore.updateSettings({ bluetoothPreWarmMs: Number(e.target.value) })
                  }
                  className="w-full accent-amber-500 h-8"
                />
                <p className="text-[11px] text-zinc-500">
                  Aumenta se o intercomunicador cortar a primeira sílaba da frase.
                </p>
              </div>

              <button
                type="button"
                onClick={handleTestBluetoothVoice}
                className="w-full h-13 rounded-xl bg-zinc-800 border border-zinc-700 font-bold text-sm active:bg-zinc-700"
              >
                🔊 Testar Voz no Intercomunicador
              </button>
            </section>

            <OfflineMapsTab />
          </div>
        )}
      </div>
    </div>
  );
};
