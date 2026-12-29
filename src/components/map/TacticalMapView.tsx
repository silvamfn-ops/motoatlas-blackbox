import React, { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { telemetryBus } from '../../store/telemetryBus';
import { useRideStore } from '../../store/rideStore';

export const TacticalMapView: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const activeRoute = useRideStore((s) => s.activeRoute);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initial = telemetryBus.getLatest();
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources: {
          openmaptiles: {
            type: 'vector',
            url: 'https://tiles.openfreemap.org/planet',
            attribution: '© OpenFreeMap © OpenStreetMap',
          },
        },
        layers: [
          {
            id: 'background',
            type: 'background',
            paint: { 'background-color': '#090d16' },
          },
          {
            id: 'water',
            type: 'fill',
            source: 'openmaptiles',
            'source-layer': 'water',
            paint: { 'fill-color': '#0f172a' },
          },
          {
            id: 'landuse-park',
            type: 'fill',
            source: 'openmaptiles',
            'source-layer': 'park',
            paint: { 'fill-color': '#0b1918', 'fill-opacity': 0.6 },
          },
          {
            id: 'roads-minor',
            type: 'line',
            source: 'openmaptiles',
            'source-layer': 'transportation',
            filter: ['in', 'class', 'minor', 'service', 'track', 'street'],
            paint: {
              'line-color': '#1e293b',
              'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 4],
            },
          },
          {
            id: 'roads-secondary',
            type: 'line',
            source: 'openmaptiles',
            'source-layer': 'transportation',
            filter: ['in', 'class', 'secondary', 'tertiary'],
            paint: {
              'line-color': '#334155',
              'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 16, 6],
            },
          },
          {
            id: 'roads-primary',
            type: 'line',
            source: 'openmaptiles',
            'source-layer': 'transportation',
            filter: ['in', 'class', 'primary', 'trunk', 'motorway'],
            paint: {
              'line-color': '#475569',
              'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2, 16, 8],
            },
          },
          {
            id: 'road-labels',
            type: 'symbol',
            source: 'openmaptiles',
            'source-layer': 'transportation_name',
            layout: {
              'symbol-placement': 'line',
              'text-field': ['get', 'name'],
              'text-font': ['Noto Sans Regular'],
              'text-size': 11,
            },
            paint: {
              'text-color': '#94a3b8',
              'text-halo-color': '#090d16',
              'text-halo-width': 1.5,
            },
          },
          {
            id: 'place-labels',
            type: 'symbol',
            source: 'openmaptiles',
            'source-layer': 'place',
            layout: {
              'text-field': ['get', 'name'],
              'text-font': ['Noto Sans Bold'],
              'text-size': 13,
            },
            paint: {
              'text-color': '#cbd5e1',
              'text-halo-color': '#090d16',
              'text-halo-width': 2,
            },
          },
        ],
      },
      center: [initial.lon, initial.lat],
      zoom: 16,
      pitch: 52,
      bearing: initial.heading,
      attributionControl: false,
    });

    const el = document.createElement('div');
    el.className =
      'w-6 h-6 rounded-full bg-cyan-400 border-4 border-slate-950 shadow-[0_0_16px_#22d3ee]';

    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([initial.lon, initial.lat])
      .addTo(map);

    mapRef.current = map;
    markerRef.current = marker;

    // Câmara desacoplada do React para 60fps fluidos no iPhone 7 Plus
    const unsub = telemetryBus.subscribe((frame) => {
      if (!mapRef.current || !markerRef.current) return;
      const lngLat: [number, number] = [frame.snappedLon, frame.snappedLat];
      markerRef.current.setLngLat(lngLat);
      mapRef.current.easeTo({
        center: lngLat,
        bearing: frame.heading,
        duration: 850,
        easing: (t) => t,
      });
    }, 250);

    return () => {
      unsub();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const drawRoute = () => {
      if (map.getLayer('active-route-line')) map.removeLayer('active-route-line');
      if (map.getSource('active-route')) map.removeSource('active-route');

      if (!activeRoute || activeRoute.polyline.length < 2) return;

      map.addSource('active-route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: activeRoute.polyline.map((c) => [c.lon, c.lat]),
          },
        },
      });

      map.addLayer({
        id: 'active-route-line',
        type: 'line',
        source: 'active-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#22d3ee',
          'line-width': 7,
          'line-opacity': 0.9,
        },
      });
    };

    if (map.isStyleLoaded()) {
      drawRoute();
    } else {
      map.once('load', drawRoute);
    }
  }, [activeRoute]);

  return <div ref={containerRef} className="h-full w-full" />;
};
