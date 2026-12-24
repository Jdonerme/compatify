export type UserSlot = 1 | 2;
export type ComparisonMode = 'friends' | 'public-playlist' | 'demo';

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

export interface ExportedPlaylistRecord {
  ownerName: string;
  name: string;
  url: string;
  trackCount: number;
  simulated: boolean;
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

export interface AppConfig {
  spotifyConfigured: boolean;
  redirectUri: string;
  defaultMatchPlaylistId: string;
}

export interface FetchJobStatus {
  jobId: string;
  status: 'running' | 'done' | 'error';
  stageLabel: string;
  loadedCount: number;
  errorMessage: string | null;
}
