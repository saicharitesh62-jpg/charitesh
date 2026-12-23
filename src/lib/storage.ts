import type {
  AppNotification,
  AppState,
  DirectoryContact,
  HistoryEntry,
  LocationRequest,
  SharingSession,
  UserProfile,
} from '../types/tracker';

export const STORAGE_KEY = 'safepin_tracker_state_v2';
const LEGACY_STORAGE_KEY = 'safepin_tracker_state_v1';

export const SAMPLE_AVATARS = {
  priya: '/src/assets/images/avatar_priya_1797916361203.jpg',
  marcus: '/src/assets/images/avatar_marcus_1797916360256.jpg',
  elena: '/src/assets/images/avatar_elena_1797916360565.jpg',
};

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function maskPhoneNumber(phone: string): string {
  const digits = normalizePhoneDigits(phone);
  if (digits.length < 4) return phone;
  const last4 = digits.slice(-4);
  if (digits.length >= 10) {
    const area = digits.slice(-10, -7);
    const country = digits.length > 10 ? `+${digits.slice(0, digits.length - 10)} ` : '';
    return `${country}(${area}) •••-${last4}`;
  }
  return `••••-${last4}`;
}

export function formatCoords(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function formatCountdown(expiresAt: number, now: number): string {
  const remainingMs = Math.max(0, expiresAt - now);
  const totalSec = Math.floor(remainingMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function reverseGeocode(lat: number, lng: number, idToken?: string): Promise<string> {
  if (idToken) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 6000);
      const res = await fetch('/api/geocode/reverse', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ lat, lng }),
      });
      window.clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { address?: string };
        if (typeof data?.address === 'string' && data.address.trim()) {
          return data.address.trim();
        }
      }
    } catch {
      // Fall through to coordinate fallback below
    }
  }
  return `Near ${formatCoords(lat, lng)}`;
}

export function triggerBrowserNotification(title: string, body: string, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
      });
    } catch {
      // Ignore if environment blocks Notification constructor
    }
  }
}

export function createSeedContacts(): DirectoryContact[] {
  const now = Date.now();
  return [
    {
      id: 'contact_priya',
      name: 'Priya Nair',
      email: 'priya.nair@example.com',
      phone: '+91 98480 21456',
      avatarUrl: SAMPLE_AVATARS.priya,
      phoneVerified: true,
      trustLabel: 'Family',
      defaultLocation: {
        lat: 13.6288,
        lng: 79.4192,
        accuracy: 12,
        address: 'Gandhi Road, Tirupati, Andhra Pradesh',
        updatedAt: now - 45_000,
      },
    },
    {
      id: 'contact_marcus',
      name: 'Karthik Reddy',
      email: 'karthik.reddy@example.com',
      phone: '+91 98490 33188',
      avatarUrl: SAMPLE_AVATARS.marcus,
      phoneVerified: true,
      trustLabel: 'Friend',
      defaultLocation: {
        lat: 13.7498,
        lng: 79.6984,
        accuracy: 16,
        address: 'Srikalahasti Town, Tirupati District, AP',
        updatedAt: now - 110_000,
      },
    },
    {
      id: 'contact_elena',
      name: 'Ananya Rao',
      email: 'ananya.rao@example.com',
      phone: '+91 97012 45678',
      avatarUrl: SAMPLE_AVATARS.elena,
      phoneVerified: true,
      trustLabel: 'Trusted Contact',
      defaultLocation: {
        lat: 13.6339,
        lng: 79.5067,
        accuracy: 15,
        address: 'Renigunta Junction, Tirupati District, AP',
        updatedAt: now - 210_000,
      },
    },
    {
      id: 'contact_daniel',
      name: 'Suresh Kumar',
      email: 'suresh.kumar@example.com',
      phone: '+91 94401 78234',
      phoneVerified: true,
      trustLabel: 'Colleague',
      defaultLocation: {
        lat: 13.5835,
        lng: 79.3177,
        accuracy: 20,
        address: 'Chandragiri Main Road, Tirupati District, AP',
        updatedAt: now - 480_000,
      },
    },
  ];
}

