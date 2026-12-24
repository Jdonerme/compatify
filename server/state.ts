import crypto from 'node:crypto';
import type { ComparisonSummary } from './algs.ts';
import type { Song } from './song.ts';
import type { PlaylistSummary, SpotifyUser } from './spotify.ts';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_SESSIONS = 3000;
const JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_JOBS = 1000;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export type UserSlot = 1 | 2;
export type ComparisonMode = 'friends' | 'match';

export interface ExportedPlaylistRecord {
  ownerName: string;
  name: string;
  url: string;
  trackCount: number;
}

export interface UserSlotData {
  profile: SpotifyUser | null;
  accessToken: string | null;
  playlists: PlaylistSummary[] | null;
  tracksLoaded: boolean;
  tracks: Song[];
  selectedSourceLabel: string | null;
}

export interface ComparisonSession {
  id: string;
  inviteCode: string;
  mode: ComparisonMode;
  publicPlaylistName: string | null;
  users: Record<UserSlot, UserSlotData>;
  results: ComparisonSummary | null;
  exportedPlaylists: ExportedPlaylistRecord[];
  expiresAt: number;
}

export interface FetchJob {
  jobId: string;
  sessionId: string;
  userSlot: UserSlot;
  status: 'running' | 'done' | 'error';
  stageLabel: string;
  loadedCount: number;
  errorMessage: string | null;
  expiresAt: number;
}

interface PendingStateEntry {
  nonceHash: string;
  sessionId: string;
  userSlot: UserSlot;
  returnPath: string;
  expiresAt: number;
}

export interface ClientUserSlotSnapshot {
  connected: boolean;
  profile: SpotifyUser | null;
  tracksLoaded: boolean;
  trackCount: number;
  selectedSourceLabel: string | null;
  playlistCount: number | null;
}

export interface ClientSessionSnapshot {
  id: string;
  inviteCode: string;
  mode: ComparisonMode;
  publicPlaylistName: string | null;
  users: Record<UserSlot, ClientUserSlotSnapshot>;
  results: ComparisonSummary | null;
  exportedPlaylists: ExportedPlaylistRecord[];
}

const globalStore = globalThis as typeof globalThis & {
  __compatifyPendingStates?: Map<string, PendingStateEntry>;
  __compatifySessions?: Map<string, ComparisonSession>;
  __compatifyInvites?: Map<string, string>;
  __compatifyJobs?: Map<string, FetchJob>;
};

const pendingStates = (globalStore.__compatifyPendingStates ??= new Map());
const sessions = (globalStore.__compatifySessions ??= new Map());
const invites = (globalStore.__compatifyInvites ??= new Map());
const jobs = (globalStore.__compatifyJobs ??= new Map());

export function sanitizeReturnPath(raw: unknown): string {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  // Allow only safe app paths: /, /match, /join/<CODE>
  if (trimmed === '/' || trimmed === '/match') return trimmed;
  if (/^\/join\/[A-Za-z0-9]{4,16}$/.test(trimmed)) return trimmed;
  return '/';
}

export function getAppUrl(): string {
  const fromAppUrl = process.env['APP_URL']?.trim();
  if (fromAppUrl) {
    return fromAppUrl.replace(/\/+$/, '');
  }
  const herokuDomain = process.env['HEROKU_APP_DEFAULT_DOMAIN_NAME']?.trim();
  if (herokuDomain) {
    return `https://${herokuDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }
  const port = process.env['PORT'] || '3000';
  return `http://localhost:${port}`;
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isHttpsRuntime(): boolean {
  return getAppUrl().startsWith('https://') || process.env['NODE_ENV'] === 'production';
}

export function getBaseCookieOptions() {
  const https = isHttpsRuntime();
  return {
    httpOnly: true,
    secure: https,
    sameSite: https ? ('none' as const) : ('lax' as const),
    path: '/',
  };
}

export function getStateCookieOptions() {
  const https = isHttpsRuntime();
  return {
    httpOnly: true,
    secure: https,
    sameSite: https ? ('none' as const) : ('lax' as const),
    path: '/auth/callback',
  };
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin()) return true;
  if (
    process.env['NODE_ENV'] !== 'production' &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(originHeader)
  ) {
    return true;
  }
  return false;
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function createEmptyUserSlot(): UserSlotData {
  return {
    profile: null,
    accessToken: null,
    playlists: null,
    tracksLoaded: false,
    tracks: [],
    selectedSourceLabel: null,
  };
}

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (session.expiresAt <= now) {
      sessions.delete(id);
      invites.delete(session.inviteCode);
    }
  }
}

