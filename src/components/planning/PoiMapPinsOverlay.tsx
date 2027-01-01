import React from 'react';
import {
  formatPoiDistance,
  MapPoiCategory,
  MapPoiItem,
} from '../../services/poiMapSearchService';

interface PoiMapPinsOverlayProps {
  category: MapPoiCategory;
  origin: { lat: number; lon: number };
  items: MapPoiItem[];
  selectedPoiId: string | null;
  onFocusPoi: (poi: MapPoiItem) => void;
  onSelectPoi: (poi: MapPoiItem) => void;
}

export const PoiMapPinsOverlay: React.FC<PoiMapPinsOverlayProps> = ({
  category,
  origin,
  items,
  selectedPoiId,
  onFocusPoi,
  onSelectPoi,
}) => {
  if (items.length === 0) return null;

  const badgeIcon =
    category === 'FUEL' ? '⛽' : category === 'PARKING' ? '🅿️' : '🔧';

  // Projeção relativa simples em torno da origem para a metade superior visível do mapa
  const maxSpanLat = Math.max(
    0.04,
    ...items.slice(0, 8).map((p) => Math.abs(p.lat - origin.lat) * 1.35)
  );
  const maxSpanLon = Math.max(
    0.05,
    ...items.slice(0, 8).map((p) => Math.abs(p.lon - origin.lon) * 1.35)
  );

  return (
    <div className="fixed inset-x-0 top-14 h-[34dvh] z-30 pointer-events-none px-4">
      {items.slice(0, 8).map((poi) => {
        const dx = (poi.lon - origin.lon) / maxSpanLon;
        const dy = (poi.lat - origin.lat) / maxSpanLat;

        const leftPct = Math.max(12, Math.min(88, 50 + dx * 34));
        const topPct = Math.max(16, Math.min(84, 52 - dy * 30));
        const isSelected = selectedPoiId === poi.id;

        return (
          <button
            key={poi.id}
            type="button"
            onClick={() => {
              onFocusPoi(poi);
              onSelectPoi(poi);
            }}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
            }}
            className={`pointer-events-auto -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-full border-2 shadow-lg flex items-center gap-1.5 text-xs font-black tabular-nums transition-transform active:scale-95 ${
              isSelected
                ? 'bg-[#00E5FF] text-[#0A0E14] border-white scale-110 z-20'
                : 'bg-[#0D131E]/95 text-white border-amber-400/90 hover:scale-105 z-10'
            }`}
            title={`${poi.name} (${formatPoiDistance(poi.distanceMeters)})`}
          >
            <span className="leading-none">{badgeIcon}</span>
            <span className="truncate max-w-[92px]">{poi.name}</span>
            <span className="opacity-85">
              {formatPoiDistance(poi.distanceMeters)}
            </span>
          </button>
        );
      })}
    </div>
  );
};
