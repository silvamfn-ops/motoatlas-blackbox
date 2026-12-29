/**
 * MotoAtlas 3 — Configuração Visual da Mota & Seleção de Marca (Fase 4)
 * Migrado do MotoAtlas Solo 2 para o MotoAtlas 3:
 * - Grelha visual de marcas com emblemas vetoriais nítidos e alvos táteis >= 56px;
 * - Seleção rápida de modelos populares ou entrada personalizada;
 * - Perfil de condução (`URBAN_RIDER` vs `TOURING`) com impacto no ETA e alertas;
 * - Personalização da silhueta da mota e cor tática do marcador no mapa;
 * - Persistência imediata em `localStorage` + propagação para `MotoAtlasSettings`
 *   e pré-visualização ao vivo do bloco JSON `MotoAtlasBlackBoxLog v3.0`.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { MotorcycleSettings } from '../../types/settings';
import {
  BIKE_COLOR_SWATCHES,
  BikeSilhouetteSvg,
  BrandEmblemSvg,
  loadCustomBrandLogosMap,
  MOTORCYCLE_BRANDS_CATALOG,
  removeCustomBrandLogoDataUrl,
  saveCustomBrandLogoDataUrl,
  type BikeSilhouetteStyleId,
  type MotorcycleBrandCatalogItem,
} from '../brands/MotorcycleBrandIcons';
import {
  buildBlackBoxV3BikeMetadata,
  fromSettingsRiderProfileMode,
  loadBikeProfileFromLocalStorage,
  saveBikeProfileToLocalStorage,
  toSettingsRiderProfileMode,
  type BlackBoxRiderProfile,
  type StoredBikeVisualProfile,
} from '../../services/bikeProfileStorageService';

export interface BikeProfileTabProps {
  motorcycle?: MotorcycleSettings;
  onChange?: (patch: Partial<MotorcycleSettings>) => void;
}

const SILHOUETTE_OPTIONS: Array<{
  id: BikeSilhouetteStyleId;
  label: string;
}> = [
  { id: 'NAKED_ROADSTER', label: 'Naked' },
  { id: 'ADVENTURE_TOURING', label: 'Trail / ADV' },
  { id: 'SPORT_TOURER', label: 'Sport Touring' },
  { id: 'SPORT_SUPERSPORT', label: 'Desportiva' },
  { id: 'SCRAMBLER_CLASSIC', label: 'Scrambler' },
  { id: 'CRUISER_CUSTOM', label: 'Cruiser' },
];

export const BikeProfileTab: React.FC<BikeProfileTabProps> = ({
  motorcycle,
  onChange,
}) => {
  const [profile, setProfile] = useState<StoredBikeVisualProfile>(() =>
    loadBikeProfileFromLocalStorage(motorcycle)
  );
  const [brandFilter, setBrandFilter] = useState<string>('');
  const [showBlackboxJsonPreview, setShowBlackboxJsonPreview] = useState<boolean>(false);
  const [customLogosMap, setCustomLogosMap] = useState<Record<string, string>>(() =>
    loadCustomBrandLogosMap()
  );
  const [logoStatusMsg, setLogoStatusMsg] = useState<string | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!motorcycle) return;
    const incomingProfile = fromSettingsRiderProfileMode(motorcycle.riderProfileMode);
    setProfile((prev) => {
      if (
        prev.brand === motorcycle.brand &&
        prev.model === motorcycle.model &&
        prev.riderProfile === incomingProfile
      ) {
        return prev;
      }
      const matchedBrand = MOTORCYCLE_BRANDS_CATALOG.find(
        (b) => b.name.toLowerCase() === (motorcycle.brand || '').toLowerCase()
      );
      const merged: StoredBikeVisualProfile = {
        ...prev,
        brandId: matchedBrand?.id ?? prev.brandId,
        brand: motorcycle.brand || prev.brand,
        model: motorcycle.model ?? prev.model,
        riderProfile: incomingProfile,
        bikeColorHex: motorcycle.accentColorHex || prev.bikeColorHex,
      };
      return saveBikeProfileToLocalStorage(merged);
    });
  }, [motorcycle?.brand, motorcycle?.model, motorcycle?.riderProfileMode]);

  const commitProfileUpdate = (patch: Partial<StoredBikeVisualProfile>) => {
    setProfile((prev) => {
      const saved = saveBikeProfileToLocalStorage({
        ...prev,
        ...patch,
      });

      const settingsMode = toSettingsRiderProfileMode(saved.riderProfile);
      onChange?.({
        brand: saved.brand,
        customBrandName: saved.brandId === 'custom' ? saved.brand : '',
        model: saved.model,
        riderProfileMode: settingsMode,
        usageMode: settingsMode,
        brandId: saved.brandId,
        silhouetteStyle: saved.silhouetteStyle,
        accentColorHex: saved.bikeColorHex,
      });

      return saved;
    });
  };

  const activeBrandCatalog = useMemo<MotorcycleBrandCatalogItem>(() => {
    return (
      MOTORCYCLE_BRANDS_CATALOG.find((b) => b.id === profile.brandId) ||
      MOTORCYCLE_BRANDS_CATALOG.find(
        (b) => b.name.toLowerCase() === profile.brand.toLowerCase()
      ) ||
      MOTORCYCLE_BRANDS_CATALOG[MOTORCYCLE_BRANDS_CATALOG.length - 1]
    );
  }, [profile.brandId, profile.brand]);

  const filteredBrands = useMemo(() => {
    const q = brandFilter.trim().toLowerCase();
    if (!q) return MOTORCYCLE_BRANDS_CATALOG;
    return MOTORCYCLE_BRANDS_CATALOG.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.popularModels.some((m) => m.toLowerCase().includes(q))
    );
  }, [brandFilter]);

  const handleSelectBrand = (item: MotorcycleBrandCatalogItem) => {
    const nextBrandName = item.id === 'custom' ? profile.brand || 'Outra Marca' : item.name;
    const nextModel =
      item.id === 'custom'
        ? profile.model
        : item.popularModels.includes(profile.model)
          ? profile.model
          : item.popularModels[0] || '';

    commitProfileUpdate({
      brandId: item.id,
      brand: nextBrandName,
      model: nextModel,
      silhouetteStyle: item.defaultSilhouette,
    });
  };

  const handleSelectRiderProfile = (mode: BlackBoxRiderProfile) => {
    commitProfileUpdate({ riderProfile: mode });
  };

  const handleUploadBrandLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Redimensiona para no máximo 256x256 PNG transparente para manter localStorage ultra-leve
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || 128) * scale));
        const targetH = Math.max(1, Math.round((img.height || 128) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const optimizedDataUrl = canvas.toDataURL('image/png');
          saveCustomBrandLogoDataUrl(profile.brandId, optimizedDataUrl);
          setCustomLogosMap(loadCustomBrandLogosMap());
          setLogoStatusMsg(`Logótipo personalizado guardado para ${profile.brand}.`);
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResetBrandLogo = () => {
    removeCustomBrandLogoDataUrl(profile.brandId);
    setCustomLogosMap(loadCustomBrandLogosMap());
    setLogoStatusMsg(`Logótipo original restaurado (public/logos/${profile.brandId}.png).`);
  };

  const blackboxMetadataPreview = useMemo(
    () => JSON.stringify(buildBlackBoxV3BikeMetadata(profile), null, 2),
    [profile]
  );

  return (
    <div className="space-y-5">
      {/* 1. Cartão de Garagem Ativa */}
      <section className="p-4 rounded-2xl bg-[#111722] border-2 border-cyan-500/40 shadow-[0_0_25px_rgba(0,229,255,0.1)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-16 h-16 rounded-2xl bg-[#0A0E14] border-2 flex items-center justify-center shrink-0 p-1.5"
              style={{ borderColor: profile.bikeColorHex }}
            >
              <BrandEmblemSvg
                brandId={profile.brandId}
                color={profile.bikeColorHex}
                customLogoUrl={customLogosMap[profile.brandId] || null}
                className="w-11 h-11"
              />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-[10px] font-black uppercase tracking-wider text-cyan-300">
                  {profile.riderProfile === 'TOURING' ? 'TOURING' : 'URBAN RIDER'}
                </span>
                <span className="text-[11px] font-mono text-slate-400 truncate">
                  BlackBox v3.0
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white truncate mt-0.5">
                {profile.brand} <span className="text-cyan-300">{profile.model}</span>
              </h2>
            </div>
          </div>

          <div className="hidden sm:flex items-center justify-center px-2 py-1 rounded-xl bg-[#0A0E14] border border-slate-800">
            <BikeSilhouetteSvg
              styleId={profile.silhouetteStyle}
              color={profile.bikeColorHex}
              className="w-28 h-14"
            />
          </div>
        </div>

        {/* Barra de Personalização de Logótipo (Pasta public/logos/ + Upload Direto) */}
        <div className="mt-3 pt-3 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
          <input
            ref={logoFileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={handleUploadBrandLogo}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => logoFileInputRef.current?.click()}
              className="min-h-[48px] px-3.5 rounded-xl bg-[#0A0E14] hover:bg-slate-900 border border-cyan-500/50 text-xs font-black text-cyan-300 active:scale-95 transition-all"
            >
              🖼️ Alterar Logótipo ({profile.brand})
            </button>

            {customLogosMap[profile.brandId] && (
              <button
                type="button"
                onClick={handleResetBrandLogo}
                className="min-h-[48px] px-3 rounded-xl bg-[#0A0E14] hover:bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300 active:scale-95 transition-all"
              >
                Repor PNG Base
              </button>
            )}
          </div>

          <span className="text-[11px] font-mono text-slate-400">
            public/logos/{profile.brandId}.png
          </span>
        </div>

        {logoStatusMsg && (
          <p className="mt-2 text-xs font-bold text-emerald-300">{logoStatusMsg}</p>
        )}
      </section>

      {/* 2. Perfil de Condução (URBAN_RIDER vs TOURING) */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            Perfil de Condução &amp; Cálculo de ETA
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Exportado diretamente no campo <span className="font-mono text-slate-200">riderProfile</span> da Caixa Negra.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleSelectRiderProfile('URBAN_RIDER')}
            className={`min-h-[68px] p-3.5 rounded-2xl border-2 text-left transition-all active:scale-[0.98] ${
              profile.riderProfile === 'URBAN_RIDER'
                ? 'bg-cyan-500/15 border-cyan-400 text-white shadow-[0_0_20px_rgba(0,229,255,0.2)]'
                : 'bg-[#0A0E14] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-black tracking-wide">⚡ URBAN RIDER</span>
              {profile.riderProfile === 'URBAN_RIDER' && (
                <span className="px-2 py-0.5 rounded bg-cyan-400 text-[#0A0E14] text-[10px] font-black">
                  ATIVO
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Agilidade em trânsito urbano/suburbano (IC19, A5, Eixo N-S) e ETA dinâmico de mota.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectRiderProfile('TOURING')}
            className={`min-h-[68px] p-3.5 rounded-2xl border-2 text-left transition-all active:scale-[0.98] ${
              profile.riderProfile === 'TOURING'
                ? 'bg-amber-500/15 border-amber-400 text-white shadow-[0_0_20px_rgba(251,191,36,0.2)]'
                : 'bg-[#0A0E14] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-black tracking-wide">🧭 TOURING</span>
              {profile.riderProfile === 'TOURING' && (
                <span className="px-2 py-0.5 rounded bg-amber-400 text-[#0A0E14] text-[10px] font-black">
                  ATIVO
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Condução em expedição com malas laterais/pendura, nacionais e etapas de longa distância.
            </p>
          </button>
        </div>
      </section>

      {/* 3. Grelha Visual de Seleção de Marca */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
              Selecionar Marca do Motociclo
            </h3>
            <p className="text-xs text-slate-400">
              Toca no emblema da marca para carregar os modelos e ícone correspondente.
            </p>
          </div>

          <input
            type="search"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            placeholder="Filtrar marca ou modelo..."
            className="min-h-[48px] px-3.5 rounded-xl bg-[#0A0E14] border border-slate-700 text-xs font-bold text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none sm:w-56"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {filteredBrands.map((item) => {
            const isSelected =
              profile.brandId === item.id ||
              profile.brand.toLowerCase() === item.name.toLowerCase();

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectBrand(item)}
                className={`min-h-[84px] p-2.5 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95 ${
                  isSelected
                    ? 'bg-cyan-500/15 border-cyan-400 text-white shadow-[0_0_20px_rgba(0,229,255,0.22)]'
                    : 'bg-[#0A0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <BrandEmblemSvg
                  brandId={item.id}
                  color={isSelected ? profile.bikeColorHex : item.accentColor}
                  customLogoUrl={customLogosMap[item.id] || null}
                  className="w-9 h-9"
                />
                <span className="text-xs font-black text-center leading-tight line-clamp-1">
                  {item.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Modelo Exato & Sugestões Rápidas */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-3">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
          Marca &amp; Modelo (Registo Caixa Negra)
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Marca
            </label>
            <input
              type="text"
              value={profile.brand}
              onChange={(e) => commitProfileUpdate({ brand: e.target.value })}
              placeholder="Ex.: Yamaha"
              className="w-full min-h-[52px] px-3.5 rounded-xl bg-[#0A0E14] border-2 border-slate-700 text-sm font-black text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Modelo
            </label>
            <input
              type="text"
              value={profile.model}
              onChange={(e) => commitProfileUpdate({ model: e.target.value })}
              placeholder="Ex.: MT-07"
              className="w-full min-h-[52px] px-3.5 rounded-xl bg-[#0A0E14] border-2 border-slate-700 text-sm font-black text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>
        </div>

        {activeBrandCatalog.popularModels.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Modelos Rápidos ({activeBrandCatalog.name})
            </span>
            <div className="flex flex-wrap gap-2">
              {activeBrandCatalog.popularModels.map((modelName) => {
                const isModelActive =
                  profile.model.trim().toLowerCase() === modelName.toLowerCase();
                return (
                  <button
                    key={modelName}
                    type="button"
                    onClick={() => commitProfileUpdate({ model: modelName })}
                    className={`min-h-[48px] px-3.5 rounded-xl border-2 text-xs font-black transition-all active:scale-95 ${
                      isModelActive
                        ? 'bg-emerald-500 border-emerald-300 text-[#0A0E14]'
                        : 'bg-[#0A0E14] border-slate-800 text-slate-200 hover:border-slate-600'
                    }`}
                  >
                    {modelName}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 5. Personalização Visual do Ícone & Cor da Mota */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-4">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
            Personalização do Ícone &amp; Cor no Mapa
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Define a silhueta da mota e o destaque visual no Cockpit e no MotoAtlas Replay.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {SILHOUETTE_OPTIONS.map((sil) => {
            const active = profile.silhouetteStyle === sil.id;
            return (
              <button
                key={sil.id}
                type="button"
                onClick={() => commitProfileUpdate({ silhouetteStyle: sil.id })}
                className={`min-h-[78px] p-2.5 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 transition-all active:scale-95 ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-400 text-white'
                    : 'bg-[#0A0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <BikeSilhouetteSvg
                  styleId={sil.id}
                  color={active ? profile.bikeColorHex : '#94A3B8'}
                  className="w-24 h-11"
                />
                <span className="text-[11px] font-black uppercase tracking-wide">
                  {sil.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Cor Principal do Ícone
          </span>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
            {BIKE_COLOR_SWATCHES.map((swatch) => {
              const selected =
                profile.bikeColorHex.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.id}
                  type="button"
                  onClick={() => commitProfileUpdate({ bikeColorHex: swatch.hex })}
                  aria-label={swatch.label}
                  title={swatch.label}
                  className={`min-h-[52px] rounded-xl border-2 flex items-center justify-center transition-all active:scale-90 ${
                    selected
                      ? 'border-white scale-105 shadow-[0_0_16px_rgba(255,255,255,0.35)]'
                      : 'border-slate-800 opacity-85 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                >
                  {selected && (
                    <span className="w-5 h-5 rounded-full bg-[#0A0E14]/80 text-white font-black text-xs flex items-center justify-center">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Inspeção do Contrato MotoAtlasBlackBoxLog v3.0 */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-2.5">
        <button
          type="button"
          onClick={() => setShowBlackboxJsonPreview((prev) => !prev)}
          className="w-full min-h-[48px] px-3 rounded-xl bg-[#0A0E14] border border-slate-800 flex items-center justify-between text-xs font-extrabold text-slate-300"
        >
          <span>📦 Contrato JSON Caixa Negra (MotoAtlasBlackBoxLog v3.0)</span>
          <span className="text-cyan-400 font-black">
            {showBlackboxJsonPreview ? 'OCULTAR ▲' : 'VER JSON ▼'}
          </span>
        </button>

        {showBlackboxJsonPreview && (
          <pre className="p-3 rounded-xl bg-[#0A0E14] border border-slate-800 font-mono text-[11px] text-emerald-300 overflow-x-auto">
            {blackboxMetadataPreview}
          </pre>
        )}
      </section>
    </div>
  );
};

export default BikeProfileTab;
