import React, { useMemo, useState } from 'react';
import {
  MapPin,
  Radio,
  StopCircle,
  Search,
  Send,
  Phone,
  Check,
  X,
  UserPlus,
  Clock,
  Navigation,
  ShieldCheck,
  AlertCircle,
  Link2,
  Mail,
  Copy,
} from 'lucide-react';
import type {
  DirectoryContact,
  LocationCoords,
  LocationRequest,
  SharingSession,
  UserProfile,
} from '../types/tracker';
import {
  distanceKm,
  formatCoords,
  formatCountdown,
  formatRelativeTime,
  maskPhoneNumber,
  normalizePhoneDigits,
} from '../lib/storage';
import { LiveMap } from './LiveMap';

function ContactAvatar({ name, avatarUrl, size = 'md' }: { name: string; avatarUrl?: string; size?: 'sm' | 'md' }) {
  const cls = size === 'sm' ? 'w-9 h-9 text-xs' : 'w-10 h-10 text-sm';
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${cls} rounded-full object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }
  return (
    <div
      className={`${cls} rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center shrink-0 border border-blue-200/70`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

interface InviteTarget {
  phone: string;
  name?: string;
  email?: string;
  durationMinutes: number;
}

function EmailInviteModal({
  target,
  senderName,
  onClose,
}: {
  target: InviteTarget | null;
  senderName: string;
  onClose: () => void;
}) {
  const [recipientEmail, setRecipientEmail] = useState(
    target?.email && target.email !== 'invite@pending' && target.email !== 'contact@example.com'
      ? target.email
      : '',
  );
  const [copied, setCopied] = useState<'none' | 'link' | 'message'>('none');

  if (!target) return null;

  const digits = normalizePhoneDigits(target.phone);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const inviteLink = `${origin}/?shareRequest=${encodeURIComponent(digits || target.phone)}`;
  const subject = `${senderName} requested your live location on SafePin`;
  const messageBody = [
    `Hi${target.name ? ` ${target.name}` : ''},`,
    '',
    `${senderName} is requesting to share live GPS location with you on SafePin (${target.durationMinutes} min session) around Tirupati District, AP.`,
    '',
    `Open this link to review and accept or decline:`,
    inviteLink,
    '',
    `Your location is never shared until you explicitly approve it.`,
  ].join('\n');

  const mailtoHref = `mailto:${encodeURIComponent(recipientEmail.trim())}?subject=${encodeURIComponent(
    subject,
  )}&body=${encodeURIComponent(messageBody)}`;

  const copyText = async (text: string, mode: 'link' | 'message') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(mode);
      window.setTimeout(() => setCopied('none'), 2200);
    } catch {
      setCopied('none');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-invite-title"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="w-4.5 h-4.5 text-blue-600" aria-hidden="true" />
            <h3 id="email-invite-title" className="text-base font-bold text-slate-900">
              Share Location Request Link
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="text-xs text-slate-600">
            For <span className="font-semibold text-slate-900">{target.name || target.phone}</span>{' '}
            <span className="font-mono text-slate-500">({target.phone})</span>
          </div>

          <div>
            <label htmlFor="invite-email" className="block text-sm font-medium text-slate-700 mb-1.5">
              Friend's Gmail / Email address
            </label>
            <input
              id="invite-email"
              type="email"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="friend@gmail.com"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600">Invite link</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteLink}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs text-slate-700"
              />
              <button
                type="button"
                onClick={() => void copyText(inviteLink, 'link')}
                className="py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{copied === 'link' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600">Message preview</span>
            <textarea
              readOnly
              rows={5}
              value={messageBody}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 leading-relaxed resize-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <a
              href={mailtoHref}
              className="flex-1 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Mail className="w-4 h-4" aria-hidden="true" />
              <span>Open Email App</span>
            </a>
            <button
              type="button"
              onClick={() => void copyText(messageBody, 'message')}
              className="py-2.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-4 h-4" aria-hidden="true" />
              <span>{copied === 'message' ? 'Copied!' : 'Copy Message'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Opens your device's default email app (such as Gmail) with the request pre-filled — no account connection needed.
          </p>
        </div>
      </div>
    </div>
  );
}

interface OverviewPanelProps {
  currentUser: UserProfile;
  contacts: DirectoryContact[];
  requests: LocationRequest[];
  myLocation: LocationCoords | null;
  myActiveSession: SharingSession | null;
  incomingSessions: SharingSession[];
  pendingIncomingRequests: LocationRequest[];
  focusedSessionId: string | null;
  selectedDuration: number;
  isLocating: boolean;
  locationError: string;
  now: number;
  onChangeDuration: (minutes: number) => void;
  onStartSharing: (durationMinutes: number, useSimulated?: boolean) => void;
  onStopSharing: () => void;
  onLocateMe: () => void;
  onSelectSession: (id: string | null) => void;
  onAcceptRequest: (requestId: string, durationMinutes: number) => void;
  onRejectRequest: (requestId: string) => void;
  onSendRequest: (contact: DirectoryContact, durationMinutes: number, note: string) => void;
  onRequestNewPhone: (phone: string, durationMinutes: number) => void;
  onCopyInviteLink: (phone: string, name?: string) => void;
  onOpenContacts: () => void;
}

const DURATION_OPTIONS = [
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '4h', minutes: 240 },
];

export function OverviewPanel({
  currentUser,
  contacts,
  requests,
  myLocation,
  myActiveSession,
  incomingSessions,
  pendingIncomingRequests,
  focusedSessionId,
  selectedDuration,
  isLocating,
  locationError,
  now,
  onChangeDuration,
  onStartSharing,
  onStopSharing,
  onLocateMe,
  onSelectSession,
  onAcceptRequest,
  onRejectRequest,
  onSendRequest,
  onRequestNewPhone,
  onCopyInviteLink,
  onOpenContacts,
}: OverviewPanelProps) {
  const [phoneQuery, setPhoneQuery] = useState('');
  const [inviteTarget, setInviteTarget] = useState<InviteTarget | null>(null);

  const normalizedQuery = normalizePhoneDigits(phoneQuery);
  const matchingContacts = useMemo(() => {
    const q = phoneQuery.trim().toLowerCase();
    if (!q) return [];
    return contacts.filter((c) => {
      const nameHit = c.name.toLowerCase().includes(q);
      const phoneHit = normalizedQuery.length > 0 && normalizePhoneDigits(c.phone).includes(normalizedQuery);
      return nameHit || phoneHit;
    });
  }, [contacts, phoneQuery, normalizedQuery]);

  const canInviteNewNumber = normalizedQuery.length >= 7 && matchingContacts.length === 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
      {/* Main Interactive Map */}
      <div className="xl:col-span-8 h-[460px] sm:h-[540px] xl:h-[calc(100vh-148px)] xl:min-h-[560px]">
        <LiveMap
          myLocation={myLocation}
          myName={currentUser.name}
          isSharingMine={Boolean(myActiveSession)}
          myActiveSession={myActiveSession}
          incomingSessions={incomingSessions}
          focusedSessionId={focusedSessionId}
          now={now}
          onSelectSession={onSelectSession}
          onLocateMe={onLocateMe}
          onStopMySharing={onStopSharing}
          isLocating={isLocating}
        />
      </div>

      {/* Right Control & Contacts Rail */}
      <div className="xl:col-span-4 flex flex-col gap-5 xl:h-[calc(100vh-148px)] xl:min-h-[560px] xl:overflow-y-auto pr-0 xl:pr-1">
        {/* Find Friend by Phone Number */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-slate-900">Find Friend by Phone Number</h2>
            <p className="text-xs text-slate-500">
              Search a number to view an active pin or send a consent request.
            </p>
          </div>

          <div className="relative">
            <Phone
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={phoneQuery}
              onChange={(e) => setPhoneQuery(e.target.value)}
              placeholder="e.g. 98490 33188 or friend name"
              className="w-full pl-9 pr-8 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
            {phoneQuery && (
              <button
                type="button"
                onClick={() => setPhoneQuery('')}
                aria-label="Clear search"
                className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {matchingContacts.length > 0 && (
            <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
              {matchingContacts.map((contact) => {
                const liveSession = incomingSessions.find((s) => s.ownerId === contact.id);
                const pendingReq = requests.find(
                  (r) => r.toUserId === contact.id && r.status === 'pending',
                );

                return (
                  <div key={contact.id} className="py-2.5 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ContactAvatar name={contact.name} avatarUrl={contact.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">{contact.name}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums truncate">
                          {currentUser.maskPhoneInDirectory ? maskPhoneNumber(contact.phone) : contact.phone}
                        </div>
                      </div>
                    </div>

                    {liveSession ? (
                      <button
                        type="button"
                        onClick={() => onSelectSession(liveSession.id)}
                        className="py-1.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Find Pin</span>
                      </button>
                    ) : pendingReq ? (
                      <button
                        type="button"
                        onClick={() =>
                          setInviteTarget({
                            phone: contact.phone,
                            name: contact.name,
                            email: contact.email,
                            durationMinutes: pendingReq.requestedDurationMinutes,
                          })
                        }
                        className="py-1.5 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Send Link</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSendRequest(contact, selectedDuration, 'Checking your live location in Tirupati District.')}
                        className="py-1.5 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Request</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {canInviteNewNumber && (
            <div className="rounded-lg bg-blue-50/70 border border-blue-200 p-3 space-y-2.5">
              <div className="text-xs text-slate-700 leading-relaxed">
                <span className="font-mono font-semibold text-slate-900">{phoneQuery.trim()}</span> isn't sharing yet. Send a permission request or email an invite link so they can approve live GPS access.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const num = phoneQuery.trim();
                    onRequestNewPhone(num, selectedDuration);
                    setInviteTarget({ phone: num, durationMinutes: selectedDuration });
                    setPhoneQuery('');
                  }}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Send via Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCopyInviteLink(phoneQuery.trim())}
                  className="py-1.5 px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Link</span>
                </button>
              </div>
            </div>
          )}

          {phoneQuery.trim() && matchingContacts.length === 0 && !canInviteNewNumber && (
            <p className="text-xs text-slate-500">
              Enter at least 7 digits to invite a new phone number, or search <span className="font-mono">98480</span> / <span className="font-mono">98490</span>.
            </p>
          )}
        </section>

        {/* My Sharing Control Panel */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold text-slate-900">Your GPS Sharing</h2>
              <p className="text-xs text-slate-500">
                {myActiveSession
                  ? `Active · Expires automatically in ${formatCountdown(myActiveSession.expiresAt, now)}`
                  : 'Private · Visible only after you share'}
              </p>
            </div>
            {myActiveSession ? (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5 shrink-0">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                Live
              </span>
            ) : (
              <span className="text-xs font-medium text-slate-500 shrink-0">Off</span>
            )}
          </div>

          {!myActiveSession ? (
            <>
              <div className="space-y-2">
                <span className="text-xs font-medium text-slate-600 block">Auto-expire duration</span>
                <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg" role="radiogroup" aria-label="Sharing duration">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.minutes}
                      type="button"
                      onClick={() => onChangeDuration(opt.minutes)}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        selectedDuration === opt.minutes
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onStartSharing(selectedDuration, false)}
                disabled={isLocating}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Radio className="w-4 h-4" aria-hidden="true" />
                <span>{isLocating ? 'Acquiring GPS…' : 'Start Sharing My Location'}</span>
              </button>

              {locationError && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{locationError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartSharing(selectedDuration, true)}
                    className="w-full py-1.5 px-3 rounded-md bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Use Sample GPS Location (Tirupati, AP)
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="rounded-lg bg-blue-50/70 border border-blue-100 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-blue-900">Session countdown</span>
                  <span className="font-mono font-bold text-blue-700 tabular-nums">
                    {formatCountdown(myActiveSession.expiresAt, now)}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-snug">{myActiveSession.coords.address}</p>
                <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {formatCoords(myActiveSession.coords.lat, myActiveSession.coords.lng)}
                  {myActiveSession.isSimulated ? ' · Sample coordinates' : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={onStopSharing}
                className="w-full py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <StopCircle className="w-4 h-4" aria-hidden="true" />
                <span>Stop Sharing Immediately</span>
              </button>
            </div>
          )}
        </section>

        {/* Pending Incoming Request Quick Approval */}
        {pendingIncomingRequests.length > 0 && (
          <section className="bg-white rounded-xl border border-amber-200 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Pending Request{pendingIncomingRequests.length > 1 ? `s (${pendingIncomingRequests.length})` : ''}
              </h2>
              <span className="text-xs font-medium text-amber-700">Approval needed</span>
            </div>

            {pendingIncomingRequests.slice(0, 2).map((req) => (
              <div key={req.id} className="pt-2 border-t border-slate-100 first:border-t-0 first:pt-0 space-y-2.5">
                <div className="flex items-center gap-3">
                  <ContactAvatar name={req.fromName} avatarUrl={req.fromAvatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900 truncate">{req.fromName}</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      Requests {req.requestedDurationMinutes}m · {formatRelativeTime(req.createdAt)}
                    </div>
                  </div>
                </div>
                {req.note && <p className="text-xs text-slate-600 leading-relaxed">{req.note}</p>}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAcceptRequest(req.id, req.requestedDurationMinutes)}
                    className="flex-1 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Accept ({req.requestedDurationMinutes}m)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectRequest(req.id)}
                    className="flex-1 py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Accepted Active Contacts List */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 flex-1 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">
              Active Shared Contacts ({incomingSessions.length})
            </h2>
            <button
              type="button"
              onClick={onOpenContacts}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Request more
            </button>
          </div>

          {incomingSessions.length === 0 ? (
            <div className="py-8 text-center space-y-3 my-auto">
              <MapPin className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800">No contacts sharing right now</p>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  Search for a friend by phone number and send a permission-based request to see their live GPS pin.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenContacts}
                className="py-2 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Search by Phone Number
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {incomingSessions.map((session) => {
                const isSelected = focusedSessionId === session.id;
                const remainingMs = session.expiresAt - now;
                const isExpiringSoon = remainingMs <= 5 * 60_000;
                const dist = myLocation
                  ? distanceKm(
                      myLocation.lat,
                      myLocation.lng,
                      session.coords.lat,
                      session.coords.lng,
                    )
                  : null;

                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => onSelectSession(session.id)}
                    className={`w-full text-left py-3.5 px-2.5 -mx-2.5 rounded-lg transition-colors cursor-pointer flex items-start gap-3 ${
                      isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <ContactAvatar name={session.ownerName} avatarUrl={session.ownerAvatarUrl} />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {session.ownerName}
                        </span>
                        <span
                          className={`font-mono text-xs font-medium tabular-nums shrink-0 ${
                            isExpiringSoon ? 'text-amber-700' : 'text-blue-700'
                          }`}
                        >
                          {formatCountdown(session.expiresAt, now)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate">{session.coords.address}</p>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 pt-0.5 tabular-nums">
                        <span className={isExpiringSoon ? 'text-amber-700 font-medium' : 'text-emerald-700 font-medium'}>
                          {isExpiringSoon ? 'Expiring soon' : 'Live'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(session.coords.updatedAt)}</span>
                        {dist !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5">
                              <Navigation className="w-3 h-3" aria-hidden="true" />
                              {dist < 1 ? `${Math.round(dist * 1000)}m` : `${dist.toFixed(1)} km`}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {inviteTarget && (
        <EmailInviteModal
          key={`${inviteTarget.phone}-${inviteTarget.durationMinutes}`}
          target={inviteTarget}
          senderName={currentUser.name}
          onClose={() => setInviteTarget(null)}
        />
      )}
    </div>
  );
}

interface ContactsPanelProps {
  contacts: DirectoryContact[];
  requests: LocationRequest[];
  activeIncomingSessions: SharingSession[];
  maskPhones: boolean;
  onSendRequest: (contact: DirectoryContact, durationMinutes: number, note: string) => void;
  onAddContact: (name: string, phone: string, email: string, trustLabel: string) => void;
  onFocusContactSession: (sessionId: string) => void;
}

export function ContactsPanel({
  contacts,
  requests,
  activeIncomingSessions,
  maskPhones,
  onSendRequest,
  onAddContact,
  onFocusContactSession,
}: ContactsPanelProps) {
  const [query, setQuery] = useState('');
  const [selectedContact, setSelectedContact] = useState<DirectoryContact | null>(null);
  const [requestDuration, setRequestDuration] = useState(60);
  const [requestNote, setRequestNote] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newLabel, setNewLabel] = useState('Friend');
  const [addError, setAddError] = useState('');

  const filteredContacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = normalizePhoneDigits(query);
    if (!q) return contacts;
    return contacts.filter((c) => {
      const nameMatch = c.name.toLowerCase().includes(q);
      const emailMatch = c.email.toLowerCase().includes(q);
      const phoneMatch = qDigits.length > 0 && normalizePhoneDigits(c.phone).includes(qDigits);
      return nameMatch || emailMatch || phoneMatch;
    });
  }, [contacts, query]);

  const handleSubmitRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContact) return;
    onSendRequest(selectedContact, requestDuration, requestNote.trim());
    setSelectedContact(null);
    setRequestNote('');
  };

  const handleCreateContact = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError('');
    if (newName.trim().length < 2) {
      setAddError('Enter a contact name.');
      return;
    }
    if (normalizePhoneDigits(newPhone).length < 7) {
      setAddError('Enter a valid phone number.');
      return;
    }
    onAddContact(newName.trim(), newPhone.trim(), newEmail.trim() || 'contact@example.com', newLabel);
    setNewName('');
    setNewPhone('');
    setNewEmail('');
    setNewLabel('Friend');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Search Header */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">Search Registered Users</h2>
            <p className="text-sm text-slate-600">
              Find friends or family by mobile number and send a permission-based location request.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="py-2 px-4 rounded-lg border border-slate-300 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-800 hover:text-blue-700 text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>{showAddForm ? 'Close Form' : 'Add Contact'}</span>
          </button>
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by phone number (e.g. 98480, 33188) or friend's name…"
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
          />
        </div>

        {showAddForm && (
          <form onSubmit={handleCreateContact} className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Full name"
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              required
            />
            <input
              type="tel"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="+91 98480 12345"
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              required
            />
            <select
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="Family">Family</option>
              <option value="Friend">Friend</option>
              <option value="Trusted Contact">Trusted Contact</option>
              <option value="Colleague">Colleague</option>
            </select>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Save Contact
            </button>
            {addError && (
              <p className="sm:col-span-2 lg:col-span-4 text-xs text-red-600 font-medium">{addError}</p>
            )}
          </form>
        )}
      </section>

      {/* Contact Directory Table / Rows */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Directory Results ({filteredContacts.length})
          </h3>
          <span className="text-xs text-slate-500">
            {maskPhones ? 'Phone masking enabled' : 'Full numbers visible'}
          </span>
        </div>

        {filteredContacts.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Phone className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-800">No user matched that phone number</p>
            <p className="text-xs text-slate-500">
              Try searching with partial digits like <span className="font-mono">98480</span>, <span className="font-mono">33188</span>, or add a friend above. Note: live GPS appears only after your friend accepts the request.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredContacts.map((contact) => {
              const activeSession = activeIncomingSessions.find((s) => s.ownerId === contact.id);
              const pendingReq = requests.find(
                (r) => r.toUserId === contact.id && r.status === 'pending',
              );

              return (
                <div
                  key={contact.id}
                  className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <ContactAvatar name={contact.name} avatarUrl={contact.avatarUrl} />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900">{contact.name}</span>
                        {contact.phoneVerified && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700">
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            Verified
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                        <span className="font-mono tabular-nums">
                          {maskPhones ? maskPhoneNumber(contact.phone) : contact.phone}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{contact.trustLabel}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {activeSession ? (
                      <button
                        type="button"
                        onClick={() => onFocusContactSession(activeSession.id)}
                        className="py-2 px-3.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>View Live Map</span>
                      </button>
                    ) : pendingReq ? (
                      <span className="py-2 px-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        Awaiting Approval
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedContact(contact)}
                        className="py-2 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Request Location</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Request Composition Modal */}
      {selectedContact && (
        <div
          className="fixed inset-0 z-[1000] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Send Location Request</h3>
              <button
                type="button"
                onClick={() => setSelectedContact(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close request modal"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSubmitRequest} className="p-6 space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <ContactAvatar name={selectedContact.name} avatarUrl={selectedContact.avatarUrl} />
                <div>
                  <div className="text-sm font-semibold text-slate-900">{selectedContact.name}</div>
                  <div className="font-mono text-xs text-slate-500">
                    {maskPhones ? maskPhoneNumber(selectedContact.phone) : selectedContact.phone}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">Requested sharing duration</label>
                <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.minutes}
                      type="button"
                      onClick={() => setRequestDuration(opt.minutes)}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        requestDuration === opt.minutes
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="req-note" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Message (optional)
                </label>
                <textarea
                  id="req-note"
                  rows={3}
                  maxLength={200}
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  placeholder="Let them know why you're checking in…"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                />
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                Their location will stay hidden until they explicitly accept this request.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedContact(null)}
                  className="py-2 px-4 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>Send Request</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