export function createDemoUser(): UserProfile {
  return {
    id: 'user_demo_self',
    name: 'Sai Charitesh',
    email: 'saicharitesh@example.com',
    phone: '+91 98480 99001',
    phoneVerified: true,
    defaultShareMinutes: 60,
    maskPhoneInDirectory: true,
    requireManualApproval: true,
    createdAt: Date.now() - 86_400_000 * 14,
  };
}

export function seedWorkspaceForUser(user: UserProfile, contacts: DirectoryContact[]): {
  requests: LocationRequest[];
  sessions: SharingSession[];
  notifications: AppNotification[];
  history: HistoryEntry[];
} {
  const now = Date.now();
  const priya = contacts[0]; // Tirupati
  const karthik = contacts[1]; // Srikalahasti
  const ananya = contacts[2]; // Renigunta
  const suresh = contacts[3]; // Chandragiri

  const priyaSession: SharingSession = {
    id: 'sess_priya_live',
    ownerId: priya.id,
    ownerName: priya.name,
    ownerPhone: priya.phone,
    ownerAvatarUrl: priya.avatarUrl,
    viewerIds: [user.id],
    direction: 'incoming',
    status: 'active',
    startedAt: now - 14 * 60_000,
    expiresAt: now + 46 * 60_000,
    durationMinutes: 60,
    coords: priya.defaultLocation,
  };

  const karthikSession: SharingSession = {
    id: 'sess_karthik_live',
    ownerId: karthik.id,
    ownerName: karthik.name,
    ownerPhone: karthik.phone,
    ownerAvatarUrl: karthik.avatarUrl,
    viewerIds: [user.id],
    direction: 'incoming',
    status: 'active',
    startedAt: now - 10 * 60_000,
    expiresAt: now + 50 * 60_000,
    durationMinutes: 60,
    coords: karthik.defaultLocation,
  };

  const ananyaSession: SharingSession = {
    id: 'sess_ananya_live',
    ownerId: ananya.id,
    ownerName: ananya.name,
    ownerPhone: ananya.phone,
    ownerAvatarUrl: ananya.avatarUrl,
    viewerIds: [user.id],
    direction: 'incoming',
    status: 'active',
    startedAt: now - 26 * 60_000,
    expiresAt: now + 4 * 60_000 + 30_000,
    durationMinutes: 30,
    coords: ananya.defaultLocation,
    expiringSoonNotified: false,
  };

  const requests: LocationRequest[] = [
    {
      id: 'req_suresh_in',
      fromUserId: suresh.id,
      fromName: suresh.name,
      fromPhone: suresh.phone,
      fromAvatarUrl: suresh.avatarUrl,
      toUserId: user.id,
      toName: user.name,
      toPhone: user.phone,
      note: 'Driving from Chandragiri to Tirupati — share your live pin when free?',
      requestedDurationMinutes: 30,
      status: 'pending',
      createdAt: now - 3 * 60_000,
    },
    {
      id: 'req_karthik_out',
      fromUserId: user.id,
      fromName: user.name,
      fromPhone: user.phone,
      toUserId: karthik.id,
      toName: karthik.name,
      toPhone: karthik.phone,
      toAvatarUrl: karthik.avatarUrl,
      note: 'Checking your arrival time at Srikalahasti.',
      requestedDurationMinutes: 60,
      status: 'accepted',
      createdAt: now - 12 * 60_000,
      respondedAt: now - 10 * 60_000,
      sessionId: karthikSession.id,
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif_1',
      kind: 'request_received',
      title: `Location request from ${suresh.name}`,
      body: 'Requested live access for 30 minutes from Chandragiri area. Approval is required.',
      createdAt: now - 3 * 60_000,
      read: false,
      relatedTab: 'requests',
    },
    {
      id: 'notif_2',
      kind: 'sharing_started',
      title: `${karthik.name} started sharing from Srikalahasti`,
      body: 'Active session expires automatically in 50 minutes.',
      createdAt: now - 10 * 60_000,
      read: false,
      relatedTab: 'overview',
    },
    {
      id: 'notif_3',
      kind: 'request_accepted',
      title: `${priya.name} is sharing live in Tirupati`,
      body: 'You now have permission-based access until the session ends.',
      createdAt: now - 14 * 60_000,
      read: true,
      relatedTab: 'overview',
    },
  ];

  const history: HistoryEntry[] = [
    {
      id: 'hist_1',
      contactName: priya.name,
      contactPhone: priya.phone,
      direction: 'incoming',
      actionLabel: 'Live session approved',
      status: 'active',
      startedAt: priyaSession.startedAt,
      durationMinutes: 60,
      addressLabel: priya.defaultLocation.address,
    },
    {
      id: 'hist_2',
      contactName: karthik.name,
      contactPhone: karthik.phone,
      direction: 'incoming',
      actionLabel: 'Srikalahasti trip share',
      status: 'active',
      startedAt: karthikSession.startedAt,
      durationMinutes: 60,
      addressLabel: karthik.defaultLocation.address,
    },
    {
      id: 'hist_3',
      contactName: ananya.name,
      contactPhone: ananya.phone,
      direction: 'incoming',
      actionLabel: 'Station pickup check-in',
      status: 'active',
      startedAt: ananyaSession.startedAt,
      durationMinutes: 30,
      addressLabel: ananya.defaultLocation.address,
    },
    {
      id: 'hist_4',
      contactName: suresh.name,
      contactPhone: suresh.phone,
      direction: 'outgoing',
      actionLabel: 'Evening highway share',
      status: 'stopped',
      startedAt: now - 86_400_000 - 3_600_000,
      endedAt: now - 86_400_000 - 1_800_000,
      durationMinutes: 30,
      addressLabel: 'Alipiri Toll Gate, Tirupati, AP',
    },
  ];

  return {
    requests,
    sessions: [priyaSession, karthikSession, ananyaSession],
    notifications,
    history,
  };
}

