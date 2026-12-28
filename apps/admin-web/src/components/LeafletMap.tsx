import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    L?: any;
  }
}

interface LeafletMapProps {
  latitude: number;
  longitude: number;
  zoom?: number;
  height?: string;
  markers?: Array<{ lat: number; lng: number; label: string; color?: string }>;
  onSelect?: (lat: number, lng: number) => void;
}

export function LeafletMap({ latitude, longitude, zoom = 14, height = '280px', markers = [], onSelect }: LeafletMapProps) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);

  useEffect(() => {
    const L = window.L;
    if (!L || !ref.current) return;
    if (!mapRef.current) {
      mapRef.current = L.map(ref.current).setView([latitude, longitude], zoom);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap',
      }).addTo(mapRef.current);
      layerRef.current = L.layerGroup().addTo(mapRef.current);

      if (onSelect) {
        mapRef.current.on('click', (e: any) => {
          onSelect(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
        });
      }
    }
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const L = window.L;
    if (!L || !mapRef.current || !layerRef.current) return;
    mapRef.current.setView([latitude, longitude], mapRef.current.getZoom());
    layerRef.current.clearLayers();
    if (markers.length > 0) {
      markers.forEach((m) => {
        L.marker([m.lat, m.lng]).bindPopup(m.label).addTo(layerRef.current);
      });
    } else {
      L.marker([latitude, longitude]).bindPopup(`Pin: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`).addTo(layerRef.current);
    }
  }, [latitude, longitude, JSON.stringify(markers)]);

  return <div ref={ref} style={{ height }} className="w-full rounded-xl border border-slate-200 overflow-hidden z-0" />;
}
