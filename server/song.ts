export const SIG_TIME_DIFFERENCE = 10000; // ms

// Keywords differentiating distinct versions of the same song (all kept for playlist export, counted once)
export const DIFFERENT_VERSION_KEY_WORDS = [
  'version',
  'live',
  'studio',
  'rerecorded',
  'edit',
  'radio',
  'mix',
  'extended',
  'acoustic',
  'edition',
  'remix',
  'unplugged',
  'demo',
  'instrumental',
];

// Keywords denoting effectively identical releases (deduplicated even in playlist export)
export const SAME_VERSION_KEY_WORDS = [
  'remaster',
  'remastered',
  'mono',
  'stereo',
  'deluxe',
  'explicit',
  'clean',
];

export interface SpotifyTrackRaw {
  uri?: string | null;
  name?: string | null;
  artists?: Array<{ name?: string | null }> | null;
  album?: {
    name?: string | null;
    images?: Array<{ url?: string | null }> | null;
  } | null;
  duration_ms?: number | null;
}

export interface TrackDTO {
  uri: string;
  name: string;
  primaryArtist: string;
  artists: string[];
  album: string;
  albumArtUrl: string | null;
  durationMs: number;
  isLocal: boolean;
  canonicalId: string;
}

/**
 * Normalize Unicode accents (e.g. Beyoncé -> beyonce), strip punctuation,
 * and collapse whitespace for resilient string matching.
 */
export function simpleString(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Strip version/edition clauses like " - 2011 Remaster", " [Live]", "(Acoustic Version)"
 * when one of the target keywords appears as a whole word.
 */
export function getSimplifiedSongName(name: string, keywords: string[]): string {
  let songName = name;
  const tokens = songName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const tokenSet = new Set(tokens);

  for (const word of keywords) {
    if (!tokenSet.has(word)) continue;
    const escaped = escapeRegExp(word);
    // Non-greedy parenthetical/bracketed clauses containing the keyword
    songName = songName.replace(
      new RegExp(`\\s*\\[[^\\]]*\\b${escaped}\\b[^\\]]*\\]`, 'gi'),
      '',
    );
    songName = songName.replace(
      new RegExp(`\\s*\\([^)]*\\b${escaped}\\b[^)]*\\)`, 'gi'),
      '',
    );
    // Trailing dash suffix containing the keyword (e.g. "Song - 2011 Remaster")
    songName = songName.replace(
      new RegExp(`\\s+-\\s+[^-]*\\b${escaped}\\b.*$`, 'gi'),
      '',
    );
  }

  return songName.trim();
}

/**
 * Extract featured artists from titles like "(feat. X & Y)", "[ft. X]", "(featuring X, Y)".
 */
export function takeArtistsFromSongName(
  name: string,
  artistSet: Set<string>,
): { songName: string; artistSet: Set<string> } {
  const featRegex = /\s*[([](?:feat\.?|ft\.?|featuring)\s+([^)\]]+)[)\]]/i;
  const match = name.match(featRegex);
  if (!match) {
    return { songName: name, artistSet };
  }

  const featuredSegment = match[1] ?? '';
  const featuredArtistsList = featuredSegment.split(/\s*(?:&|and|,)\s*/i);
  const updatedSet = new Set(artistSet);
  for (const artist of featuredArtistsList) {
    const cleaned = simpleString(artist);
    if (cleaned) {
      updatedSet.add(cleaned);
    }
  }

  const songName = name.replace(featRegex, '').trim();
  return { songName, artistSet: updatedSet };
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

/**
 * Lean, immutable track model keeping only fields used by matching & UI.
 */
export class Song {
  readonly uri: string;
  readonly name: string;
  readonly primaryArtist: string;
  readonly artists: string[];
  readonly album: string;
  readonly albumArtUrl: string | null;
  readonly durationMs: number;
  readonly isLocal: boolean;
  readonly artistSet: Set<string>;
  readonly matchName: string;
  readonly canonicalId: string;

  constructor(params: {
    uri: string;
    name: string;
    artists: string[];
    album: string;
    albumArtUrl?: string | null;
    durationMs: number;
    isLocal?: boolean;
  }) {
    this.uri = params.uri;
    this.name = params.name;
    const cleanArtists =
      params.artists.length > 0 ? params.artists : ['Unknown Artist'];
    this.artists = cleanArtists;
    this.primaryArtist = cleanArtists[0];
    this.album = params.album;
    this.albumArtUrl = params.albumArtUrl ?? null;
    this.durationMs = params.durationMs;
    this.isLocal = Boolean(params.isLocal);

    const baseArtists = new Set(
      cleanArtists.map(simpleString).filter(Boolean),
    );
    const extracted = takeArtistsFromSongName(this.name, baseArtists);
    this.artistSet =
      cleanArtists.length <= 1 ? extracted.artistSet : baseArtists;

    const withoutSameVersion = getSimplifiedSongName(
      extracted.songName,
      SAME_VERSION_KEY_WORDS,
    );
    this.matchName = simpleString(withoutSameVersion);

    const withoutAnyVersion = getSimplifiedSongName(
      withoutSameVersion,
      DIFFERENT_VERSION_KEY_WORDS,
    );
    const sortedArtists = [...this.artistSet].sort();
    this.canonicalId = `${simpleString(withoutAnyVersion)} - ${sortedArtists.join(' - ')}`;
  }

  /**
   * Two Song instances represent the same exact version when they share a URI
   * OR share normalized matchName, artistSet, and duration within 10s.
   */
  isSameVersion(other: Song): boolean {
    if (this.uri && other.uri && this.uri === other.uri) {
      return true;
    }
    return (
      this.matchName === other.matchName &&
      setsEqual(this.artistSet, other.artistSet) &&
      Math.abs(this.durationMs - other.durationMs) < SIG_TIME_DIFFERENCE
    );
  }

  toDTO(): TrackDTO {
    return {
      uri: this.uri,
      name: this.name,
      primaryArtist: this.primaryArtist,
      artists: this.artists,
      album: this.album,
      albumArtUrl: this.albumArtUrl,
      durationMs: this.durationMs,
      isLocal: this.isLocal,
      canonicalId: this.canonicalId,
    };
  }
}

export function createSongFromSpotifyTrack(
  track: SpotifyTrackRaw | null | undefined,
  isLocal = false,
): Song | null {
  if (!track || !track.name) {
    return null;
  }
  const artists = (track.artists ?? [])
    .map((a) => a?.name?.trim())
    .filter((n): n is string => Boolean(n));
  const images = track.album?.images ?? [];
  const smallestImage =
    images.length > 0 ? (images[images.length - 1]?.url ?? images[0]?.url ?? null) : null;

  return new Song({
    uri: track.uri ?? '',
    name: track.name,
    artists: artists.length > 0 ? artists : ['Unknown Artist'],
    album: track.album?.name ?? 'Unknown Album',
    albumArtUrl: smallestImage,
    durationMs: track.duration_ms ?? 0,
    isLocal: isLocal || (track.uri ?? '').startsWith('spotify:local:'),
  });
}
