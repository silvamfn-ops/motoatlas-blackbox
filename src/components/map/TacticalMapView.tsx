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
        sources: {
          osmDark: {
            type: 'raster',
            tiles: ['https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap © CARTO',
          },
        },
        layers: [
          {
            id: 'osm-dark-layer',
            type: 'raster',
            source: 'osmDark',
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
