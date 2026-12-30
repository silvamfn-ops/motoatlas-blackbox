import React, { useEffect, useState } from 'react';
import { copilotSafetyService } from '../services/safety/copilotSafetyService';
import { rideStore, useRideStore } from '../store/rideStore';
import { telemetryBus } from '../store/telemetryBus';
import { MapColorScheme, MapViewMode, TelemetryFrame } from '../types/state';

interface ActiveRideHUDProps {
  MapSlot: React.ReactNode;
  onStopAndSyncRide: () => Promise<void>;
}

const VIEW_MODE_CYCLE: { id: MapViewMode; label: string }[] = [
  { id: '3D_SIMPLES', label: '3D' },
  { id: 'BIRD_VIEW', label: 'BIRD' },
  { id: '2D', label: '2D' },
  { id: 'CARTA_MILITAR', label: 'CARTA' },
];

export const ActiveRideHUD: React.FC<ActiveRideHUDProps> = ({
  MapSlot,
  onStopAndSyncRide,
}) => {
  const [frame, setFrame] = useState<TelemetryFrame>(() => telemetryBus.getLatest());
  const [isStopping, setIsStopping] = useState(false);

  const activeRoute = useRideStore((s) => s.activeRoute);
  const currentInstruction = useRideStore((s) => s.currentInstruction);
  const speedLimitKmh = useRideStore((s) => s.speedLimitKmh);
  const activeRadarWarning = useRideStore((s) => s.activeRadarWarning);
  const copilotAlert = useRideStore((s) => s.copilotAlert);
  const isRecordingBlackbox = useRideStore((s) => s.isRecordingBlackbox);
  const weather = useRideStore((s) => s.weather);
  const mapUi = useRideStore((s) => s.mapUi);

  useEffect(() => {
    const unsub = telemetryBus.subscribe((latest) => {
      setFrame(latest);
    }, 100);
    return unsub;
  }, []);

  const speedInt = Math.round(frame.speedKmh);
  const leanInt = Math.round(frame.leanAngleDeg);
  const isOverSpeed = speedLimitKmh !== null && speedInt > speedLimitKmh;
  const distMeters = currentInstruction
    ? Math.max(0, Math.round(currentInstruction.distanceToTurnMeters))
    : null;

  const isSidebarLeft = mapUi.panelSide === 'ESQUERDA';
  const currentViewLabel =
    VIEW_MODE_CYCLE.find((m) => m.id === mapUi.viewMode)?.label ?? '3D';

  const cycleViewMode = () => {
    const idx = VIEW_MODE_CYCLE.findIndex((m) => m.id === mapUi.viewMode);
    const next = VIEW_MODE_CYCLE[(idx + 1) % VIEW_MODE_CYCLE.length];
    rideStore.setMapUi({ viewMode: next.id });
  };

  const toggleColorScheme = () => {
    const next: MapColorScheme = mapUi.colorScheme === 'NOITE' ? 'DIA' : 'NOITE';
    rideStore.setMapUi({ colorScheme: next });
  };

  const adjustZoom = (delta: number) => {
    const prevOffset =
      typeof (mapUi as unknown as { zoomOffset?: number }).zoomOffset === 'number'
        ? (mapUi as unknown as { zoomOffset: number }).zoomOffset
        : 0;
    const nextOffset = Math.max(-4, Math.min(3.5, prevOffset + delta));
    rideStore.setMapUi({ zoomOffset: nextOffset } as Partial<typeof mapUi>);
  };

  const handleStopRide = async () => {
    if (isStopping) return;
    setIsStopping(true);
    try {
      await onStopAndSyncRide();
    } finally {
      setIsStopping(false);
    }
  };

  const absLean = Math.abs(leanInt);
  const leanArcRatio = Math.min(1, absLean / 55);
  const leanColor = absLean >= 38 ? '#FF2A4B' : absLean >= 25 ? '#FFB300' : '#00E5FF';

  return (
    <div className="relative h-[100dvh] min-h-screen w-screen overflow-hidden bg-[#0A0E14] text-white select-none">
      {/* 1. MAPA FULL-BLEED */}
      <div className="absolute inset-0 z-0">{MapSlot}</div>

      {/* 2. TOP BAR DE NAVEGAÇÃO TÁTICA (Responsivo: Compacto em Retrato, Lateral em Paisagem) */}
      <header
        style={{
          paddingTop: 'max(10px, env(safe-area-inset-top))',
          backgroundColor: 'rgba(13, 18, 26, 0.94)',
        }}
        className={`absolute top-0 z-20 px-3 pb-2.5 backdrop-blur-md border-b-2 border-[#00E5FF]/40 shadow-[0_8px_28px_rgba(0,0,0,0.85)] ${
          isSidebarLeft
            ? 'left-0 right-0 landscape:right-auto landscape:w-[44%] landscape:max-w-[330px] landscape:rounded-br-3xl landscape:border-r-2'
            : 'left-0 right-0 landscape:left-auto landscape:w-[44%] landscape:max-w-[330px] landscape:rounded-bl-3xl landscape:border-l-2'
        }`}
      >
        {/* LINHA 1: Manobra + Distância + Instrução */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            style={{ backgroundColor: '#131D2A' }}
            className="w-12 h-12 portrait:w-11 portrait:h-11 rounded-2xl bg-[#131D2A] border-2 border-[#00E5FF] flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(0,229,255,0.28)]"
          >
            <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
              <path
                d="M14 23V6M14 6L7 13M14 6L21 13"
                stroke="#00E5FF"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-2xl portrait:text-xl font-black tracking-tight text-white tabular-nums leading-none">
                {distMeters !== null
                  ? distMeters >= 1000
                    ? `${(distMeters / 1000).toFixed(1)} km`
                    : `${distMeters} m`
                  : 'LIVRE'}
              </div>
              {activeRoute && (
                <div className="text-[11px] font-black text-[#00E5FF] tabular-nums shrink-0">
                  {(activeRoute.remainingDistanceMeters / 1000).toFixed(1)} km ·{' '}
                  {Math.max(1, Math.round(activeRoute.remainingDurationSeconds / 60))}m
                </div>
              )}
            </div>
            <div className="text-sm portrait:text-[13px] font-bold text-slate-200 truncate mt-0.5">
              {currentInstruction
                ? currentInstruction.instructionText
                : 'Gravação livre MotoAtlas BlackBox'}
            </div>
          </div>
        </div>

        {/* LINHA 2 (RETRATO): Botões Táticos sem cortes (Vista, Dia/Noite, Voz, Definições, Sair) */}
        <div className="mt-2 grid grid-cols-5 gap-1.5 landscape:hidden">
          <button
            type="button"
            onClick={cycleViewMode}
            style={{ backgroundColor: '#131A24' }}
            className="min-h-[42px] px-1 rounded-xl bg-[#131A24] border border-slate-700 flex flex-col items-center justify-center active:scale-95"
          >
            <span className="text-[8px] font-black uppercase text-slate-400 leading-none">
              VISTA
            </span>
            <span className="text-[11px] font-black text-amber-300 mt-0.5 leading-none">
              {currentViewLabel}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleColorScheme}
            style={{ backgroundColor: '#131A24' }}
            className="min-h-[42px] px-1 rounded-xl bg-[#131A24] border border-slate-700 flex flex-col items-center justify-center active:scale-95"
          >
            <span className="text-[8px] font-black uppercase text-slate-400 leading-none">
              TEMA
            </span>
            <span className="text-[10px] font-black text-slate-100 mt-0.5 leading-none">
              {mapUi.colorScheme === 'NOITE' ? 'NOITE' : 'DIA'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => rideStore.setMapUi({ voiceMuted: !mapUi.voiceMuted })}
            style={{ backgroundColor: '#131A24' }}
            className={`min-h-[42px] rounded-xl bg-[#131A24] border flex items-center justify-center active:scale-95 ${
              mapUi.voiceMuted
                ? 'border-rose-500/70 text-rose-400'
                : 'border-[#00E5FF]/60 text-[#00E5FF]'
            }`}
            aria-label="Alternar Voz"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M11 5L6 9H2V15H6L11 19V5Z"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {mapUi.voiceMuted ? (
                <path
                  d="M22 9L16 15M16 9L22 15"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              ) : (
                <path
                  d="M15.5 8.5C16.8 9.8 16.8 14.2 15.5 15.5"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              )}
            </svg>
          </button>

          <button
            type="button"
            onClick={() => rideStore.setScreen('SETTINGS')}
            style={{ backgroundColor: '#131A24' }}
            className="min-h-[42px] rounded-xl bg-[#131A24] border border-slate-700 text-slate-200 flex items-center justify-center active:scale-95"
            aria-label="Definições"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="2.2" />
              <path
                d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                stroke="currentColor"
                strokeWidth="1.8"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={handleStopRide}
            disabled={isStopping}
            style={{ backgroundColor: '#2B0C14' }}
            className="min-h-[42px] px-1 rounded-xl bg-[#2B0C14] border-2 border-[#FF2A4B] text-white font-black text-[10px] uppercase tracking-wider flex items-center justify-center active:scale-95 disabled:opacity-50"
          >
            {isStopping ? '...' : 'SAIR'}
          </button>
        </div>

        {/* Sub-barra "Depois:" + Meteorologia Compacta */}
        <div
          style={{ backgroundColor: '#121923' }}
          className="mt-2 pt-1.5 border-t border-slate-800 px-2.5 py-1.5 rounded-xl bg-[#121923] flex items-center justify-between gap-2 text-[11px] min-w-0"
        >
          <span className="text-slate-300 font-bold truncate min-w-0">
            {currentInstruction?.nextStepText ? (
              <>
                Depois:{' '}
                <strong className="text-emerald-300">{currentInstruction.nextStepText}</strong>
              </>
            ) : weather ? (
              <>
                <strong className="text-white">{weather.temperatureC.toFixed(0)}°C</strong>{' '}
                {weather.conditionLabel}
              </>
            ) : (
              'Sem alertas ativos'
            )}
          </span>
          {weather && (
            <span className="font-black text-sky-300 tabular-nums shrink-0">
              💨 {Math.round(weather.windSpeedKmh)} ({Math.round(weather.windGustKmh)}) km/h
            </span>
          )}
        </div>
      </header>

      {/* 3. BOTÕES FLUTUANTES DO MAPA EM PAISAGEM (Em retrato já estão no header sem cortes!) */}
      <div
        className={`hidden landscape:flex absolute top-3 z-20 items-center gap-2 ${
          isSidebarLeft ? 'right-3' : 'left-3'
        }`}
      >
        <button
          type="button"
          onClick={cycleViewMode}
          style={{ backgroundColor: '#0E141D' }}
          className="min-h-[48px] px-3 rounded-2xl bg-[#0E141D] border border-slate-700 flex flex-col items-center justify-center"
        >
          <span className="text-[9px] font-black uppercase text-slate-400">VISTA</span>
          <span className="text-xs font-black text-amber-300">{currentViewLabel}</span>
        </button>

        <button
          type="button"
          onClick={toggleColorScheme}
          style={{ backgroundColor: '#0E141D' }}
          className="min-h-[48px] px-3 rounded-2xl bg-[#0E141D] border border-slate-700 flex flex-col items-center justify-center"
        >
          <span className="text-[9px] font-black uppercase text-slate-400">TEMA</span>
          <span className="text-xs font-black text-slate-100">
            {mapUi.colorScheme === 'NOITE' ? 'NOITE' : 'DIA'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => rideStore.setMapUi({ voiceMuted: !mapUi.voiceMuted })}
          style={{ backgroundColor: '#0E141D' }}
          className={`min-h-[48px] w-12 rounded-2xl bg-[#0E141D] border flex items-center justify-center ${
            mapUi.voiceMuted
              ? 'border-rose-500/70 text-rose-400'
              : 'border-[#00E5FF]/60 text-[#00E5FF]'
          }`}
        >
          <span className="text-xs font-black">{mapUi.voiceMuted ? 'MUDO' : 'VOZ'}</span>
        </button>

        <button
          type="button"
          onClick={() => rideStore.setScreen('SETTINGS')}
          style={{ backgroundColor: '#0E141D' }}
          className="min-h-[48px] w-12 rounded-2xl bg-[#0E141D] border border-slate-700 text-slate-200 flex items-center justify-center font-black text-xs"
        >
          ⚙
        </button>

        <button
          type="button"
          onClick={handleStopRide}
          disabled={isStopping}
          style={{ backgroundColor: '#2B0C14' }}
          className="min-h-[48px] px-3.5 rounded-2xl bg-[#2B0C14] border-2 border-[#FF2A4B] text-white font-black text-xs uppercase"
        >
          {isStopping ? '...' : 'SAIR'}
        </button>
      </div>

      {/* 4. ALERTA DE RADAR / COPILOTO */}
      {activeRadarWarning && (
        <div
          style={{ backgroundColor: '#2A0810' }}
          className="absolute top-36 portrait:top-40 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-md px-4 py-3 rounded-2xl bg-[#2A0810] border-2 border-[#FF2A4B] shadow-[0_0_24px_rgba(255,42,75,0.65)] flex items-center justify-between gap-3"
        >
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-rose-300">
              ALERTA RADAR ({activeRadarWarning.type})
            </div>
            <div className="text-base font-black text-white">
              A {Math.round(activeRadarWarning.distanceMeters)} m
            </div>
          </div>
          <div className="w-12 h-12 rounded-full bg-white border-4 border-[#FF2A4B] flex items-center justify-center text-slate-950 font-black text-lg shrink-0">
            {activeRadarWarning.speedLimitKmh}
          </div>
        </div>
      )}

      {copilotAlert && !activeRadarWarning && (
        <div
          style={{ backgroundColor: '#2A1D06' }}
          className="absolute top-36 portrait:top-40 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-md px-4 py-2.5 rounded-2xl bg-[#2A1D06] border-2 border-[#FFB300] shadow-xl flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-widest text-[#FFB300]">
              COPILOTO IA
            </div>
            <div className="text-xs font-bold text-amber-100 truncate">
              {copilotAlert.message}
            </div>
          </div>
          <button
            type="button"
            onClick={() => copilotSafetyService.dismissAlert()}
            className="min-h-[40px] px-3 rounded-xl bg-[#FFB300] text-slate-950 font-black text-xs uppercase shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* 5. COCKPIT INFERIOR TÁTICO (Compacto e alinhado em Retrato + Safe-Area Bottom) */}
      <footer
        style={{
          paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
        }}
        className={`absolute bottom-0 z-20 px-2.5 pt-2 flex flex-col gap-2 ${
          isSidebarLeft
            ? 'left-0 right-0 landscape:right-auto landscape:w-[44%] landscape:max-w-[330px]'
            : 'left-0 right-0 landscape:left-auto landscape:w-[44%] landscape:max-w-[330px]'
        }`}
      >
        {/* Linha de Controlos Rápidos do Mapa acima do Cockpit (sem botões cortados!) */}
        <div className="flex items-center justify-between gap-1.5 px-0.5">
          <button
            type="button"
            onClick={() =>
              rideStore.setMapUi({
                orientation: mapUi.orientation === 'MARCHA' ? 'NORTE' : 'MARCHA',
              })
            }
            style={{ backgroundColor: '#0E141D' }}
            className="min-h-[42px] px-3 rounded-xl bg-[#0E141D]/95 border border-slate-700 text-[11px] font-black text-[#00E5FF] flex items-center gap-1.5 shadow-lg active:scale-95"
          >
            <span>{mapUi.orientation === 'MARCHA' ? '🧭 MARCHA' : '🗺 NORTE'}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustZoom(-0.7)}
              style={{ backgroundColor: '#0E141D' }}
              className="w-11 h-[42px] rounded-xl bg-[#0E141D]/95 border border-slate-700 text-lg font-black text-white shadow-lg active:scale-95"
              aria-label="Reduzir Zoom"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(+0.7)}
              style={{ backgroundColor: '#0E141D' }}
              className="w-11 h-[42px] rounded-xl bg-[#0E141D]/95 border border-slate-700 text-lg font-black text-[#00E5FF] shadow-lg active:scale-95"
              aria-label="Aumentar Zoom"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => rideStore.triggerMapRecenter()}
              style={{ backgroundColor: '#0E141D' }}
              className="w-11 h-[42px] rounded-xl bg-[#0E141D]/95 border border-[#00E5FF]/60 text-sm font-black text-white shadow-lg active:scale-95"
              aria-label="Recentrar na Mota"
            >
              ◎
            </button>
          </div>
        </div>

        {/* Bloco Principal do Cockpit: Inclinação | Velocidade | Limite & BlackBox */}
        <div
          style={{ backgroundColor: 'rgba(13, 18, 26, 0.95)' }}
          className="rounded-3xl bg-[#0D121A]/95 border-2 border-slate-800 px-3 py-2.5 backdrop-blur-md shadow-[0_-8px_28px_rgba(0,0,0,0.85)]"
        >
          {/* Barra de GPS / Estado */}
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1.5">
            <span className="text-[#00E5FF]">
              GPS FIX: {frame.accuracyMeters <= 25 ? 'HIGH' : 'OK'}
            </span>
            <span className="text-emerald-400">
              {isRecordingBlackbox ? '● BLACKBOX REC' : 'BLACKBOX STANDBY'}
            </span>
          </div>

          {/* 3 Colunas Equilibradas */}
          <div className="grid grid-cols-3 items-center gap-2">
            {/* Coluna 1: Lean Angle */}
            <div className="flex flex-col items-start min-w-0">
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mb-1">
                <div
                  style={{
                    width: `${Math.max(8, Math.round(leanArcRatio * 100))}%`,
                    backgroundColor: leanColor,
                  }}
                  className="h-full rounded-full transition-all duration-150"
                />
              </div>
              <div className="text-2xl portrait:text-xl font-black text-white tabular-nums leading-none">
                {absLean}°
              </div>
              <div className="text-[9px] font-black uppercase tracking-wider text-slate-400 mt-1">
                LEAN {leanInt < 0 ? 'ESQ' : leanInt > 0 ? 'DIR' : ''}
              </div>
            </div>

            {/* Coluna 2: Velocidade Atual */}
            <div className="flex flex-col items-center justify-center">
              <div
                className={`text-5xl portrait:text-4xl font-black tabular-nums leading-none tracking-tight ${
                  isOverSpeed ? 'text-[#FF2A4B]' : 'text-white'
                }`}
              >
                {speedInt}
              </div>
              <div className="text-[11px] font-bold text-slate-400 mt-0.5">km/h</div>
            </div>

            {/* Coluna 3: Limite de Velocidade + Stop Blackbox */}
            <div className="flex items-center justify-end gap-2">
              {speedLimitKmh !== null && (
                <div
                  className={`w-12 h-12 portrait:w-11 portrait:h-11 rounded-full bg-white border-4 flex items-center justify-center text-slate-950 font-black text-base shrink-0 ${
                    isOverSpeed ? 'border-[#FF2A4B] animate-pulse' : 'border-rose-600'
                  }`}
                >
                  {speedLimitKmh}
                </div>
              )}

              <button
                type="button"
                onClick={handleStopRide}
                disabled={isStopping}
                style={{ backgroundColor: '#2B0C14' }}
                className="min-h-[46px] px-2.5 rounded-2xl bg-[#2B0C14] border-2 border-[#FF2A4B] text-white font-black text-[10px] uppercase leading-tight text-center active:scale-95 disabled:opacity-50 shrink-0"
              >
                {isStopping ? (
                  '...'
                ) : (
                  <>
                    STOP
                    <br />
                    <span className="text-rose-300 text-[8px]">BOX</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
