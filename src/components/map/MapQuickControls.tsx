import React from 'react';
import {
  Compass,
  Crosshair,
  Map as MapIcon,
  PanelLeft,
  PanelRight,
  Settings,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { intercomAudioEngine } from '../../core/audio/IntercomAudioEngine';
import { rideStore, useRideStore } from '../../store/rideStore';
import { MapViewMode } from '../../types/state';

interface MapQuickControlsProps {
  isMenuOpen: boolean;
  onToggleMenu: () => void;
  onCloseOrBack?: () => void;
  showPanelSideOption?: boolean;
}

const VIEW_LABELS: Record<MapViewMode, { short: string; full: string }> = {
  '2D': { short: '2D', full: '2D' },
  '3D_SIMPLES': { short: '3D', full: '3D Simples' },
  BIRD_VIEW: { short: 'BIRD', full: 'Bird View' },
  CARTA_MILITAR: { short: 'MIL', full: 'Carta Militar' },
};

export const MapQuickControls: React.FC<MapQuickControlsProps> = ({
  isMenuOpen,
  onToggleMenu,
  onCloseOrBack,
  showPanelSideOption = true,
}) => {
  const mapUi = useRideStore((s) => s.mapUi);
  const muted = useRideStore((s) => s.audioSettings.muted);
  const isLeft = mapUi.panelSide === 'ESQUERDA';

  const handleToggleMute = () => {
    const next = !muted;
    rideStore.updateAudioSettings({ muted: next });
    if (next) intercomAudioEngine.clearAll();
  };

  return (
    <div
      className={`absolute top-2.5 z-20 flex flex-col gap-2 pointer-events-none ${
        isLeft ? 'right-2.5 items-end' : 'left-2.5 items-start'
      }`}
    >
      {/* Barra Superior de Pills Táticas (igual às Fotos 1, 2 e 3) */}
      <div className="flex items-center gap-1.5 pointer-events-auto">
        {showPanelSideOption && (
          <button
            type="button"
            onClick={() =>
              rideStore.updateMapUi({
                panelSide: isLeft ? 'DIREITA' : 'ESQUERDA',
              })
            }
            className="h-11 px-2.5 rounded-xl bg-[#0b1322]/95 border border-slate-700/90 active:border-cyan-400 text-left flex flex-col justify-center shadow-lg"
          >
            <span className="text-[9px] font-bold tracking-wider text-slate-400 leading-none">
              PAINEL
            </span>
            <span className="text-[11px] font-black text-cyan-400 leading-tight mt-0.5">
              {isLeft ? '◀ ESQ' : 'DIR ▶'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleMenu}
          className="h-11 px-2.5 rounded-xl bg-[#0b1322]/95 border border-amber-400/80 active:bg-slate-800 text-left flex flex-col justify-center shadow-lg"
        >
          <span className="text-[9px] font-bold tracking-wider text-slate-400 leading-none">
            VISTA
          </span>
          <span className="text-[11px] font-black text-amber-400 leading-tight mt-0.5">
            {VIEW_LABELS[mapUi.viewMode].short}
          </span>
        </button>

        <button
          type="button"
          onClick={handleToggleMute}
          aria-label="Alternar Áudio"
          className={`h-11 w-11 rounded-xl border flex items-center justify-center shadow-lg ${
            muted
              ? 'bg-red-950/95 border-red-500 text-red-300'
              : 'bg-[#0b1322]/95 border-cyan-400/70 text-cyan-300'
          }`}
        >
          {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={() => rideStore.setScreen('SETTINGS')}
          aria-label="Configurações"
          className="h-11 w-11 rounded-xl bg-[#0b1322]/95 border border-cyan-400/50 active:border-cyan-400 text-slate-200 flex items-center justify-center shadow-lg"
        >
          <Settings className="w-5 h-5" />
        </button>

        {onCloseOrBack && (
          <button
            type="button"
            onClick={onCloseOrBack}
            aria-label="Sair"
            className="h-11 w-11 rounded-xl bg-red-950/90 border border-red-500/70 active:bg-red-800 text-red-300 flex items-center justify-center shadow-lg"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Menu Flutuante de Vista do Mapa (Fotos 1 e 2) */}
      {isMenuOpen && (
        <div className="w-[310px] sm:w-[340px] rounded-2xl bg-[#0b1322]/95 border border-slate-700 p-3 shadow-2xl space-y-2.5 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleMenu}
            className="w-full h-10 rounded-xl bg-slate-900/90 border border-amber-400/60 text-amber-400 font-black text-xs tracking-wider flex items-center justify-center gap-1.5"
          >
            <span>↙ VOLTAR AO COCKPIT</span>
          </button>

          <div className="flex items-center justify-between text-xs px-1">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <MapIcon className="w-3.5 h-3.5 text-cyan-400" />
              Vista do Mapa
            </span>
            <span className="font-bold text-amber-400">
              {VIEW_LABELS[mapUi.viewMode].full}
            </span>
          </div>

          {/* Grelha 2x2: 2D | 3D Simples | Bird View | Carta Militar */}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: '2D', label: '2D' },
                { id: '3D_SIMPLES', label: '3D Simples' },
                { id: 'BIRD_VIEW', label: 'Bird View' },
                { id: 'CARTA_MILITAR', label: 'Carta Militar' },
              ] as { id: MapViewMode; label: string }[]
            ).map((opt) => {
              const active = mapUi.viewMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => rideStore.updateMapUi({ viewMode: opt.id })}
                  className={`h-11 rounded-xl font-black text-xs border transition-colors ${
                    active
                      ? 'bg-amber-400 border-amber-300 text-slate-950 shadow-md'
                      : 'bg-slate-900/90 border-slate-800 text-slate-200 active:border-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Linhas de alternância rápidas */}
          <div className="space-y-1.5 pt-0.5">
            {showPanelSideOption && (
              <button
                type="button"
                onClick={() =>
                  rideStore.updateMapUi({
                    panelSide: isLeft ? 'DIREITA' : 'ESQUERDA',
                  })
                }
                className="w-full h-10 px-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between text-xs"
              >
                <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                  {isLeft ? (
                    <PanelLeft className="w-3.5 h-3.5 text-cyan-400" />
                  ) : (
                    <PanelRight className="w-3.5 h-3.5 text-cyan-400" />
                  )}
                  Lado na Horizontal
                </span>
                <span className="font-black text-cyan-400">
                  {isLeft ? 'Esquerda' : 'Direita'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                rideStore.updateMapUi({
                  colorScheme: mapUi.colorScheme === 'NOITE' ? 'DIA' : 'NOITE',
                })
              }
              className="w-full h-10 px-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between text-xs"
            >
              <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                {mapUi.colorScheme === 'NOITE' ? (
                  <Moon className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                )}
                Cores do Mapa
              </span>
              <span className="font-black text-amber-400">
                {mapUi.colorScheme === 'NOITE' ? 'Noite' : 'Dia'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                rideStore.updateMapUi({
                  orientation: mapUi.orientation === 'MARCHA' ? 'NORTE' : 'MARCHA',
                })
              }
              className="w-full h-10 px-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between text-xs"
            >
              <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-cyan-400" />
                Orientação
              </span>
              <span className="font-black text-cyan-400">
                {mapUi.orientation === 'MARCHA' ? 'Marcha' : 'Norte'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              rideStore.triggerMapRecenter();
              onToggleMenu();
            }}
            className="w-full h-11 rounded-xl bg-cyan-950/80 border border-cyan-400/70 active:bg-cyan-900 text-cyan-300 font-black text-xs tracking-wider flex items-center justify-center gap-1.5"
          >
            <Crosshair className="w-4 h-4" />
            <span>RECENTRAR NA MOTA</span>
          </button>
        </div>
      )}
    </div>
  );
};
