import React, { useState } from 'react';
import {
  Send,
  MessageSquare,
  MessageCircle,
  Share2,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  Phone,
  Clock,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  generateSecureRequestId,
  handleFirestoreError,
} from '../lib/firebase';
import { normalizePhoneDigits } from '../lib/storage';
import {
  buildInviteMessage,
  buildShareUrl,
  buildSmsHref,
  buildWhatsAppHref,
  canUseNativeShare,
} from '../lib/shareLinks';

interface CreatedInvite {
  requestId: string;
  targetPhone: string;
  durationMinutes: number;
  shareUrl: string;
  message: string;
  smsHref: string;
  whatsappHref: string;
  deliveredViaBackend: boolean;
  backendNotice?: string;
}

interface SendSmsRequestCardProps {
  requesterId: string;
  requesterName: string;
  defaultDuration: number;
  smsGatewayConfigured?: boolean;
  onRequestCreated: (requestId: string, targetPhone: string, deliveredAutomatically?: boolean) => void;
  onPreviewPermissionLink: (requestId: string) => void;
}

const DURATION_CHOICES = [
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '4h', minutes: 240 },
];

export function SendSmsRequestCard({
  requesterId,
  requesterName,
  defaultDuration,
  smsGatewayConfigured = false,
  onRequestCreated,
  onPreviewPermissionLink,
}: SendSmsRequestCardProps) {
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(
    [15, 30, 60, 240].includes(defaultDuration) ? defaultDuration : 60,
  );
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [createdInvite, setCreatedInvite] = useState<CreatedInvite | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedPhone = phone.trim();
    const digits = normalizePhoneDigits(trimmedPhone);
    if (digits.length < 7 || trimmedPhone.length > 24) {
      setError('Enter a valid mobile number (7–24 characters).');
      return;
    }

    const cleanNote = note.trim().slice(0, 240);
    const requestId = generateSecureRequestId();
    const path = `locationRequests/${requestId}`;

    setIsSending(true);
    try {
      await setDoc(doc(db, 'locationRequests', requestId), {
        requesterId,
        requesterName: requesterName.slice(0, 80) || 'SafePin User',
        targetPhone: trimmedPhone,
        note: cleanNote,
        durationMinutes,
        status: 'pending',
        responderId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const fallbackShareUrl = buildShareUrl(requestId);
      const fallbackMessage = buildInviteMessage(requesterName, durationMinutes, fallbackShareUrl);
      let shareUrl = fallbackShareUrl;
      let message = fallbackMessage;
      let smsHref = buildSmsHref(trimmedPhone, fallbackMessage);
      let whatsappHref = buildWhatsAppHref(trimmedPhone, fallbackMessage);
      let deliveredViaBackend = false;
      let backendNotice: string | undefined;

      // Dispatch through authenticated backend /api/sms/send route
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (idToken) {
          const apiRes = await fetch('/api/sms/send', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              requestId,
              phone: trimmedPhone,
              requesterName: requesterName.slice(0, 80) || 'SafePin User',
              durationMinutes,
            }),
          });
          const data = (await apiRes.json().catch(() => null)) as {
            delivered?: boolean;
            shareUrl?: string;
            message?: string;
            smsHref?: string;
            whatsappHref?: string;
            error?: string;
          } | null;

          if (data) {
            if (typeof data.shareUrl === 'string') shareUrl = data.shareUrl;
            if (typeof data.message === 'string') message = data.message;
            if (typeof data.smsHref === 'string') smsHref = data.smsHref;
            if (typeof data.whatsappHref === 'string') whatsappHref = data.whatsappHref;
            deliveredViaBackend = Boolean(data.delivered);
            if (!apiRes.ok && typeof data.error === 'string') {
              backendNotice = data.error;
            }
          }
        }
      } catch {
        // Keep seamless manual SMS/WhatsApp links if backend SMS dispatch is unavailable
      }

      setCreatedInvite({
        requestId,
        targetPhone: trimmedPhone,
        durationMinutes,
        shareUrl,
        message,
        smsHref,
        whatsappHref,
        deliveredViaBackend,
        backendNotice,
      });

      setPhone('');
      setNote('');
      onRequestCreated(requestId, trimmedPhone, deliveredViaBackend);
    } catch (err) {
      setError('Could not create request. Check your sign-in status and try again.');
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setIsSending(false);
    }
  };

  const handleCopy = async () => {
    if (!createdInvite) return;
    try {
      await navigator.clipboard.writeText(createdInvite.shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
      <div className="space-y-0.5">
        <h2 className="text-sm font-bold text-slate-900">Send Location Request</h2>
        <p className="text-xs text-slate-500">
          Generate a unique, permission-locked link and invite your friend via SMS or WhatsApp.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label htmlFor="sms-phone-input" className="block text-xs font-medium text-slate-700 mb-1">
            Friend mobile number
          </label>
          <div className="relative">
            <Phone
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="sms-phone-input"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98480 12345"
              maxLength={24}
              className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-700 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Auto-expire duration</span>
          </span>
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg" role="radiogroup">
            {DURATION_CHOICES.map((opt) => (
              <button
                key={opt.minutes}
                type="button"
                onClick={() => setDurationMinutes(opt.minutes)}
                className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  durationMinutes === opt.minutes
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
          <label htmlFor="sms-note-input" className="block text-xs font-medium text-slate-700 mb-1">
            Message note (optional)
          </label>
          <input
            id="sms-note-input"
            type="text"
            maxLength={240}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Checking your route near Tirupati"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {error && (
          <p className="text-xs text-red-600 font-medium" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={isSending}
          className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span>{isSending ? 'Creating Secure Link…' : 'Send Request'}</span>
        </button>
      </form>

      {/* Created secure SMS invite link box */}
      {createdInvite && (
        <div
          className={`rounded-xl border p-3.5 space-y-3 ${
            createdInvite.deliveredViaBackend
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-blue-50 border-blue-200'
          }`}
        >
          <div className="flex items-start gap-2">
            <ShieldCheck
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                createdInvite.deliveredViaBackend ? 'text-emerald-700' : 'text-blue-700'
              }`}
              aria-hidden="true"
            />
            <div
              className={`text-xs leading-snug ${
                createdInvite.deliveredViaBackend ? 'text-emerald-950' : 'text-blue-950'
              }`}
            >
              {createdInvite.deliveredViaBackend ? (
                <>
                  <strong>SMS sent automatically</strong> to{' '}
                  <span className="font-mono font-semibold">{createdInvite.targetPhone}</span>. Once they open the link and tap Approve, their live location appears on your map.
                </>
              ) : (
                <>
                  Secure link created for{' '}
                  <span className="font-mono font-semibold">{createdInvite.targetPhone}</span> ({createdInvite.durationMinutes} min). Location stays hidden until they explicitly approve.
                </>
              )}
            </div>
          </div>
          {createdInvite.backendNotice && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              {createdInvite.backendNotice}
            </p>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={createdInvite.shareUrl}
              aria-label="Unique secure share link"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white font-mono text-[11px] text-slate-700"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="py-1.5 px-2.5 rounded-lg border border-blue-200 bg-white hover:bg-blue-100 text-blue-800 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a
              href={createdInvite.smsHref}
              className="py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Send via SMS</span>
            </a>
            <a
              href={createdInvite.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>WhatsApp</span>
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canUseNativeShare() && (
              <button
                type="button"
                onClick={() => {
                  void navigator
                    .share({
                      title: 'SafePin Location Request',
                      text: createdInvite.message,
                      url: createdInvite.shareUrl,
                    })
                    .catch(() => {
                      // User canceled share sheet
                    });
                }}
                className="flex-1 py-2 px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share Sheet</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onPreviewPermissionLink(createdInvite.requestId)}
              className="flex-1 py-2 px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open Link</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">
            {smsGatewayConfigured
              ? 'Automatic SMS is active on the server. You can also share the same link on WhatsApp anytime.'
              : 'Tap Send via SMS or WhatsApp to open your app pre-filled with this link. Add Twilio credentials on the server to enable automatic SMS delivery.'}
          </p>
        </div>
      )}
    </section>
  );
}
