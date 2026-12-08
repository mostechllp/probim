import { useEffect, useRef } from 'react';
import L from 'leaflet';

// Fix default marker icons
delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// ✅ Helper: safely coerce any value to a finite number
const toNum = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

const MapView = ({ latitude, longitude, address }) => {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);

  const lat = toNum(latitude);
  const lng = toNum(longitude);

  useEffect(() => {
    // ✅ Guard: only run when both coords are valid numbers
    if (lat === null || lng === null) return;
    if (!mapContainerRef.current) return;

    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current).setView([lat, lng], 15);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
      }).addTo(mapRef.current);
    }

    mapRef.current.setView([lat, lng], 15);

    if (markerRef.current) {
      markerRef.current.remove();
    }

    markerRef.current = L.marker([lat, lng])
      .addTo(mapRef.current)
      .bindPopup(address || 'Your location')
      .openPopup();

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [lat, lng, address]);

  // ✅ Render fallback when coords are invalid
  if (lat === null || lng === null) {
    return (
      <div
        style={{ height: '300px', width: '100%', borderRadius: '8px' }}
        className="mt-4 flex items-center justify-center bg-gray-100 dark:bg-gray-800 text-gray-500 text-sm"
      >
        <i className="fas fa-map-marker-slash mr-2"></i>
        Location coordinates unavailable
      </div>
    );
  }

  return (
    <div
      ref={mapContainerRef}
      style={{ height: '300px', width: '100%', borderRadius: '8px' }}
      className="mt-4"
    />
  );
};

export default MapView;