export function loadAppState(): AppState {
  const defaultContacts = createSeedContacts();
  const fallback: AppState = {
    currentUser: null,
    registeredAccounts: [],
    contacts: defaultContacts,
    requests: [],
    sessions: [],
    photos: [],
    notifications: [],
    history: [],
    browserNotificationsEnabled: false,
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // If user had an existing v1 session signed in, preserve their account & photos
      // while upgrading the region seeds to Tirupati District & Srikalahasti, AP.
      const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw) as Partial<AppState>;
        window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        if (legacy.currentUser) {
          const seeded = seedWorkspaceForUser(legacy.currentUser, defaultContacts);
          return {
            ...fallback,
            currentUser: legacy.currentUser,
            registeredAccounts: Array.isArray(legacy.registeredAccounts) ? legacy.registeredAccounts : [],
            contacts: defaultContacts,
            requests: seeded.requests,
            sessions: seeded.sessions,
            photos: Array.isArray(legacy.photos) ? legacy.photos : [],
            notifications: seeded.notifications,
            history: seeded.history,
            browserNotificationsEnabled: Boolean(legacy.browserNotificationsEnabled),
          };
        }
      }
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      ...fallback,
      ...parsed,
      contacts: Array.isArray(parsed.contacts) && parsed.contacts.length > 0 ? parsed.contacts : defaultContacts,
      requests: Array.isArray(parsed.requests) ? parsed.requests : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      photos: Array.isArray(parsed.photos) ? parsed.photos : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      registeredAccounts: Array.isArray(parsed.registeredAccounts) ? parsed.registeredAccounts : [],
    };
  } catch {
    return fallback;
  }
}

export function saveAppState(state: AppState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Handle storage quota gracefully (e.g., large photo gallery)
  }
}
