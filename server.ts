import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import {
  appendSmsDispatchRecord,
  deleteSmsDispatchRecord,
  deleteUserPhoto,
  isValidPhotoId,
  isValidSmsId,
  listSmsDispatchRecords,
  listUserPhotos,
  saveUserPhoto,
} from './server/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Public Firebase config used strictly to verify caller ID tokens & enforce Firestore rules via REST
interface FirebasePublicConfig {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

let firebasePublicConfig: FirebasePublicConfig = {};
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = fs.readFileSync(cfgPath, 'utf-8');
    firebasePublicConfig = JSON.parse(raw) as FirebasePublicConfig;
  }
} catch (err) {
  console.error('Could not load firebase-applet-config.json:', err instanceof Error ? err.message : err);
}

const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID?.trim() || '';
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN?.trim() || '';
const TWILIO_FROM_NUMBER = process.env.TWILIO_FROM_NUMBER?.trim() || '';
const SMS_GATEWAY_CONFIGURED = Boolean(
  TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_FROM_NUMBER,
);

interface VerifiedUser {
  uid: string;
  email: string;
  displayName: string;
  idToken: string;
}

interface AuthedRequest extends Request {
  firebaseUser?: VerifiedUser;
}

async function requireFirebaseUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }
  if (!firebasePublicConfig.apiKey) {
    res.status(503).json({ error: 'Authentication verification is unavailable.' });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        firebasePublicConfig.apiKey,
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    const payload = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; email?: string; displayName?: string }>;
    };
    const user = payload.users?.[0];
    if (!user?.localId) {
      res.status(401).json({ error: 'Could not verify account.' });
      return;
    }
    req.firebaseUser = {
      uid: user.localId,
      email: typeof user.email === 'string' ? user.email : '',
      displayName: typeof user.displayName === 'string' ? user.displayName : 'SafePin User',
      idToken,
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Unable to verify authentication.' });
  }
}

function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

function formatE164Candidate(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  const digits = normalizePhoneDigits(trimmed);
  if (trimmed.startsWith('+')) {
    return `+${digits}`;
  }
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  return `+${digits}`;
}

function formatWhatsAppDigits(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  const digits = normalizePhoneDigits(trimmed);
  if (digits.length < 7) return '';
  if (!trimmed.startsWith('+') && digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

function getSafeBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback to sanitized request host below
    }
  }
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const protocol = protoHeader === 'https' || protoHeader === 'http' ? protoHeader : req.protocol;
  const rawHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || '';
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
  return `${protocol}://${safeHost}`;
}

// Per-UID sliding window rate limiters
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(bucketKey) || [];
  const recent = existing.filter((t) => now - t < windowMs);
  if (recent.length >= maxRequests) {
    rateBuckets.set(bucketKey, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(bucketKey, recent);
  return true;
}

// Bounded in-memory cache for reverse geocoding (~11m precision)
const geocodeCache = new Map<string, { address: string; cachedAt: number }>();
const GEOCODE_CACHE_MAX = 300;
const GEOCODE_CACHE_TTL_MS = 15 * 60_000;

// Periodic housekeeping so rate-limit & cache maps never grow unbounded
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, times] of rateBuckets.entries()) {
    const recent = times.filter((t) => now - t < 15 * 60_000);
    if (recent.length === 0) rateBuckets.delete(key);
    else rateBuckets.set(key, recent);
  }
  for (const [key, entry] of geocodeCache.entries()) {
    if (now - entry.cachedAt >= GEOCODE_CACHE_TTL_MS) {
      geocodeCache.delete(key);
    }
  }
}, 10 * 60_000);
cleanupTimer.unref();

