import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import zlib from 'zlib';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ParsedSyllabusTopic {
  unit: string;
  topicName: string;
}

interface SyllabusParseRequestBody {
  syllabusText?: string;
  fileBase64?: string;
  mimeType?: string;
  fileName?: string;
  courseProgram?: string;
  semester?: number | string;
  subjectName?: string;
  weeklyLectureCount?: number;
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      // Do not retry client / auth / invalid-model errors
      if (status && status >= 400 && status < 500 && status !== 429) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
      }
    }
  }
  throw lastError;
}

// Load allowed Firebase project IDs for server-side ID token verification
const ALLOWED_FIREBASE_PROJECTS = new Set<string>(['erp-system-4c6a0']);
try {
  const appletCfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(appletCfgPath)) {
    const parsedCfg = JSON.parse(fs.readFileSync(appletCfgPath, 'utf8')) as { projectId?: string };
    if (parsedCfg?.projectId) {
      ALLOWED_FIREBASE_PROJECTS.add(parsedCfg.projectId);
    }
  }
} catch {
  // Fallback to default ERP project ID
}

const ADMIN_EMAIL_ALLOWLIST = new Set<string>([
  'fab.gaurav007@gmail.com',
  'uk143918@gmail.com',
]);

// Server-side secret for HMAC-signed dynamic QR tokens & immutable attendance receipts
const QR_MASTER_SECRET =
  (process.env.QR_ATTENDANCE_SECRET && process.env.QR_ATTENDANCE_SECRET.trim().length >= 16
    ? process.env.QR_ATTENDANCE_SECRET.trim()
    : crypto.randomBytes(32).toString('hex'));

const QR_ROTATION_MS = 5_000; // 5-second rotating token
const QR_SCAN_VALIDITY_WINDOWS = 125; // Retain active 10-min session nonces so students who log in after scanning can still submit until the strict 10-min lecture window closes
const QR_SUBMISSION_WINDOW_MS = 10 * 60 * 1000; // Open for 10 minutes from scheduled lecture start
const QR_MAX_SESSION_MS = 10 * 60 * 1000; // Closes strictly 10 minutes after scheduled lecture start
const QR_POST_START_LOCK_MS = 0; // Opens immediately at scheduled lecture start time

