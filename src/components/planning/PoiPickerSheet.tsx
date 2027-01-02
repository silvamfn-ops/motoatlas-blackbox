import React, { useMemo, useState } from 'react';
import {
  formatPoiDistance,
  MapPoiCategory,
  MapPoiItem,
} from '../../services/poiMapSearchService';

interface PoiPickerSheetProps {
  category: MapPoiCategory;
  items: MapPoiItem[];
  selectedPoiId?: string | null;
  isLoading: boolean;
  onFocusPoi?: (poi: MapPoiItem) => void;
  onSelectPoi: (poi: MapPoiItem) => void;
  onClose: () => void;
}

type SortMode = 'DISTANCE' | 'BRAND';

export const PoiPickerSheet: React.FC<PoiPickerSheetProps> = ({
  category,
  items,
  selectedPoiId = null,
  isLoading,
  onFocusPoi,
  onSelectPoi,
  onClose,
}) => {
  const [sortMode, setSortMode] = useState<SortMode>('DISTANCE');
  const [onlyOpen24h, setOnlyOpen24h] = useState(false);
  const [brandFilter, setBrandFilter] = useState<string>('ALL');

  const title =
    category === 'FUEL'
      ? 'Combustível'
      : category === 'PARKING'
      ? 'Parques'
      : 'Oficinas';

  const brands = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      if (item.brandOrOperator) set.add(item.brandOrOperator);
    });
    return Array.from(set).slice(0, 6);
  }, [items]);

  const filteredItems = useMemo(() => {
    const list = items.filter((item) => {
      if (brandFilter !== 'ALL' && item.brandOrOperator !== brandFilter) {
        return false;
      }
      if (onlyOpen24h) {
        const hours = (item.openingHours || '').toLowerCase();
        if (!hours.includes('24/7')) return false;
      }
      return true;
    });

    if (sortMode === 'BRAND') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    }
    return [...list].sort((a, b) => a.distanceMeters - b.distanceMeters);
  }, [items, brandFilter, onlyOpen24h, sortMode]);

  return (
    <div style={{ backgroundColor: '#0D131E', paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
      className="fixed inset-x-0 bottom-0 z-50 max-h-[64dvh] flex flex-col rounded-t-[26px] bg-[#0D131E] border-t-2 border-x border-[#00E5FF]/75 shadow-[0_-16px_44px_rgba(0,0,0,0.98)] text-white pointer-events-auto landscape:max-w-md landscape:left-auto landscape:right-3 landscape:bottom-2 landscape:rounded-2xl landscape:border">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg leading-none">
            {category === 'FUEL' ? '⛽' : category === 'PARKING' ? '🅿️' : '🔧'}
          </span>
          <h2 className="text-lg font-black tracking-tight truncate">{title}</h2>
          <span className="text-xs font-bold text-slate-400 tabular-nums">
            ({filteredItems.length})
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black text-slate-200 active:scale-95"
        >
          Fechar
        </button>
      </div>

      {/* Filtros rápidos (inspirados na referência) */}
      <div className="flex items-center gap-2 px-4 py-2 overflow-x-auto shrink-0 border-b border-slate-800/70">
        <button
          type="button"
          onClick={() =>
            setSortMode((prev) => (prev === 'DISTANCE' ? 'BRAND' : 'DISTANCE'))
          }
          className="px-3 py-1.5 rounded-full bg-[#1D4ED8] text-white text-xs font-black whitespace-nowrap shrink-0"
        >
          {sortMode === 'DISTANCE' ? 'Por distância' : 'Por marca'}
        </button>

        {category === 'FUEL' && (
          <button
            type="button"
            onClick={() => setOnlyOpen24h((v) => !v)}
            className={`px-3 py-1.5 rounded-full border text-xs font-black whitespace-nowrap shrink-0 ${
              onlyOpen24h
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-[#161F30] border-slate-700 text-slate-300'
            }`}
          >
            24h
          </button>
        )}

        {brands.length > 0 && (
          <select
            aria-label="Filtrar por marca"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-[#161F30] border border-slate-700 text-xs font-bold text-slate-200 shrink-0"
          >
            <option value="ALL">Todas as marcas</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Lista de POIs */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/75 px-2">
        {isLoading ? (
          <div className="py-8 text-center text-sm font-bold text-slate-400">
            A procurar opções na proximidade...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-8 px-4 text-center space-y-1">
            <div className="text-sm font-bold text-slate-300">
              {items.length === 0
                ? 'Sem dados reais disponíveis para esta zona.'
                : 'Nenhum resultado corresponde aos filtros ativos.'}
            </div>
            {items.length === 0 && (
              <div className="text-xs text-slate-400">
                Verifica a ligação de dados ou aproxima o mapa de uma área já consultada.
              </div>
            )}
          </div>
        ) : (
          filteredItems.map((poi) => {
            const is24h = (poi.openingHours || '').toLowerCase().includes('24/7');
            return (
              <button
                key={poi.id}
                type="button"
                onMouseEnter={() => onFocusPoi?.(poi)}
                onFocus={() => onFocusPoi?.(poi)}
                onClick={() => onSelectPoi(poi)}
                className={`w-full text-left px-3 py-3 transition-colors flex items-start justify-between gap-3 ${
                  selectedPoiId === poi.id
                    ? 'bg-cyan-500/15 border-l-4 border-[#00E5FF]'
                    : 'hover:bg-slate-800/55 active:bg-slate-800'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-white truncate">
                      {poi.name}
                    </span>
                    {is24h && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-black shrink-0">
                        24h
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-slate-400 truncate">
                    {poi.subtitle}
                  </div>
                  {poi.fuelSummary && (
                    <div className="text-[11px] font-bold text-cyan-300">
                      {poi.fuelSummary}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-base font-black text-[#00E5FF]">
                    {formatPoiDistance(poi.distanceMeters)}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">
                    Rota →
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
