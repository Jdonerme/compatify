import type { Song, TrackDTO } from './song.ts';

export interface MatchedTrackDTO extends TrackDTO {
  isAlternateVersion: boolean;
}

export interface RankedStat {
  name: string;
  count: number;
}

export interface RecommendationDTO extends TrackDTO {
  matchesOtherUserArtist: boolean;
}

export interface ComparisonSummary {
  overlapScore: number;
  jaccardScore: number;
  uniqueMatchedCount: number;
  totalMatchedVersions: number;
  user1UniqueCount: number;
  user2UniqueCount: number;
  localTrackCount: number;
  matchedTracks: MatchedTrackDTO[];
  topArtists: RankedStat[];
  topAlbums: RankedStat[];
  recommendationsForUser1: RecommendationDTO[];
  recommendationsForUser2: RecommendationDTO[];
}

export function uniqueSongCount(tracks: Song[]): number {
  const ids = new Set<string>();
  for (const track of tracks) {
    ids.add(track.canonicalId);
  }
  return ids.size;
}

/**
 * Find shared songs across two libraries.
 *
 * Preserves ALL distinct versions from both libraries for playlist export
 * (e.g. Studio + Acoustic), while deduplicating identical releases/remasters
 * and marking alternate versions so stats & counts only count each song once.
 */
export function intersectionWithVersions(
  playlistA: Song[],
  playlistB: Song[],
): MatchedTrackDTO[] {
  if (playlistA.length === 0 || playlistB.length === 0) {
    return [];
  }

  const aByCanonical = new Map<string, Song[]>();
  for (const songA of playlistA) {
    const existing = aByCanonical.get(songA.canonicalId);
    if (!existing) {
      aByCanonical.set(songA.canonicalId, [songA]);
    } else if (!existing.some((s) => s.isSameVersion(songA))) {
      existing.push(songA);
    }
  }

  const matched: MatchedTrackDTO[] = [];
  const countedByCanonical = new Map<string, Song[]>();

  for (const songB of playlistB) {
    const aVersions = aByCanonical.get(songB.canonicalId);
    if (!aVersions) continue;

    let counted = countedByCanonical.get(songB.canonicalId);
    if (!counted) {
      counted = [songB];
      countedByCanonical.set(songB.canonicalId, counted);
      matched.push({ ...songB.toDTO(), isAlternateVersion: false });
    } else if (!counted.some((s) => s.isSameVersion(songB))) {
      counted.push(songB);
      matched.push({ ...songB.toDTO(), isAlternateVersion: true });
    }

    for (const songA of aVersions) {
      if (!counted.some((s) => s.isSameVersion(songA))) {
        counted.push(songA);
        matched.push({ ...songA.toDTO(), isAlternateVersion: true });
      }
    }
  }

  return matched;
}

/**
 * Compute ranked artists/albums using ONLY the primary entry per unique
 * canonical song, so multiple versions of the same song never inflate stats.
 */
function computeTopStats(
  matchedTracks: MatchedTrackDTO[],
  selector: (track: MatchedTrackDTO) => string,
  limit: number,
): RankedStat[] {
  const counts = new Map<string, number>();
  const seenCanonical = new Set<string>();

  for (const track of matchedTracks) {
    if (seenCanonical.has(track.canonicalId)) continue;
    seenCanonical.add(track.canonicalId);
    const key = selector(track);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

/**
 * Surface unshared tracks from `sourceLibrary` that are NOT in `targetLibrary`,
 * prioritizing tracks by artists already present in `targetLibrary`.
 */
export function buildExclusiveRecommendations(
  sourceLibrary: Song[],
  targetLibrary: Song[],
  limit = 12,
): RecommendationDTO[] {
  const targetCanonicalIds = new Set(targetLibrary.map((s) => s.canonicalId));
  const targetArtistKeys = new Set<string>();
  for (const s of targetLibrary) {
    for (const a of s.artistSet) {
      targetArtistKeys.add(a);
    }
  }

  const seenSourceCanonical = new Set<string>();
  const prioritized: RecommendationDTO[] = [];
  const discovery: RecommendationDTO[] = [];

  for (const song of sourceLibrary) {
    if (song.isLocal) continue;
    if (targetCanonicalIds.has(song.canonicalId)) continue;
    if (seenSourceCanonical.has(song.canonicalId)) continue;
    seenSourceCanonical.add(song.canonicalId);

    let matchesArtist = false;
    for (const a of song.artistSet) {
      if (targetArtistKeys.has(a)) {
        matchesArtist = true;
        break;
      }
    }

    const dto: RecommendationDTO = {
      ...song.toDTO(),
      matchesOtherUserArtist: matchesArtist,
    };

    if (matchesArtist) {
      prioritized.push(dto);
    } else {
      discovery.push(dto);
    }
  }

  return [...prioritized, ...discovery].slice(0, limit);
}

/**
 * Full comparison pipeline producing scores, matched tracks (all versions),
 * deduplicated artist/album rankings, and cross-recommendations.
 */
export function compareLibraries(
  tracksA: Song[],
  tracksB: Song[],
): ComparisonSummary {
  const user1UniqueCount = uniqueSongCount(tracksA);
  const user2UniqueCount = uniqueSongCount(tracksB);

  const matchedTracks = intersectionWithVersions(tracksA, tracksB);
  const uniqueCanonicalMatched = new Set(
    matchedTracks.map((t) => t.canonicalId),
  );
  const uniqueMatchedCount = uniqueCanonicalMatched.size;

  const minLen = Math.min(user1UniqueCount, user2UniqueCount);
  const overlapScore =
    minLen === 0
      ? 0
      : Math.min(100, Math.round(((100 * uniqueMatchedCount) / minLen) * 10) / 10);

  const unionCount = user1UniqueCount + user2UniqueCount - uniqueMatchedCount;
  const jaccardScore =
    unionCount === 0
      ? 0
      : Math.min(
          100,
          Math.round(((100 * uniqueMatchedCount) / unionCount) * 10) / 10,
        );

  const localTrackCount = matchedTracks.filter((t) => t.isLocal).length;

  return {
    overlapScore,
    jaccardScore,
    uniqueMatchedCount,
    totalMatchedVersions: matchedTracks.length,
    user1UniqueCount,
    user2UniqueCount,
    localTrackCount,
    matchedTracks,
    topArtists: computeTopStats(matchedTracks, (t) => t.primaryArtist, 5),
    topAlbums: computeTopStats(matchedTracks, (t) => t.album, 5),
    recommendationsForUser1: buildExclusiveRecommendations(tracksB, tracksA, 12),
    recommendationsForUser2: buildExclusiveRecommendations(tracksA, tracksB, 12),
  };
}
