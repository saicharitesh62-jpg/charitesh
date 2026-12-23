export type DashboardTab =
  | 'overview'
  | 'contacts'
  | 'requests'
  | 'history'
  | 'photos'
  | 'notifications'
  | 'profile';

export interface LocationCoords {
  lat: number;
  lng: number;
  accuracy: number;
  address: string;
  updatedAt: number;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string; // E.164 or normalized digits display
  phoneVerified: boolean;
  avatarUrl?: string;
  roleLabel?: string;
  defaultShareMinutes: number;
  maskPhoneInDirectory: boolean;
  requireManualApproval: true;
  createdAt: number;
}

export interface DirectoryContact {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatarUrl?: string;
  phoneVerified: boolean;
  defaultLocation: LocationCoords;
  trustLabel: string;
}

export type RequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'expired';

export interface LocationRequest {
  id: string;
  fromUserId: string;
  fromName: string;
  fromPhone: string;
  fromAvatarUrl?: string;
  toUserId: string;
  toName: string;
  toPhone: string;
  toAvatarUrl?: string;
  note: string;
  requestedDurationMinutes: number;
  status: RequestStatus;
  createdAt: number;
  respondedAt?: number;
  sessionId?: string;
}

export type SessionStatus = 'active' | 'stopped' | 'expired';

export interface SharingSession {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerPhone: string;
  ownerAvatarUrl?: string;
  viewerIds: string[]; // users allowed to view this session
  direction: 'outgoing' | 'incoming';
  status: SessionStatus;
  startedAt: number;
  expiresAt: number;
  stoppedAt?: number;
  durationMinutes: number;
  coords: LocationCoords;
  expiringSoonNotified?: boolean;
  isSimulated?: boolean;
}

export interface CapturedPhoto {
  id: string;
  ownerId: string;
  dataUrl: string;
  caption: string;
  capturedAt: number;
  coords?: {
    lat: number;
    lng: number;
    address: string;
  };
  source: 'camera' | 'upload';
}

export type NotificationKind =
  | 'request_received'
  | 'request_accepted'
  | 'request_rejected'
  | 'sharing_started'
  | 'expiring_soon'
  | 'sharing_stopped'
  | 'sharing_expired';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  relatedTab?: DashboardTab;
}

export interface HistoryEntry {
  id: string;
  contactName: string;
  contactPhone: string;
  direction: 'outgoing' | 'incoming' | 'request';
  actionLabel: string;
  status: 'active' | 'completed' | 'expired' | 'rejected' | 'stopped' | 'accepted';
  startedAt: number;
  endedAt?: number;
  durationMinutes?: number;
  addressLabel: string;
}

export interface AppState {
  currentUser: UserProfile | null;
  registeredAccounts: UserProfile[];
  contacts: DirectoryContact[];
  requests: LocationRequest[];
  sessions: SharingSession[];
  photos: CapturedPhoto[];
  notifications: AppNotification[];
  history: HistoryEntry[];
  browserNotificationsEnabled: boolean;
}
