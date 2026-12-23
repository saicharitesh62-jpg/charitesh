import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map,
  Inbox,
  Camera,
  Bell,
  User as UserIcon,
  Menu,
  X,
  StopCircle,
  MessageSquare,
  MessageCircle,
  ExternalLink,
  Copy,
  Check,
  MapPin,
  LogOut,
  CheckCheck,
  Trash2,
} from 'lucide-react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError, testConnection } from './lib/firebase';
import {
  formatCountdown,
  formatRelativeTime,
  formatTimestamp,
  reverseGeocode,
  triggerBrowserNotification,
} from './lib/storage';
import type { CapturedPhoto, LocationCoords } from './types/tracker';
import { AuthScreen } from './components/AuthScreen';
import { GoogleLiveMap, buildSelfPin, type LiveMapPin } from './components/GoogleLiveMap';
import { SendSmsRequestCard } from './components/SendSmsRequestCard';
import { ShareConsentPage, type FirestoreLocationRequest } from './components/ShareConsentPage';
import { CameraModal } from './components/CameraModal';
import { PhotosPanel } from './components/ActivityPanels';
import { SafePinLogo } from './components/SafePinLogo';
import {
  LocationPermissionGuide,
  LocationPermissionModal,
  getGeolocationErrorMessage,
  useGeolocationPermission,
} from './components/LocationPermissionHelper';
import {
  buildInviteMessage,
  buildShareUrl,
  buildSmsHref,
  buildWhatsAppHref,
} from './lib/shareLinks';

type TabId = 'overview' | 'requests' | 'photos' | 'notifications' | 'profile';

interface FirestoreNotification {
  id: string;
  recipientId: string;
  senderId: string;
  requestId: string;
  kind: 'request_accepted' | 'request_rejected' | 'sharing_started' | 'sharing_stopped' | 'sharing_expired';
  title: string;
  body: string;
  read: boolean;
  createdAt?: Timestamp | null;
}

const NAV_ITEMS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Google Live Map', icon: Map },
  { id: 'requests', label: 'Sent & Shared', icon: Inbox },
  { id: 'photos', label: 'Photos', icon: Camera },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile & Security', icon: UserIcon },
];

const PAGE_TITLES: Record<TabId, string> = {
  overview: 'Google Live Map',
  requests: 'Location Requests',
  photos: 'Photo Gallery',
  notifications: 'Notifications',
  profile: 'Profile & Security',
};

