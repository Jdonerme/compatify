import {
  Song,
  createSongFromSpotifyTrack,
  type SpotifyTrackRaw,
} from './song.ts';

const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';

export interface SpotifyUser {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  imageUrl: string | null;
}

export class SpotifyApiError extends Error {
  readonly status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'SpotifyApiError';
    this.status = status;
  }
}

async function spotifyRequest<T>(
  accessToken: string,
  urlOrPath: string,
  init: RequestInit = {},
  attempt = 0,
): Promise<T> {
  const url = urlOrPath.startsWith('http')
    ? urlOrPath
    : `${SPOTIFY_API_BASE}${urlOrPath}`;

  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  if (response.status === 429 && attempt < 3) {
    const retryAfter = Number(response.headers.get('Retry-After') || '1');
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(Math.max(retryAfter, 1), 5) * 1000),
    );
    return spotifyRequest<T>(accessToken, urlOrPath, init, attempt + 1);
  }

  if (!response.ok) {
    let detail = response.statusText;
    try {
      const errBody = (await response.json()) as {
        error?: { message?: string } | string;
      };
      if (typeof errBody.error === 'string') {
        detail = errBody.error;
      } else if (errBody.error?.message) {
        detail = errBody.error.message;
      }
    } catch {
      // Ignore non-JSON body
    }
    throw new SpotifyApiError(
      `Spotify API error (${response.status}): ${detail}`,
      response.status,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function extractSpotifyPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Handle open.spotify.com/playlist/<id> or spotify:playlist:<id> or raw 22-char ID
  const urlMatch = trimmed.match(/playlist[/:]([a-zA-Z0-9]{10,32})/);
  if (urlMatch?.[1]) return urlMatch[1];

  if (/^[a-zA-Z0-9]{10,32}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export async function getCurrentUser(accessToken: string): Promise<SpotifyUser> {
  const raw = await spotifyRequest<{
    id: string;
    display_name?: string | null;
    images?: Array<{ url?: string }>;
  }>(accessToken, '/me');

  return {
    id: raw.id,
    displayName: raw.display_name?.trim() || `User ${raw.id}`,
    avatarUrl: raw.images?.[0]?.url ?? null,
  };
}

export async function getUserPlaylists(
  accessToken: string,
): Promise<PlaylistSummary[]> {
  const playlists: PlaylistSummary[] = [];
  let nextUrl: string | null = '/me/playlists?limit=50&offset=0';

  while (nextUrl) {
    const page: {
      items?: Array<{
        id?: string;
        name?: string;
        tracks?: { total?: number };
        images?: Array<{ url?: string }>;
      } | null>;
      next?: string | null;
    } = await spotifyRequest(accessToken, nextUrl);

    if (!page.items || page.items.length === 0) break;

    for (const item of page.items) {
      if (!item?.id || !item.name) continue;
      playlists.push({
        id: item.id,
        name: item.name,
        trackCount: item.tracks?.total ?? 0,
        imageUrl: item.images?.[0]?.url ?? null,
      });
    }
    nextUrl = page.next ?? null;
  }

  return playlists;
}

export async function getPublicPlaylist(
  accessToken: string,
  playlistId: string,
): Promise<PlaylistSummary> {
  const raw = await spotifyRequest<{
    id: string;
    name: string;
    tracks?: { total?: number };
    images?: Array<{ url?: string }>;
  }>(
    accessToken,
    `/playlists/${encodeURIComponent(playlistId)}?fields=id,name,tracks(total),images`,
  );

  return {
    id: raw.id,
    name: raw.name,
    trackCount: raw.tracks?.total ?? 0,
    imageUrl: raw.images?.[0]?.url ?? null,
  };
}

export async function getUserSavedTracks(
  accessToken: string,
  onProgress?: (loadedCount: number) => void,
): Promise<Song[]> {
  const songs: Song[] = [];
  let nextUrl: string | null = '/me/tracks?limit=50&offset=0';

  while (nextUrl) {
    const page: {
      items?: Array<{ track?: SpotifyTrackRaw | null }>;
      next?: string | null;
    } = await spotifyRequest(accessToken, nextUrl);

    if (!page.items || page.items.length === 0) break;

    for (const item of page.items) {
      const song = createSongFromSpotifyTrack(item.track, false);
      if (song) songs.push(song);
    }
    onProgress?.(songs.length);
    nextUrl = page.next ?? null;
  }

  return songs;
}

export async function getPlaylistTracks(
  accessToken: string,
  playlistId: string,
  onProgress?: (addedCount: number) => void,
): Promise<Song[]> {
  const fields = encodeURIComponent(
    'items(is_local,track(uri,name,artists(name),album(name,images),duration_ms)),next',
  );
  const songs: Song[] = [];
  let nextUrl: string | null = `/playlists/${encodeURIComponent(playlistId)}/tracks?fields=${fields}&limit=100`;

  while (nextUrl) {
    const page: {
      items?: Array<{ is_local?: boolean; track?: SpotifyTrackRaw | null }>;
      next?: string | null;
    } = await spotifyRequest(accessToken, nextUrl);

    if (!page.items || page.items.length === 0) break;

    for (const item of page.items) {
      const song = createSongFromSpotifyTrack(
        item.track,
        Boolean(item.is_local),
      );
      if (song) songs.push(song);
    }
    onProgress?.(songs.length);
    nextUrl = page.next ?? null;
  }

  return songs;
}

export async function createPlaylist(
  accessToken: string,
  userId: string,
  name: string,
  isPublic: boolean,
): Promise<{ id: string; url: string }> {
  const created = await spotifyRequest<{
    id: string;
    external_urls?: { spotify?: string };
  }>(accessToken, `/users/${encodeURIComponent(userId)}/playlists`, {
    method: 'POST',
    body: JSON.stringify({
      name,
      public: isPublic,
      description: 'Created with Compatify — shared tracks you both love.',
    }),
  });

  return {
    id: created.id,
    url:
      created.external_urls?.spotify ??
      `https://open.spotify.com/playlist/${created.id}`,
  };
}

export async function addTracksToPlaylist(
  accessToken: string,
  playlistId: string,
  trackUris: string[],
): Promise<void> {
  for (let i = 0; i < trackUris.length; i += 100) {
    const chunk = trackUris.slice(i, i + 100);
    if (chunk.length === 0) continue;
    await spotifyRequest(
      accessToken,
      `/playlists/${encodeURIComponent(playlistId)}/tracks`,
      {
        method: 'POST',
        body: JSON.stringify({ uris: chunk }),
      },
    );
  }
}
