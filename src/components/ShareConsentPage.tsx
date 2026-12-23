import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MapPin,
  Check,
  X,
  StopCircle,
  ArrowLeft,
  Clock,
  Lock,
  AlertCircle,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import { formatCoords, formatCountdown, reverseGeocode } from '../lib/storage';
import {
  LocationPermissionGuide,
  getGeolocationErrorMessage,
  useGeolocationPermission,
} from './LocationPermissionHelper';
import { SafePinLogo } from './SafePinLogo';

export interface FirestoreLocationRequest {
  id: string;
  requesterId: string;
  requesterName: string;
  targetPhone: string;
  note: string;
  durationMinutes: number;
  status: 'pending' | 'accepted' | 'rejected' | 'stopped' | 'expired';
  responderId: string;
  responderName?: string;
  lat?: number;
  lng?: number;
  accuracy?: number;
  address?: string;
  expiresAtMs?: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  locationUpdatedAt?: Timestamp | null;
}

interface ShareConsentPageProps {
  requestId: string;
  user: User;
  onBackToDashboard: () => void;
}

export function ShareConsentPage({ requestId, user, onBackToDashboard }: ShareConsentPageProps) {
  const [reqData, setReqData] = useState<FirestoreLocationRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [liveCoords, setLiveCoords] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
    address: string;
  } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const { permission: geoPermission, setPermission: setGeoPermission, refreshPermission } =
    useGeolocationPermission();

  const watchIdRef = useRef<number | null>(null);
  const lastPushRef = useRef<number>(0);

  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(timer);
      stopGpsWatch();
    };
  }, [stopGpsWatch]);

  // Listen to the specific request document securely
  useEffect(() => {
    const path = `locationRequests/${requestId}`;
    const ref = doc(db, 'locationRequests', requestId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        setLoading(false);
        if (!snap.exists()) {
          setReqData(null);
          setLoadError('This location request link is invalid or has been removed.');
          return;
        }
        setReqData({ id: snap.id, ...(snap.data() as Omit<FirestoreLocationRequest, 'id'>) });
        setLoadError('');
      },
      (err) => {
        setLoading(false);
        setLoadError('You do not have permission to view this link or it has already been claimed by another account.');
        console.error('Permission page read error:', err);
      },
    );
    return unsub;
  }, [requestId]);

  const sendNotification = async (
    recipientId: string,
    kind: 'request_accepted' | 'request_rejected' | 'sharing_stopped',
    title: string,
    body: string,
  ) => {
    const notifPath = 'notifications';
    try {
      await addDoc(collection(db, notifPath), {
        recipientId,
        senderId: user.uid,
        requestId,
        kind,
        title: title.slice(0, 140),
        body: body.slice(0, 300),
        read: false,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, notifPath);
    }
  };

  const pushCoordinates = useCallback(
    async (lat: number, lng: number, accuracy: number) => {
      const nowMs = Date.now();
      // Debounce live pushes to >= 3s to respect Firestore write quota
      if (nowMs - lastPushRef.current < 3000) return;
      lastPushRef.current = nowMs;

      const idToken = await user.getIdToken().catch(() => undefined);
      const address = (await reverseGeocode(lat, lng, idToken)).slice(0, 300);
      setLiveCoords({ lat, lng, accuracy, address });

      const path = `locationRequests/${requestId}`;
      try {
        await updateDoc(doc(db, 'locationRequests', requestId), {
          lat,
          lng,
          accuracy,
          address,
          locationUpdatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Failed to push GPS update:', err);
      }
    },
    [requestId, user],
  );

  const startGpsStream = useCallback(() => {
    setGpsError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Your browser does not support GPS geolocation.');
      return;
    }

    stopGpsWatch();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoPermission('granted');
        lastPushRef.current = 0;
        void pushCoordinates(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGeoPermission('denied');
        }
        void refreshPermission();
        setGpsError(getGeolocationErrorMessage(err));
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGeoPermission('granted');
        void pushCoordinates(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGeoPermission('denied');
          setGpsError(getGeolocationErrorMessage(err));
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  }, [pushCoordinates, refreshPermission, setGeoPermission, stopGpsWatch]);

  const handleApprove = async () => {
    if (!reqData) return;
    setActionBusy(true);
    setGpsError('');
    const expiresAtMs = Date.now() + reqData.durationMinutes * 60_000;
    const path = `locationRequests/${requestId}`;
    try {
      await updateDoc(doc(db, 'locationRequests', requestId), {
        status: 'accepted',
        responderId: user.uid,
        responderName: (user.displayName || user.email || 'Friend').slice(0, 80),
        expiresAtMs,
        updatedAt: serverTimestamp(),
      });
      await sendNotification(
        reqData.requesterId,
        'request_accepted',
        `${user.displayName || 'Your friend'} accepted your location request`,
        `Live GPS sharing approved for ${reqData.durationMinutes} minutes.`,
      );
      // ONLY collect GPS AFTER explicit approval
      startGpsStream();
    } catch (err) {
      setGpsError('Could not approve this request. Please verify you are signed in with a different Google account than the requester.');
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setActionBusy(false);
    }
  };

  const handleReject = async () => {
    if (!reqData) return;
    setActionBusy(true);
    const path = `locationRequests/${requestId}`;
    try {
      await updateDoc(doc(db, 'locationRequests', requestId), {
        status: 'rejected',
        responderId: user.uid,
        responderName: (user.displayName || user.email || 'Friend').slice(0, 80),
        updatedAt: serverTimestamp(),
      });
      await sendNotification(
        reqData.requesterId,
        'request_rejected',
        `${user.displayName || 'Your friend'} declined your location request`,
        'No GPS coordinates were collected or shared.',
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setActionBusy(false);
    }
  };

  const handleStopSharing = async () => {
    if (!reqData) return;
    stopGpsWatch();
    setActionBusy(true);
    const path = `locationRequests/${requestId}`;
    try {
      await updateDoc(doc(db, 'locationRequests', requestId), {
        status: 'stopped',
        updatedAt: serverTimestamp(),
      });
      await sendNotification(
        reqData.requesterId,
        'sharing_stopped',
        `${user.displayName || 'Your friend'} stopped sharing location`,
        'Live GPS updates have ended immediately.',
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setActionBusy(false);
    }
  };

  const isRequesterSelf = reqData?.requesterId === user.uid;
  const isResponder = reqData?.responderId === user.uid;
  const isExpired = reqData?.expiresAtMs ? now >= reqData.expiresAtMs : false;

  return (
    <div className="min-h-screen bg-[#f4f7fb] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
        {/* Top bar */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <SafePinLogo size="sm" />
          <button
            type="button"
            onClick={() => {
              stopGpsWatch();
              onBackToDashboard();
            }}
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Dashboard</span>
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading permission request…</div>
          ) : loadError || !reqData ? (
            <div className="text-center space-y-3 py-6">
              <AlertCircle className="w-10 h-10 text-amber-600 mx-auto" aria-hidden="true" />
              <h1 className="text-lg font-bold text-slate-900">Link Unavailable</h1>
              <p className="text-sm text-slate-600 leading-relaxed">{loadError}</p>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  Location Sharing Permission
                </h1>
                <p className="text-sm text-slate-600">
                  <strong className="text-slate-900">{reqData.requesterName}</strong> is requesting temporary live GPS access for phone number{' '}
                  <span className="font-mono text-slate-900">{reqData.targetPhone}</span>.
                </p>
              </div>

              {reqData.note && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-sm text-slate-700">
                  "{reqData.note}"
                </div>
              )}

              <div className="flex items-center gap-3 text-xs text-slate-600 flex-wrap">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                  Auto-expires in {reqData.durationMinutes} min
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                  Explicit consent required
                </span>
              </div>

              {/* Requester viewing their own link */}
              {isRequesterSelf && reqData.status === 'pending' && (
                <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 text-xs text-blue-900 leading-relaxed space-y-1.5">
                  <p className="font-semibold">You created this request link.</p>
                  <p>
                    Send this page's URL to your friend via SMS or WhatsApp. To prevent self-approval, your friend must open it while signed in with their own Google account to accept or reject.
                  </p>
                </div>
              )}

              {/* Pending decision screen for friend */}
              {!isRequesterSelf && reqData.status === 'pending' && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 text-xs text-blue-950 leading-relaxed">
                    Tap <strong>Allow &amp; Share My Location</strong> below to send your live GPS directly to <strong>{reqData.requesterName}</strong>. Your location is never accessed until you tap Approve, and you can stop sharing anytime.
                  </div>

                  {geoPermission === 'denied' && (
                    <LocationPermissionGuide
                      permission={geoPermission}
                      errorMessage={gpsError || undefined}
                      onRequestLocation={() => {
                        void refreshPermission();
                      }}
                      compact
                    />
                  )}

                  {gpsError && geoPermission !== 'denied' && (
                    <p className="text-xs text-red-600 font-medium" role="alert">
                      {gpsError}
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleApprove()}
                      className="flex-1 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>Allow &amp; Share My Location</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleReject()}
                      className="py-3 px-5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Active sharing state */}
              {reqData.status === 'accepted' && !isExpired && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                        Live location sharing active
                      </span>
                      {reqData.expiresAtMs && (
                        <span className="font-mono tabular-nums">
                          {formatCountdown(reqData.expiresAtMs, now)} left
                        </span>
                      )}
                    </div>
                    {(liveCoords || (reqData.lat !== undefined && reqData.lng !== undefined)) && (
                      <div className="text-xs text-emerald-900/90 space-y-0.5">
                        <p className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{liveCoords?.address || reqData.address || 'Sharing GPS coordinates'}</span>
                        </p>
                        <p className="font-mono text-[11px] tabular-nums">
                          {formatCoords(liveCoords?.lat ?? reqData.lat!, liveCoords?.lng ?? reqData.lng!)}
                        </p>
                      </div>
                    )}
                  </div>

                  {isResponder && (gpsError || geoPermission === 'denied') && (
                    <LocationPermissionGuide
                      permission={geoPermission}
                      errorMessage={gpsError || undefined}
                      onRequestLocation={startGpsStream}
                    />
                  )}

                  {isResponder && !liveCoords && !gpsError && (
                    <button
                      type="button"
                      onClick={startGpsStream}
                      className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4" aria-hidden="true" />
                      <span>Start GPS Updates</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleStopSharing()}
                    className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <StopCircle className="w-4 h-4" aria-hidden="true" />
                    <span>Stop Sharing Immediately</span>
                  </button>
                </div>
              )}

              {/* Terminal states */}
              {(reqData.status === 'rejected' ||
                reqData.status === 'stopped' ||
                reqData.status === 'expired' ||
                isExpired) && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 text-center space-y-1.5">
                  <p className="text-sm font-bold text-slate-900 capitalize">
                    Request {isExpired && reqData.status === 'accepted' ? 'expired' : reqData.status}
                  </p>
                  <p className="text-xs text-slate-600">
                    No live GPS coordinates are being collected or shared for this link.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
