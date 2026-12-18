import React, { useState } from 'react';
import { SplashScreen, type SplashBootResult } from './screens/SplashScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TacticalMapHUD } from './components/map/TacticalMapHUD';
import {
  DEFAULT_MOTOATLAS_SETTINGS,
  type MotoAtlasSettings,
} from './types/settings';

type ActiveScreen = 'SPLASH' | 'HUD' | 'SETTINGS';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<ActiveScreen>('SPLASH');
  const [settings, setSettings] = useState<MotoAtlasSettings>(DEFAULT_MOTOATLAS_SETTINGS);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [audioMuted, setAudioMuted] = useState<boolean>(false);

  const handleSplashFinish = (bootResult?: SplashBootResult) => {
    if (bootResult?.settings) {
      setSettings(bootResult.settings);
      setAudioMuted(!bootResult.settings.rider.voiceCopilotEnabled);
    }
    setScreen('HUD');
  };

  if (screen === 'SPLASH') {
    return <SplashScreen onFinish={handleSplashFinish} durationMs={1800} />;
  }

  if (screen === 'SETTINGS') {
    return (
      <SettingsScreen
        onBack={() => setScreen('HUD')}
        onSettingsSaved={(updated) => setSettings(updated)}
      />
    );
  }

  return (
    <TacticalMapHUD
      settings={settings}
      onOpenSettings={() => setScreen('SETTINGS')}
      isRecording={isRecording}
      onToggleRecording={setIsRecording}
      audioMuted={audioMuted}
      onToggleAudio={() => setAudioMuted((prev) => !prev)}
    />
  );
};

export default App;
