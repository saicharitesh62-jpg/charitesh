import React, { useCallback, useEffect, useState } from 'react';
import {
  MapPin,
  ShieldAlert,
  CheckCircle2,
  RefreshCw,
  X,
  Lock,
  Smartphone,
  Globe,
} from 'lucide-react';

export type GeoPermissionState = 'checking' | 'granted' | 'prompt' | 'denied' | 'unsupported';

export function useGeolocationPermission() {
  const [permission, setPermission] = useState<GeoPermissionState>('checking');

  const refreshPermission = useCallback(async (): Promise<GeoPermissionState> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPermission('unsupported');
      return 'unsupported';
    }
    if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
      setPermission('prompt');
      return 'prompt';
    }
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      const nextState = status.state as GeoPermissionState;
      setPermission(nextState);
      return nextState;
    } catch {
      setPermission('prompt');
      return 'prompt';
    }
  }, []);

  useEffect(() => {
    let active = true;
    let permStatus: PermissionStatus | null = null;

    const init = async () => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (active) setPermission('unsupported');
        return;
      }
      if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
        if (active) setPermission('prompt');
        return;
      }
      try {
        permStatus = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
        if (!active) return;
        setPermission(permStatus.state as GeoPermissionState);
        permStatus.onchange = () => {
          if (active && permStatus) {
            setPermission(permStatus.state as GeoPermissionState);
          }
        };
      } catch {
        if (active) setPermission('prompt');
      }
    };

    void init();
    return () => {
      active = false;
      if (permStatus) permStatus.onchange = null;
    };
  }, []);

  return { permission, setPermission, refreshPermission };
}

export function getGeolocationErrorMessage(err: GeolocationPositionError): string {
  if (err.code === err.PERMISSION_DENIED) {
    if (err.message && /permissions policy/i.test(err.message)) {
      return 'Location is blocked by this embedded preview frame. Open the app directly in a new browser tab to enable GPS.';
    }
    return 'Browser location permission is blocked. Follow the steps below to allow Location in your browser settings, then tap Retry.';
  }
  if (err.code === err.POSITION_UNAVAILABLE) {
    return 'Your device could not determine a GPS fix. Make sure device Location Services / GPS is turned on.';
  }
  if (err.code === err.TIMEOUT) {
    return 'Location request timed out. Move to an area with better signal and tap Retry.';
  }
  return 'Could not read your current location. Check your browser location settings and try again.';
}

interface LocationPermissionGuideProps {
  permission: GeoPermissionState;
  errorMessage?: string;
  isBusy?: boolean;
  onRequestLocation: () => void;
  compact?: boolean;
}

export function LocationPermissionGuide({
  permission,
  errorMessage,
  isBusy = false,
  onRequestLocation,
  compact = false,
}: LocationPermissionGuideProps) {
  const [showInstructions, setShowInstructions] = useState(permission === 'denied');

  useEffect(() => {
    if (permission === 'denied' || errorMessage) {
      setShowInstructions(true);
    }
  }, [permission, errorMessage]);

  const isGranted = permission === 'granted';
  const isDenied = permission === 'denied';
  const isUnsupported = permission === 'unsupported';

  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        isGranted
          ? 'bg-emerald-50 border-emerald-200'
          : isDenied || errorMessage
          ? 'bg-amber-50 border-amber-200'
          : 'bg-blue-50 border-blue-200'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {isGranted ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
        ) : isDenied || errorMessage ? (
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <MapPin className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div
            className={`text-xs font-bold ${
              isGranted
                ? 'text-emerald-900'
                : isDenied || errorMessage
                ? 'text-amber-950'
                : 'text-blue-950'
            }`}
          >
            {isGranted
              ? 'Browser Location: Allowed'
              : isDenied
              ? 'Browser Location: Blocked'
              : isUnsupported
              ? 'Browser Location: Not Supported'
              : 'Browser Location: Permission Needed'}
          </div>
          <p
            className={`text-xs leading-relaxed ${
              isGranted
                ? 'text-emerald-800'
                : isDenied || errorMessage
                ? 'text-amber-900'
                : 'text-blue-900'
            }`}
          >
            {errorMessage
              ? errorMessage
              : isGranted
              ? 'Your browser allows SafePin to read GPS only when you click My GPS or approve a share link.'
              : isDenied
              ? 'Browsers do not allow websites to turn Location back on automatically. Enable it in your site settings, then retry.'
              : isUnsupported
              ? 'This browser does not support Geolocation. Try Chrome, Edge, or Safari on HTTPS.'
              : 'Tap below to allow browser location access when prompted.'}
          </p>
        </div>
      </div>

      {!isUnsupported && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onRequestLocation}
            className={`py-2 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap ${
              isGranted
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                : isDenied || errorMessage
                ? 'bg-amber-700 hover:bg-amber-800 text-white'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            {isDenied || errorMessage ? (
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
            ) : (
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {isBusy
                ? 'Requesting…'
                : isGranted
                ? 'Refresh My GPS'
                : isDenied || errorMessage
                ? 'Retry Location Permission'
                : 'Allow Location Access'}
            </span>
          </button>

          {!compact && (
            <button
              type="button"
              onClick={() => setShowInstructions((v) => !v)}
              className="py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
            >
              {showInstructions ? 'Hide Settings Steps' : 'How to Enable in Browser'}
            </button>
          )}
        </div>
      )}

      {showInstructions && !isUnsupported && (
        <div className="pt-2.5 border-t border-black/10 space-y-2.5 text-xs text-slate-800">
          <div className="flex items-start gap-2">
            <Globe className="w-3.5 h-3.5 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Chrome / Edge (Desktop):</strong> Click the <strong>site settings / lock icon</strong> <Lock className="w-3 h-3 inline -mt-0.5" aria-hidden="true" /> on the left side of the address bar, set <strong>Location</strong> to <strong>Allow</strong>, then reload or tap Retry.
            </p>
          </div>
          <div className="flex items-start gap-2">
            <Smartphone className="w-3.5 h-3.5 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Android (Chrome):</strong> Tap the icon next to the URL → <strong>Permissions</strong> → <strong>Location</strong> → <strong>Allow</strong>. Also make sure phone GPS is ON in Quick Settings.
            </p>
          </div>
          <div className="flex items-start gap-2">
            <Smartphone className="w-3.5 h-3.5 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>iPhone / iPad (Safari):</strong> Open <strong>Settings → Privacy &amp; Security → Location Services → Safari Websites</strong> and choose <strong>While Using the App</strong>, then refresh this page.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

interface LocationPermissionModalProps {
  isOpen: boolean;
  permission: GeoPermissionState;
  errorMessage?: string;
  isBusy?: boolean;
  onClose: () => void;
  onRequestLocation: () => void;
}

export function LocationPermissionModal({
  isOpen,
  permission,
  errorMessage,
  isBusy = false,
  onClose,
  onRequestLocation,
}: LocationPermissionModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[1200] bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-permission-modal-title"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="location-permission-modal-title" className="text-base font-bold text-slate-900">
            Enable Browser Location
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <LocationPermissionGuide
            permission={permission}
            errorMessage={errorMessage}
            isBusy={isBusy}
            onRequestLocation={onRequestLocation}
          />
          <p className="text-[11px] text-slate-500 leading-relaxed">
            SafePin only reads GPS coordinates after explicit user action and never shares your location in the background without your approval.
          </p>
        </div>
      </div>
    </div>
  );
}
