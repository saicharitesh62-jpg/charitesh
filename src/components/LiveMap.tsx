import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Maximize2, StopCircle } from 'lucide-react';
import type { LocationCoords, SharingSession } from '../types/tracker';
import { formatCoords, formatCountdown, formatRelativeTime } from '../lib/storage';

interface LiveMapProps {
  myLocation: LocationCoords | null;
  myName: string;
  isSharingMine: boolean;
  myActiveSession: SharingSession | null;
  incomingSessions: SharingSession[];
  focusedSessionId: string | null;
  now: number;
  onSelectSession: (id: string | null) => void;
  onLocateMe: () => void;
  onStopMySharing: () => void;
  isLocating: boolean;
  focusRegion?: { lat: number; lng: number; zoom: number; key: number } | null;
}

export const AP_REGIONS = [
  { id: 'district', label: 'Tirupati–Srikalahasti', lat: 13.68, lng: 79.53, zoom: 11 },
  { id: 'tirupati', label: 'Tirupati', lat: 13.6288, lng: 79.4192, zoom: 13 },
  { id: 'srikalahasti', label: 'Srikalahasti', lat: 13.7498, lng: 79.6984, zoom: 13 },
] as const;

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function createPinHtml(label: string, color: string, avatarUrl?: string, isSelf = false): string {
  const initials = escapeHtml(
    label
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase(),
  );

  const inner = avatarUrl
    ? `<img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(label)}" style="width:100%;height:100%;object-fit:cover;border-radius:9999px;" />`
    : `<span style="font-size:12px;font-weight:700;color:#ffffff;font-family:'Plus Jakarta Sans',sans-serif;">${initials}</span>`;

  const ring = isSelf
    ? `box-shadow: 0 0 0 6px rgba(37, 99, 235, 0.2), 0 6px 16px rgba(15, 23, 42, 0.28);`
    : `box-shadow: 0 4px 14px rgba(15, 23, 42, 0.26);`;

  return `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);pointer-events:auto;">
      <div style="width:40px;height:40px;border-radius:9999px;background:${color};border:3px solid #ffffff;display:flex;align-items:center;justify-content:center;overflow:hidden;${ring}">
        ${inner}
      </div>
      <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid ${color};margin-top:-2px;"></div>
    </div>
  `;
}

