import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_ROOT = path.resolve(__dirname, '..', '.safepin_data');
const PHOTOS_DIR = path.resolve(DATA_ROOT, 'photos');
const PHOTOS_INDEX_PATH = path.resolve(DATA_ROOT, 'photos_index.json');
const SMS_HISTORY_PATH = path.resolve(DATA_ROOT, 'sms_history.json');

const SAFE_UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_PHOTO_ID_PATTERN = /^ph_[a-f0-9]{24}$/;
const SAFE_SMS_ID_PATTERN = /^sms_[a-f0-9]{20}$/;

const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_PHOTOS_PER_USER = 40;
const MAX_SMS_LOGS_PER_USER = 100;

export interface StoredPhotoMeta {
  id: string;
  ownerId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  caption: string;
  capturedAt: number;
  source: 'camera' | 'upload';
  coords?: {
    lat: number;
    lng: number;
    address: string;
  };
}

export interface ApiPhotoPayload {
  id: string;
  ownerId: string;
  dataUrl: string;
  caption: string;
  capturedAt: number;
  source: 'camera' | 'upload';
  coords?: {
    lat: number;
    lng: number;
    address: string;
  };
}

export interface SmsDispatchRecord {
  id: string;
  ownerId: string;
  requestId: string;
  targetPhone: string;
  durationMinutes: number;
  channel: 'twilio' | 'manual';
  status: 'sent' | 'link_created' | 'failed';
  createdAt: number;
}

function ensureDirectories(): void {
  fs.mkdirSync(PHOTOS_DIR, { recursive: true, mode: 0o700 });
}

