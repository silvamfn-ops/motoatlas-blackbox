import React, { useEffect, useState } from 'react';
import { intercomAudioEngine } from '../core/audio/IntercomAudioEngine';
import { useTelemetrySelector } from '../hooks/useTelemetrySelector';
import { rideStore, useRideStore } from '../store/rideStore';
import { MapQuickControls } from '../components/map/MapQuickControls';
import { MotorsportCockpitDock } from '../components/cockpit/MotorsportCockpitDock';
import { TurnByTurnHudBanner } from '../components/hud/TurnByTurnHudBanner';
import { FreeRideHudBanner } from '../components/hud/FreeRideHudBanner';
import { OledSolHudView } from '../components/hud/OledSolHudView';

interface ActiveRideHUDProps {
  MapSlot: React.ReactNode;
  onStopAndSyncRide: () => Promise<void>;
}

export const ActiveRideHUD: React.FC<ActiveRideHUDProps> = ({
  MapSlot,
  onStopAndSyncRide,
}) => {
  const [isMapMenuOpen, setIsMapMenuOpen] = useState(false);

  const rideMode = useRideStore((s) => s.rideMode);
  const nextManeuver = useRideStore((s) => s.nextManeuver);
  const followingManeuver = useRideStore((s) => s.followingManeuver);
  const activeSafetyAlert = useRideStore((s) => s.activeSafetyAlert);
  const isRecordingBlackbox = useRideStore((s) => s.isRecordingBlackbox);
  const mapUi = useRideStore((s) => s.mapUi);
  const panelSide = mapUi.panelSide;
  const isOledSolMode = (mapUi.viewMode as string) === 'OLED_SOL';

  // Se o aparelho estiver ou for colocado na VERTICAL em modo OLED, regressa automaticamente para BIRD_VIEW
  useEffect(() => {
    if (!isOledSolMode) return;
    const checkPortrait = () => {
      const isPortraitBySize = window.innerHeight > window.innerWidth + 12;
      const isPortraitByMedia =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(orientation: portrait)').matches;
      if (isPortraitBySize || isPortraitByMedia) {
        rideStore.updateMapUi({ viewMode: 'BIRD_VIEW' });
      }
    };
    checkPortrait();
    const timer = window.setTimeout(checkPortrait, 120);
    window.addEventListener('resize', checkPortrait);
    window.addEventListener('orientationchange', checkPortrait);
    const screenOrientation = window.screen?.orientation;
    screenOrientation?.addEventListener?.('change', checkPortrait);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', checkPortrait);
      window.removeEventListener('orientationchange', checkPortrait);
      screenOrientation?.removeEventListener?.('change', checkPortrait);
    };
  }, [isOledSolMode]);

  // Força atualização única do Service Worker / cache do bundle nesta revisão
  useEffect(() => {
    const BUILD_TAG = 'motoatlas_build_v4_oled_landscape_2';
    try {
      if (localStorage.getItem('motoatlas_active_build') !== BUILD_TAG) {
        localStorage.setItem('motoatlas_active_build', BUILD_TAG);
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.getRegistrations().then((regs) => {
            regs.forEach((r) => r.update().catch(() => {}));
          });
        }
        if ('caches' in window) {
          caches.keys().then((keys) => {
            keys.forEach((k) => {
              if (!k.includes('pmtiles')) {
                caches.delete(k).catch(() => {});
              }
            });
          });
        }
      }
    } catch {
      // Ignorar restrições de storage
    }
  }, []);



  const weather = useRideStore(
    (s) =>
      (
        s as unknown as {
          weather?: {
            tempC?: number;
            description?: string;
            windKmh?: number;
            gustKmh?: number;
          };
        }
      ).weather
  );

  const distToNextM = useTelemetrySelector((f) => f.distanceToNextManeuverM, 250);
  const distRemainingM = useTelemetrySelector((f) => f.distanceRemainingM, 1000);
  const etaRemainingS = useTelemetrySelector((f) => f.etaSecondsRemaining, 1000);
  const isOffRoute = useTelemetrySelector((f) => f.isOffRoute, 500);
  const isJoiningRoute = useTelemetrySelector((f) => Boolean(f.isJoiningRoute), 500);
  const offRouteDistM = useTelemetrySelector((f) => f.offRouteDistanceM, 500);
  const currentRoadName = useTelemetrySelector((f) => f.currentRoadName, 500);
  const avgSpeedZone = useTelemetrySelector((f) => f.averageSpeedZone, 500);

  const handleEndRide = async () => {
    intercomAudioEngine.clearAll();
    await onStopAndSyncRide();
    rideStore.endRide();
  };

  const handleRepeatVoice = () => {
    if (!nextManeuver) return;
    intercomAudioEngine.unlockAudioSession();
    intercomAudioEngine.enqueue({
      id: `repeat_${Date.now()}`,
      priority: 2,
      text: `${nextManeuver.instructionRaw}${
        nextManeuver.roadName ? `, para ${nextManeuver.roadName}` : ''
      }.`,
      expiresAt: Date.now() + 6000,
    });
  };

  const isLeft = panelSide === 'ESQUERDA';

  const tempText =
    typeof weather?.tempC === 'number' ? `${weather.tempC.toFixed(1)}°C` : '15.0°C';
  const condText = weather?.description || 'Nublado';
  const windText =
    typeof weather?.windKmh === 'number'
      ? typeof weather?.gustKmh === 'number'
        ? `${Math.round(weather.windKmh)} (${Math.round(weather.gustKmh)}) km/h`
        : `${Math.round(weather.windKmh)} km/h`
      : '5 (11) km/h';

  return (
    <div
      style={{
        paddingTop: 'max(6px, env(safe-area-inset-top))',
        paddingBottom: 'max(6px, env(safe-area-inset-bottom))',
      }}
      className="relative h-[100dvh] min-h-screen w-full bg-[#0A0E14] text-white overflow-hidden select-none"
    >
      {/* Mapa de ecrã inteiro (oculto apenas quando em modo OLED / Sol) */}
      <div
        className={`absolute inset-0 z-0 ${isOledSolMode ? 'opacity-0 pointer-events-none' : ''}`}
      >
        {MapSlot}
      </div>

      {/* Vista dedicada de alto contraste: Ecrã Preto OLED & Modo Sol / LCD */}
      {isOledSolMode && (
        <OledSolHudView
          colorScheme={mapUi.colorScheme}
          rideMode={rideMode}
          nextManeuver={nextManeuver}
          followingManeuver={followingManeuver}
          distanceToManeuverM={distToNextM}
          remainingDistanceM={distRemainingM}
          remainingDurationS={etaRemainingS}
          isOffRoute={isOffRoute}
          isJoiningRoute={isJoiningRoute}
          offRouteDistanceM={offRouteDistM}
          currentRoadName={currentRoadName}
          mapSlot={MapSlot}
          onRepeatVoice={handleRepeatVoice}
        />
      )}

      {/* Controlos superiores rápidos e Menu Flutuante de Vista do Mapa */}
      <MapQuickControls
        isMenuOpen={isMapMenuOpen}
        onToggleMenu={() => setIsMapMenuOpen((v) => !v)}
        onCloseOrBack={handleEndRide}
        showPanelSideOption={true}
      />

      {/* Coluna do Cockpit Tático */}
      {!isOledSolMode && (
        <div
          className={`relative z-10 h-full max-h-[100dvh] w-full sm:w-[340px] landscape:w-[315px] px-2.5 pt-14 pb-2 portrait:pt-[76px] portrait:pb-1.5 landscape:p-1.5 landscape:gap-1.5 overflow-y-auto flex flex-col justify-between pointer-events-none ${
            isLeft ? 'mr-auto' : 'ml-auto'
          }`}
        >
          <div className="w-full space-y-1.5 portrait:space-y-1 pointer-events-auto min-w-0 shrink">
            {rideMode === 'TURN_BY_TURN' && nextManeuver ? (
              <TurnByTurnHudBanner
                nextManeuver={nextManeuver}
                followingManeuver={followingManeuver}
                distanceToManeuverM={distToNextM}
                remainingDistanceM={distRemainingM}
                remainingDurationS={etaRemainingS}
                isOffRoute={isOffRoute}
                isJoiningRoute={isJoiningRoute}
                offRouteDistanceM={offRouteDistM}
                onRepeatVoice={handleRepeatVoice}
                onStopNavigation={handleEndRide}
              />
            ) : (
              <FreeRideHudBanner
                currentRoadName={currentRoadName}
                isRecording={isRecordingBlackbox}
                onExitFreeRide={handleEndRide}
              />
            )}

            {avgSpeedZone && (
              <div
                style={{
                  backgroundColor: avgSpeedZone.isExceedingThreshold
                    ? 'rgba(43, 12, 20, 0.88)'
                    : 'rgba(17, 24, 36, 0.86)',
                }}
                className={`rounded-2xl px-3.5 py-2 backdrop-blur-md border-2 flex items-center justify-between font-black text-xs shadow-xl ${
                  avgSpeedZone.isExceedingThreshold
                    ? 'bg-[#2B0C14]/90 border-[#FF2A4B] text-rose-100'
                    : 'bg-[#111824]/85 border-amber-400 text-amber-300'
                }`}
              >
                <span>VEL. MÉDIA (LIM. {avgSpeedZone.speedLimitKmh})</span>
                <span className="text-sm tabular-nums">
                  {Math.round(avgSpeedZone.currentAvgKmh)} km/h
                </span>
              </div>
            )}

            {activeSafetyAlert && (
              <div
                style={{
                  backgroundColor:
                    activeSafetyAlert.severity === 'CRITICAL'
                      ? 'rgba(43, 12, 20, 0.88)'
                      : activeSafetyAlert.severity === 'WARNING'
                      ? 'rgba(42, 26, 8, 0.88)'
                      : 'rgba(13, 19, 29, 0.86)',
                }}
                className={`rounded-2xl p-2.5 backdrop-blur-md border-2 shadow-xl ${
                  activeSafetyAlert.severity === 'CRITICAL'
                    ? 'bg-[#2B0C14]/90 border-[#FF2A4B] text-white'
                    : activeSafetyAlert.severity === 'WARNING'
                    ? 'bg-[#2A1A08]/90 border-amber-400 text-amber-100'
                    : 'bg-[#0D131D]/85 border-[#00E5FF] text-cyan-100'
                }`}
              >
                <div className="text-[10px] font-black tracking-wider uppercase opacity-90">
                  {activeSafetyAlert.title}
                </div>
                <div className="text-xs font-bold mt-0.5 leading-snug">
                  {activeSafetyAlert.subtitle}
                </div>
              </div>
            )}
          </div>

          <div className="pointer-events-auto shrink-0 w-full space-y-1.5 portrait:space-y-1">
            {/* Gaveta climatérica posicionada imediatamente acima do cockpit */}
            <div
              style={{ backgroundColor: 'rgba(13, 19, 29, 0.85)' }}
              className="w-full rounded-2xl px-3 py-1.5 portrait:py-1 bg-[#0D131D]/85 backdrop-blur-md border border-[#00E5FF]/45 shadow-[0_8px_20px_rgba(0,0,0,0.75)] flex items-center justify-between gap-2 text-[11px] portrait:text-[10px] font-black min-w-0"
            >
              <div className="flex items-center gap-1.5 text-slate-100 truncate min-w-0">
                <span className="text-sky-300 shrink-0">☁</span>
                <span className="tabular-nums shrink-0">{tempText}</span>
                <span className="text-slate-300 font-extrabold truncate">{condText}</span>
              </div>
              <div className="flex items-center gap-1 text-cyan-200 shrink-0 tabular-nums">
                <span className="text-[#00E5FF]">💨</span>
                <span>{windText}</span>
              </div>
            </div>

            <MotorsportCockpitDock
              isRecording={isRecordingBlackbox}
              onStopBlackbox={handleEndRide}
            />
          </div>
        </div>
      )}
    </div>
  );
};
