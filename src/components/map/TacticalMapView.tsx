import React, { useEffect, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { RadarSINCRO } from '../../data/radaresPT';
import type { PontoNegroANSR } from '../../data/pontosNegrosPT';
import type { IncidenteTransito } from '../../services/trafficService';

export type EstiloMapaTatico = 'noite' | 'dia' | 'carta_militar';
export type PerspetivaMapaTatico = '2d' | '3d_simples' | 'bird_view' | 'carta_militar';

export interface TacticalMapViewProps {
  lat: number | null;
  lng: number | null;
  rumoGraus: number;
  velocidadeKmh: number;
  seguirPosicao: boolean;
  onDesativarSeguimento?: () => void;
  estiloMapa: EstiloMapaTatico;
  perspetivaMapa: PerspetivaMapaTatico;
  radares: RadarSINCRO[];
  pontosNegros: PontoNegroANSR[];
  incidentes: IncidenteTransito[];
  coordenadasRotaAtiva?: Array<[number, number]>;
  coordenadasDestaqueManobra?: Array<[number, number]>;
  pmtilesUrl?: string | null;
  bottomInsetPx?: number;
  onLongPressMapa?: (coords: { lat: number; lng: number }) => void;
}

const CENTRO_PORTUGAL_PADRAO: [number, number] = [-9.142685, 38.736946]; // Lisboa

let pmtilesProtocolRegistado = false;

function garantirProtocoloPMTiles(): void {
  if (pmtilesProtocolRegistado) return;
  try {
    const protocol = new Protocol();
    maplibregl.addProtocol('pmtiles', protocol.tile);
    pmtilesProtocolRegistado = true;
  } catch {
    // já registado
  }
}

function construirEstiloMapa(
  estilo: EstiloMapaTatico,
  pmtilesUrl?: string | null
): StyleSpecification {
  if (pmtilesUrl) {
    return {
      version: 8,
      sources: {
        protomaps: {
          type: 'vector',
          url: `pmtiles://${pmtilesUrl}`,
          attribution: '© OpenStreetMap / Protomaps Offline',
        },
      },
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: {
            'background-color':
              estilo === 'noite'
                ? '#0B0F14'
                : estilo === 'carta_militar'
                ? '#E6E2D3'
                : '#F1F5F9',
          },
        },
        {
          id: 'water',
          type: 'fill',
          source: 'protomaps',
          'source-layer': 'water',
          paint: {
            'fill-color':
              estilo === 'noite'
                ? '#0F2234'
                : estilo === 'carta_militar'
                ? '#9CC0D0'
                : '#BAE6FD',
          },
        },
        {
          id: 'landuse',
          type: 'fill',
          source: 'protomaps',
          'source-layer': 'landuse',
          paint: {
            'fill-color':
              estilo === 'noite'
                ? '#101820'
                : estilo === 'carta_militar'
                ? '#D4DCB8'
                : '#E2E8F0',
            'fill-opacity': 0.5,
          },
        },
        {
          id: 'roads-minor',
          type: 'line',
          source: 'protomaps',
          'source-layer': 'roads',
          paint: {
            'line-color':
              estilo === 'noite'
                ? '#283545'
                : estilo === 'carta_militar'
                ? '#8C7A5B'
                : '#CBD5E1',
            'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 15, 4],
          },
        },
        {
          id: 'roads-major',
          type: 'line',
          source: 'protomaps',
          'source-layer': 'roads',
          filter: ['in', 'pmap:kind', 'highway', 'major_road'],
          paint: {
            'line-color':
              estilo === 'noite'
                ? '#F59E0B'
                : estilo === 'carta_militar'
                ? '#B91C1C'
                : '#F97316',
            'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.5, 15, 6],
          },
        },
      ],
    };
  }

  const tileUrls =
    estilo === 'noite'
      ? [
          'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
          'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
          'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        ]
      : estilo === 'carta_militar'
      ? [
          'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
          'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
          'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
        ]
      : [
          'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
          'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
          'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        ];

  return {
    version: 8,
    sources: {
      'raster-base': {
        type: 'raster',
        tiles: tileUrls,
        tileSize: 256,
        attribution:
          estilo === 'carta_militar'
            ? '© OpenTopoMap / SRTM'
            : '© OpenStreetMap & CARTO',
      },
    },
    layers: [
      {
        id: 'background-base',
        type: 'background',
        paint: {
          'background-color': estilo === 'noite' ? '#0B0F14' : '#E2E8F0',
        },
      },
      {
        id: 'raster-layer',
        type: 'raster',
        source: 'raster-base',
        paint: {
          'raster-opacity': 1,
          'raster-saturation': estilo === 'carta_militar' ? -0.15 : 0,
        },
      },
    ],
  };
}

function obterPitchEZoomPorPerspetiva(
  perspetiva: PerspetivaMapaTatico,
  velocidadeKmh: number
): { pitch: number; zoom: number } {
  switch (perspetiva) {
    case '2d':
      return { pitch: 0, zoom: 15.2 };
    case 'carta_militar':
      return { pitch: 0, zoom: 13.8 };
    case 'bird_view':
      return { pitch: 58, zoom: velocidadeKmh > 85 ? 14.8 : 16.0 };
    case '3d_simples':
    default:
      return { pitch: 46, zoom: velocidadeKmh > 90 ? 15.0 : 16.2 };
  }
}

function calcularPaddingPerspetiva(
  perspetiva: PerspetivaMapaTatico,
  viewportHeight: number,
  bottomInsetPx: number
): maplibregl.PaddingOptions {
  const vh = Math.max(320, viewportHeight || 667);
  const bottom = Math.max(24, Math.round(bottomInsetPx));

  if (perspetiva === '3d_simples' || perspetiva === 'bird_view') {
    const minArrowY = Math.round(vh * 0.70);
    const maxArrowY = Math.round(vh * 0.75);
    const targetArrowY = Math.max(minArrowY, Math.min(maxArrowY, vh - bottom - 28));
    const top = Math.max(56, Math.round(2 * targetArrowY - vh + bottom));
    return { top, bottom, left: 0, right: 0 };
  }

  return { top: 56, bottom, left: 0, right: 0 };
}

/**
 * Cria o marcador vetorial estilo Waze compatível com Safari iOS 15.8.8:
 * - Sem CSS 3D (sem perspective, preserve-3d, rotateX ou translateZ) para evitar clipping WebKit.
 * - Chevron de cantos arredondados em ciano luminoso (#22D3EE), borda branca espessa (#FFFFFF),
 *   extrusão inferior 3D (#0284C7) e halo circular translúcido suave por baixo.
 */
function criarElementoSetaMotociclistaWaze(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'motoatlas-puck';
  el.style.width = '72px';
  el.style.height = '72px';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.pointerEvents = 'none';
  el.innerHTML = `
    <div style="
      position: relative;
      width: 68px;
      height: 68px;
      border-radius: 9999px;
      background: radial-gradient(circle, rgba(34, 211, 238, 0.34) 0%, rgba(2, 132, 199, 0.16) 54%, rgba(34, 211, 238, 0) 76%);
      box-shadow: 0 0 22px rgba(34, 211, 238, 0.42);
      display: flex;
      align-items: center;
      justify-content: center;
    ">
      <svg width="54" height="54" viewBox="0 0 64 64" fill="none" style="overflow: visible;">
        <!-- Sombra projetada suave no pavimento -->
        <ellipse cx="32" cy="43" rx="18" ry="9" fill="rgba(2, 6, 23, 0.46)" />
        <!-- Base / Extrusão inferior de profundidade 3D (#0284C7) -->
        <path
          d="M28.4 13.8 C30.0 10.7 34.0 10.7 35.6 13.8 L51.2 44.6 C52.9 48.0 49.4 51.6 45.8 50.1 L33.7 45.0 C32.6 44.5 31.4 44.5 30.3 45.0 L18.2 50.1 C14.6 51.6 11.1 48.0 12.8 44.6 Z"
          fill="#0284C7"
          stroke="#0369A1"
          stroke-width="2.2"
          stroke-linejoin="round"
        />
        <!-- Corpo principal do chevron arredondado (#22D3EE) com borda branca espessa (#FFFFFF) -->
        <path
          d="M28.4 8.6 C30.0 5.5 34.0 5.5 35.6 8.6 L51.2 39.4 C52.9 42.8 49.4 46.4 45.8 44.9 L33.7 39.8 C32.6 39.3 31.4 39.3 30.3 39.8 L18.2 44.9 C14.6 46.4 11.1 42.8 12.8 39.4 Z"
          fill="#22D3EE"
          stroke="#FFFFFF"
          stroke-width="3.2"
          stroke-linejoin="round"
        />
        <!-- Realce especular sutil na face esquerda -->
        <path
          d="M32.0 8.8 L16.2 40.2 L32.0 34.6 Z"
          fill="#67E8F9"
          opacity="0.45"
        />
      </svg>
    </div>
  `;
  return el;
}

export const TacticalMapView: React.FC<TacticalMapViewProps> = ({
  lat,
  lng,
  rumoGraus,
  velocidadeKmh,
  seguirPosicao,
  onDesativarSeguimento,
  estiloMapa,
  perspetivaMapa,
  radares,
  pontosNegros,
  incidentes,
  coordenadasRotaAtiva,
  coordenadasDestaqueManobra,
  pmtilesUrl,
  bottomInsetPx = 155,
  onLongPressMapa,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const motoMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [mapaPronto, setMapaPronto] = useState(false);
  const perspetivaRef = useRef<PerspetivaMapaTatico>(perspetivaMapa);
  perspetivaRef.current = perspetivaMapa;
  const bottomInsetRef = useRef<number>(bottomInsetPx);
  bottomInsetRef.current = bottomInsetPx;

  const dadosRef = useRef({
    radares,
    pontosNegros,
    incidentes,
    coordenadasRotaAtiva,
    coordenadasDestaqueManobra,
  });
  dadosRef.current = {
    radares,
    pontosNegros,
    incidentes,
    coordenadasRotaAtiva,
    coordenadasDestaqueManobra,
  };

  const sincronizarCamadasTaticas = (map: maplibregl.Map) => {
    const {
      radares: radList,
      pontosNegros: pnList,
      incidentes: incList,
      coordenadasRotaAtiva: rotaCoords,
    } = dadosRef.current;

    const rotaGeoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features:
        rotaCoords && rotaCoords.length > 1
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: rotaCoords,
                },
              },
            ]
          : [],
    };

    if (!map.getSource('rota-ativa')) {
      map.addSource('rota-ativa', { type: 'geojson', data: rotaGeoJson });
      map.addLayer({
        id: 'rota-ativa-borda',
        type: 'line',
        source: 'rota-ativa',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#064E3B', 'line-width': 11, 'line-opacity': 0.85 },
      });
      map.addLayer({
        id: 'rota-ativa-linha',
        type: 'line',
        source: 'rota-ativa',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#10B981', 'line-width': 6, 'line-opacity': 0.95 },
      });
    } else {
      (map.getSource('rota-ativa') as GeoJSONSource).setData(rotaGeoJson);
    }

    const manobraCoords = dadosRef.current.coordenadasDestaqueManobra;
    const manobraGeoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features:
        manobraCoords && manobraCoords.length > 1
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: manobraCoords,
                },
              },
            ]
          : [],
    };

    if (!map.getSource('manobra-destaque')) {
      map.addSource('manobra-destaque', { type: 'geojson', data: manobraGeoJson });
      map.addLayer({
        id: 'manobra-destaque-glow',
        type: 'line',
        source: 'manobra-destaque',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#FACC15', 'line-width': 16, 'line-opacity': 0.48, 'line-blur': 3 },
      });
      map.addLayer({
        id: 'manobra-destaque-core',
        type: 'line',
        source: 'manobra-destaque',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 8, 'line-opacity': 0.98 },
      });
    } else {
      (map.getSource('manobra-destaque') as GeoJSONSource).setData(manobraGeoJson);
    }

    const pnGeoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: pnList.map((pn) => ({
        type: 'Feature',
        properties: { id: pn.id, via: pn.via },
        geometry: { type: 'Point', coordinates: [pn.lng, pn.lat] },
      })),
    };

    if (!map.getSource('pontos-negros')) {
      map.addSource('pontos-negros', { type: 'geojson', data: pnGeoJson });
      map.addLayer({
        id: 'pontos-negros-halo',
        type: 'circle',
        source: 'pontos-negros',
        paint: {
          'circle-radius': 14,
          'circle-color': '#F59E0B',
          'circle-opacity': 0.28,
        },
      });
      map.addLayer({
        id: 'pontos-negros-core',
        type: 'circle',
        source: 'pontos-negros',
        paint: {
          'circle-radius': 6,
          'circle-color': '#F59E0B',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#0E1318',
        },
      });
    } else {
      (map.getSource('pontos-negros') as GeoJSONSource).setData(pnGeoJson);
    }

    const radGeoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: radList.map((r) => ({
        type: 'Feature',
        properties: { id: r.id, limite: r.limiteKmh, tipo: r.tipo },
        geometry: { type: 'Point', coordinates: [r.lng, r.lat] },
      })),
    };

    if (!map.getSource('radares-ativos')) {
      map.addSource('radares-ativos', { type: 'geojson', data: radGeoJson });
      map.addLayer({
        id: 'radares-halo',
        type: 'circle',
        source: 'radares-ativos',
        paint: {
          'circle-radius': 13,
          'circle-color': '#EF4444',
          'circle-opacity': 0.3,
        },
      });
      map.addLayer({
        id: 'radares-core',
        type: 'circle',
        source: 'radares-ativos',
        paint: {
          'circle-radius': 6.5,
          'circle-color': '#EF4444',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FFFFFF',
        },
      });
    } else {
      (map.getSource('radares-ativos') as GeoJSONSource).setData(radGeoJson);
    }

    const incGeoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: incList.map((inc) => ({
        type: 'Feature',
        properties: { id: inc.id, titulo: inc.titulo },
        geometry: { type: 'Point', coordinates: [inc.lng, inc.lat] },
      })),
    };

    if (!map.getSource('incidentes-live')) {
      map.addSource('incidentes-live', { type: 'geojson', data: incGeoJson });
      map.addLayer({
        id: 'incidentes-core',
        type: 'circle',
        source: 'incidentes-live',
        paint: {
          'circle-radius': 7,
          'circle-color': '#A855F7',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FFFFFF',
        },
      });
    } else {
      (map.getSource('incidentes-live') as GeoJSONSource).setData(incGeoJson);
    }
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    garantirProtocoloPMTiles();

    const estiloInicial =
      perspetivaMapa === 'carta_militar' ? 'carta_militar' : estiloMapa;
    const { pitch: pitchInicial, zoom: zoomInicial } = obterPitchEZoomPorPerspetiva(
      perspetivaMapa,
      velocidadeKmh
    );

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: construirEstiloMapa(estiloInicial, pmtilesUrl),
      center:
        typeof lat === 'number' && typeof lng === 'number'
          ? [lng, lat]
          : CENTRO_PORTUGAL_PADRAO,
      zoom: zoomInicial,
      pitch: pitchInicial,
      bearing: perspetivaMapa === '2d' || perspetivaMapa === 'carta_militar' ? 0 : rumoGraus,
      attributionControl: false,
      dragRotate: true,
      touchPitch: true,
    });

    const aplicarPaddingAtual = () => {
      const vh = containerRef.current?.clientHeight || window.innerHeight;
      map.setPadding(
        calcularPaddingPerspetiva(perspetivaRef.current, vh, bottomInsetRef.current)
      );
    };

    aplicarPaddingAtual();

    map.on('load', () => {
      aplicarPaddingAtual();
      sincronizarCamadasTaticas(map);
      setMapaPronto(true);
    });

    map.on('style.load', () => {
      sincronizarCamadasTaticas(map);
    });

    map.on('dragstart', () => {
      onDesativarSeguimento?.();
    });

    window.addEventListener('resize', aplicarPaddingAtual);
    window.addEventListener('orientationchange', aplicarPaddingAtual);

    let pressTimer: number | null = null;
    map.on('mousedown', (e) => {
      pressTimer = window.setTimeout(() => {
        onLongPressMapa?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      }, 700);
    });
    map.on('mouseup', () => {
      if (pressTimer) window.clearTimeout(pressTimer);
    });
    map.on('touchstart', (e) => {
      if (e.points.length === 1) {
        pressTimer = window.setTimeout(() => {
          onLongPressMapa?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        }, 700);
      }
    });
    map.on('touchend', () => {
      if (pressTimer) window.clearTimeout(pressTimer);
    });
    map.on('touchmove', () => {
      if (pressTimer) window.clearTimeout(pressTimer);
    });

    // Compatível com Safari iOS 15.8.8: pitchAlignment 'viewport' evita clipping 3D WebKit
    const elMoto = criarElementoSetaMotociclistaWaze();
    const marker = new maplibregl.Marker({
      element: elMoto,
      rotationAlignment: 'map',
      pitchAlignment: 'viewport',
      anchor: 'center',
    })
      .setLngLat(
        typeof lat === 'number' && typeof lng === 'number'
          ? [lng, lat]
          : CENTRO_PORTUGAL_PADRAO
      )
      .setRotation(rumoGraus)
      .addTo(map);

    mapRef.current = map;
    motoMarkerRef.current = marker;

    return () => {
      window.removeEventListener('resize', aplicarPaddingAtual);
      window.removeEventListener('orientationchange', aplicarPaddingAtual);
      marker.remove();
      map.remove();
      mapRef.current = null;
      motoMarkerRef.current = null;
      setMapaPronto(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const estiloEfetivo =
      perspetivaMapa === 'carta_militar' ? 'carta_militar' : estiloMapa;
    map.setStyle(construirEstiloMapa(estiloEfetivo, pmtilesUrl));
  }, [estiloMapa, perspetivaMapa, pmtilesUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapaPronto) return;
    if (map.isStyleLoaded()) {
      sincronizarCamadasTaticas(map);
    }
  }, [mapaPronto, radares, pontosNegros, incidentes, coordenadasRotaAtiva, coordenadasDestaqueManobra]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = motoMarkerRef.current;
    if (!map || !marker) return;
    if (typeof lat !== 'number' || typeof lng !== 'number') return;

    marker.setLngLat([lng, lat]);
    marker.setRotation(rumoGraus);

    const vh = containerRef.current?.clientHeight || window.innerHeight;
    const padding = calcularPaddingPerspetiva(perspetivaMapa, vh, bottomInsetPx);

    if (seguirPosicao) {
      const { pitch, zoom } = obterPitchEZoomPorPerspetiva(
        perspetivaMapa,
        velocidadeKmh
      );
      const bearingAlvo =
        perspetivaMapa === '2d' || perspetivaMapa === 'carta_militar'
          ? 0
          : rumoGraus;

      map.setPadding(padding);
      map.easeTo({
        center: [lng, lat],
        bearing: bearingAlvo,
        pitch: pitch,
        zoom,
        padding,
        duration: 520,
        easing: (t) => t,
      });
    }
  }, [lat, lng, rumoGraus, velocidadeKmh, seguirPosicao, perspetivaMapa, bottomInsetPx]);

  return (
    <div className="relative w-full h-full bg-[#0B0F14] select-none overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
};