// Cached Google x509 certs for cryptographic Firebase ID token verification
let cachedGoogleCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && Object.keys(cachedGoogleCerts).length > 0 && now < cachedCertsExpiresAt) {
    return cachedGoogleCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Unable to fetch Firebase verification certificates (${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(Math.max(Number(maxAgeMatch[1]), 60), 86400) : 3600;
  cachedGoogleCerts = certs;
  cachedCertsExpiresAt = now + maxAgeSec * 1000;
  return certs;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  name: string;
  projectId: string;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const buf = Buffer.from(padded, 'base64');
  return JSON.parse(buf.toString('utf8')) as T;
}

function extractFirebaseTokenFromRequest(req: express.Request): string | undefined {
  const customHeader = req.headers['x-firebase-id-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return undefined;
}

async function verifyFirebaseIdToken(rawTokenOrHeader?: string): Promise<VerifiedFirebaseUser | null> {
  if (!rawTokenOrHeader) return null;
  const token = rawTokenOrHeader.startsWith('Bearer ')
    ? rawTokenOrHeader.slice(7).trim()
    : rawTokenOrHeader.trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
    if (header.alg !== 'RS256' || !header.kid) return null;

    let certs = await getGooglePublicCerts(false);
    let cert = certs[header.kid];
    if (!cert) {
      // Handle Google x509 signing key rotation seamlessly without stale 401 errors
      certs = await getGooglePublicCerts(true);
      cert = certs[header.kid];
    }
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();

    const sigBuf = Buffer.from(sigB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (!verifier.verify(cert, sigBuf)) return null;

    const payload = decodeBase64UrlJson<{
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      name?: string;
    }>(payloadB64);

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.aud || !ALLOWED_FIREBASE_PROJECTS.has(payload.aud)) return null;
    if (payload.iss !== `https://securetoken.google.com/${payload.aud}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    return {
      uid: payload.sub,
      email: (payload.email || '').trim().toLowerCase(),
      name: (payload.name || '').trim(),
      projectId: payload.aud,
    };
  } catch {
    return null;
  }
}

interface ServerEligibleStudent {
  studentId: string;
  enrollmentNo: string;
  studentName: string;
  email: string;
  department: string;
  program?: string;
  semester?: number;
  section?: string;
}

interface ServerVerifiedAttendanceRecord {
  id: string;
  sessionId: string;
  timetableSlotId: string;
  studentId: string;
  studentUid?: string;
  enrollmentNo: string;
  studentName: string;
  studentEmail: string;
  facultyId: string;
  facultyUid: string;
  facultyName: string;
  department: string;
  courseCode: string;
  courseTitle: string;
  lectureLabel: string;
  program?: string;
  semester?: number;
  batch: string;
  room: string;
  date: string;
  timeSlot: string;
  status: 'Present';
  markedMethod: 'QR_SCAN';
  serverTimestampMs: number;
  markedAtIso: string;
  tokenWindowIndex: number;
  verificationSignature: string;
  immutable: true;
}

interface ServerQRSession {
  id: string;
  sessionSecret: string;
  timetableSlotId: string;
  facultyUid: string;
  facultyId: string;
  facultyName: string;
  facultyEmail: string;
  department: string;
  courseCode: string;
  courseTitle: string;
  program?: string;
  semester?: number;
  batch: string;
  room: string;
  day: string;
  date: string;
  scheduledTimeRange: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
  openedAtMs: number;
  submissionDeadlineMs: number;
  expiresAtMs: number;
  closedAtMs?: number;
  status: 'accepting' | 'submission_closed' | 'closed';
  autoAbsentsFinalized: boolean;
  isDemo?: boolean;
  eligibleStudents: ServerEligibleStudent[];
  windowNonces: Map<number, string>;
  markedStudentKeys: Set<string>;
  markedEnrollmentKeys: Set<string>;
  markedUids: Set<string>;
  markedDeviceIds: Set<string>;
  autoAbsentStudentKeys: Set<string>;
  verifiedRecords: ServerVerifiedAttendanceRecord[];
}

const activeQRSessions = new Map<string, ServerQRSession>();

interface CrossContainerSessionGuard {
  studentKeys: Set<string>;
  enrollmentKeys: Set<string>;
  uids: Set<string>;
  deviceIds: Set<string>;
  expiresAtMs: number;
}
const crossContainerSessionGuards = new Map<string, CrossContainerSessionGuard>();

// Periodically purge sessions older than 6 hours from server RAM (records live permanently in Firestore)
setInterval(() => {
  const cutoff = Date.now() - 6 * 60 * 60 * 1000;
  for (const [sid, session] of activeQRSessions.entries()) {
    if (session.openedAtMs < cutoff) {
      activeQRSessions.delete(sid);
    }
  }
  for (const [sid, guard] of crossContainerSessionGuards.entries()) {
    if (guard.expiresAtMs < cutoff) {
      crossContainerSessionGuards.delete(sid);
    }
  }
}, 15 * 60 * 1000).unref();

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parseWallClockMinutes(raw: string): number | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes > 59) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'AM') {
      if (hours === 12) hours = 0;
    } else if (hours !== 12) {
      hours += 12;
    }
  } else if (hours < 0 || hours > 23) {
    return null;
  }
  return hours * 60 + minutes;
}

function formatMinutes12h(totalMin: number): string {
  const clamped = ((totalMin % 1440) + 1440) % 1440;
  const hh24 = Math.floor(clamped / 60);
  const mm = clamped % 60;
  const meridiem = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  return `${hh12}:${String(mm).padStart(2, '0')} ${meridiem}`;
}

function hmacHex(secret: string, message: string): string {
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getOrMintWindowToken(session: ServerQRSession, nowMs: number) {
  const windowIndex = Math.floor(nowMs / QR_ROTATION_MS);
  // Prune older nonces beyond the valid mobile scan-to-submit window
  for (const existingWin of session.windowNonces.keys()) {
    if (existingWin < windowIndex - QR_SCAN_VALIDITY_WINDOWS - 1) {
      session.windowNonces.delete(existingWin);
    }
  }
  let nonce = session.windowNonces.get(windowIndex);
  if (!nonce) {
    nonce = crypto.randomBytes(6).toString('hex');
    session.windowNonces.set(windowIndex, nonce);
  }
  const sig = hmacHex(session.sessionSecret, `${session.id}|${windowIndex}|${nonce}`).slice(0, 24);
  const token = `v1.${windowIndex}.${nonce}.${sig}`;
  const tokenExpiresAtMs = (windowIndex + 1) * QR_ROTATION_MS;
  return { token, windowIndex, tokenExpiresAtMs };
}

function normalizeEnrollmentKey(raw: string): string {
  return (raw || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeStudentKey(student: Pick<ServerEligibleStudent, 'studentId' | 'enrollmentNo' | 'email'>): string {
  return (student.studentId || student.enrollmentNo || student.email || '').trim().toLowerCase();
}

function computeSessionLifecycle(session: ServerQRSession, nowMs: number) {
  if (session.status !== 'closed') {
    if (nowMs >= session.expiresAtMs) {
      session.status = 'closed';
      session.closedAtMs = session.closedAtMs || session.expiresAtMs;
    } else if (nowMs >= session.submissionDeadlineMs && session.status === 'accepting') {
      session.status = 'submission_closed';
    }
  }
  return {
    status: session.status,
    submissionRemainingSec: Math.max(0, Math.ceil((session.submissionDeadlineMs - nowMs) / 1000)),
    sessionRemainingSec: Math.max(0, Math.ceil((session.expiresAtMs - nowMs) / 1000)),
    presentCount: session.markedStudentKeys.size,
    absentCount: session.autoAbsentStudentKeys.size,
    eligibleCount: session.eligibleStudents.length,
    autoAbsentsFinalized: session.autoAbsentsFinalized,
  };
}

async function startServer() {
  const app = express();

  // Cross-browser OAuth popup compatibility (Chrome, Safari, Firefox, Edge, Brave, Opera)
  // Allow popups to communicate back via window.opener while preserving same-origin security.
  app.use((req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Authoritative server time sync endpoint for QR Attendance countdowns & rotation
  app.get('/api/qr-attendance/time', (_req, res) => {
    const nowMs = Date.now();
    res.json({ serverTimeMs: nowMs, iso: new Date(nowMs).toISOString() });
  });

  // Create a live QR Attendance session (opens at scheduled lecture start for 10 minutes only)
  app.post('/api/qr-attendance/session/create', async (req, res) => {
    try {
      const user = await verifyFirebaseIdToken(extractFirebaseTokenFromRequest(req));
      if (!user) {
        res.status(401).json({ code: 'UNAUTHORIZED', error: 'Authentication required to start a QR attendance session.' });
        return;
      }

      const body = req.body || {};
      const demoMode = Boolean(body.demoMode);
      const timetableSlotId = String(body.timetableSlotId || '').trim();
      const facultyId = String(body.facultyId || user.uid).trim();
      const facultyName = String(body.facultyName || user.name || user.email || 'Faculty').trim();
      const facultyEmail = String(body.facultyEmail || user.email || '').trim().toLowerCase();
      const department = String(body.department || 'General').trim();
      const courseCode = String(body.courseCode || '').trim();
      const courseTitle = String(body.courseTitle || '').trim();
      const program = body.program ? String(body.program).trim() : undefined;
      const semester = typeof body.semester === 'number' ? body.semester : Number(body.semester) || undefined;
      const batch = String(body.batch || 'General').trim();
      const room = String(body.room || 'TBA').trim();
      const day = String(body.day || '').trim();
      const scheduledTimeRange = String(body.scheduledTimeRange || '').trim();
      const scheduledStartTime = String(body.scheduledStartTime || '').trim();
      const scheduledEndTime = String(body.scheduledEndTime || '').trim();
      const rawTzOffset = Number(body.tzOffsetMinutes);
      const tzOffsetMinutes = Number.isFinite(rawTzOffset)
        ? Math.max(-840, Math.min(840, Math.round(rawTzOffset)))
        : 0;

      if (!timetableSlotId || !courseCode || !courseTitle || (!demoMode && (!day || !scheduledStartTime))) {
        res.status(400).json({
          code: 'INVALID_PAYLOAD',
          error: 'Missing required timetable lecture details (slot, course, day, or start time).',
        });
        return;
      }

      const serverNowMs = Date.now();
      // Compute campus local wall-clock date/day using server UTC clock adjusted by clamped campus offset
      const localPseudoDate = new Date(serverNowMs - tzOffsetMinutes * 60_000);
      const localYear = localPseudoDate.getUTCFullYear();
      const localMonth = localPseudoDate.getUTCMonth();
      const localDateNum = localPseudoDate.getUTCDate();
      const localWeekday = WEEKDAYS[localPseudoDate.getUTCDay()];
      const localDateIso = `${localYear}-${String(localMonth + 1).padStart(2, '0')}-${String(localDateNum).padStart(2, '0')}`;

      let qrWindowCloseMs: number;
      let resolvedStartTime = scheduledStartTime;
      let resolvedEndTime = scheduledEndTime;
      let resolvedTimeRange = scheduledTimeRange;
      const resolvedDay = day || localWeekday;

      if (demoMode) {
        // Demo QR for checking any timeslot: strictly valid for 10 minutes from generation click
        qrWindowCloseMs = serverNowMs + QR_MAX_SESSION_MS;
        const nowLocalMin = localPseudoDate.getUTCHours() * 60 + localPseudoDate.getUTCMinutes();
        const endDemoMin = (nowLocalMin + Math.round(QR_MAX_SESSION_MS / 60_000)) % 1440;
        const startHH = String(Math.floor(nowLocalMin / 60)).padStart(2, '0');
        const startMM = String(nowLocalMin % 60).padStart(2, '0');
        const endHH = String(Math.floor(endDemoMin / 60)).padStart(2, '0');
        const endMM = String(endDemoMin % 60).padStart(2, '0');
        if (!resolvedStartTime) resolvedStartTime = `${startHH}:${startMM}`;
        if (!resolvedEndTime) resolvedEndTime = `${endHH}:${endMM}`;
        resolvedTimeRange = resolvedTimeRange
          ? `${resolvedTimeRange} (Demo 10m)`
          : `${formatMinutes12h(nowLocalMin)} - ${formatMinutes12h(endDemoMin)} (Demo)`;
      } else {
        const startMinutes = parseWallClockMinutes(scheduledStartTime);
        const endMinutes = parseWallClockMinutes(scheduledEndTime) ?? (startMinutes !== null ? startMinutes + 60 : null);
        if (startMinutes === null || endMinutes === null) {
          res.status(400).json({
            code: 'INVALID_TIME',
            error: 'Invalid scheduled lecture start or end time format.',
          });
          return;
        }

        if (localWeekday.toLowerCase() !== day.toLowerCase()) {
          res.status(403).json({
            code: 'WRONG_DAY',
            error: `This lecture is scheduled for ${day}, not today (${localWeekday}). QR attendance can only be launched during today's assigned lecture.`,
            serverNowMs,
          });
          return;
        }

        const startHour = Math.floor(startMinutes / 60);
        const startMin = startMinutes % 60;

        const scheduledStartMs =
          Date.UTC(localYear, localMonth, localDateNum, startHour, startMin, 0, 0) + tzOffsetMinutes * 60_000;
        const unlockAtMs = scheduledStartMs + QR_POST_START_LOCK_MS;
        qrWindowCloseMs = scheduledStartMs + QR_MAX_SESSION_MS;
        const qrStartLabel = formatMinutes12h(startMinutes);
        const qrEndLabel = formatMinutes12h(startMinutes + Math.round(QR_MAX_SESSION_MS / 60_000));

        if (serverNowMs < unlockAtMs) {
          const unlockInSeconds = Math.max(1, Math.ceil((unlockAtMs - serverNowMs) / 1000));
          res.status(403).json({
            code: 'TOO_EARLY',
            error: `Lecture has not started yet. QR attendance opens at ${qrStartLabel} until ${qrEndLabel} (${unlockInSeconds}s remaining).`,
            unlockAtMs,
            unlockInSeconds,
            scheduledStartMs,
            serverNowMs,
          });
          return;
        }

        if (serverNowMs >= qrWindowCloseMs) {
          res.status(403).json({
            code: 'QR_WINDOW_CLOSED',
            error: `The 10-minute QR attendance window (${qrStartLabel} – ${qrEndLabel}) has closed. Attendance can no longer be marked for this lecture.`,
            serverNowMs,
          });
          return;
        }
      }

      // Check if faculty already has an active non-closed session for the same timetable slot today (non-demo only)
      if (!demoMode) {
        for (const existing of activeQRSessions.values()) {
          computeSessionLifecycle(existing, serverNowMs);
          if (
            !existing.isDemo &&
            existing.timetableSlotId === timetableSlotId &&
            existing.date === localDateIso &&
            existing.facultyUid === user.uid &&
            existing.status !== 'closed'
          ) {
            const tokenInfo = getOrMintWindowToken(existing, serverNowMs);
            const lifecycle = computeSessionLifecycle(existing, serverNowMs);
            res.json({
              reused: true,
              session: {
                id: existing.id,
                timetableSlotId: existing.timetableSlotId,
                facultyUid: existing.facultyUid,
                facultyId: existing.facultyId,
                facultyName: existing.facultyName,
                facultyEmail: existing.facultyEmail,
                department: existing.department,
                courseCode: existing.courseCode,
                courseTitle: existing.courseTitle,
                program: existing.program,
                semester: existing.semester,
                batch: existing.batch,
                room: existing.room,
                day: existing.day,
                date: existing.date,
                scheduledTimeRange: existing.scheduledTimeRange,
                scheduledStartTime: existing.scheduledStartTime,
                scheduledEndTime: existing.scheduledEndTime,
                openedAtMs: existing.openedAtMs,
                submissionDeadlineMs: existing.submissionDeadlineMs,
                expiresAtMs: existing.expiresAtMs,
                status: lifecycle.status,
                autoAbsentsFinalized: existing.autoAbsentsFinalized,
                isDemo: Boolean(existing.isDemo),
                eligibleStudents: existing.eligibleStudents,
                eligibleCount: existing.eligibleStudents.length,
                presentCount: lifecycle.presentCount,
                absentCount: lifecycle.absentCount,
                createdAt: new Date(existing.openedAtMs).toISOString(),
              },
              verifiedRecords: existing.verifiedRecords,
              ...tokenInfo,
              ...lifecycle,
              serverNowMs,
            });
            return;
          }
        }
      }

      const rawEligible = Array.isArray(body.eligibleStudents) ? body.eligibleStudents : [];
      const eligibleStudents: ServerEligibleStudent[] = rawEligible
        .slice(0, 500)
        .map((s: Record<string, unknown>) => ({
          studentId: String(s?.studentId || '').trim(),
          enrollmentNo: String(s?.enrollmentNo || '').trim(),
          studentName: String(s?.studentName || '').trim(),
          email: String(s?.email || '').trim().toLowerCase(),
          department: String(s?.department || department).trim(),
          program: s?.program ? String(s.program).trim() : undefined,
          semester: typeof s?.semester === 'number' ? s.semester : Number(s?.semester) || undefined,
          section: s?.section ? String(s.section).trim() : undefined,
        }))
        .filter((s: ServerEligibleStudent) => s.studentId.length > 0 && s.studentName.length > 0);

      const sessionId = `${demoMode ? 'QRDEMO' : 'QRS'}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const openedAtMs = serverNowMs;
      // Anchor deadline strictly to qrWindowCloseMs (scheduledStartMs + 10m for live lectures, or serverNowMs + 10m for Demo QR)
      const submissionDeadlineMs = qrWindowCloseMs;
      const expiresAtMs = qrWindowCloseMs;
      const sessionSecret = hmacHex(QR_MASTER_SECRET, `${sessionId}|${user.uid}|${openedAtMs}`);

      const session: ServerQRSession = {
        id: sessionId,
        sessionSecret,
        timetableSlotId,
        facultyUid: user.uid,
        facultyId,
        facultyName,
        facultyEmail,
        department,
        courseCode,
        courseTitle,
        program,
        semester,
        batch,
        room,
        day: resolvedDay,
        date: localDateIso,
        scheduledTimeRange: resolvedTimeRange || `${resolvedStartTime} - ${resolvedEndTime}`,
        scheduledStartTime: resolvedStartTime,
        scheduledEndTime: resolvedEndTime,
        openedAtMs,
        submissionDeadlineMs,
        expiresAtMs,
        status: 'accepting',
        autoAbsentsFinalized: false,
        isDemo: demoMode,
        eligibleStudents,
        windowNonces: new Map(),
        markedStudentKeys: new Set(),
        markedEnrollmentKeys: new Set(),
        markedUids: new Set(),
        markedDeviceIds: new Set(),
        autoAbsentStudentKeys: new Set(),
        verifiedRecords: [],
      };

      activeQRSessions.set(sessionId, session);
      const tokenInfo = getOrMintWindowToken(session, serverNowMs);
      const lifecycle = computeSessionLifecycle(session, serverNowMs);

      res.json({
        reused: false,
        session: {
          id: session.id,
          timetableSlotId: session.timetableSlotId,
          facultyUid: session.facultyUid,
          facultyId: session.facultyId,
          facultyName: session.facultyName,
          facultyEmail: session.facultyEmail,
          department: session.department,
          courseCode: session.courseCode,
          courseTitle: session.courseTitle,
          program: session.program,
          semester: session.semester,
          batch: session.batch,
          room: session.room,
          day: session.day,
          date: session.date,
          scheduledTimeRange: session.scheduledTimeRange,
          scheduledStartTime: session.scheduledStartTime,
          scheduledEndTime: session.scheduledEndTime,
          openedAtMs: session.openedAtMs,
          submissionDeadlineMs: session.submissionDeadlineMs,
          expiresAtMs: session.expiresAtMs,
          status: lifecycle.status,
          autoAbsentsFinalized: false,
          isDemo: demoMode,
          eligibleStudents: session.eligibleStudents,
          eligibleCount: session.eligibleStudents.length,
          presentCount: 0,
          absentCount: 0,
          createdAt: new Date(openedAtMs).toISOString(),
        },
        verifiedRecords: [],
        ...tokenInfo,
        ...lifecycle,
        serverNowMs,
      });
    } catch (err) {
      console.error('[QR Attendance Create Error]:', err);
      res.status(500).json({ code: 'SERVER_ERROR', error: 'Failed to start live QR attendance session.' });
    }
  });

  // Rotate and fetch the active 5-second HMAC-signed QR token (owning Faculty/Director/Admin only)
  app.post('/api/qr-attendance/session/token', async (req, res) => {
    try {
      const user = await verifyFirebaseIdToken(extractFirebaseTokenFromRequest(req));
      if (!user) {
        res.status(401).json({ code: 'UNAUTHORIZED', error: 'Authentication required.' });
        return;
      }

      const sessionId = String(req.body?.sessionId || '').trim();
      const session = activeQRSessions.get(sessionId);
      if (!session) {
        res.status(404).json({ code: 'SESSION_NOT_FOUND', error: 'QR session is no longer active on the server.' });
        return;
      }

      const isOwnerOrAdmin = session.facultyUid === user.uid || ADMIN_EMAIL_ALLOWLIST.has(user.email);
      if (!isOwnerOrAdmin) {
        res.status(403).json({ code: 'FORBIDDEN', error: 'Only the assigned faculty member can rotate QR tokens for this session.' });
        return;
      }

      const serverNowMs = Date.now();
      const lifecycle = computeSessionLifecycle(session, serverNowMs);
      if (lifecycle.status === 'closed') {
        res.status(410).json({
          code: 'SESSION_EXPIRED',
          error: 'The 10-minute QR attendance window has closed.',
          verifiedRecords: session.verifiedRecords,
          ...lifecycle,
          serverNowMs,
        });
        return;
      }

      const tokenInfo = getOrMintWindowToken(session, serverNowMs);
      res.json({
        sessionId: session.id,
        verifiedRecords: session.verifiedRecords,
        ...tokenInfo,
        ...lifecycle,
        serverNowMs,
      });
    } catch (err) {
      console.error('[QR Attendance Token Error]:', err);
      res.status(500).json({ code: 'SERVER_ERROR', error: 'Failed to rotate QR token.' });
    }
  });

  // Public live session metadata for Student QR Verification page (no login required; returns lecture info only, never student roster PII)
  app.get('/api/qr-attendance/session/:sessionId/status', async (req, res) => {
    try {
      const sessionId = String(req.params.sessionId || '').trim();
      const session = activeQRSessions.get(sessionId);
      const serverNowMs = Date.now();

      if (!session) {
        res.status(404).json({
          code: 'SESSION_NOT_FOUND',
          error: 'This QR attendance session has expired or is no longer active.',
          serverNowMs,
        });
        return;
      }

      const lifecycle = computeSessionLifecycle(session, serverNowMs);
      res.json({
        session: {
          id: session.id,
          timetableSlotId: session.timetableSlotId,
          facultyUid: session.facultyUid,
          facultyId: session.facultyId,
          facultyName: session.facultyName,
          department: session.department,
          courseCode: session.courseCode,
          courseTitle: session.courseTitle,
          program: session.program,
          semester: session.semester,
          batch: session.batch,
          room: session.room,
          day: session.day,
          date: session.date,
          scheduledTimeRange: session.scheduledTimeRange,
          openedAtMs: session.openedAtMs,
          submissionDeadlineMs: session.submissionDeadlineMs,
          expiresAtMs: session.expiresAtMs,
        },
        ...lifecycle,
        serverNowMs,
      });
    } catch (err) {
      console.error('[QR Attendance Status Error]:', err);
      res.status(500).json({ code: 'SERVER_ERROR', error: 'Unable to verify session status.' });
    }
  });

  // Authenticated Student QR Verification (Requires ERP login! Enforces 10-min lecture window, rotating HMAC token, and duplicate/device blocking)
  app.post('/api/qr-attendance/session/verify', async (req, res) => {
    try {
      const rawToken = extractFirebaseTokenFromRequest(req);
      const user = await verifyFirebaseIdToken(rawToken);
      if (!user) {
        res.status(401).json({
          code: 'UNAUTHORIZED',
          error: 'Please log in to your OmniCampus ERP student account before marking attendance.',
          serverNowMs: Date.now(),
        });
        return;
      }

      const body = req.body || {};
      const sessionId = String(body.sessionId || '').trim().slice(0, 128);
      const token = String(body.token || '').trim().slice(0, 200);
      const studentId = String(body.studentId || '').trim().slice(0, 128);
      const enrollmentNo = String(body.enrollmentNo || '').trim().slice(0, 64);
      const studentName = String(body.studentName || user.name || '').trim().slice(0, 120);
      const studentEmail = String(body.studentEmail || user.email || '').trim().toLowerCase().slice(0, 160);
      const studentDepartment = String(body.department || '').trim().slice(0, 120);
      const deviceId = String(body.deviceId || '').trim().slice(0, 128);

      const serverNowMs = Date.now();

      if (!sessionId || !token) {
        res.status(400).json({
          code: 'INVALID_PAYLOAD',
          error: 'Missing QR session or security token. Please scan the live QR code again.',
          serverNowMs,
        });
        return;
      }

      if (!enrollmentNo || enrollmentNo.length < 2) {
        res.status(400).json({
          code: 'MISSING_STUDENT_DETAILS',
          error: 'Please enter your Enrollment / Roll Number to mark attendance.',
          serverNowMs,
        });
        return;
      }

      if (!studentName || studentName.length < 2) {
        res.status(400).json({
          code: 'MISSING_STUDENT_DETAILS',
          error: 'Please enter your full name to mark attendance.',
          serverNowMs,
        });
        return;
      }

      const session = activeQRSessions.get(sessionId);
      if (!session) {
        res.status(404).json({
          code: 'SESSION_NOT_FOUND',
          error: 'This QR attendance session has expired or does not exist.',
          serverNowMs,
        });
        return;
      }

      const lifecycle = computeSessionLifecycle(session, serverNowMs);
      if (lifecycle.status !== 'accepting' || serverNowMs >= session.expiresAtMs || serverNowMs > session.submissionDeadlineMs) {
        res.status(403).json({
          code: 'DEADLINE_EXPIRED',
          error: 'The 10-minute attendance window has closed. No student can mark attendance now.',
          serverNowMs,
          ...lifecycle,
        });
        return;
      }

      // Validate rotating 5-second HMAC token format: v1.<windowIndex>.<nonce>.<sig>
      const tokenParts = token.split('.');
      if (tokenParts.length !== 4 || tokenParts[0] !== 'v1') {
        res.status(403).json({
          code: 'INVALID_TOKEN',
          error: 'Invalid QR security token. Please scan the live QR code displayed by your faculty.',
          serverNowMs,
        });
        return;
      }

      const windowIndex = Number(tokenParts[1]);
      const nonce = tokenParts[2];
      const providedSig = tokenParts[3];

      if (!Number.isInteger(windowIndex) || !nonce || !providedSig) {
        res.status(403).json({
          code: 'INVALID_TOKEN',
          error: 'Malformed QR security token. Please rescan the active QR code.',
          serverNowMs,
        });
        return;
      }

      const currentWindow = Math.floor(serverNowMs / QR_ROTATION_MS);
      const windowDelta = currentWindow - windowIndex;
      if (windowDelta < -1 || windowDelta > QR_SCAN_VALIDITY_WINDOWS) {
        res.status(403).json({
          code: 'TOKEN_EXPIRED',
          error: 'This QR code has expired. Reused screenshots and stale links are blocked — please scan the live screen.',
          serverNowMs,
        });
        return;
      }

      const expectedNonce = session.windowNonces.get(windowIndex);
      if (!expectedNonce || !safeEqualHex(expectedNonce, nonce)) {
        res.status(403).json({
          code: 'TOKEN_REPLAY_OR_FORGED',
          error: 'QR token verification failed or expired. Please scan the live QR displayed in class.',
          serverNowMs,
        });
        return;
      }

      const expectedSig = hmacHex(session.sessionSecret, `${session.id}|${windowIndex}|${nonce}`).slice(0, 24);
      if (!safeEqualHex(expectedSig, providedSig)) {
        res.status(403).json({
          code: 'INVALID_SIGNATURE',
          error: 'QR cryptographic signature mismatch. Unauthorized submission blocked.',
          serverNowMs,
        });
        return;
      }

      // Match against session's official ERP roster when possible so records link directly to student profiles
      const normEnrollInput = normalizeEnrollmentKey(enrollmentNo);
      const normNameInput = studentName.trim().toLowerCase();

      let matchedStudent: ServerEligibleStudent | undefined;
      if (session.eligibleStudents.length > 0) {
        matchedStudent = session.eligibleStudents.find(
          (s) =>
            (studentId && s.studentId.toLowerCase() === studentId.toLowerCase()) ||
            (normEnrollInput && normalizeEnrollmentKey(s.enrollmentNo) === normEnrollInput) ||
            (studentEmail && s.email && s.email.toLowerCase() === studentEmail) ||
            (normNameInput && s.studentName.trim().toLowerCase() === normNameInput)
        );
      }

      const safeSlug = normEnrollInput || crypto.createHash('sha256').update(normNameInput).digest('hex').slice(0, 10);
      const resolvedStudent: ServerEligibleStudent = matchedStudent || {
        studentId: studentId || user?.uid || `qrstd-${safeSlug}`,
        enrollmentNo: enrollmentNo.toUpperCase(),
        studentName,
        email: studentEmail,
        department: studentDepartment || session.department,
        program: session.program,
        semester: session.semester,
      };

      const studentKey = normalizeStudentKey(resolvedStudent);
      const resolvedEnrollKey = normalizeEnrollmentKey(resolvedStudent.enrollmentNo);

      if (
        session.markedStudentKeys.has(studentKey) ||
        (resolvedEnrollKey && session.markedEnrollmentKeys.has(resolvedEnrollKey)) ||
        (user?.uid && session.markedUids.has(user.uid))
      ) {
        res.status(409).json({
          code: 'DUPLICATE_SCAN',
          error: 'Attendance has already been permanently recorded for this student in this lecture. Duplicate scans are blocked.',
          serverNowMs,
        });
        return;
      }

      if (deviceId && session.markedDeviceIds.has(deviceId)) {
        res.status(409).json({
          code: 'DUPLICATE_SCAN',
          error: 'Attendance has already been submitted from this device for this lecture. Only one submission per device is permitted.',
          serverNowMs,
        });
        return;
      }

      // Atomically commit presence in server memory
      session.markedStudentKeys.add(studentKey);
      if (resolvedEnrollKey) {
        session.markedEnrollmentKeys.add(resolvedEnrollKey);
      }
      if (user?.uid) {
        session.markedUids.add(user.uid);
      }
      if (deviceId) {
        session.markedDeviceIds.add(deviceId);
      }

      const verificationSignature = hmacHex(
        QR_MASTER_SECRET,
        `${session.id}|${resolvedStudent.studentId}|Present|${serverNowMs}|${windowIndex}`
      ).slice(0, 32);

      const recordId = `${session.id}__${resolvedStudent.studentId}`;
      const markedAtIso = new Date(serverNowMs).toISOString();
      const verifiedRecord: ServerVerifiedAttendanceRecord = {
        id: recordId,
        sessionId: session.id,
        timetableSlotId: session.timetableSlotId,
        studentId: resolvedStudent.studentId,
        studentUid: user?.uid || undefined,
        enrollmentNo: resolvedStudent.enrollmentNo,
        studentName: resolvedStudent.studentName,
        studentEmail: resolvedStudent.email || '',
        facultyId: session.facultyId,
        facultyUid: session.facultyUid,
        facultyName: session.facultyName,
        department: session.department,
        courseCode: session.courseCode,
        courseTitle: session.courseTitle,
        lectureLabel: `${session.courseCode} • ${session.scheduledTimeRange}`,
        program: session.program,
        semester: session.semester,
        batch: session.batch,
        room: session.room,
        date: session.date,
        timeSlot: session.scheduledTimeRange,
        status: 'Present',
        markedMethod: 'QR_SCAN',
        serverTimestampMs: serverNowMs,
        markedAtIso,
        tokenWindowIndex: windowIndex,
        verificationSignature,
        immutable: true,
      };
      session.verifiedRecords.push(verifiedRecord);

      const updatedLifecycle = computeSessionLifecycle(session, serverNowMs);

      res.json({
        ok: true,
        recordId,
        sessionId: session.id,
        timetableSlotId: session.timetableSlotId,
        student: resolvedStudent,
        studentUid: user?.uid || '',
        facultyId: session.facultyId,
        facultyUid: session.facultyUid,
        facultyName: session.facultyName,
        department: session.department,
        courseCode: session.courseCode,
        courseTitle: session.courseTitle,
        lectureLabel: verifiedRecord.lectureLabel,
        program: session.program,
        semester: session.semester,
        batch: session.batch,
        room: session.room,
        date: session.date,
        timeSlot: session.scheduledTimeRange,
        status: 'Present',
        markedMethod: 'QR_SCAN',
        serverTimestampMs: serverNowMs,
        markedAtIso,
        tokenWindowIndex: windowIndex,
        verificationSignature,
        immutable: true,
        ...updatedLifecycle,
      });
    } catch (err) {
      console.error('[QR Attendance Verify Error]:', err);
      res.status(500).json({ code: 'SERVER_ERROR', error: 'Failed to verify attendance submission.' });
    }
  });

  // Cross-Container Authenticated Student Verification (handles Faculty on ais-dev-* -> Student on ais-pre-* via Cloud Firestore session)
  app.post('/api/qr-attendance/session/verify-firestore', async (req, res) => {
    try {
      const user = await verifyFirebaseIdToken(extractFirebaseTokenFromRequest(req));
      if (!user) {
        res.status(401).json({
          code: 'UNAUTHORIZED',
          error: 'Please log in to your OmniCampus ERP student account before marking attendance.',
          serverNowMs: Date.now(),
        });
        return;
      }

      const body = req.body || {};
      const sessionId = String(body.sessionId || '').trim().slice(0, 128);
      const token = String(body.token || '').trim().slice(0, 200);
      const studentId = String(body.studentId || '').trim().slice(0, 128);
      const enrollmentNo = String(body.enrollmentNo || '').trim().slice(0, 64);
      const studentName = String(body.studentName || user.name || '').trim().slice(0, 120);
      const studentEmail = String(body.studentEmail || user.email || '').trim().toLowerCase().slice(0, 160);
      const studentDepartment = String(body.department || '').trim().slice(0, 120);
      const deviceId = String(body.deviceId || '').trim().slice(0, 128);
      const fsSession = (body.session || {}) as Record<string, unknown>;

      const serverNowMs = Date.now();

      if (!sessionId || !token || String(fsSession.id || '').trim() !== sessionId) {
        res.status(400).json({
          code: 'INVALID_PAYLOAD',
          error: 'Missing or mismatched QR attendance session metadata. Please scan the live QR code again.',
          serverNowMs,
        });
        return;
      }

      if (!enrollmentNo || enrollmentNo.length < 2 || !studentName || studentName.length < 2) {
        res.status(400).json({
          code: 'MISSING_STUDENT_DETAILS',
          error: 'Your student profile name and enrollment number are required to mark attendance.',
          serverNowMs,
        });
        return;
      }

      const openedAtMs = Number(fsSession.openedAtMs);
      const submissionDeadlineMs = Number(fsSession.submissionDeadlineMs);
      const expiresAtMs = Number(fsSession.expiresAtMs);
      const sessionStatus = String(fsSession.status || '').trim();

      if (
        !Number.isFinite(openedAtMs) ||
        !Number.isFinite(submissionDeadlineMs) ||
        !Number.isFinite(expiresAtMs) ||
        expiresAtMs <= openedAtMs ||
        expiresAtMs - openedAtMs > QR_MAX_SESSION_MS + 60_000
      ) {
        res.status(400).json({
          code: 'INVALID_SESSION_WINDOW',
          error: 'Invalid attendance session window. Please scan a freshly generated QR code.',
          serverNowMs,
        });
        return;
      }

      if (sessionStatus !== 'accepting' || serverNowMs >= expiresAtMs || serverNowMs > submissionDeadlineMs) {
        res.status(403).json({
          code: 'DEADLINE_EXPIRED',
          error: 'The 10-minute attendance window has closed. No student can mark attendance now.',
          serverNowMs,
          submissionRemainingSec: 0,
          sessionRemainingSec: 0,
        });
        return;
      }

      // Validate rotating token format: v1.<windowIndex>.<12-hex-nonce>.<24-hex-sig>
      const tokenParts = token.split('.');
      if (tokenParts.length !== 4 || tokenParts[0] !== 'v1') {
        res.status(403).json({
          code: 'INVALID_TOKEN',
          error: 'Invalid QR security token. Please scan the live QR code displayed by your faculty.',
          serverNowMs,
        });
        return;
      }

      const windowIndex = Number(tokenParts[1]);
      const nonce = tokenParts[2];
      const providedSig = tokenParts[3];

      if (
        !Number.isInteger(windowIndex) ||
        !/^[a-f0-9]{12}$/i.test(nonce) ||
        !/^[a-f0-9]{24}$/i.test(providedSig)
      ) {
        res.status(403).json({
          code: 'INVALID_TOKEN',
          error: 'Malformed QR security token. Please rescan the active QR code.',
          serverNowMs,
        });
        return;
      }

      const tokenIssuedAtMs = windowIndex * QR_ROTATION_MS;
      const currentWindow = Math.floor(serverNowMs / QR_ROTATION_MS);
      const windowDelta = currentWindow - windowIndex;
      if (
        windowDelta < -2 ||
        windowDelta > QR_SCAN_VALIDITY_WINDOWS ||
        tokenIssuedAtMs < openedAtMs - 15_000 ||
        tokenIssuedAtMs > expiresAtMs + 5_000
      ) {
        res.status(403).json({
          code: 'TOKEN_EXPIRED',
          error: 'This QR code has expired or does not belong to the active lecture window. Please scan the live screen.',
          serverNowMs,
        });
        return;
      }

      const department = String(fsSession.department || studentDepartment || 'General').trim();
      const courseCode = String(fsSession.courseCode || 'LECTURE').trim();
      const courseTitle = String(fsSession.courseTitle || 'Class Attendance').trim();
      const facultyId = String(fsSession.facultyId || '').trim();
      const facultyUid = String(fsSession.facultyUid || '').trim();
      const facultyName = String(fsSession.facultyName || 'Faculty').trim();
      const timetableSlotId = String(fsSession.timetableSlotId || '').trim();
      const program = fsSession.program ? String(fsSession.program).trim() : undefined;
      const semester = typeof fsSession.semester === 'number' ? fsSession.semester : Number(fsSession.semester) || undefined;
      const batch = String(fsSession.batch || 'General').trim();
      const room = String(fsSession.room || 'TBA').trim();
      const date = String(fsSession.date || new Date(serverNowMs).toISOString().split('T')[0]).trim();
      const scheduledTimeRange = String(fsSession.scheduledTimeRange || '').trim();

      const rawEligible = Array.isArray(fsSession.eligibleStudents) ? fsSession.eligibleStudents : [];
      const eligibleStudents: ServerEligibleStudent[] = rawEligible
        .slice(0, 500)
        .map((s: Record<string, unknown>) => ({
          studentId: String(s?.studentId || '').trim(),
          enrollmentNo: String(s?.enrollmentNo || '').trim(),
          studentName: String(s?.studentName || '').trim(),
          email: String(s?.email || '').trim().toLowerCase(),
          department: String(s?.department || department).trim(),
          program: s?.program ? String(s.program).trim() : undefined,
          semester: typeof s?.semester === 'number' ? s.semester : Number(s?.semester) || undefined,
          section: s?.section ? String(s.section).trim() : undefined,
        }))
        .filter((s: ServerEligibleStudent) => s.studentId.length > 0 && s.studentName.length > 0);

      const normEnrollInput = normalizeEnrollmentKey(enrollmentNo);
      const normNameInput = studentName.trim().toLowerCase();

      const matchedStudent = eligibleStudents.find(
        (s) =>
          (studentId && s.studentId.toLowerCase() === studentId.toLowerCase()) ||
          (normEnrollInput && normalizeEnrollmentKey(s.enrollmentNo) === normEnrollInput) ||
          (studentEmail && s.email && s.email.toLowerCase() === studentEmail) ||
          (normNameInput && s.studentName.trim().toLowerCase() === normNameInput)
      );

      const safeSlug = normEnrollInput || crypto.createHash('sha256').update(user.uid).digest('hex').slice(0, 10);
      const resolvedStudent: ServerEligibleStudent = matchedStudent || {
        studentId: studentId || user.uid || `qrstd-${safeSlug}`,
        enrollmentNo: enrollmentNo.toUpperCase(),
        studentName,
        email: studentEmail,
        department: studentDepartment || department,
        program,
        semester,
      };

      let guard = crossContainerSessionGuards.get(sessionId);
      if (!guard) {
        guard = {
          studentKeys: new Set(),
          enrollmentKeys: new Set(),
          uids: new Set(),
          deviceIds: new Set(),
          expiresAtMs,
        };
        crossContainerSessionGuards.set(sessionId, guard);
      }

      const studentKey = normalizeStudentKey(resolvedStudent);
      const resolvedEnrollKey = normalizeEnrollmentKey(resolvedStudent.enrollmentNo);

      if (
        guard.studentKeys.has(studentKey) ||
        (resolvedEnrollKey && guard.enrollmentKeys.has(resolvedEnrollKey)) ||
        guard.uids.has(user.uid)
      ) {
        res.status(409).json({
          code: 'DUPLICATE_SCAN',
          error: 'Attendance has already been permanently recorded for your account in this lecture.',
          serverNowMs,
        });
        return;
      }

      if (deviceId && guard.deviceIds.has(deviceId)) {
        res.status(409).json({
          code: 'DUPLICATE_SCAN',
          error: 'Attendance has already been submitted from this device for this lecture.',
          serverNowMs,
        });
        return;
      }

      guard.studentKeys.add(studentKey);
      if (resolvedEnrollKey) guard.enrollmentKeys.add(resolvedEnrollKey);
      guard.uids.add(user.uid);
      if (deviceId) guard.deviceIds.add(deviceId);

      const verificationSignature = hmacHex(
        QR_MASTER_SECRET,
        `${sessionId}|${resolvedStudent.studentId}|Present|${serverNowMs}|${windowIndex}`
      ).slice(0, 32);

      const recordId = `${sessionId}__${resolvedStudent.studentId}`;
      const markedAtIso = new Date(serverNowMs).toISOString();
      const submissionRemainingSec = Math.max(0, Math.ceil((submissionDeadlineMs - serverNowMs) / 1000));
      const sessionRemainingSec = Math.max(0, Math.ceil((expiresAtMs - serverNowMs) / 1000));

      res.json({
        ok: true,
        recordId,
        sessionId,
        timetableSlotId,
        student: resolvedStudent,
        studentUid: user.uid,
        facultyId,
        facultyUid,
        facultyName,
        department,
        courseCode,
        courseTitle,
        lectureLabel: `${courseCode} • ${scheduledTimeRange}`,
        program,
        semester,
        batch,
        room,
        date,
        timeSlot: scheduledTimeRange,
        status: 'Present',
        markedMethod: 'QR_SCAN',
        serverTimestampMs: serverNowMs,
        markedAtIso,
        tokenWindowIndex: windowIndex,
        verificationSignature,
        immutable: true,
        submissionRemainingSec,
        sessionRemainingSec,
        presentCount: guard.studentKeys.size,
        eligibleCount: eligibleStudents.length,
      });
    } catch (err) {
      console.error('[QR Attendance Firestore Verify Error]:', err);
      res.status(500).json({ code: 'SERVER_ERROR', error: 'Failed to verify attendance submission.' });
    }
  });

  // Finalize Auto-Absents after 10-min attendance window and/or Close Session
  app.post('/api/qr-attendance/session/close', async (req, res) => {
    try {
      const user = await verifyFirebaseIdToken(extractFirebaseTokenFromRequest(req));
      if (!user) {
        res.status(401).json({ code: 'UNAUTHORIZED', error: 'Authentication required.' });
        return;
      }

      const sessionId = String(req.body?.sessionId || '').trim();
      const mode = String(req.body?.mode || 'close_session').trim(); // 'finalize_absents' | 'close_session'
      const alreadyRecordedIds = new Set<string>(
        Array.isArray(req.body?.alreadyRecordedStudentIds)
          ? req.body.alreadyRecordedStudentIds.map((x: unknown) => String(x || '').trim().toLowerCase())
          : []
      );

      const session = activeQRSessions.get(sessionId);
      const serverNowMs = Date.now();

      if (!session) {
        // Fallback when server restarted mid-session: allow owning faculty to finalize using submitted eligible list
        const fallbackEligible = Array.isArray(req.body?.fallbackEligibleStudents)
          ? (req.body.fallbackEligibleStudents as ServerEligibleStudent[])
          : [];
        const absentReceipts = fallbackEligible
          .filter((s) => {
            const key = normalizeStudentKey(s);
            return key && !alreadyRecordedIds.has(s.studentId.toLowerCase()) && !alreadyRecordedIds.has(key);
          })
          .map((s) => ({
            recordId: `${sessionId}__${s.studentId}`,
            student: s,
            status: 'Absent' as const,
            markedMethod: 'AUTO_ABSENT_TIMEOUT' as const,
            serverTimestampMs: serverNowMs,
            markedAtIso: new Date(serverNowMs).toISOString(),
            verificationSignature: hmacHex(
              QR_MASTER_SECRET,
              `${sessionId}|${s.studentId}|Absent|${serverNowMs}|AUTO`
            ).slice(0, 32),
          }));

        res.json({
          ok: true,
          sessionId,
          status: mode === 'close_session' ? 'closed' : 'submission_closed',
          serverTimestampMs: serverNowMs,
          verifiedRecords: [],
          absentReceipts,
        });
        return;
      }

      const isOwnerOrAdmin = session.facultyUid === user.uid || ADMIN_EMAIL_ALLOWLIST.has(user.email);
      if (!isOwnerOrAdmin) {
        res.status(403).json({
          code: 'FORBIDDEN',
          error: 'Only the assigned faculty member can finalize or close this QR attendance session.',
        });
        return;
      }

      if (mode === 'finalize_absents' && serverNowMs < session.submissionDeadlineMs) {
        res.status(400).json({
          code: 'DEADLINE_NOT_REACHED',
          error: 'The 10-minute QR attendance window is still open.',
          submissionRemainingSec: Math.ceil((session.submissionDeadlineMs - serverNowMs) / 1000),
          serverNowMs,
        });
        return;
      }

      if (mode === 'close_session') {
        session.status = 'closed';
        session.closedAtMs = serverNowMs;
      } else {
        session.status = serverNowMs >= session.expiresAtMs ? 'closed' : 'submission_closed';
      }

      const absentReceipts: Array<{
        recordId: string;
        student: ServerEligibleStudent;
        status: 'Absent';
        markedMethod: 'AUTO_ABSENT_TIMEOUT';
        serverTimestampMs: number;
        markedAtIso: string;
        verificationSignature: string;
      }> = [];

      if (!session.autoAbsentsFinalized) {
        for (const student of session.eligibleStudents) {
          const key = normalizeStudentKey(student);
          const enrollKey = normalizeEnrollmentKey(student.enrollmentNo);
          if (
            !key ||
            session.markedStudentKeys.has(key) ||
            (enrollKey && session.markedEnrollmentKeys.has(enrollKey)) ||
            session.autoAbsentStudentKeys.has(key) ||
            alreadyRecordedIds.has(student.studentId.toLowerCase()) ||
            alreadyRecordedIds.has(key)
          ) {
            continue;
          }
          session.autoAbsentStudentKeys.add(key);
          absentReceipts.push({
            recordId: `${session.id}__${student.studentId}`,
            student,
            status: 'Absent',
            markedMethod: 'AUTO_ABSENT_TIMEOUT',
            serverTimestampMs: serverNowMs,
            markedAtIso: new Date(serverNowMs).toISOString(),
            verificationSignature: hmacHex(
              QR_MASTER_SECRET,
              `${session.id}|${student.studentId}|Absent|${serverNowMs}|AUTO`
            ).slice(0, 32),
          });
        }
        session.autoAbsentsFinalized = true;
      }

      const lifecycle = computeSessionLifecycle(session, serverNowMs);
      res.json({
        ok: true,
        sessionId: session.id,
        serverTimestampMs: serverNowMs,
        closedAtMs: session.closedAtMs,
        verifiedRecords: session.verifiedRecords,
        absentReceipts,
        ...lifecycle,
      });
    } catch (err) {
      console.error('[QR Attendance Close Error]:', err);
      res.status(500).json({ code: 'SERVER_ERROR', error: 'Failed to finalize QR attendance session.' });
    }
  });

  // Server-side verification for optional first-time designated Admin bootstrap credentials
  app.post('/api/auth/verify-admin-bootstrap', (req, res) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

    const envPasswordByAdmin: Record<string, string | undefined> = {
      'fab.gaurav007@gmail.com': process.env.ADMIN_PRIMARY_PASSWORD,
      'uk143918@gmail.com': process.env.ADMIN_SECONDARY_PASSWORD,
    };

    if (!(rawEmail in envPasswordByAdmin)) {
      res.status(403).json({ configured: false, verified: false });
      return;
    }

    const expectedPassword = (envPasswordByAdmin[rawEmail] || '').trim();
    if (!expectedPassword) {
      res.json({ configured: false, verified: false });
      return;
    }

    const providedDigest = crypto.createHash('sha256').update(rawPassword).digest();
    const expectedDigest = crypto.createHash('sha256').update(expectedPassword).digest();
    const verified = crypto.timingSafeEqual(providedDigest, expectedDigest);

    res.json({ configured: true, verified });
  });


  // Server-side Gemini Syllabus Topic Extraction Endpoint
  app.post('/api/syllabus/parse', async (req, res) => {
    try {
      const body = (req.body || {}) as SyllabusParseRequestBody;
      const syllabusText = (body.syllabusText || '').trim();
      const fileBase64 = (body.fileBase64 || '').trim();
      const mimeType = (body.mimeType || '').trim();
      const fileName = (body.fileName || 'syllabus').trim();
      const courseProgram = (body.courseProgram || '').trim();
      const semester = body.semester ? String(body.semester) : '';
      const subjectName = (body.subjectName || '').trim();
      const weeklyLectureCount = Number(body.weeklyLectureCount) || 0;

      if (!syllabusText && !fileBase64) {
        res.status(400).json({
          error: 'Please upload a syllabus file or provide syllabus text containing units and comma-separated topics.',
        });
        return;
      }

      const ai = getGeminiClient();

      const systemInstruction = [
        'You are an academic curriculum parser for a university ERP Lecture Plan system.',
        'Your task is to analyze an uploaded course syllabus (which may contain Units/Modules and comma-separated values or CSV rows of topics) and extract an ordered list of individual lecture topics.',
        'Rules:',
        '1. Detect every Unit / Module heading (e.g., "Unit 1", "Module 2") and start adding topics from everything that comes after the ":" colon.',
        '2. If a unit name is NOT explicitly given before the ":" colon (for example "Unit 1: Topic A, Topic B, Topic C"), use ONLY the unit number as the unit label (e.g., "Unit 1") and include "Topic A" as the first topic.',
        '3. Split all comma-separated values (CSV), semicolon-separated phrases, or bullet items into distinct, well-formatted individual lecture topics while keeping parenthesized examples intact.',
        '4. Ignore CSV column headers (like "Unit, Topics"), metadata headers (credits, textbooks, reference books, course outcomes), or empty items.',
        '5. Preserve the exact academic sequence from Unit 1 through the final unit.',
        '6. Clean up extra punctuation, numbering artifacts, and whitespace so every topicName is concise, clear, and ready for a faculty lecture plan table.',
        '7. Return ONLY valid JSON matching the requested schema.',
      ].join('\n');

      const contextLines = [
        `Uploaded file: ${fileName}`,
        courseProgram ? `Course / Program: ${courseProgram}` : '',
        semester ? `Semester: ${semester}` : '',
        subjectName ? `Subject: ${subjectName}` : '',
        weeklyLectureCount > 0
          ? `Faculty has ${weeklyLectureCount} timetable lecture slot(s) per week for this subject.`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const userPrompt = [
        contextLines,
        '',
        'Extract all units and comma-separated lecture topics in exact teaching order from the syllabus provided.',
        syllabusText ? `\n--- SYLLABUS CONTENT ---\n${syllabusText}` : '',
      ].join('\n');

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (fileBase64 && mimeType) {
        parts.push({
          inlineData: {
            mimeType,
            data: fileBase64,
          },
        });
      }
      parts.push({ text: userPrompt });

      const generateSyllabusWithModel = (model: string) =>
        callGeminiWithRetry(() =>
          ai.models.generateContent({
            model,
            contents: { parts },
            config: {
              systemInstruction,
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  detectedSubject: {
                    type: Type.STRING,
                    description: 'Course/subject title detected from the syllabus if present, otherwise empty string.',
                  },
                  topics: {
                    type: Type.ARRAY,
                    description: 'Ordered list of lecture topics extracted from the syllabus.',
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        unit: {
                          type: Type.STRING,
                          description: 'Unit or module label, e.g. "Unit 1: Neural Networks" or "Unit 1".',
                        },
                        topicName: {
                          type: Type.STRING,
                          description: 'Clean individual lecture topic name.',
                        },
                      },
                      required: ['unit', 'topicName'],
                    },
                  },
                },
                required: ['topics'],
              },
            },
          })
        );

      let response;
      try {
        response = await generateSyllabusWithModel('gemini-4-hydrogen');
      } catch (primaryErr: unknown) {
        const primaryStatus = (primaryErr as { status?: number })?.status;
        if (primaryStatus === 503 || primaryStatus === 429 || primaryStatus === 500) {
          console.warn(
            `[Syllabus Parse] Primary model returned ${primaryStatus}; retrying with gemini-3.1-flash-lite.`
          );
          response = await generateSyllabusWithModel('gemini-3.1-flash-lite');
        } else {
          throw primaryErr;
        }
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'The AI model returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        detectedSubject?: string;
        topics?: ParsedSyllabusTopic[];
      };

      const cleanedTopics = (Array.isArray(parsed.topics) ? parsed.topics : [])
        .map((item) => ({
          unit: String(item?.unit || 'Unit 1').trim(),
          topicName: String(item?.topicName || '').trim(),
        }))
        .filter((item) => item.topicName.length > 0);

      if (cleanedTopics.length === 0) {
        res.status(422).json({
          error: 'No lecture topics could be detected in the uploaded syllabus. Please check the file content and try again.',
        });
        return;
      }

      res.json({
        detectedSubject: parsed.detectedSubject || '',
        topics: cleanedTopics,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      let message = errorObj?.message || 'Failed to analyze syllabus with AI model.';
      if (message.startsWith('{')) {
        try {
          const parsedErr = JSON.parse(message) as { error?: { message?: string }; message?: string };
          message = parsedErr?.error?.message || parsedErr?.message || message;
        } catch {
          // Keep original error text
        }
      }
      console.error('[Syllabus Parse API Error]:', err);
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const compressibleExt = new Set(['.js', '.mjs', '.css', '.html', '.json', '.svg', '.txt']);
    const mimeByExt: Record<string, string> = {
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.html': 'text/html; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.txt': 'text/plain; charset=utf-8',
    };

    // Fast in-memory gzip cache for built static text assets (~75% smaller transfers)
    const gzipCache = new Map<string, Buffer>();

    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      if (!acceptEncoding.includes('gzip')) return next();

      const safeRel = path.normalize(req.path).replace(/^(\.\.(\/|\\|$))+/, '');
      const candidate = path.join(distDir, safeRel === '/' ? 'index.html' : safeRel);
      const ext = path.extname(candidate).toLowerCase();
      if (!candidate.startsWith(distDir) || !compressibleExt.has(ext)) return next();

      fs.stat(candidate, (err, stat) => {
        if (err || !stat.isFile()) return next();
        const cacheKey = `${candidate}:${stat.mtimeMs}`;
        const sendCompressed = (buf: Buffer) => {
          res.setHeader('Content-Type', mimeByExt[ext] || 'application/octet-stream');
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          if (req.path.startsWith('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (ext === '.html') {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          }
          res.end(buf);
        };

        const cached = gzipCache.get(cacheKey);
        if (cached) return sendCompressed(cached);

        fs.readFile(candidate, (readErr, data) => {
          if (readErr) return next();
          zlib.gzip(data, { level: 6 }, (gzErr, compressed) => {
            if (gzErr) return next();
            if (gzipCache.size < 120) gzipCache.set(cacheKey, compressed);
            sendCompressed(compressed);
          });
        });
      });
    });

    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OmniCampus ERP server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
