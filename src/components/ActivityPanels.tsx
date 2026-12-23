import React, { useMemo, useState } from 'react';
import {
  Check,
  X,
  Bell,
  BellRing,
  Camera,
  Trash2,
  MapPin,
  Clock,
  ShieldCheck,
  LogOut,
  Search,
  Lock,
  CheckCheck,
  RotateCcw,
} from 'lucide-react';
import type {
  AppNotification,
  CapturedPhoto,
  HistoryEntry,
  LocationRequest,
  UserProfile,
} from '../types/tracker';
import {
  formatRelativeTime,
  formatTimestamp,
  maskPhoneNumber,
  normalizePhoneDigits,
} from '../lib/storage';

/* ---------------- Requests Panel ---------------- */

interface RequestsPanelProps {
  currentUserId: string;
  requests: LocationRequest[];
  maskPhones: boolean;
  onAcceptRequest: (requestId: string, durationMinutes: number) => void;
  onRejectRequest: (requestId: string) => void;
  onCancelRequest: (requestId: string) => void;
}

export function RequestsPanel({
  currentUserId,
  requests,
  maskPhones,
  onAcceptRequest,
  onRejectRequest,
  onCancelRequest,
}: RequestsPanelProps) {
  const [tab, setTab] = useState<'incoming' | 'outgoing'>('incoming');
  const [overrideDurations, setOverrideDurations] = useState<Record<string, number>>({});

  const incoming = useMemo(
    () => requests.filter((r) => r.toUserId === currentUserId).sort((a, b) => b.createdAt - a.createdAt),
    [requests, currentUserId],
  );
  const outgoing = useMemo(
    () => requests.filter((r) => r.fromUserId === currentUserId).sort((a, b) => b.createdAt - a.createdAt),
    [requests, currentUserId],
  );

  const list = tab === 'incoming' ? incoming : outgoing;

  const statusTextClass = (status: LocationRequest['status']) => {
    switch (status) {
      case 'accepted':
        return 'text-emerald-700';
      case 'rejected':
      case 'cancelled':
        return 'text-red-700';
      case 'expired':
        return 'text-slate-500';
      default:
        return 'text-amber-700';
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-slate-900">Location Requests</h2>
          <p className="text-sm text-slate-600">
            No coordinates are revealed until a request is explicitly accepted.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'incoming'}
            onClick={() => setTab('incoming')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'incoming' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Incoming ({incoming.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'outgoing'}
            onClick={() => setTab('outgoing')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'outgoing' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sent ({outgoing.length})
          </button>
        </div>
      </div>

      <section className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
        {list.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Clock className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-800">
              {tab === 'incoming' ? 'No incoming requests' : 'No sent requests yet'}
            </p>
            <p className="text-xs text-slate-500">
              {tab === 'incoming'
                ? 'When a trusted contact requests your GPS location, it will appear here for approval.'
                : 'Search for a contact by phone number to send your first request.'}
            </p>
          </div>
        ) : (
          list.map((req) => {
            const personName = tab === 'incoming' ? req.fromName : req.toName;
            const personPhone = tab === 'incoming' ? req.fromPhone : req.toPhone;
            const chosenMinutes = overrideDurations[req.id] ?? req.requestedDurationMinutes;

            return (
              <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-900">{personName}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className={`text-xs font-semibold capitalize ${statusTextClass(req.status)}`}>
                      {req.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap tabular-nums">
                    <span className="font-mono">{maskPhones ? maskPhoneNumber(personPhone) : personPhone}</span>
                    <span aria-hidden="true">·</span>
                    <span>{req.requestedDurationMinutes} min session</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(req.createdAt)}</span>
                  </div>
                  {req.note && <p className="text-sm text-slate-700 leading-relaxed pt-0.5">{req.note}</p>}
                </div>

                {req.status === 'pending' && tab === 'incoming' && (
                  <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                    <select
                      aria-label={`Duration for ${personName}`}
                      value={chosenMinutes}
                      onChange={(e) =>
                        setOverrideDurations((prev) => ({
                          ...prev,
                          [req.id]: Number(e.target.value),
                        }))
                      }
                      className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value={15}>15 min</option>
                      <option value={30}>30 min</option>
                      <option value={60}>1 hour</option>
                      <option value={240}>4 hours</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onAcceptRequest(req.id, chosenMinutes)}
                      className="py-2 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Accept</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRejectRequest(req.id)}
                      className="py-2 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}

                {req.status === 'pending' && tab === 'outgoing' && (
                  <button
                    type="button"
                    onClick={() => onCancelRequest(req.id)}
                    className="py-2 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-red-50 hover:border-red-200 text-slate-700 hover:text-red-700 text-xs font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    Cancel Request
                  </button>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}

/* ---------------- History Panel ---------------- */

interface HistoryPanelProps {
  history: HistoryEntry[];
  maskPhones: boolean;
}

export function HistoryPanel({ history, maskPhones }: HistoryPanelProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'stopped' | 'expired' | 'rejected'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history
      .filter((item) => (filter === 'all' ? true : item.status === filter))
      .filter(
        (item) =>
          !q ||
          item.contactName.toLowerCase().includes(q) ||
          item.addressLabel.toLowerCase().includes(q) ||
          item.actionLabel.toLowerCase().includes(q),
      )
      .sort((a, b) => b.startedAt - a.startedAt);
  }, [history, search, filter]);

  const statusLabelColor = (status: HistoryEntry['status']) => {
    switch (status) {
      case 'active':
      case 'accepted':
        return 'text-emerald-700';
      case 'stopped':
      case 'rejected':
        return 'text-red-700';
      case 'expired':
        return 'text-amber-700';
      default:
        return 'text-slate-600';
    }
  };

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-slate-900">Sharing History</h2>
          <p className="text-sm text-slate-600">
            Audit trail of approved location sessions, manual stops, and expired requests.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
          {(['all', 'active', 'stopped', 'expired', 'rejected'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === status ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <div className="relative max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by contact or address…"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-5">Contact</th>
                <th className="py-3 px-4">Activity</th>
                <th className="py-3 px-4">Location Summary</th>
                <th className="py-3 px-4">Started</th>
                <th className="py-3 px-4 text-right">Duration</th>
                <th className="py-3 px-5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    No matching history records found.
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-5">
                      <div className="font-semibold text-slate-900">{entry.contactName}</div>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {maskPhones ? maskPhoneNumber(entry.contactPhone) : entry.contactPhone}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{entry.actionLabel}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[240px] truncate">
                      {entry.addressLabel}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      {formatTimestamp(entry.startedAt)}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-700 text-right tabular-nums whitespace-nowrap">
                      {entry.durationMinutes ? `${entry.durationMinutes} min` : '—'}
                    </td>
                    <td className={`py-3 px-5 text-xs font-semibold text-right capitalize whitespace-nowrap ${statusLabelColor(entry.status)}`}>
                      {entry.status}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ---------------- Photos Panel ---------------- */

interface PhotosPanelProps {
  photos: CapturedPhoto[];
  onOpenCamera: () => void;
  onDeletePhoto: (id: string) => void;
}

export function PhotosPanel({ photos, onOpenCamera, onDeletePhoto }: PhotosPanelProps) {
  const [viewingPhoto, setViewingPhoto] = useState<CapturedPhoto | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-slate-900">Safety Check-in Photos</h2>
          <p className="text-sm text-slate-600">
            Voluntarily captured or uploaded images stored locally. You can delete any photo anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCamera}
          className="py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start"
        >
          <Camera className="w-4 h-4" aria-hidden="true" />
          <span>Open Camera</span>
        </button>
      </div>

      {photos.length === 0 ? (
        <section className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-4">
          <Camera className="w-10 h-10 text-slate-300 mx-auto" aria-hidden="true" />
          <div className="space-y-1 max-w-sm mx-auto">
            <h3 className="text-sm font-bold text-slate-900">No check-in photos saved yet</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              The camera is never accessed automatically. Open the optional camera dialog whenever you want to capture and save a photo.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCamera}
            className="py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Capture First Photo
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {photos
            .slice()
            .sort((a, b) => b.capturedAt - a.capturedAt)
            .map((photo) => (
              <article key={photo.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
                <button
                  type="button"
                  onClick={() => setViewingPhoto(photo)}
                  className="aspect-[4/3] w-full overflow-hidden bg-slate-100 cursor-pointer group"
                >
                  <img
                    src={photo.dataUrl}
                    alt={photo.caption}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 line-clamp-1">{photo.caption}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {formatTimestamp(photo.capturedAt)} · {photo.source === 'camera' ? 'Camera' : 'Uploaded'}
                    </p>
                    {photo.coords && (
                      <p className="text-xs text-blue-700 flex items-center gap-1 truncate pt-0.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{photo.coords.address}</span>
                      </p>
                    )}
                  </div>

                  {confirmDeleteId === photo.id ? (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-xs font-medium text-red-700">Delete photo?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeletePhoto(photo.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setViewingPhoto(photo)}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        View full size
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(photo.id)}
                        className="text-xs font-medium text-slate-500 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
        </div>
      )}

      {/* Lightbox Modal */}
      {viewingPhoto && (
        <div
          className="fixed inset-0 z-[1000] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setViewingPhoto(null)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl overflow-hidden border border-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">{viewingPhoto.caption}</h3>
                <p className="text-xs text-slate-500 tabular-nums">{formatTimestamp(viewingPhoto.capturedAt)}</p>
              </div>
              <button
                type="button"
                onClick={() => setViewingPhoto(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close photo preview"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <img
              src={viewingPhoto.dataUrl}
              alt={viewingPhoto.caption}
              className="w-full max-h-[70vh] object-contain bg-slate-900"
            />
            {viewingPhoto.coords && (
              <div className="px-5 py-3 text-xs text-slate-600 flex items-center gap-2 border-t border-slate-200">
                <MapPin className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                <span>{viewingPhoto.coords.address}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Notifications Panel ---------------- */

interface NotificationsPanelProps {
  notifications: AppNotification[];
  browserAlertsEnabled: boolean;
  onToggleBrowserAlerts: () => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onOpenNotification: (notif: AppNotification) => void;
}

export function NotificationsPanel({
  notifications,
  browserAlertsEnabled,
  onToggleBrowserAlerts,
  onMarkAllRead,
  onClearAll,
  onOpenNotification,
}: NotificationsPanelProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  const kindLabel = (kind: AppNotification['kind']) => {
    switch (kind) {
      case 'request_received':
        return { label: 'Request', cls: 'text-amber-700' };
      case 'request_accepted':
        return { label: 'Accepted', cls: 'text-emerald-700' };
      case 'request_rejected':
        return { label: 'Rejected', cls: 'text-red-700' };
      case 'sharing_started':
        return { label: 'Sharing', cls: 'text-blue-700' };
      case 'expiring_soon':
        return { label: 'Expiring soon', cls: 'text-amber-700' };
      case 'sharing_stopped':
      case 'sharing_expired':
        return { label: 'Ended', cls: 'text-slate-600' };
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-slate-900">
            Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
          </h2>
          <p className="text-sm text-slate-600">
            Alerts for incoming requests, responses, active sharing, expiring timers, and stopped sessions.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onToggleBrowserAlerts}
            className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              browserAlertsEnabled
                ? 'bg-blue-50 border-blue-200 text-blue-700'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {browserAlertsEnabled ? (
              <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{browserAlertsEnabled ? 'Browser Alerts On' : 'Enable Browser Alerts'}</span>
          </button>

          {notifications.length > 0 && (
            <>
              <button
                type="button"
                onClick={onMarkAllRead}
                className="py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      <section className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
        {notifications.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Bell className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-800">All caught up</p>
            <p className="text-xs text-slate-500">New location request and session alerts will appear here.</p>
          </div>
        ) : (
          notifications
            .slice()
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((notif) => {
              const meta = kindLabel(notif.kind);
              return (
                <button
                  key={notif.id}
                  type="button"
                  onClick={() => onOpenNotification(notif)}
                  className={`w-full text-left px-5 py-4 flex items-start justify-between gap-4 transition-colors cursor-pointer ${
                    notif.read ? 'bg-white hover:bg-slate-50' : 'bg-blue-50/45 hover:bg-blue-50/80'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className={`font-semibold ${meta.cls}`}>{meta.label}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-500 tabular-nums">{formatRelativeTime(notif.createdAt)}</span>
                      {!notif.read && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-semibold text-blue-700">Unread</span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{notif.title}</div>
                    <p className="text-xs text-slate-600 leading-relaxed">{notif.body}</p>
                  </div>
                </button>
              );
            })
        )}
      </section>
    </div>
  );
}

/* ---------------- Profile & Privacy Panel ---------------- */

interface ProfilePanelProps {
  user: UserProfile;
  onUpdateProfile: (updates: Partial<UserProfile>) => void;
  onSignOut: () => void;
  onResetWorkspace: () => void;
}

export function ProfilePanel({
  user,
  onUpdateProfile,
  onSignOut,
  onResetWorkspace,
}: ProfilePanelProps) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState(user.phone);
  const [defaultMinutes, setDefaultMinutes] = useState(user.defaultShareMinutes);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const phoneChanged = normalizePhoneDigits(phone) !== normalizePhoneDigits(user.phone);
    onUpdateProfile({
      name: name.trim() || user.name,
      email: email.trim() || user.email,
      phone: phone.trim() || user.phone,
      phoneVerified: phoneChanged ? true : user.phoneVerified,
      defaultShareMinutes: defaultMinutes,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="space-y-0.5">
            <h2 className="text-lg font-bold text-slate-900">Account Profile</h2>
            <p className="text-sm text-slate-600">Manage your identity and default session expiry window.</p>
          </div>
          {user.phoneVerified && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 shrink-0">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              Phone Verified
            </span>
          )}
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                Full name
              </label>
              <input
                id="prof-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="prof-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
                Mobile number
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                Email address
              </label>
              <input
                id="prof-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="prof-duration" className="block text-sm font-medium text-slate-700 mb-1.5">
                Default sharing expiry
              </label>
              <select
                id="prof-duration"
                value={defaultMinutes}
                onChange={(e) => setDefaultMinutes(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={60}>1 hour</option>
                <option value={240}>4 hours</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              className="py-2.5 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Save Changes
            </button>
            {savedNotice && <span className="text-xs font-semibold text-emerald-700">Profile saved</span>}
          </div>
        </form>
      </section>

      {/* Privacy & Security Controls */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900">Privacy & Safety Controls</h3>

        <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-100">
          <div className="space-y-0.5">
            <div className="text-sm font-semibold text-slate-900">Mask phone numbers in lists</div>
            <p className="text-xs text-slate-500">
              Hide middle digits on contact directories and history tables to protect privacy.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={user.maskPhoneInDirectory}
            onClick={() => onUpdateProfile({ maskPhoneInDirectory: !user.maskPhoneInDirectory })}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
              user.maskPhoneInDirectory ? 'bg-blue-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                user.maskPhoneInDirectory ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-100">
          <div className="space-y-0.5">
            <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-blue-600" aria-hidden="true" />
              <span>Require manual approval for all requests</span>
            </div>
            <p className="text-xs text-slate-500">
              Always locked on. No contact can ever view your live GPS without your consent.
            </p>
          </div>
          <span className="text-xs font-semibold text-emerald-700 shrink-0">Always On</span>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onSignOut}
            className="py-2 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-red-700">Reset all local data?</span>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onResetWorkspace();
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer"
              >
                Confirm Reset
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="py-2 px-4 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-sm font-semibold flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Clear Local Data</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
