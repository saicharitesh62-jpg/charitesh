import React, { useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMapView,
  useMap,
} from '@vis.gl/react-google-maps';
import { Crosshair, Maximize2, StopCircle, MapPin } from 'lucide-react';
import type { LocationCoords } from '../types/tracker';
import { formatCoords, formatCountdown, formatRelativeTime } from '../lib/storage';

export interface LiveMapPin {
  id: string;
  label: string;
  phone?: string;
  lat: number;
  lng: number;
  accuracy: number;
  address: string;
  updatedAt: number;
  expiresAtMs?: number;
  isSelf?: boolean;
}

interface GoogleLiveMapProps {
  pins: LiveMapPin[];
  focusedPinId: string | null;
  myActiveSessionExpiresAt?: number | null;
  now: number;
  isLocating: boolean;
  onSelectPin: (id: string | null) => void;
  onLocateMe: () => void;
  onStopMySharing: () => void;
}

const TIRUPATI_CENTER = { lat: 13.6288, lng: 79.4192 };
const SRIKALAHASTI_CENTER = { lat: 13.7498, lng: 79.6984 };
const DISTRICT_CENTER = { lat: 13.68, lng: 79.53 };

function MapController({
  pins,
  focusedPinId,
  regionTarget,
}: {
  pins: LiveMapPin[];
  focusedPinId: string | null;
  regionTarget: { lat: number; lng: number; zoom: number; key: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !focusedPinId) return;
    const match = pins.find((p) => p.id === focusedPinId);
    if (!match) return;
    map.panTo({ lat: match.lat, lng: match.lng });
    map.setZoom(14);
  }, [map, focusedPinId, pins]);

  useEffect(() => {
    if (!map || !regionTarget) return;
    map.panTo({ lat: regionTarget.lat, lng: regionTarget.lng });
    map.setZoom(regionTarget.zoom);
  }, [map, regionTarget]);

  return null;
}

function PinBubble({
  label,
  isSelf,
  isExpiringSoon,
}: {
  label: string;
  isSelf?: boolean;
  isExpiringSoon?: boolean;
}) {
  const initials = label
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const bg = isSelf ? 'bg-blue-600' : isExpiringSoon ? 'bg-amber-600' : 'bg-sky-700';
  const arrowColor = isSelf
    ? 'border-t-blue-600'
    : isExpiringSoon
    ? 'border-t-amber-600'
    : 'border-t-sky-700';

  return (
    <div className="flex flex-col items-center cursor-pointer select-none">
      <div
        className={`w-10 h-10 rounded-full ${bg} border-[3px] border-white shadow-lg flex items-center justify-center text-white text-xs font-bold tracking-tight`}
      >
        {initials || 'FP'}
      </div>
      <div
        className={`w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] ${arrowColor} -mt-0.5`}
      />
    </div>
  );
}

