import type {
  AppConfig,
  ClientSessionSnapshot,
  ComparisonMode,
  ExportedPlaylistRecord,
  FetchJobStatus,
  PlaylistSummary,
  UserSlot,
} from '../types.ts';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export function fetchSession() {
  return apiFetch<{
    session: ClientSessionSnapshot | null;
    config: AppConfig;
  }>('/api/session');
}

export function resetSession(mode: ComparisonMode) {
  return apiFetch<{
    session: ClientSessionSnapshot;
    config: AppConfig;
  }>('/api/session/reset', {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

export function joinInvite(code: string) {
  return apiFetch<{
    session: ClientSessionSnapshot;
    config: AppConfig;
  }>(`/api/invites/${encodeURIComponent(code)}`);
}

export function fetchUserPlaylists(userSlot: UserSlot) {
  return apiFetch<{ playlists: PlaylistSummary[] }>(
    `/api/playlists?user=${userSlot}`,
  );
}

export function startLoadingSources(params: {
  userSlot: UserSlot;
  includeSaved: boolean;
  playlistIds: string[];
}) {
  return apiFetch<{ jobId: string }>('/api/sources/load', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function pollJob(jobId: string) {
  return apiFetch<{
    job: FetchJobStatus;
    session: ClientSessionSnapshot;
  }>(`/api/jobs/${encodeURIComponent(jobId)}`);
}

export function exportSharedPlaylist(params: {
  trackUris: string[];
  playlistName: string;
  isPublic: boolean;
  target: 'both' | 'user1' | 'user2';
}) {
  return apiFetch<{
    exportedPlaylists: ExportedPlaylistRecord[];
    session: ClientSessionSnapshot;
  }>('/api/export', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function logoutSession() {
  return apiFetch<{ ok: boolean }>('/api/auth/logout', {
    method: 'POST',
  });
}

export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

function isRunningInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/**
 * Starts Spotify OAuth:
 * - On top-level browser tabs (e.g. Heroku), navigates directly in the exact same window
 *   and returns to the same route after login.
 * - Inside cross-origin iframes (e.g. AI Studio preview, where Spotify blocks framing),
 *   opens a temporary login popup that immediately closes itself and updates this same app window.
 */
export async function launchSpotifyOAuth(options: {
  userSlot: UserSlot;
  mode: ComparisonMode;
  inviteCode?: string;
}): Promise<void> {
  const qs = new URLSearchParams({
    user: String(options.userSlot),
    mode: options.mode,
    returnPath: window.location.pathname,
  });
  if (options.inviteCode) {
    qs.set('invite', options.inviteCode);
  }

  const startUrl = `/auth/start?${qs.toString()}`;

  // Top-level tab (Heroku / direct browser): full same-window redirect — zero extra windows
  if (!isRunningInsideIframe()) {
    window.location.assign(startUrl);
    return new Promise<void>(() => {
      // Keep pending while browser navigates to Spotify
    });
  }

  // Embedded iframe (AI Studio preview): open synchronously inside click gesture so
  // browsers never block the popup AND /auth/start sets state cookies first-party
  const popup = window.open(
    startUrl,
    'compatify_spotify_oauth',
    'width=560,height=720',
  );
  if (!popup) {
    throw new Error(
      'Popups were blocked by your browser. Please allow popups for this site and try again.',
    );
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(pollTimer);
    };

    const onMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (event.source !== popup) return;
      const data = event.data as
        | { type?: string; error?: string }
        | undefined;
      if (!data?.type) return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        settled = true;
        cleanup();
        resolve();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        settled = true;
        cleanup();
        reject(new Error(data.error || 'Spotify authentication failed.'));
      }
    };

    window.addEventListener('message', onMessage);

    const pollTimer = window.setInterval(async () => {
      if (!popup.closed || settled) return;
      cleanup();
      try {
        const { session } = await fetchSession();
        if (session?.users[options.userSlot].connected) {
          resolve();
        } else {
          reject(
            new Error('Spotify login window was closed before completing.'),
          );
        }
      } catch {
        reject(new Error('Spotify login window was closed before completing.'));
      }
    }, 450);
  });
}
