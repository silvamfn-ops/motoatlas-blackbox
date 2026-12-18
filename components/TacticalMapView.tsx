import React, { useEffect, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { RadarSINCRO } from '../data/radaresPT';
import type { PontoNegroANSR } from '../data/pontosNegrosPT';
import type { IncidenteTransito } from '../services/trafficService';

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
  pmtilesUrl?: string | null;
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
      return { pitch: 62, zoom: velocidadeKmh > 85 ? 14.5 : 15.8 };
    case '3d_simples':
    default:
      return { pitch: 48, zoom: velocidadeKmh > 90 ? 14.8 : 16.0 };
  }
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
  pmtilesUrl,
  onLongPressMapa,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const motoMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [mapaPronto, setMapaPronto] = useState(false);

  const dadosRef = useRef({
    radares,
    pontosNegros,
    incidentes,
    coordenadasRotaAtiva,
  });
  dadosRef.current = { radares, pontosNegros, incidentes, coordenadasRotaAtiva };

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

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: construirEstiloMapa(estiloInicial, pmtilesUrl),
      center:
        typeof lat === 'number' && typeof lng === 'number'
          ? [lng, lat]
          : CENTRO_PORTUGAL_PADRAO,
      zoom: 15.2,
      pitch: 45,
      bearing: 0,
      attributionControl: false,
      dragRotate: true,
      touchPitch: true,
    });

    map.on('load', () => {
      sincronizarCamadasTaticas(map);
      setMapaPronto(true);
    });

    map.on('style.load', () => {
      sincronizarCamadasTaticas(map);
    });

    map.on('dragstart', () => {
      onDesativarSeguimento?.();
    });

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

    const elMoto = document.createElement('div');
    elMoto.className = 'motoatlas-puck';
    elMoto.innerHTML = `
      <div style="
        width: 44px;
        height: 44px;
        border-radius: 9999px;
        background: rgba(16, 185, 129, 0.22);
        border: 2px solid #10B981;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 0 18px rgba(16, 185, 129, 0.65);
      ">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M12 2L20 20L12 16L4 20L12 2Z" fill="#10B981" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
        </svg>
      </div>
    `;

    const marker = new maplibregl.Marker({
      element: elMoto,
      rotationAlignment: 'map',
      pitchAlignment: 'map',
    })
      .setLngLat(
        typeof lat === 'number' && typeof lng === 'number'
          ? [lng, lat]
          : CENTRO_PORTUGAL_PADRAO
      )
      .addTo(map);

    mapRef.current = map;
    motoMarkerRef.current = marker;

    return () => {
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
  }, [mapaPronto, radares, pontosNegros, incidentes, coordenadasRotaAtiva]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = motoMarkerRef.current;
    if (!map || !marker) return;
    if (typeof lat !== 'number' || typeof lng !== 'number') return;

    marker.setLngLat([lng, lat]);
    marker.setRotation(rumoGraus);

    if (seguirPosicao) {
      const { pitch, zoom } = obterPitchEZoomPorPerspetiva(
        perspetivaMapa,
        velocidadeKmh
      );
      const bearingAlvo =
        perspetivaMapa === '2d' || perspetivaMapa === 'carta_militar'
          ? 0
          : rumoGraus;

      map.easeTo({
        center: [lng, lat],
        bearing: bearingAlvo,
        pitch,
        zoom,
        duration: 650,
        easing: (t) => t,
      });
    }
  }, [lat, lng, rumoGraus, velocidadeKmh, seguirPosicao, perspetivaMapa]);

  return (
    <div className="relative w-full h-full bg-[#0B0F14] select-none overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
};
