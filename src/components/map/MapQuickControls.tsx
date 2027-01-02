import React from 'react';
import { intercomAudioEngine } from '../../core/audio/IntercomAudioEngine';
import { rideStore, useRideStore } from '../../store/rideStore';
import { MapViewMode } from '../../types/state';

interface MapQuickControlsProps {
  isMenuOpen: boolean;
  onToggleMenu: () => void;
  onCloseOrBack?: () => void;
  showPanelSideOption?: boolean;
  contextLabel?: string;
  hideSideRail?: boolean;
}

type ExtendedViewMode = MapViewMode | 'OLED_SOL';

const VIEW_MODES: { id: ExtendedViewMode; label: string; short: string }[] = [
  { id: '2D', label: '2D', short: '2D' },
  { id: 'BIRD_VIEW', label: 'Bird View', short: 'BIRD' },
  { id: 'CARTA_MILITAR', label: 'Carta Militar', short: 'MIL' },
  { id: 'OLED_SOL', label: 'OLED / Sol', short: 'OLED' },
];

export const MapQuickControls: React.FC<MapQuickControlsProps> = ({
  isMenuOpen,
  onToggleMenu,
  onCloseOrBack,
  showPanelSideOption = true,
  contextLabel = 'Voltar ao Mapa',
  hideSideRail = false,
}) => {
  const mapUi = useRideStore((s) => s.mapUi);
  const audioSettings = useRideStore((s) => s.audioSettings);

  const activeViewMode = mapUi.viewMode as ExtendedViewMode;
  const currentMode = VIEW_MODES.find((v) => v.id === activeViewMode) || VIEW_MODES[1];
  const isLeftSide = mapUi.panelSide === 'ESQUERDA';
  const isDayMode = mapUi.colorScheme === 'DIA';
  const isDynamicZoom = mapUi.dynamicZoom !== false;

  const handleToggleAudio = () => {
    const nextMuted = !audioSettings.muted;
    rideStore.updateAudioSettings({ muted: nextMuted });
    if (nextMuted) {
      intercomAudioEngine.clearAll();
    }
  };

  const handleAdjustZoom = (delta: number) => {
    const currentZoomOffset =
      typeof (mapUi as unknown as { zoomOffset?: number }).zoomOffset === 'number'
        ? (mapUi as unknown as { zoomOffset: number }).zoomOffset
        : 0;
    const nextZoomOffset = Math.max(-4, Math.min(4, Number((currentZoomOffset + delta).toFixed(2))));
    rideStore.updateMapUi({ zoomOffset: nextZoomOffset } as Partial<typeof mapUi>);
  };

  const handleRecenter = () => {
    rideStore.triggerMapRecenter();
  };

  const oppositeSideTopClass = isLeftSide
    ? 'right-3 sm:right-4'
    : 'right-3 sm:right-4 landscape:right-auto landscape:left-3 landscape:sm:left-4';

  const oppositeSideRailClass = isLeftSide
    ? 'right-2.5 sm:right-3.5'
    : 'right-2.5 sm:right-3.5 landscape:right-auto landscape:left-2.5 landscape:sm:left-3.5';

  const menuPositionClass = isLeftSide
    ? 'right-3 sm:right-4'
    : 'right-3 sm:right-4 landscape:right-auto landscape:left-3 landscape:sm:left-4';

  return (
    <>
      <div
        style={{ top: 'max(10px, env(safe-area-inset-top))' }}
        className={`fixed ${oppositeSideTopClass} z-30 flex items-center ${
          !isLeftSide ? 'landscape:flex-row-reverse' : ''
        } gap-1.5 sm:gap-2 pointer-events-auto select-none`}
      >
        <button
          type="button"
          onClick={onToggleMenu}
          aria-expanded={isMenuOpen}
          aria-label="Opções de Vista do Mapa"
          className={`min-w-[54px] sm:min-w-[58px] min-h-[44px] sm:min-h-[48px] px-2 sm:px-2.5 rounded-2xl border-2 font-black text-[11px] uppercase tracking-wider active:scale-95 transition-all shadow-lg flex flex-col items-center justify-center leading-tight ${
            isMenuOpen
              ? 'bg-amber-400 border-amber-200 text-[#0A0E14]'
              : 'bg-[#0D131D] hover:bg-slate-800 border-slate-700 text-amber-300'
          }`}
        >
          <span className="text-[8px] opacity-80">VISTA</span>
          <span>{currentMode.short}</span>
        </button>

        <button
          type="button"
          onClick={handleToggleAudio}
          aria-label={audioSettings.muted ? 'Ativar áudio' : 'Silenciar áudio'}
          className={`min-w-[44px] sm:min-w-[48px] min-h-[44px] sm:min-h-[48px] rounded-2xl border-2 flex items-center justify-center active:scale-95 transition-all shadow-lg ${
            audioSettings.muted
              ? 'bg-[#0D131D] border-slate-700 text-slate-400'
              : 'bg-[#0D131D] border-[#00E5FF] text-[#00E5FF]'
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <path d="M11 5L6 9H2v6h4l5 4V5z" />
            {!audioSettings.muted ? (
              <>
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </>
            ) : (
              <path d="M23 9l-6 6M17 9l6 6" />
            )}
          </svg>
        </button>

        <button
          type="button"
          onClick={() => rideStore.setScreen('SETTINGS')}
          aria-label="Abrir Definições"
          className="min-w-[44px] sm:min-w-[48px] min-h-[44px] sm:min-h-[48px] px-2.5 sm:px-3 rounded-2xl bg-[#0D131D] hover:bg-slate-800 border-2 border-[#00E5FF]/70 text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-[0_0_20px_rgba(0,229,255,0.2)]"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 text-[#00E5FF] shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.09a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>

        {onCloseOrBack && (
          <button
            type="button"
            onClick={onCloseOrBack}
            aria-label="Sair ou terminar sessão"
            className="min-w-[44px] sm:min-w-[48px] min-h-[44px] sm:min-h-[48px] rounded-2xl bg-[#1A1016] hover:bg-[#2B141E] border-2 border-[#FF2A4B]/75 text-[#FF2A4B] flex items-center justify-center active:scale-95 transition-all shadow-[0_0_18px_rgba(255,42,75,0.22)]"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>

      {!hideSideRail && activeViewMode !== 'OLED_SOL' && (
        <div
          style={{
            paddingRight: 'env(safe-area-inset-right)',
            paddingLeft: 'env(safe-area-inset-left)',
          }}
          className={`fixed top-1/2 -translate-y-1/2 landscape:top-auto landscape:translate-y-0 landscape:bottom-4 z-20 flex flex-col landscape:flex-row items-center gap-2 pointer-events-auto select-none ${oppositeSideRailClass}`}
        >
          <button
            type="button"
            onClick={() =>
              rideStore.updateMapUi({
                orientation: mapUi.orientation === 'MARCHA' ? 'NORTE' : 'MARCHA',
              })
            }
            aria-label="Alternar orientação do mapa"
            className="w-11 h-11 rounded-2xl bg-[#0D131D]/95 hover:bg-slate-800 border border-slate-700/90 text-[#00E5FF] flex items-center justify-center shadow-lg active:scale-95 transition-all"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <polygon points="3 11 22 2 13 21 11 13 3 11" />
            </svg>
          </button>

          <div className="flex flex-col landscape:flex-row rounded-2xl bg-[#0D131D]/95 border border-slate-700/90 shadow-lg overflow-hidden">
            <button
              type="button"
              onClick={() => handleAdjustZoom(0.8)}
              aria-label="Aproximar zoom"
              className="w-11 h-11 hover:bg-slate-800 text-[#00E5FF] font-black text-xl flex items-center justify-center border-b landscape:border-b-0 landscape:border-r border-slate-800 active:scale-95 transition-all"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => handleAdjustZoom(-0.8)}
              aria-label="Afastar zoom"
              className="w-11 h-11 hover:bg-slate-800 text-slate-100 font-black text-xl flex items-center justify-center active:scale-95 transition-all"
            >
              −
            </button>
          </div>

          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Recentrar na mota"
            className="w-11 h-11 rounded-2xl bg-[#0D131D]/95 hover:bg-slate-800 border border-slate-700/90 text-slate-100 flex items-center justify-center shadow-lg active:scale-95 transition-all"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <circle cx="12" cy="12" r="3" />
              <circle cx="12" cy="12" r="8" />
              <line x1="12" y1="2" x2="12" y2="4" />
              <line x1="12" y1="20" x2="12" y2="22" />
              <line x1="2" y1="12" x2="4" y2="12" />
              <line x1="20" y1="12" x2="22" y2="12" />
            </svg>
          </button>
        </div>
      )}

      {isMenuOpen && (
        <div
          style={{ top: 'calc(64px + env(safe-area-inset-top))' }}
          className={`fixed landscape:!top-14 ${menuPositionClass} z-40 w-[300px] landscape:w-[315px] max-h-[calc(100dvh-84px-env(safe-area-inset-top))] landscape:max-h-[calc(100dvh-64px)] overflow-y-auto overscroll-contain rounded-3xl bg-[#0D131E] border-2 border-slate-700/95 p-3.5 landscape:p-2.5 shadow-[0_20px_50px_rgba(0,0,0,0.9)] space-y-2.5 landscape:space-y-1.5 pointer-events-auto select-none`}
        >
          <button
            type="button"
            onClick={onToggleMenu}
            className="w-full min-h-[44px] landscape:min-h-[36px] px-3.5 rounded-2xl bg-[#251E14] hover:bg-[#312718] border border-amber-400/60 text-amber-300 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            <span>↙ {contextLabel}</span>
          </button>

          <div className="p-2.5 landscape:p-2 rounded-2xl bg-[#0A0E14] border border-slate-800 space-y-2 landscape:space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-extrabold text-slate-200">
                🗺️ Vista do Mapa
              </span>
              <span className="text-xs font-black text-amber-400">
                {currentMode.label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 landscape:gap-1.5">
              {VIEW_MODES.map((m) => {
                const active = activeViewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      rideStore.updateMapUi({
                        viewMode: m.id as MapViewMode,
                      })
                    }
                    className={`min-h-[46px] landscape:min-h-[38px] px-2.5 rounded-xl font-black text-xs transition-all active:scale-95 border ${
                      active
                        ? 'bg-amber-400 border-amber-200 text-[#0A0E14] shadow-[0_0_18px_rgba(251,191,36,0.4)]'
                        : 'bg-[#151d2b] border-slate-800 text-slate-200 hover:border-slate-600'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 landscape:gap-1.5">
            {showPanelSideOption && (
              <button
                type="button"
                onClick={() =>
                  rideStore.updateMapUi({
                    panelSide:
                      mapUi.panelSide === 'ESQUERDA' ? 'DIREITA' : 'ESQUERDA',
                  })
                }
                aria-label="Alternar lado do painel na horizontal"
                className="aspect-square min-h-[64px] landscape:min-h-[56px] rounded-2xl bg-[#0A0E14] hover:bg-slate-900 border border-slate-800 hover:border-[#00E5FF]/60 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-[#00E5FF]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2.5" />
                  {isLeftSide ? (
                    <rect
                      x="3"
                      y="4"
                      width="6.5"
                      height="16"
                      rx="1.5"
                      fill="currentColor"
                    />
                  ) : (
                    <rect
                      x="14.5"
                      y="4"
                      width="6.5"
                      height="16"
                      rx="1.5"
                      fill="currentColor"
                    />
                  )}
                </svg>
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-200">
                  {isLeftSide ? '◀ ESQ' : 'DIR ▶'}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={mapUi.viewMode === 'CARTA_MILITAR'}
              onClick={() =>
                rideStore.updateMapUi({
                  colorScheme: mapUi.colorScheme === 'NOITE' ? 'DIA' : 'NOITE',
                })
              }
              aria-label="Alternar tema Dia ou Noite do mapa"
              className="aspect-square min-h-[64px] landscape:min-h-[56px] rounded-2xl bg-[#0A0E14] hover:bg-slate-900 disabled:opacity-45 border border-slate-800 hover:border-amber-400/60 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all"
            >
              {isDayMode ? (
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-amber-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="4" fill="currentColor" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-amber-300"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path
                    d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
                    fill="currentColor"
                  />
                </svg>
              )}
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                {mapUi.viewMode === 'CARTA_MILITAR'
                  ? 'TOPO'
                  : isDayMode
                  ? 'DIA'
                  : 'NOITE'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                rideStore.updateMapUi({
                  orientation:
                    mapUi.orientation === 'MARCHA' ? 'NORTE' : 'MARCHA',
                })
              }
              aria-label="Alternar orientação do mapa"
              className="aspect-square min-h-[64px] landscape:min-h-[56px] rounded-2xl bg-[#0A0E14] hover:bg-slate-900 border border-slate-800 hover:border-[#00E5FF]/60 flex flex-col items-center justify-center gap-1 active:scale-95 transition-all"
            >
              {mapUi.orientation === 'MARCHA' ? (
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-[#00E5FF]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="12 3 19 20 12 16 5 20 12 3" fill="currentColor" />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-rose-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <polygon
                    points="12 6 14.5 12 12 10.5 9.5 12 12 6"
                    fill="currentColor"
                  />
                  <line x1="12" y1="12" x2="12" y2="18" />
                </svg>
              )}
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-200">
                {mapUi.orientation === 'MARCHA' ? 'MARCHA' : 'NORTE'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 landscape:gap-1.5">
            <button
              type="button"
              onClick={() =>
                rideStore.updateMapUi({
                  dynamicZoom: !isDynamicZoom,
                })
              }
              aria-pressed={isDynamicZoom}
              aria-label="Ativar ou desativar zoom dinâmico automático"
              className={`min-h-[48px] landscape:min-h-[42px] px-2.5 rounded-2xl border-2 font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-95 transition-all ${
                isDynamicZoom
                  ? 'bg-[#0F2433] border-[#00E5FF]/80 text-[#00E5FF]'
                  : 'bg-[#0A0E14] border-slate-800 text-slate-400'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
                <line x1="11" y1="8" x2="11" y2="14" />
                <line x1="8" y1="11" x2="14" y2="11" />
              </svg>
              <span>Zoom</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[9px] font-black ${
                  isDynamicZoom
                    ? 'bg-[#00E5FF] text-[#0A0E14]'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {isDynamicZoom ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                handleRecenter();
                onToggleMenu();
              }}
              aria-label="Recentrar na mota"
              className="min-h-[48px] landscape:min-h-[42px] px-2.5 rounded-2xl bg-[#0F2922] hover:bg-[#14372E] border-2 border-emerald-400/75 text-emerald-300 font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-95 transition-all"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="3" />
                <circle cx="12" cy="12" r="8" />
                <line x1="12" y1="2" x2="12" y2="4" />
                <line x1="12" y1="20" x2="12" y2="22" />
                <line x1="2" y1="12" x2="4" y2="12" />
                <line x1="20" y1="12" x2="22" y2="12" />
              </svg>
              <span>Mota</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const current = rideStore.getState().mapUi.showBlackspots !== false;
                rideStore.updateMapUi({ showBlackspots: !current });
              }}
              aria-label="Alternar pontos negros no mapa"
              className="min-h-[48px] landscape:min-h-[42px] px-2.5 rounded-2xl bg-[#1E1418] hover:bg-[#2B1B21] border-2 border-amber-400/70 text-amber-300 font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-95 transition-all"
            >
              <span>PN</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[9px] font-black ${
                  rideStore.getState().mapUi.showBlackspots !== false
                    ? 'bg-amber-400 text-[#0A0E14]'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {rideStore.getState().mapUi.showBlackspots !== false ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