function readJsonArray<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureDirectories();
  const tmpPath = `${filePath}.tmp_${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function resolveUserPhotoDir(uid: string): string | null {
  if (!SAFE_UID_PATTERN.test(uid)) return null;
  const userDir = path.resolve(PHOTOS_DIR, uid);
  if (!userDir.startsWith(PHOTOS_DIR + path.sep)) return null;
  return userDir;
}

function resolvePhotoFile(uid: string, fileName: string): string | null {
  const userDir = resolveUserPhotoDir(uid);
  if (!userDir) return null;
  if (!/^ph_[a-f0-9]{24}\.(jpg|png|webp)$/.test(fileName)) return null;
  const target = path.resolve(userDir, fileName);
  if (!target.startsWith(userDir + path.sep)) return null;
  return target;
}

export function isValidPhotoId(id: string): boolean {
  return SAFE_PHOTO_ID_PATTERN.test(id);
}

export function isValidSmsId(id: string): boolean {
  return SAFE_SMS_ID_PATTERN.test(id);
}

export function parseAndValidateImageDataUrl(
  dataUrl: string,
): { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp'; buffer: Buffer } | null {
  if (typeof dataUrl !== 'string' || dataUrl.length > 6_000_000) return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const rawMime = match[1];
  const base64Body = match[2].replace(/\s+/g, '');
  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64Body, 'base64');
  } catch {
    return null;
  }
  if (buffer.length === 0 || buffer.length > MAX_PHOTO_BYTES) return null;

  if (rawMime === 'image/png') {
    return { mimeType: 'image/png', ext: 'png', buffer };
  }
  if (rawMime === 'image/webp') {
    return { mimeType: 'image/webp', ext: 'webp', buffer };
  }
  return { mimeType: 'image/jpeg', ext: 'jpg', buffer };
}

export function saveUserPhoto(params: {
  ownerId: string;
  dataUrl: string;
  caption: string;
  source: 'camera' | 'upload';
  coords?: { lat: number; lng: number; address: string };
}): { photo?: ApiPhotoPayload; error?: string } {
  const userDir = resolveUserPhotoDir(params.ownerId);
  if (!userDir) return { error: 'Invalid account identifier.' };

  const parsed = parseAndValidateImageDataUrl(params.dataUrl);
  if (!parsed) {
    return { error: 'Invalid image format or size (only JPEG, PNG, or WebP up to 4 MB allowed).' };
  }

  ensureDirectories();
  fs.mkdirSync(userDir, { recursive: true, mode: 0o700 });

  const allMeta = readJsonArray<StoredPhotoMeta>(PHOTOS_INDEX_PATH);
  const userCount = allMeta.filter((m) => m.ownerId === params.ownerId).length;
  if (userCount >= MAX_PHOTOS_PER_USER) {
    return { error: `Gallery limit reached (${MAX_PHOTOS_PER_USER} photos). Delete an older photo first.` };
  }

  const id = `ph_${crypto.randomBytes(12).toString('hex')}`;
  const fileName = `${id}.${parsed.ext}`;
  const filePath = resolvePhotoFile(params.ownerId, fileName);
  if (!filePath) return { error: 'Could not allocate storage path.' };

  fs.writeFileSync(filePath, parsed.buffer, { mode: 0o600 });

  const cleanCaption = params.caption.trim().slice(0, 120) || 'Safety check-in photo';
  const meta: StoredPhotoMeta = {
    id,
    ownerId: params.ownerId,
    fileName,
    mimeType: parsed.mimeType,
    sizeBytes: parsed.buffer.length,
    caption: cleanCaption,
    capturedAt: Date.now(),
    source: params.source === 'upload' ? 'upload' : 'camera',
    coords: params.coords,
  };

  allMeta.unshift(meta);
  writeJsonAtomic(PHOTOS_INDEX_PATH, allMeta);

  return {
    photo: {
      id: meta.id,
      ownerId: meta.ownerId,
      dataUrl: `data:${meta.mimeType};base64,${parsed.buffer.toString('base64')}`,
      caption: meta.caption,
      capturedAt: meta.capturedAt,
      source: meta.source,
      coords: meta.coords,
    },
  };
}

export function listUserPhotos(ownerId: string): ApiPhotoPayload[] {
  if (!SAFE_UID_PATTERN.test(ownerId)) return [];
  const allMeta = readJsonArray<StoredPhotoMeta>(PHOTOS_INDEX_PATH);
  const userMeta = allMeta
    .filter((m) => m.ownerId === ownerId)
    .sort((a, b) => b.capturedAt - a.capturedAt);

  const results: ApiPhotoPayload[] = [];
  for (const meta of userMeta) {
    const filePath = resolvePhotoFile(ownerId, meta.fileName);
    if (!filePath || !fs.existsSync(filePath)) continue;
    try {
      const buf = fs.readFileSync(filePath);
      results.push({
        id: meta.id,
        ownerId: meta.ownerId,
        dataUrl: `data:${meta.mimeType};base64,${buf.toString('base64')}`,
        caption: meta.caption,
        capturedAt: meta.capturedAt,
        source: meta.source,
        coords: meta.coords,
      });
    } catch {
      // Skip unreadable entries
    }
  }
  return results;
}

export function deleteUserPhoto(ownerId: string, photoId: string): boolean {
  if (!SAFE_UID_PATTERN.test(ownerId) || !SAFE_PHOTO_ID_PATTERN.test(photoId)) return false;
  const allMeta = readJsonArray<StoredPhotoMeta>(PHOTOS_INDEX_PATH);
  const idx = allMeta.findIndex((m) => m.id === photoId && m.ownerId === ownerId);
  if (idx === -1) return false;

  const [removed] = allMeta.splice(idx, 1);
  writeJsonAtomic(PHOTOS_INDEX_PATH, allMeta);

  const filePath = resolvePhotoFile(ownerId, removed.fileName);
  if (filePath && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // Ignore missing file on delete
    }
  }
  return true;
}

export function appendSmsDispatchRecord(params: {
  ownerId: string;
  requestId: string;
  targetPhone: string;
  durationMinutes: number;
  channel: 'twilio' | 'manual';
  status: 'sent' | 'link_created' | 'failed';
}): SmsDispatchRecord {
  const all = readJsonArray<SmsDispatchRecord>(SMS_HISTORY_PATH);
  const record: SmsDispatchRecord = {
    id: `sms_${crypto.randomBytes(10).toString('hex')}`,
    ownerId: params.ownerId,
    requestId: params.requestId,
    targetPhone: params.targetPhone.slice(0, 24),
    durationMinutes: params.durationMinutes,
    channel: params.channel,
    status: params.status,
    createdAt: Date.now(),
  };

  all.unshift(record);

  // Retain latest MAX_SMS_LOGS_PER_USER per owner
  const counts = new Map<string, number>();
  const trimmed = all.filter((entry) => {
    const next = (counts.get(entry.ownerId) || 0) + 1;
    counts.set(entry.ownerId, next);
    return next <= MAX_SMS_LOGS_PER_USER;
  });

  writeJsonAtomic(SMS_HISTORY_PATH, trimmed);
  return record;
}

export function listSmsDispatchRecords(ownerId: string): SmsDispatchRecord[] {
  if (!SAFE_UID_PATTERN.test(ownerId)) return [];
  return readJsonArray<SmsDispatchRecord>(SMS_HISTORY_PATH)
    .filter((r) => r.ownerId === ownerId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function deleteSmsDispatchRecord(ownerId: string, recordId: string): boolean {
  if (!SAFE_UID_PATTERN.test(ownerId) || !SAFE_SMS_ID_PATTERN.test(recordId)) return false;
  const all = readJsonArray<SmsDispatchRecord>(SMS_HISTORY_PATH);
  const next = all.filter((r) => !(r.id === recordId && r.ownerId === ownerId));
  if (next.length === all.length) return false;
  writeJsonAtomic(SMS_HISTORY_PATH, next);
  return true;
}