export function LiveMap({
  myLocation,
  myName,
  isSharingMine,
  myActiveSession,
  incomingSessions,
  focusedSessionId,
  now,
  onSelectSession,
  onLocateMe,
  onStopMySharing,
  isLocating,
  focusRegion,
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const hasFittedInitialRef = useRef(false);

  // Initialize Leaflet map once centered on Tirupati District & Srikalahasti, AP
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.68, 79.53],
      zoom: 11,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
      subdomains: 'abcd',
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = layer;

    const handleResize = () => {
      map.invalidateSize();
    };
    window.addEventListener('resize', handleResize);
    window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.removeEventListener('resize', handleResize);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Update markers and accuracy circles whenever coordinates or sessions change
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    // Plot current user pin if known
    if (myLocation) {
      const point: L.LatLngExpression = [myLocation.lat, myLocation.lng];
      boundsPoints.push(point);

      L.circle(point, {
        radius: Math.max(25, Math.min(myLocation.accuracy, 250)),
        color: isSharingMine ? '#2563eb' : '#64748b',
        fillColor: isSharingMine ? '#3b82f6' : '#94a3b8',
        fillOpacity: 0.14,
        weight: 1.5,
      }).addTo(layer);

      const selfMarker = L.marker(point, {
        icon: L.divIcon({
          className: 'safepin-marker-icon',
          html: createPinHtml(myName, isSharingMine ? '#2563eb' : '#475569', undefined, true),
          iconSize: [0, 0],
        }),
        zIndexOffset: 500,
      }).addTo(layer);

      const popupHtml = `
        <div style="min-width:210px;line-height:1.45;">
          <div style="font-weight:700;color:#0f172a;font-size:13px;">${escapeHtml(myName)} (You)</div>
          <div style="font-size:11px;color:${isSharingMine ? '#15803d' : '#475569'};margin-top:2px;font-weight:600;">
            ${isSharingMine ? 'Live location sharing active' : 'Private — not currently shared'}
          </div>
          <div style="font-size:12px;color:#334155;margin-top:6px;">${escapeHtml(myLocation.address)}</div>
          <div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:#64748b;margin-top:6px;">
            ${escapeHtml(formatCoords(myLocation.lat, myLocation.lng))}
          </div>
        </div>
      `;
      selfMarker.bindPopup(popupHtml, { className: 'safepin-popup', offset: [0, -34] });
      selfMarker.on('click', () => onSelectSession('self'));
    }

    // Plot authorized incoming sharing contacts
    incomingSessions.forEach((session) => {
      const point: L.LatLngExpression = [session.coords.lat, session.coords.lng];
      boundsPoints.push(point);

      const remainingMs = session.expiresAt - now;
      const isExpiringSoon = remainingMs <= 5 * 60_000;
      const pinColor = isExpiringSoon ? '#d97706' : '#0284c7';

      L.circle(point, {
        radius: Math.max(25, Math.min(session.coords.accuracy, 200)),
        color: pinColor,
        fillColor: pinColor,
        fillOpacity: 0.1,
        weight: 1.25,
      }).addTo(layer);

      const marker = L.marker(point, {
        icon: L.divIcon({
          className: 'safepin-marker-icon',
          html: createPinHtml(session.ownerName, pinColor, session.ownerAvatarUrl, false),
          iconSize: [0, 0],
        }),
        zIndexOffset: focusedSessionId === session.id ? 600 : 300,
      }).addTo(layer);

      const popupHtml = `
        <div style="min-width:220px;line-height:1.45;">
          <div style="font-weight:700;color:#0f172a;font-size:13px;">${escapeHtml(session.ownerName)}</div>
          <div style="font-size:11px;color:${isExpiringSoon ? '#b45309' : '#0369a1'};margin-top:2px;font-weight:600;">
            ${isExpiringSoon ? 'Expiring soon' : 'Sharing live'} · ${escapeHtml(formatCountdown(session.expiresAt, now))} left
          </div>
          <div style="font-size:12px;color:#334155;margin-top:6px;">${escapeHtml(session.coords.address)}</div>
          <div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:#64748b;margin-top:6px;">
            ${escapeHtml(formatCoords(session.coords.lat, session.coords.lng))}
          </div>
          <div style="font-size:11px;color:#94a3b8;margin-top:4px;">
            Updated ${escapeHtml(formatRelativeTime(session.coords.updatedAt))} · ±${Math.round(session.coords.accuracy)}m
          </div>
        </div>
      `;
      marker.bindPopup(popupHtml, { className: 'safepin-popup', offset: [0, -34] });
      marker.on('click', () => onSelectSession(session.id));

      if (focusedSessionId === session.id) {
        marker.openPopup();
      }
    });

    // Fit map once initially when pins exist
    if (!hasFittedInitialRef.current && boundsPoints.length > 0) {
      hasFittedInitialRef.current = true;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 14);
      } else {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [56, 56], maxZoom: 15 });
      }
    }
  }, [myLocation, myName, isSharingMine, incomingSessions, focusedSessionId, now, onSelectSession]);

  // Smoothly fly to focused contact or self when user clicks a contact row
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusedSessionId) return;

    if (focusedSessionId === 'self' && myLocation) {
      map.flyTo([myLocation.lat, myLocation.lng], 15, { duration: 0.7 });
      return;
    }

    const found = incomingSessions.find((s) => s.id === focusedSessionId);
    if (found) {
      map.flyTo([found.coords.lat, found.coords.lng], 14, { duration: 0.7 });
    }
  }, [focusedSessionId, incomingSessions, myLocation]);

  // Smoothly fly to selected AP region (Tirupati, Srikalahasti, or District overview)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusRegion) return;
    map.flyTo([focusRegion.lat, focusRegion.lng], focusRegion.zoom, { duration: 0.75 });
  }, [focusRegion]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: L.LatLngExpression[] = [];
    if (myLocation) pts.push([myLocation.lat, myLocation.lng]);
    incomingSessions.forEach((s) => pts.push([s.coords.lat, s.coords.lng]));
    if (pts.length === 0) return;
    if (pts.length === 1) {
      map.flyTo(pts[0], 14, { duration: 0.6 });
    } else {
      map.fitBounds(L.latLngBounds(pts), { padding: [56, 56], maxZoom: 15 });
    }
  };

  const focusedSession =
    focusedSessionId && focusedSessionId !== 'self'
      ? incomingSessions.find((s) => s.id === focusedSessionId) ?? null
      : null;

  const activeReadout = focusedSession ? focusedSession.coords : myLocation;
  const activeReadoutName = focusedSession ? focusedSession.ownerName : myLocation ? `${myName} (You)` : null;

  return (
    <div className="relative w-full h-full min-h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <div ref={containerRef} className="w-full h-full" aria-label="Interactive GPS live location map" />

      {/* Top-right floating map controls */}
      <div className="absolute top-3.5 right-3.5 z-[400] flex items-center gap-1.5 flex-wrap justify-end max-w-[calc(100%-28px)]">
        <button
          type="button"
          onClick={() => mapRef.current?.flyTo([13.6288, 79.4192], 13, { duration: 0.7 })}
          className="px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Tirupati
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.flyTo([13.7498, 79.6984], 13, { duration: 0.7 })}
          className="px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Srikalahasti
        </button>
        <button
          type="button"
          onClick={handleFitAll}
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
      {myActiveSession && (
        <div className="absolute top-3.5 left-3.5 z-[400] flex items-center gap-3 px-3.5 py-2 rounded-lg bg-white/95 backdrop-blur-sm border border-blue-200 shadow-sm max-w-[calc(100%-190px)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-900 truncate">Sharing live</span>
            <span className="text-xs text-slate-400" aria-hidden="true">·</span>
            <span className="font-mono text-xs font-medium text-blue-700 tabular-nums shrink-0">
              {formatCountdown(myActiveSession.expiresAt, now)}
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

      {/* Bottom-left coordinate & address readout */}
      {activeReadout && activeReadoutName && (
        <div className="absolute bottom-3.5 left-3.5 right-16 z-[400] max-w-md bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 truncate">{activeReadoutName}</span>
            <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
              {formatRelativeTime(activeReadout.updatedAt)} · ±{Math.round(activeReadout.accuracy)}m
            </span>
          </div>
          <p className="text-xs text-slate-600 truncate mt-0.5">{activeReadout.address}</p>
          <p className="font-mono text-[11px] text-blue-700 tabular-nums mt-0.5">
            {formatCoords(activeReadout.lat, activeReadout.lng)}
          </p>
        </div>
      )}
    </div>
  );
}
