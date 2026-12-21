import React, { useEffect, useRef, useState } from 'react';
import { getAppSettings, saveAppSettings } from '../db/localDatabase';
import {
  DEFAULT_MOTOATLAS_SETTINGS,
  type MotoAtlasSettings,
} from '../types/settings';
import { RiderTab } from '../components/settings/RiderTab';
import { BikeTab } from '../components/settings/BikeTab';
import { AppBlackboxTab } from '../components/settings/AppBlackboxTab';
import { OfflineMapsTab } from '../components/settings/OfflineMapsTab';
import { BlackboxGoogleDrivePanel } from '../components/settings/BlackboxGoogleDrivePanel';
import { consumeOAuthRedirectCallbackIfPresent } from '../services/googleDriveAuthService';

export type SettingsTabId = 'RIDER' | 'BIKE' | 'BLACKBOX' | 'MAPS';

export interface SettingsScreenProps {
  onBack?: () => void;
  onSettingsSaved?: (updated: MotoAtlasSettings) => void;
  initialTab?: SettingsTabId;
}

const TABS: Array<{ id: SettingsTabId; label: string; shortLabel: string }> = [
  { id: 'RIDER', label: 'Piloto & ICE', shortLabel: 'Piloto' },
  { id: 'BIKE', label: 'Motociclo', shortLabel: 'Mota' },
  { id: 'BLACKBOX', label: 'App & Caixa Negra', shortLabel: 'Blackbox' },
  { id: 'MAPS', label: 'Mapas Offline', shortLabel: 'Mapas' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  onBack,
  onSettingsSaved,
  initialTab = 'RIDER',
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    const callback = consumeOAuthRedirectCallbackIfPresent();
    if (callback.handled) {
      return 'BLACKBOX';
    }
    return initialTab;
  });
  const [settings, setSettings] = useState<MotoAtlasSettings>(DEFAULT_MOTOATLAS_SETTINGS);
  const [loading, setLoading] = useState<boolean>(true);
  const [saveStatus, setSaveStatus] = useState<'IDLE' | 'SAVING' | 'SAVED'>('IDLE');

  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    getAppSettings()
      .then((loaded) => {
        if (mounted) {
          setSettings(loaded);
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  /**
   * Grava automaticamente no IndexedDB (`localDatabase.ts`) a cada alteração
   * com debounce curto (180ms) para resposta imediata ao toque com luvas.
   */
  const persistSettingsUpdate = (updater: (prev: MotoAtlasSettings) => MotoAtlasSettings) => {
    setSettings((prev) => {
      const next = updater(prev);
      setSaveStatus('SAVING');

      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }

      saveTimerRef.current = window.setTimeout(async () => {
        try {
          const saved = await saveAppSettings(next);
          setSaveStatus('SAVED');
          onSettingsSaved?.(saved);
        } catch {
          setSaveStatus('IDLE');
        }
      }, 180);

      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 h-[100dvh] max-h-[100dvh] w-full flex flex-col overflow-y-auto overflow-x-hidden touch-pan-y overscroll-y-contain text-white select-auto"
      style={{ backgroundColor: '#0A0E14', WebkitOverflowScrolling: 'touch' }}
    >
      {/* Cabeçalho Fixo de Alto Contraste */}
      <header className="sticky top-0 z-30 px-4 pt-4 pb-3 bg-[#0A0E14]/95 backdrop-blur border-b border-slate-800 shrink-0">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="min-h-[54px] px-4 rounded-xl bg-[#111722] hover:bg-slate-800 border-2 border-slate-700 font-black text-sm text-white active:scale-95 transition-all"
              >
                ← VOLTAR
              </button>
            )}
            <div>
              <h1 className="text-xl font-black tracking-tight text-white">
                Definições <span className="text-emerald-400">MotoAtlas 3</span>
              </h1>
              <p className="text-xs text-slate-400">
                Interface Tática · Gravação Automática Local
              </p>
            </div>
          </div>

          {/* Indicador de Persistência IndexedDB */}
          <div
            className={`px-3 py-1.5 rounded-xl border text-xs font-black uppercase tracking-wider ${
              saveStatus === 'SAVING'
                ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
            }`}
          >
            {saveStatus === 'SAVING' ? 'A GRAVAR...' : 'GUARDADO ✓'}
          </div>
        </div>

        {/* Barra de Separadores Otimizada para Luvas (altura mínima 56px) */}
        <nav
          aria-label="Separadores de definições"
          className="max-w-3xl mx-auto mt-3 grid grid-cols-4 gap-2"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[56px] px-2 rounded-xl border-2 font-black text-xs sm:text-sm tracking-wide transition-all active:scale-[0.97] ${
                  active
                    ? 'bg-emerald-500 border-emerald-300 text-[#0A0E14] shadow-[0_0_20px_rgba(16,185,129,0.28)]'
                    : 'bg-[#111722] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Conteúdo do Separador Ativo */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 pb-28">
        {loading ? (
          <div className="py-16 text-center text-sm font-bold text-slate-400">
            A carregar configurações do IndexedDB...
          </div>
        ) : (
          <>
            {activeTab === 'RIDER' && (
              <RiderTab
                rider={settings.rider}
                onChange={(patch) =>
                  persistSettingsUpdate((prev) => ({
                    ...prev,
                    rider: { ...prev.rider, ...patch },
                  }))
                }
              />
            )}

            {activeTab === 'BIKE' && (
              <BikeTab
                motorcycle={settings.motorcycle}
                onChange={(patch) =>
                  persistSettingsUpdate((prev) => ({
                    ...prev,
                    motorcycle: { ...prev.motorcycle, ...patch },
                  }))
                }
              />
            )}

            {activeTab === 'BLACKBOX' && (
              <div className="space-y-4">
                <AppBlackboxTab
                  app={settings.app}
                  onChange={(patch) =>
                    persistSettingsUpdate((prev) => ({
                      ...prev,
                      app: { ...prev.app, ...patch },
                    }))
                  }
                />

                <BlackboxGoogleDrivePanel
                  initialClientId={
                    (settings.app as unknown as Record<string, unknown>)
                      .googleDriveClientId as string | undefined
                  }
                  onClientIdChange={(newId) =>
                    persistSettingsUpdate((prev) => ({
                      ...prev,
                      app: {
                        ...prev.app,
                        googleDriveClientId: newId,
                      },
                    }))
                  }
                  wifiOnlySync={
                    Boolean(
                      (settings.app as unknown as Record<string, unknown>).wifiOnlySync ??
                        true
                    )
                  }
                  onToggleWifiOnly={() =>
                    persistSettingsUpdate((prev) => {
                      const currentWifi = Boolean(
                        (prev.app as unknown as Record<string, unknown>).wifiOnlySync ??
                          true
                      );
                      return {
                        ...prev,
                        app: {
                          ...prev.app,
                          wifiOnlySync: !currentWifi,
                        },
                      };
                    })
                  }
                />
              </div>
            )}

            {activeTab === 'MAPS' && (
              <OfflineMapsTab
                cartography={settings.cartography}
                onChange={(patch) =>
                  persistSettingsUpdate((prev) => ({
                    ...prev,
                    cartography: { ...prev.cartography, ...patch },
                  }))
                }
              />
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default SettingsScreen;