export function createSession(mode: ComparisonMode = 'friends'): ComparisonSession {
  pruneExpiredSessions();

  while (sessions.size >= MAX_SESSIONS) {
    const oldestId = sessions.keys().next().value;
    if (!oldestId) break;
    const oldest = sessions.get(oldestId);
    if (oldest) invites.delete(oldest.inviteCode);
    sessions.delete(oldestId);
  }

  const id = crypto.randomBytes(32).toString('hex');
  let inviteCode = generateInviteCode();
  while (invites.has(inviteCode)) {
    inviteCode = generateInviteCode();
  }

  const session: ComparisonSession = {
    id,
    inviteCode,
    mode,
    publicPlaylistName: null,
    users: {
      1: createEmptyUserSlot(),
      2: createEmptyUserSlot(),
    },
    results: null,
    exportedPlaylists: [],
    expiresAt: Date.now() + SESSION_TTL_MS,
  };

  sessions.set(id, session);
  invites.set(inviteCode, id);
  return session;
}

export function getSession(sessionId: string | undefined): ComparisonSession | null {
  if (!sessionId) return null;
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    invites.delete(session.inviteCode);
    return null;
  }
  return session;
}

export function getSessionByInviteCode(code: string | undefined): ComparisonSession | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  const sessionId = invites.get(normalized);
  if (!sessionId) return null;
  return getSession(sessionId);
}

export function getOrCreateSession(
  existingSessionId: string | undefined,
  defaultMode: ComparisonMode = 'friends',
): { session: ComparisonSession; isNew: boolean } {
  const existing = getSession(existingSessionId);
  if (existing) {
    return { session: existing, isNew: false };
  }
  return { session: createSession(defaultMode), isNew: true };
}

export function deleteSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  const existing = sessions.get(sessionId);
  if (existing) {
    invites.delete(existing.inviteCode);
    sessions.delete(sessionId);
  }
}

export function toClientSessionSnapshot(
  session: ComparisonSession,
): ClientSessionSnapshot {
  const mapSlot = (slot: UserSlotData): ClientUserSlotSnapshot => ({
    connected: Boolean(slot.profile),
    profile: slot.profile,
    tracksLoaded: slot.tracksLoaded,
    trackCount: slot.tracks.length,
    selectedSourceLabel: slot.selectedSourceLabel,
    playlistCount: slot.playlists ? slot.playlists.length : null,
  });

  return {
    id: session.id,
    inviteCode: session.inviteCode,
    mode: session.mode,
    publicPlaylistName: session.publicPlaylistName,
    users: {
      1: mapSlot(session.users[1]),
      2: mapSlot(session.users[2]),
    },
    results: session.results,
    exportedPlaylists: session.exportedPlaylists,
  };
}

export function createOAuthState(
  sessionId: string,
  userSlot: UserSlot,
  returnPath = '/',
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    sessionId,
    userSlot,
    returnPath: sanitizeReturnPath(returnPath),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { sessionId: string; userSlot: UserSlot; returnPath: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!valid) return null;
  return {
    sessionId: entry.sessionId,
    userSlot: entry.userSlot,
    returnPath: entry.returnPath,
  };
}

export function createJob(
  sessionId: string,
  userSlot: UserSlot,
  stageLabel: string,
): FetchJob {
  const now = Date.now();
  for (const [key, job] of jobs.entries()) {
    if (job.expiresAt <= now) jobs.delete(key);
  }
  while (jobs.size >= MAX_JOBS) {
    const oldestKey = jobs.keys().next().value;
    if (!oldestKey) break;
    jobs.delete(oldestKey);
  }

  const job: FetchJob = {
    jobId: crypto.randomBytes(16).toString('hex'),
    sessionId,
    userSlot,
    status: 'running',
    stageLabel,
    loadedCount: 0,
    errorMessage: null,
    expiresAt: now + JOB_TTL_MS,
  };
  jobs.set(job.jobId, job);
  return job;
}

export function getJob(jobId: string | undefined): FetchJob | null {
  if (!jobId) return null;
  const job = jobs.get(jobId);
  if (!job) return null;
  if (job.expiresAt <= Date.now()) {
    jobs.delete(jobId);
    return null;
  }
  return job;
}

export function renderOAuthCallbackHtml(
  success: boolean,
  userSlot?: UserSlot,
  returnPath = '/',
  errorMessage?: string,
): string {
  const safePath = sanitizeReturnPath(returnPath);
  const redirectTarget = success
    ? safePath
    : `${safePath}?oauth_error=${encodeURIComponent(errorMessage || 'Authentication failed')}`;

  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', userSlot: userSlot ?? 1 }
    : {
        type: 'OAUTH_AUTH_ERROR',
        error: errorMessage || 'Authentication failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeRedirectJson = JSON.stringify(redirectTarget).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Connected to Spotify! Returning to Compatify...'
    : 'Authentication failed. Returning to Compatify...';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Compatify — Spotify Login</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #07141C; color: #F1F8FB; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; text-align: center; padding: 24px; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        var redirectUrl = ${safeRedirectJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.replace(redirectUrl);
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