interface SmsDispatchRecord {
  id: string;
  ownerId: string;
  requestId: string;
  targetPhone: string;
  durationMinutes: number;
  channel: 'twilio' | 'manual';
  status: 'sent' | 'link_created' | 'failed';
  createdAt: number;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [shareLinkRequestId, setShareLinkRequestId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const value = params.get('share');
    return value && /^[a-zA-Z0-9_-]{1,128}$/.test(value) ? value : null;
  });

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Firestore real-time state
  const [outgoingRequests, setOutgoingRequests] = useState<FirestoreLocationRequest[]>([]);
  const [incomingShares, setIncomingShares] = useState<FirestoreLocationRequest[]>([]);
  const [notifications, setNotifications] = useState<FirestoreNotification[]>([]);
  const [userPhone, setUserPhone] = useState('');
  const [defaultDuration, setDefaultDuration] = useState(60);
  const [profileSaved, setProfileSaved] = useState(false);

  // Backend-synced voluntary photos gallery & SMS dispatch history
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);
  const [smsHistory, setSmsHistory] = useState<SmsDispatchRecord[]>([]);
  const expiredSweptRef = useRef<Set<string>>(new Set());

  // Live "My Location" self GPS pin & browser permission state
  const [myLocation, setMyLocation] = useState<LocationCoords | null>(null);
  const [myLocationLive, setMyLocationLive] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [smsGatewayConfigured, setSmsGatewayConfigured] = useState(false);
  const selfWatchIdRef = useRef<number | null>(null);
  const lastSelfGeocodeRef = useRef<number>(0);
  const {
    permission: geoPermission,
    setPermission: setGeoPermission,
    refreshPermission,
  } = useGeolocationPermission();
  const [focusedPinId, setFocusedPinId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  const fetchBackendUserData = useCallback(async (firebaseUser: User) => {
    try {
      const idToken = await firebaseUser.getIdToken();
      const [photosRes, smsRes] = await Promise.all([
        fetch('/api/photos', { headers: { Authorization: `Bearer ${idToken}` } }),
        fetch('/api/sms/history', { headers: { Authorization: `Bearer ${idToken}` } }),
      ]);
      if (photosRes.ok) {
        const data = (await photosRes.json()) as { photos?: CapturedPhoto[] };
        if (Array.isArray(data.photos)) setPhotos(data.photos);
      }
      if (smsRes.ok) {
        const data = (await smsRes.json()) as { records?: SmsDispatchRecord[] };
        if (Array.isArray(data.records)) setSmsHistory(data.records);
      }
    } catch {
      // Non-fatal: UI stays functional while offline
    }
  }, []);

  // Load backend-persisted photos and SMS dispatch history on sign-in
  useEffect(() => {
    if (!authReady || !user) {
      setPhotos([]);
      setSmsHistory([]);
      return;
    }
    void fetchBackendUserData(user);
  }, [authReady, user, fetchBackendUserData]);

  // Listen for Google Maps quota / auth failure events (Case A demo key defense)
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // One-second countdown clock
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  // Startup Firestore connectivity check, backend config check & Auth readiness gate
  useEffect(() => {
    void testConnection();
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { smsGatewayConfigured?: boolean } | null) => {
        if (data && typeof data.smsGatewayConfigured === 'boolean') {
          setSmsGatewayConfigured(data.smsGatewayConfigured);
        }
      })
      .catch(() => {
        // Ignore if backend config endpoint unreachable during transient restart
      });
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => {
      unsub();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (selfWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(selfWatchIdRef.current);
        selfWatchIdRef.current = null;
      }
    };
  }, []);

  // Ensure user profile exists in /users/{uid} and sync fields
  useEffect(() => {
    if (!authReady || !user) return;
    const path = `users/${user.uid}`;
    const ref = doc(db, 'users', user.uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          void setDoc(ref, {
            uid: user.uid,
            displayName: (user.displayName || 'SafePin User').slice(0, 80),
            email: (user.email || '').slice(0, 160),
            phone: '',
            defaultShareMinutes: 60,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
          return;
        }
        const data = snap.data();
        setUserPhone(typeof data.phone === 'string' ? data.phone : '');
        setDefaultDuration(typeof data.defaultShareMinutes === 'number' ? data.defaultShareMinutes : 60);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, path);
      },
    );
    return unsub;
  }, [authReady, user]);

  // Live Firestore listeners strictly gated on authReady && user.uid
  useEffect(() => {
    if (!authReady || !user) {
      setOutgoingRequests([]);
      setIncomingShares([]);
      setNotifications([]);
      return;
    }

    const uid = user.uid;

    const outgoingQuery = query(
      collection(db, 'locationRequests'),
      where('requesterId', '==', uid),
      limit(50),
    );
    const unsubOutgoing = onSnapshot(
      outgoingQuery,
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FirestoreLocationRequest, 'id'>),
        }));
        items.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setOutgoingRequests(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'locationRequests'),
    );

    const incomingQuery = query(
      collection(db, 'locationRequests'),
      where('responderId', '==', uid),
      limit(50),
    );
    const unsubIncoming = onSnapshot(
      incomingQuery,
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FirestoreLocationRequest, 'id'>),
        }));
        items.sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
        setIncomingShares(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'locationRequests'),
    );

    const notifQuery = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      limit(50),
    );
    const unsubNotifs = onSnapshot(
      notifQuery,
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FirestoreNotification, 'id'>),
        }));
        items.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setNotifications(items);

        // Fire browser notification on newly added unread doc changes
        snap.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const data = change.doc.data() as FirestoreNotification;
            if (!data.read && data.createdAt && Date.now() - data.createdAt.toMillis() < 15_000) {
              triggerBrowserNotification(data.title, data.body, true);
              showToast(data.title);
            }
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
    );

    return () => {
      unsubOutgoing();
      unsubIncoming();
      unsubNotifs();
    };
  }, [authReady, user, showToast]);

  // Active live friend pins pulled directly from Firestore
  const activeAcceptedOutgoing = useMemo(
    () =>
      outgoingRequests.filter(
        (r) =>
          r.status === 'accepted' &&
          (!r.expiresAtMs || r.expiresAtMs > now) &&
          typeof r.lat === 'number' &&
          typeof r.lng === 'number',
      ),
    [outgoingRequests, now],
  );

  const myActiveOutgoingShare = useMemo(
    () => incomingShares.find((r) => r.status === 'accepted' && (!r.expiresAtMs || r.expiresAtMs > now)) ?? null,
    [incomingShares, now],
  );

  // Automatically expire accepted sessions through backend when their timer reaches zero
  useEffect(() => {
    if (!authReady || !user) return;
    const dueIds = [...outgoingRequests, ...incomingShares]
      .filter(
        (r) =>
          r.status === 'accepted' &&
          typeof r.expiresAtMs === 'number' &&
          now >= r.expiresAtMs &&
          !expiredSweptRef.current.has(r.id),
      )
      .map((r) => r.id);
    if (dueIds.length === 0) return;

    dueIds.forEach((id) => expiredSweptRef.current.add(id));
    void (async () => {
      try {
        const idToken = await user.getIdToken();
        await fetch('/api/requests/expire', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ requestIds: dueIds }),
        });
      } catch {
        // Retry on next tick if offline
        dueIds.forEach((id) => expiredSweptRef.current.delete(id));
      }
    })();
  }, [authReady, user, outgoingRequests, incomingShares, now]);

  const mapPins: LiveMapPin[] = useMemo(() => {
    const list: LiveMapPin[] = [];
    if (myLocation && user) {
      list.push(buildSelfPin(user.displayName || 'Me', myLocation));
    }
    activeAcceptedOutgoing.forEach((req) => {
      list.push({
        id: req.id,
        label: req.responderName || req.targetPhone,
        phone: req.targetPhone,
        lat: req.lat!,
        lng: req.lng!,
        accuracy: typeof req.accuracy === 'number' ? req.accuracy : 20,
        address: req.address || 'Live shared GPS location',
        updatedAt: req.locationUpdatedAt?.toMillis() ?? req.updatedAt?.toMillis() ?? Date.now(),
        expiresAtMs: req.expiresAtMs,
      });
    });
    return list;
  }, [myLocation, user, activeAcceptedOutgoing]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const stopMyLocationTracking = useCallback(() => {
    if (selfWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(selfWatchIdRef.current);
      selfWatchIdRef.current = null;
    }
    setMyLocationLive(false);
    showToast('Live My Location paused.');
  }, [showToast]);

  const updateSelfCoords = useCallback(
    async (pos: GeolocationPosition, focusPin: boolean) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy = pos.coords.accuracy;
      const nowMs = Date.now();
      let address = myLocation?.address || `Near ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      if (focusPin || nowMs - lastSelfGeocodeRef.current > 15_000) {
        lastSelfGeocodeRef.current = nowMs;
        const idToken = await user?.getIdToken().catch(() => undefined);
        address = await reverseGeocode(lat, lng, idToken);
      }
      setMyLocation({
        lat,
        lng,
        accuracy,
        address,
        updatedAt: nowMs,
      });
      if (focusPin) setFocusedPinId('self');
    },
    [myLocation?.address, user],
  );

  const handleLocateMe = () => {
    setLocationError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const msg = 'Geolocation is not supported in this browser.';
      setLocationError(msg);
      setLocationModalOpen(true);
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setIsLocating(false);
        setGeoPermission('granted');
        setLocationError('');
        setLocationModalOpen(false);
        setMyLocationLive(true);
        await updateSelfCoords(pos, true);
        if (selfWatchIdRef.current !== null) {
          navigator.geolocation.clearWatch(selfWatchIdRef.current);
        }
        selfWatchIdRef.current = navigator.geolocation.watchPosition(
          (watchPos) => {
            setGeoPermission('granted');
            void updateSelfCoords(watchPos, false);
          },
          (err) => {
            if (err.code === err.PERMISSION_DENIED) {
              setGeoPermission('denied');
              setMyLocationLive(false);
              setLocationError(getGeolocationErrorMessage(err));
            }
          },
          { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
        );
        showToast('My Location enabled — live GPS pin active.');
      },
      (err) => {
        setIsLocating(false);
        setMyLocationLive(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoPermission('denied');
        }
        void refreshPermission();
        const msg = getGeolocationErrorMessage(err);
        setLocationError(msg);
        setLocationModalOpen(true);
        showToast('Location permission needed — see browser instructions.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleStopSession = async (reqId: string) => {
    const path = `locationRequests/${reqId}`;
    try {
      await updateDoc(doc(db, 'locationRequests', reqId), {
        status: 'stopped',
        updatedAt: serverTimestamp(),
      });
      showToast('Location sharing stopped immediately.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleSavePhoto = async (photo: CapturedPhoto) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/photos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          dataUrl: photo.dataUrl,
          caption: photo.caption,
          source: photo.source,
          coords: photo.coords,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { photo?: CapturedPhoto; error?: string };
      if (!res.ok || !data.photo) {
        showToast(data.error || 'Could not save photo to backend.');
        return;
      }
      setPhotos((prev) => [data.photo!, ...prev]);
      showToast('Photo saved to your account.');
    } catch {
      showToast('Could not reach server to save photo.');
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/photos/${encodeURIComponent(photoId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        showToast('Could not delete photo.');
        return;
      }
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      showToast('Photo deleted.');
    } catch {
      showToast('Could not reach server to delete photo.');
    }
  };

  const handleDeleteSmsLog = async (recordId: string) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/sms/history/${encodeURIComponent(recordId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        setSmsHistory((prev) => prev.filter((r) => r.id !== recordId));
        showToast('Dispatch record deleted.');
      }
    } catch {
      showToast('Could not delete dispatch record.');
    }
  };

  const handleDeleteRequest = async (reqId: string) => {
    const path = `locationRequests/${reqId}`;
    try {
      await deleteDoc(doc(db, 'locationRequests', reqId));
      showToast('Request removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    const path = `notifications/${notifId}`;
    try {
      await updateDoc(doc(db, 'notifications', notifId), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => handleMarkNotificationRead(n.id)));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: (user.displayName || 'SafePin User').slice(0, 80),
        phone: userPhone.trim().slice(0, 24),
        defaultShareMinutes: [15, 30, 60, 240].includes(defaultDuration) ? defaultDuration : 60,
        updatedAt: serverTimestamp(),
      });
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 2400);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const buildRequestInviteMessage = (req: FirestoreLocationRequest) =>
    buildInviteMessage(req.requesterName, req.durationMinutes, buildShareUrl(req.id));

  const getRequestSmsHref = (req: FirestoreLocationRequest) =>
    buildSmsHref(req.targetPhone, buildRequestInviteMessage(req));

  const getRequestWhatsAppHref = (req: FirestoreLocationRequest) =>
    buildWhatsAppHref(req.targetPhone, buildRequestInviteMessage(req));

  const handleCopyLink = async (requestId: string) => {
    try {
      await navigator.clipboard.writeText(buildShareUrl(requestId));
      setCopiedId(requestId);
      showToast('Secure link copied.');
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast('Could not copy link automatically.');
    }
  };

  const handleClearShareParam = () => {
    setShareLinkRequestId(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('share');
      window.history.replaceState({}, '', url.toString());
    }
  };

  // Loading state while auth initializes
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f4f7fb] flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">Loading SafePin…</div>
      </div>
    );
  }

  // Signed-out gate (official Google Sign-In)
  if (!user) {
    return <AuthScreen shareRequestId={shareLinkRequestId} />;
  }

  // Friend opened unique secure SMS link (?share=req_...)
  if (shareLinkRequestId) {
    return (
      <ShareConsentPage
        requestId={shareLinkRequestId}
        user={user}
        onBackToDashboard={handleClearShareParam}
      />
    );
  }

  const initials = (user.displayName || user.email || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#f4f7fb] flex flex-col">
      {/* Google Maps Demo Key Quota Banner (Case A) */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="flex-1 flex">
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Sidebar */}
        <aside
          className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ease-out lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('overview');
                setSidebarOpen(false);
              }}
              className="flex items-center gap-2.5 text-slate-900 cursor-pointer"
            >
              <SafePinLogo size="sm" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              const badge = id === 'notifications' ? unreadCount : id === 'requests' ? outgoingRequests.length : 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTab(id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{label}</span>
                  </span>
                  {badge > 0 && (
                    <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums shrink-0">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('profile');
                setSidebarOpen(false);
              }}
              className="w-full flex items-center gap-3 p-2 -m-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer text-left"
            >
              <div className="w-9 h-9 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {user.displayName || 'SafePin User'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
              </div>
            </button>
          </div>
        </aside>

        {/* Main workspace */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate whitespace-nowrap">
                {PAGE_TITLES[activeTab]}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {myActiveOutgoingShare ? (
                <button
                  type="button"
                  onClick={() => void handleStopSession(myActiveOutgoingShare.id)}
                  className="py-2 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <StopCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Stop Sharing</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (myLocationLive) {
                      stopMyLocationTracking();
                    } else if (geoPermission === 'denied') {
                      setLocationModalOpen(true);
                    } else {
                      handleLocateMe();
                    }
                  }}
                  disabled={isLocating}
                  className={`py-2 px-3.5 rounded-lg text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                    myLocationLive
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : geoPermission === 'denied'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  <MapPin className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isLocating
                      ? 'Locating…'
                      : myLocationLive
                      ? 'My Location: ON'
                      : 'Enable My Location'}
                  </span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 overflow-x-hidden">
            {activeTab === 'overview' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                <div className="xl:col-span-8 h-[460px] sm:h-[540px] xl:h-[calc(100vh-148px)] xl:min-h-[560px]">
                  <GoogleLiveMap
                    pins={mapPins}
                    focusedPinId={focusedPinId}
                    myActiveSessionExpiresAt={myActiveOutgoingShare?.expiresAtMs ?? null}
                    now={now}
                    isLocating={isLocating}
                    onSelectPin={setFocusedPinId}
                    onLocateMe={handleLocateMe}
                    onStopMySharing={() => {
                      if (myActiveOutgoingShare) void handleStopSession(myActiveOutgoingShare.id);
                    }}
                  />
                </div>

                <div className="xl:col-span-4 flex flex-col gap-5 xl:h-[calc(100vh-148px)] xl:min-h-[560px] xl:overflow-y-auto pr-0 xl:pr-1">
                  <SendSmsRequestCard
                    requesterId={user.uid}
                    requesterName={user.displayName || user.email || 'SafePin User'}
                    defaultDuration={defaultDuration}
                    smsGatewayConfigured={smsGatewayConfigured}
                    onRequestCreated={(_reqId, targetPhone, deliveredAutomatically) => {
                      showToast(
                        deliveredAutomatically
                          ? `SMS sent automatically to ${targetPhone}`
                          : `Secure link created for ${targetPhone}`,
                      );
                      void fetchBackendUserData(user);
                    }}
                    onPreviewPermissionLink={(reqId) => setShareLinkRequestId(reqId)}
                  />

                  <section className="bg-white rounded-xl border border-slate-200 p-5 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <h2 className="text-sm font-bold text-slate-900">
                        Approved Live Pins ({activeAcceptedOutgoing.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('requests')}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
                      >
                        View all
                      </button>
                    </div>

                    {activeAcceptedOutgoing.length === 0 ? (
                      <div className="py-8 text-center space-y-1.5 my-auto">
                        <MapPin className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
                        <p className="text-sm font-semibold text-slate-800">No active friend pins yet</p>
                        <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                          Send a secure link via SMS or WhatsApp above. Once your friend approves live GPS access on their device, their pin appears here in real time.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {activeAcceptedOutgoing.map((req) => (
                          <button
                            key={req.id}
                            type="button"
                            onClick={() => setFocusedPinId(req.id)}
                            className={`w-full text-left py-3 px-2 -mx-2 rounded-lg transition-colors cursor-pointer ${
                              focusedPinId === req.id ? 'bg-blue-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900 truncate">
                                {req.responderName || req.targetPhone}
                              </span>
                              {req.expiresAtMs && (
                                <span className="font-mono text-xs text-blue-700 tabular-nums shrink-0">
                                  {formatCountdown(req.expiresAtMs, now)}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 truncate mt-0.5">
                              {req.address || 'Live coordinates synced'}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              {req.targetPhone} ·{' '}
                              {req.locationUpdatedAt
                                ? formatRelativeTime(req.locationUpdatedAt.toMillis())
                                : 'Just now'}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            )}

            {activeTab === 'requests' && (
              <div className="space-y-5 max-w-4xl">
                <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100">
                    <h2 className="text-base font-bold text-slate-900">
                      Sent Location Requests ({outgoingRequests.length})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Each request uses an unguessable Firestore token. Coordinates remain empty until accepted.
                    </p>
                  </div>
                  {outgoingRequests.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      No requests sent yet. Enter a mobile number on the Live Map tab to create your first SMS or WhatsApp invite link.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {outgoingRequests.map((req) => (
                        <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-sm font-bold text-slate-900">{req.targetPhone}</span>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span
                                className={`text-xs font-semibold capitalize ${
                                  req.status === 'accepted'
                                    ? 'text-emerald-700'
                                    : req.status === 'rejected' || req.status === 'stopped'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {req.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {req.durationMinutes} min ·{' '}
                              {req.createdAt ? formatTimestamp(req.createdAt.toMillis()) : 'Just now'}
                              {req.responderName ? ` · Responder: ${req.responderName}` : ''}
                            </p>
                            {req.note && <p className="text-xs text-slate-600">{req.note}</p>}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            {req.status === 'pending' && (
                              <>
                                <a
                                  href={getRequestSmsHref(req)}
                                  className="py-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>SMS</span>
                                </a>
                                <a
                                  href={getRequestWhatsAppHref(req)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>WhatsApp</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyLink(req.id)}
                                  className="py-1.5 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  {copiedId === req.id ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                  <span>{copiedId === req.id ? 'Copied' : 'Copy Link'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShareLinkRequestId(req.id)}
                                  className="py-1.5 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Open</span>
                                </button>
                              </>
                            )}
                            {req.status === 'accepted' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFocusedPinId(req.id);
                                    setActiveTab('overview');
                                  }}
                                  className="py-1.5 px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  View on Map
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleStopSession(req.id)}
                                  className="py-1.5 px-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Stop
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteRequest(req.id)}
                              aria-label="Delete request"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Active sessions you are sharing with friends */}
                {incomingShares.length > 0 && (
                  <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100">
                      <h2 className="text-base font-bold text-slate-900">Your Shared Responses</h2>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {incomingShares.map((s) => (
                        <div key={s.id} className="p-5 flex items-center justify-between gap-4">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              Shared with {s.requesterName}
                            </div>
                            <div className="text-xs text-slate-500 capitalize">
                              {s.status}
                              {s.expiresAtMs && s.status === 'accepted'
                                ? ` · ${formatCountdown(s.expiresAtMs, now)} left`
                                : ''}
                            </div>
                          </div>
                          {s.status === 'accepted' && (
                            <button
                              type="button"
                              onClick={() => void handleStopSession(s.id)}
                              className="py-1.5 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Stop Sharing
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
                {/* Server-side SMS / WhatsApp dispatch log */}
                {smsHistory.length > 0 && (
                  <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100">
                      <h2 className="text-base font-bold text-slate-900">
                        Invite Dispatch History ({smsHistory.length})
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Saved privately on the server for your account.
                      </p>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {smsHistory.map((item) => (
                        <div key={item.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap text-sm">
                              <span className="font-mono font-semibold text-slate-900">{item.targetPhone}</span>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span
                                className={`text-xs font-semibold ${
                                  item.status === 'sent'
                                    ? 'text-emerald-700'
                                    : item.status === 'failed'
                                    ? 'text-red-700'
                                    : 'text-blue-700'
                                }`}
                              >
                                {item.status === 'sent'
                                  ? 'SMS sent'
                                  : item.status === 'failed'
                                  ? 'SMS failed'
                                  : 'Link ready'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                              {item.channel === 'twilio' ? 'Automated SMS' : 'SMS / WhatsApp'} · {item.durationMinutes} min ·{' '}
                              {formatTimestamp(item.createdAt)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSmsLog(item.id)}
                            aria-label="Delete dispatch record"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {activeTab === 'photos' && (
              <PhotosPanel
                photos={photos}
                onOpenCamera={() => setCameraOpen(true)}
                onDeletePhoto={(id) => void handleDeletePhoto(id)}
              />
            )}

            {activeTab === 'notifications' && (
              <div className="space-y-5 max-w-4xl">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <h2 className="text-lg font-bold text-slate-900">
                      Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
                    </h2>
                    <p className="text-sm text-slate-600">
                      Real-time Firestore alerts when friends accept, reject, or stop sharing.
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMarkAllRead()}
                      className="py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>

                <section className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-12 text-center space-y-1.5">
                      <Bell className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                      <p className="text-sm font-semibold text-slate-800">No alerts yet</p>
                      <p className="text-xs text-slate-500">
                        You will be notified immediately when a friend accepts or rejects a location request.
                      </p>
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          if (!n.read) void handleMarkNotificationRead(n.id);
                          setActiveTab(n.kind === 'request_accepted' ? 'overview' : 'requests');
                        }}
                        className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                          n.read ? 'bg-white hover:bg-slate-50' : 'bg-blue-50/50 hover:bg-blue-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                          <span className="font-semibold text-blue-700">
                            {n.kind.replace('_', ' ')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {n.createdAt ? formatRelativeTime(n.createdAt.toMillis()) : 'Just now'}
                          </span>
                          {!n.read && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-slate-900">Unread</span>
                            </>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-slate-900 mt-1">{n.title}</div>
                        <p className="text-xs text-slate-600 mt-0.5">{n.body}</p>
                      </button>
                    ))
                  )}
                </section>
              </div>
            )}

            {activeTab === 'profile' && (
              <div className="space-y-5 max-w-2xl">
                <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">Account Profile</h2>
                    <p className="text-sm text-slate-600">
                      Stored privately under your authenticated account in Firestore.
                    </p>
                  </div>
                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Google account</label>
                      <input
                        type="text"
                        readOnly
                        value={user.email || ''}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700"
                      />
                    </div>
                    <div>
                      <label htmlFor="my-phone" className="block text-sm font-medium text-slate-700 mb-1">
                        Your mobile number
                      </label>
                      <input
                        id="my-phone"
                        type="tel"
                        maxLength={24}
                        value={userPhone}
                        onChange={(e) => setUserPhone(e.target.value)}
                        placeholder="+91 98480 12345"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="my-dur" className="block text-sm font-medium text-slate-700 mb-1">
                        Default session expiry
                      </label>
                      <select
                        id="my-dur"
                        value={defaultDuration}
                        onChange={(e) => setDefaultDuration(Number(e.target.value))}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value={15}>15 minutes</option>
                        <option value={30}>30 minutes</option>
                        <option value={60}>1 hour</option>
                        <option value={240}>4 hours</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="submit"
                        className="py-2.5 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                      >
                        Save Profile
                      </button>
                      {profileSaved && <span className="text-xs font-semibold text-emerald-700">Saved</span>}
                    </div>
                  </form>

                  <div className="pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => void signOut(auth)}
                      className="py-2 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </section>

                <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">Browser Location Permission</h2>
                    <p className="text-sm text-slate-600">
                      Manage browser GPS access and view instructions to enable Location in browser settings.
                    </p>
                  </div>
                  <LocationPermissionGuide
                    permission={geoPermission}
                    errorMessage={locationError || undefined}
                    isBusy={isLocating}
                    onRequestLocation={handleLocateMe}
                  />
                </section>
              </div>
            )}
          </main>
        </div>
      </div>

      <CameraModal
        isOpen={cameraOpen}
        ownerId={user.uid}
        currentLocation={myLocation}
        onClose={() => setCameraOpen(false)}
        onSavePhoto={(photo) => {
          void handleSavePhoto(photo);
        }}
      />

      <LocationPermissionModal
        isOpen={locationModalOpen}
        permission={geoPermission}
        errorMessage={locationError || undefined}
        isBusy={isLocating}
        onClose={() => setLocationModalOpen(false)}
        onRequestLocation={handleLocateMe}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-[1100] px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 shadow-lg text-white text-sm font-medium"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