export function GoogleLiveMap({
  pins,
  focusedPinId,
  myActiveSessionExpiresAt,
  now,
  isLocating,
  onSelectPin,
  onLocateMe,
  onStopMySharing,
}: GoogleLiveMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [regionTarget, setRegionTarget] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    key: number;
  } | null>(null);

  const activePin = focusedPinId ? pins.find((p) => p.id === focusedPinId) ?? null : null;

  const handleFitPins = () => {
    if (pins.length === 0) {
      setRegionTarget({ ...DISTRICT_CENTER, zoom: 11, key: Date.now() });
      return;
    }
    if (pins.length === 1) {
      setRegionTarget({ lat: pins[0].lat, lng: pins[0].lng, zoom: 14, key: Date.now() });
      return;
    }
    const avgLat = pins.reduce((s, p) => s + p.lat, 0) / pins.length;
    const avgLng = pins.reduce((s, p) => s + p.lng, 0) / pins.length;
    setRegionTarget({ lat: avgLat, lng: avgLng, zoom: 11, key: Date.now() });
  };

  if (!apiKey) {
    return (
      <div className="w-full h-full min-h-[420px] rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-8 text-center space-y-2">
        <MapPin className="w-8 h-8 text-slate-400" aria-hidden="true" />
        <p className="text-sm font-bold text-slate-900">Google Maps API key missing</p>
        <p className="text-xs text-slate-600 max-w-sm">
          Set <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span> to render live locations on Google Maps.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full min-h-[440px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <APIProvider apiKey={apiKey} language="en" region="IN">
        <GoogleMapView
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={DISTRICT_CENTER}
          defaultZoom={11}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          style={{ width: '100%', height: '100%' }}
        >
          <MapController pins={pins} focusedPinId={focusedPinId} regionTarget={regionTarget} />

          {pins.map((pin) => {
            const isExpiringSoon =
              !pin.isSelf && pin.expiresAtMs ? pin.expiresAtMs - now <= 5 * 60_000 : false;
            return (
              <AdvancedMarker
                key={pin.id}
                position={{ lat: pin.lat, lng: pin.lng }}
                title={pin.label}
                onClick={() => onSelectPin(pin.id)}
              >
                <PinBubble label={pin.label} isSelf={pin.isSelf} isExpiringSoon={isExpiringSoon} />
              </AdvancedMarker>
            );
          })}

          {activePin && (
            <InfoWindow
              position={{ lat: activePin.lat, lng: activePin.lng }}
              pixelOffset={[0, -46]}
              onCloseClick={() => onSelectPin(null)}
            >
              <div className="min-w-[210px] p-1 space-y-1 text-slate-900">
                <div className="text-sm font-bold">{activePin.label}</div>
                <div
                  className={`text-xs font-semibold ${
                    activePin.isSelf
                      ? 'text-blue-700'
                      : activePin.expiresAtMs && activePin.expiresAtMs - now <= 5 * 60_000
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {activePin.isSelf
                    ? 'Your GPS position'
                    : activePin.expiresAtMs
                    ? `Live · ${formatCountdown(activePin.expiresAtMs, now)} left`
                    : 'Live shared location'}
                </div>
                <p className="text-xs text-slate-700 leading-snug">{activePin.address}</p>
                <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {formatCoords(activePin.lat, activePin.lng)}
                </p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  Updated {formatRelativeTime(activePin.updatedAt)} · ±{Math.round(activePin.accuracy)}m
                </p>
              </div>
            </InfoWindow>
          )}
        </GoogleMapView>
      </APIProvider>

      {/* Top-right quick controls */}
      <div className="absolute top-3.5 right-3.5 z-10 flex items-center gap-1.5 flex-wrap justify-end max-w-[calc(100%-28px)]">
        <button
          type="button"
          onClick={() => setRegionTarget({ ...TIRUPATI_CENTER, zoom: 13, key: Date.now() })}
          className="px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Tirupati
        </button>
        <button
          type="button"
          onClick={() => setRegionTarget({ ...SRIKALAHASTI_CENTER, zoom: 13, key: Date.now() })}
          className="px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Srikalahasti
        </button>
        <button
          type="button"
          onClick={handleFitPins}
          className="px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Fit Pins</span>
        </button>
        <button
          type="button"
          onClick={onLocateMe}
          disabled={isLocating}
          className="px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isLocating ? 'Locating…' : 'My GPS'}</span>
        </button>
      </div>

      {/* Top-left active session quick-stop bar */}
      {myActiveSessionExpiresAt && myActiveSessionExpiresAt > now && (
        <div className="absolute top-3.5 left-3.5 z-10 flex items-center gap-3 px-3.5 py-2 rounded-lg bg-white/95 backdrop-blur-sm border border-blue-200 shadow-sm">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">Sharing live</span>
            <span className="text-xs text-slate-400" aria-hidden="true">·</span>
            <span className="font-mono text-xs font-medium text-blue-700 tabular-nums shrink-0">
              {formatCountdown(myActiveSessionExpiresAt, now)}
            </span>
          </div>
          <button
            type="button"
            onClick={onStopMySharing}
            className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <StopCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Stop</span>
          </button>
        </div>
      )}

      {/* Bottom-left coordinate readout */}
      {activePin && (
        <div className="absolute bottom-3.5 left-3.5 right-16 z-10 max-w-md bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 truncate">{activePin.label}</span>
            <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
              {formatRelativeTime(activePin.updatedAt)} · ±{Math.round(activePin.accuracy)}m
            </span>
          </div>
          <p className="text-xs text-slate-600 truncate mt-0.5">{activePin.address}</p>
          <p className="font-mono text-[11px] text-blue-700 tabular-nums mt-0.5">
            {formatCoords(activePin.lat, activePin.lng)}
          </p>
        </div>
      )}
    </div>
  );
}

export function buildSelfPin(name: string, coords: LocationCoords): LiveMapPin {
  return {
    id: 'self',
    label: `${name} (You)`,
    lat: coords.lat,
    lng: coords.lng,
    accuracy: coords.accuracy,
    address: coords.address,
    updatedAt: coords.updatedAt,
    isSelf: true,
  };
}
