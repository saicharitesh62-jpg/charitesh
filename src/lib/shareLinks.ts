import { normalizePhoneDigits } from './storage';

export function buildShareUrl(requestId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?share=${encodeURIComponent(requestId)}`;
}

export function buildInviteMessage(
  requesterName: string,
  durationMinutes: number,
  shareUrl: string,
): string {
  return [
    `${requesterName} asked to view your live GPS location on SafePin (${durationMinutes} min).`,
    `Open this secure link to approve or reject: ${shareUrl}`,
    'No location is shared unless you approve.',
  ].join(' ');
}

export function formatWhatsAppNumber(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  const digits = normalizePhoneDigits(trimmed);
  if (digits.length < 7) return '';
  // Default 10-digit Indian mobile numbers (e.g. Tirupati / AP) to country code 91
  if (!trimmed.startsWith('+') && digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

export function buildSmsHref(rawPhone: string, message: string): string {
  const trimmed = rawPhone.trim();
  const digits = normalizePhoneDigits(trimmed);
  const target = trimmed.startsWith('+') ? trimmed : digits;
  return `sms:${encodeURIComponent(target)}?body=${encodeURIComponent(message)}`;
}

export function buildWhatsAppHref(rawPhone: string, message: string): string {
  const waDigits = formatWhatsAppNumber(rawPhone);
  const encodedMessage = encodeURIComponent(message);
  return waDigits
    ? `https://wa.me/${waDigits}?text=${encodedMessage}`
    : `https://wa.me/?text=${encodedMessage}`;
}

export function canUseNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}
