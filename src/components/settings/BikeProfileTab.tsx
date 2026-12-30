import React, { useState } from 'react';
import {
  BIKE_COLOR_SWATCHES,
  BikeSilhouetteSvg,
  BrandEmblemSvg,
  loadStoredBikeVisualProfile,
  MOTORCYCLE_BRANDS_CATALOG,
  saveStoredBikeVisualProfile,
  StoredBikeVisualProfile,
} from '../brands/MotorcycleBrandIcons';

export const BikeProfileTab: React.FC = () => {
  const [profile, setProfile] = useState<StoredBikeVisualProfile>(() =>
    loadStoredBikeVisualProfile()
  );
  const [calibrated, setCalibrated] = useState(false);

  const updateProfile = (patch: Partial<StoredBikeVisualProfile>) => {
    setProfile((prev) => {
      const next = { ...prev, ...patch };
      saveStoredBikeVisualProfile(next);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Cartão de Pré-visualização estilo v3 */}
      <div
        className="p-4 rounded-3xl bg-[#111722] border-2 flex items-center justify-between gap-4"
        style={{ borderColor: `${profile.bikeColorHex}66` }}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className="w-16 h-16 rounded-2xl bg-[#0A0E14] border-2 flex items-center justify-center p-2 shrink-0"
            style={{ borderColor: profile.bikeColorHex }}
          >
            <BrandEmblemSvg
              brandId={profile.brandId}
              color={profile.bikeColorHex}
              className="w-11 h-11"
            />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-slate-400">
              MOTOCICLO ATIVO
            </span>
            <h2 className="text-lg font-black text-white uppercase truncate">
              {profile.brand}
            </h2>
            <p className="text-xs font-bold text-slate-300 truncate">{profile.model}</p>
          </div>
        </div>

        <BikeSilhouetteSvg
          styleId={profile.silhouette}
          color={profile.bikeColorHex}
          className="w-24 h-14 shrink-0"
        />
      </div>

      {/* Catálogo de Marcas */}
      <div className="p-4 rounded-3xl bg-[#111722] border-2 border-slate-800 space-y-3">
        <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-400">
          Marca da Motocicleta
        </span>
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {MOTORCYCLE_BRANDS_CATALOG.slice(0, 12).map((item) => {
            const active = profile.brandId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  updateProfile({
                    brandId: item.id,
                    brand: item.name,
                    silhouette: item.defaultSilhouette,
                  })
                }
                className={`min-h-[56px] p-2 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 transition-all ${
                  active
                    ? 'bg-[#00E5FF]/15 border-[#00E5FF] text-white'
                    : 'bg-[#0A0E14] border-slate-800 text-slate-300'
                }`}
              >
                <BrandEmblemSvg
                  brandId={item.id}
                  color={item.accentColor}
                  className="w-6 h-6"
                />
                <span className="text-[10px] font-black truncate max-w-full">
                  {item.name}
                </span>
              </button>
            );
          })}
        </div>

        <div className="pt-2">
          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-1.5">
            Modelo &amp; Ano
          </label>
          <input
            type="text"
            value={profile.model}
            onChange={(e) => updateProfile({ model: e.target.value })}
            className="w-full min-h-[50px] px-4 rounded-2xl bg-[#0A0E14] border-2 border-slate-700 focus:border-[#00E5FF] text-white font-bold text-sm outline-none"
          />
        </div>

        {/* Paleta de Cor de Destaque */}
        <div className="pt-1">
          <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
            Cor de Destaque no HUD
          </span>
          <div className="flex flex-wrap gap-2">
            {BIKE_COLOR_SWATCHES.map((sw) => (
              <button
                key={sw.id}
                type="button"
                onClick={() => updateProfile({ bikeColorHex: sw.hex })}
                aria-label={sw.label}
                className={`w-11 h-11 rounded-xl border-2 transition-transform ${
                  profile.bikeColorHex === sw.hex
                    ? 'border-white scale-105'
                    : 'border-slate-700'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Calibração IMU */}
      <button
        type="button"
        onClick={() => setCalibrated(true)}
        className="w-full min-h-[54px] rounded-2xl bg-[#00E5FF] active:bg-cyan-300 text-[#0A0E14] font-black text-sm uppercase tracking-wider"
      >
        {calibrated ? 'HORIZONTE IMU CALIBRADO (0°) ✓' : 'CALIBRAR HORIZONTE DA MOTA (0°)'}
      </button>
    </div>
  );
};