function formatCoordFallback(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `Near ${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}

const VALID_DURATIONS = new Set([15, 30, 60, 240]);
const REQUEST_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');

  // Basic security headers compatible with iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Route-scoped higher body limit strictly for voluntary photo uploads
  app.post(
    '/api/photos',
    express.json({ limit: '6mb' }),
    requireFirebaseUser,
    (req: AuthedRequest, res: Response) => {
      const user = req.firebaseUser!;
      if (!checkRateLimit(`photo:${user.uid}`, 20, 10 * 60_000)) {
        res.status(429).json({ error: 'Too many photo uploads. Please wait a few minutes.' });
        return;
      }

      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid photo payload.' });
        return;
      }

      const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
      const caption = typeof body.caption === 'string' ? body.caption : '';
      const source = body.source === 'upload' ? 'upload' : 'camera';

      let coords: { lat: number; lng: number; address: string } | undefined;
      if (body.coords && typeof body.coords === 'object') {
        const c = body.coords as Record<string, unknown>;
        const lat = typeof c.lat === 'number' ? c.lat : Number.NaN;
        const lng = typeof c.lng === 'number' ? c.lng : Number.NaN;
        const address = typeof c.address === 'string' ? c.address.trim().slice(0, 300) : '';
        if (Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lng) && lng >= -180 && lng <= 180) {
          coords = { lat, lng, address: address || formatCoordFallback(lat, lng) };
        }
      }

      const saved = saveUserPhoto({
        ownerId: user.uid,
        dataUrl,
        caption,
        source,
        coords,
      });

      if (saved.error || !saved.photo) {
        res.status(400).json({ error: saved.error || 'Could not save photo.' });
        return;
      }

      res.status(201).json({ photo: saved.photo });
    },
  );

  // Tight default JSON limit for all other API endpoints
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'safepin-backend',
      smsGatewayConfigured: SMS_GATEWAY_CONFIGURED,
      timestamp: Date.now(),
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      smsGatewayConfigured: SMS_GATEWAY_CONFIGURED,
      regionFocus: 'Tirupati & Srikalahasti, Andhra Pradesh',
    });
  });

  // Photos gallery GET & DELETE (strict owner-only isolation)
  app.get('/api/photos', requireFirebaseUser, (req: AuthedRequest, res: Response) => {
    const user = req.firebaseUser!;
    const photos = listUserPhotos(user.uid);
    res.json({ photos });
  });

  app.delete('/api/photos/:id', requireFirebaseUser, (req: AuthedRequest, res: Response) => {
    const user = req.firebaseUser!;
    const photoId = String(req.params.id || '');
    if (!isValidPhotoId(photoId)) {
      res.status(400).json({ error: 'Invalid photo ID.' });
      return;
    }
    const deleted = deleteUserPhoto(user.uid, photoId);
    if (!deleted) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }
    res.json({ ok: true, id: photoId });
  });

  // SMS / WhatsApp dispatch history (owner-only)
  app.get('/api/sms/history', requireFirebaseUser, (req: AuthedRequest, res: Response) => {
    const user = req.firebaseUser!;
    const records = listSmsDispatchRecords(user.uid);
    res.json({ records });
  });

  app.delete('/api/sms/history/:id', requireFirebaseUser, (req: AuthedRequest, res: Response) => {
    const user = req.firebaseUser!;
    const recordId = String(req.params.id || '');
    if (!isValidSmsId(recordId)) {
      res.status(400).json({ error: 'Invalid dispatch record ID.' });
      return;
    }
    const deleted = deleteSmsDispatchRecord(user.uid, recordId);
    if (!deleted) {
      res.status(404).json({ error: 'Dispatch record not found.' });
      return;
    }
    res.json({ ok: true, id: recordId });
  });

  // Server-side SMS dispatch route (automated via Twilio when configured, manual fallback otherwise)
  app.post('/api/sms/send', requireFirebaseUser, async (req: AuthedRequest, res: Response) => {
    const user = req.firebaseUser!;
    if (!checkRateLimit(`sms:${user.uid}`, 15, 10 * 60_000)) {
      res.status(429).json({ error: 'Too many invite requests. Please wait a few minutes and try again.' });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }

    const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : '';
    const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const rawDuration = typeof body.durationMinutes === 'number' ? body.durationMinutes : 60;
    const requesterName = (
      typeof body.requesterName === 'string' && body.requesterName.trim()
        ? body.requesterName.trim()
        : user.displayName
    ).slice(0, 80);

    if (!REQUEST_ID_PATTERN.test(requestId)) {
      res.status(400).json({ error: 'Invalid location request ID.' });
      return;
    }

    const digits = normalizePhoneDigits(rawPhone);
    if (digits.length < 7 || digits.length > 15 || rawPhone.length > 24) {
      res.status(400).json({ error: 'Enter a valid mobile number (7–15 digits).' });
      return;
    }

    const durationMinutes = VALID_DURATIONS.has(rawDuration) ? rawDuration : 60;
    const baseUrl = getSafeBaseUrl(req);
    const shareUrl = `${baseUrl}/?share=${encodeURIComponent(requestId)}`;
    const message = [
      `${requesterName} asked to view your live GPS location on SafePin (${durationMinutes} min).`,
      `Open this secure link to approve or reject: ${shareUrl}`,
      'No location is shared unless you approve.',
    ].join(' ');

    const smsTarget = rawPhone.startsWith('+') ? rawPhone : digits;
    const smsHref = `sms:${encodeURIComponent(smsTarget)}?body=${encodeURIComponent(message)}`;
    const waDigits = formatWhatsAppDigits(rawPhone);
    const whatsappHref = waDigits
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;

    if (!SMS_GATEWAY_CONFIGURED) {
      const dispatch = appendSmsDispatchRecord({
        ownerId: user.uid,
        requestId,
        targetPhone: rawPhone,
        durationMinutes,
        channel: 'manual',
        status: 'link_created',
      });
      res.json({
        delivered: false,
        mode: 'manual',
        shareUrl,
        message,
        smsHref,
        whatsappHref,
        dispatch,
      });
      return;
    }

    const toNumber = formatE164Candidate(rawPhone);
    try {
      const form = new URLSearchParams({
        To: toNumber,
        From: TWILIO_FROM_NUMBER,
        Body: message,
      });
      const authValue = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
      const twilioRes = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(TWILIO_ACCOUNT_SID)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authValue}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        },
      );

      if (!twilioRes.ok) {
        const errPayload = (await twilioRes.json().catch(() => ({}))) as { message?: string };
        console.error('Twilio SMS error:', twilioRes.status, errPayload.message || 'Unknown error');
        const dispatch = appendSmsDispatchRecord({
          ownerId: user.uid,
          requestId,
          targetPhone: rawPhone,
          durationMinutes,
          channel: 'twilio',
          status: 'failed',
        });
        res.status(502).json({
          delivered: false,
          mode: 'manual',
          error: 'Automated SMS delivery failed. Use the SMS or WhatsApp button instead.',
          shareUrl,
          message,
          smsHref,
          whatsappHref,
          dispatch,
        });
        return;
      }

      const twilioData = (await twilioRes.json()) as { sid?: string; status?: string };
      const dispatch = appendSmsDispatchRecord({
        ownerId: user.uid,
        requestId,
        targetPhone: rawPhone,
        durationMinutes,
        channel: 'twilio',
        status: 'sent',
      });
      res.json({
        delivered: true,
        mode: 'twilio',
        sid: twilioData.sid || '',
        status: twilioData.status || 'queued',
        shareUrl,
        message,
        smsHref,
        whatsappHref,
        dispatch,
      });
    } catch (err) {
      console.error('Twilio request failed:', err instanceof Error ? err.message : err);
      const dispatch = appendSmsDispatchRecord({
        ownerId: user.uid,
        requestId,
        targetPhone: rawPhone,
        durationMinutes,
        channel: 'twilio',
        status: 'failed',
      });
      res.status(502).json({
        delivered: false,
        mode: 'manual',
        error: 'Could not reach SMS gateway. Use the SMS or WhatsApp button instead.',
        shareUrl,
        message,
        smsHref,
        whatsappHref,
        dispatch,
      });
    }
  });

  // Server-side expiry helper enforcing Firestore rules using the caller's own Firebase ID token
  app.post('/api/requests/expire', requireFirebaseUser, async (req: AuthedRequest, res: Response) => {
    const user = req.firebaseUser!;
    if (!firebasePublicConfig.projectId || !firebasePublicConfig.firestoreDatabaseId) {
      res.status(503).json({ error: 'Firestore configuration unavailable.' });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const rawIds = Array.isArray(body?.requestIds) ? body.requestIds : [];
    const requestIds = rawIds
      .filter((id): id is string => typeof id === 'string' && REQUEST_ID_PATTERN.test(id))
      .slice(0, 25);

    if (requestIds.length === 0) {
      res.json({ expiredIds: [] });
      return;
    }

    const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebasePublicConfig.projectId,
    )}/databases/${encodeURIComponent(
      firebasePublicConfig.firestoreDatabaseId,
    )}/documents/locationRequests`;

    const expiredIds: string[] = [];
    for (const reqId of requestIds) {
      try {
        const docUrl = `${baseDocUrl}/${encodeURIComponent(reqId)}`;
        const getRes = await fetch(docUrl, {
          headers: { Authorization: `Bearer ${user.idToken}` },
        });
        if (!getRes.ok) continue;

        const docJson = (await getRes.json()) as {
          fields?: {
            status?: { stringValue?: string };
            expiresAtMs?: { integerValue?: string; doubleValue?: number };
            requesterId?: { stringValue?: string };
            responderId?: { stringValue?: string };
          };
        };
        const fields = docJson.fields;
        if (!fields || fields.status?.stringValue !== 'accepted') continue;
        const expiresAtMs = fields.expiresAtMs?.integerValue
          ? Number(fields.expiresAtMs.integerValue)
          : typeof fields.expiresAtMs?.doubleValue === 'number'
          ? fields.expiresAtMs.doubleValue
          : 0;
        if (!expiresAtMs || Date.now() < expiresAtMs) continue;

        const isParticipant =
          fields.requesterId?.stringValue === user.uid || fields.responderId?.stringValue === user.uid;
        if (!isParticipant) continue;

        // Commit atomic expire transform with server request time so firestore.rules validates updatedAt == request.time
        const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          firebasePublicConfig.projectId,
        )}/databases/${encodeURIComponent(
          firebasePublicConfig.firestoreDatabaseId,
        )}/documents:commit`;
        const docName = `projects/${firebasePublicConfig.projectId}/databases/${firebasePublicConfig.firestoreDatabaseId}/documents/locationRequests/${reqId}`;

        const commitRes = await fetch(commitUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${user.idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            writes: [
              {
                update: {
                  name: docName,
                  fields: {
                    status: { stringValue: 'expired' },
                  },
                },
                updateMask: { fieldPaths: ['status'] },
                updateTransforms: [
                  { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                ],
              },
            ],
          }),
        });
        if (commitRes.ok) {
          expiredIds.push(reqId);
        }
      } catch {
        // Continue sweeping remaining IDs
      }
    }

    res.json({ expiredIds });
  });

  // Server-side reverse geocoding proxy (prevents CORS errors & caches results)
  app.post('/api/geocode/reverse', requireFirebaseUser, async (req: AuthedRequest, res: Response) => {
    const body = req.body as Record<string, unknown> | null;
    const lat = typeof body?.lat === 'number' ? body.lat : Number.NaN;
    const lng = typeof body?.lng === 'number' ? body.lng : Number.NaN;

    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Valid latitude and longitude are required.' });
      return;
    }

    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = geocodeCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < GEOCODE_CACHE_TTL_MS) {
      res.json({ address: cached.address, cached: true });
      return;
    }

    const fallback = formatCoordFallback(lat, lng);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat,
      )}&lon=${encodeURIComponent(lng)}&zoom=17`;
      const geoRes = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'SafePinLocationTracker/1.0 (https://safepin.local)',
        },
      });
      clearTimeout(timeout);

      if (!geoRes.ok) {
        res.json({ address: fallback, cached: false });
        return;
      }

      const data = (await geoRes.json()) as { display_name?: string };
      const address = data?.display_name
        ? String(data.display_name)
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean)
            .slice(0, 4)
            .join(', ')
            .slice(0, 300)
        : fallback;

      if (geocodeCache.size >= GEOCODE_CACHE_MAX) {
        const oldestKey = geocodeCache.keys().next().value;
        if (oldestKey) geocodeCache.delete(oldestKey);
      }
      geocodeCache.set(cacheKey, { address, cachedAt: Date.now() });

      res.json({ address, cached: false });
    } catch {
      res.json({ address: fallback, cached: false });
    }
  });

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Structured JSON error handler for malformed JSON / oversized uploads
  app.use((err: { type?: string; status?: number }, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Payload too large. Max photo size is 4 MB.' });
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    res.status(err?.status || 500).json({ error: 'Internal server error.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexHtml = path.resolve(distDir, 'index.html');
      if (indexHtml.startsWith(distDir + path.sep) && fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`SafePin server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });

  const shutdown = () => {
    clearInterval(cleanupTimer);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
