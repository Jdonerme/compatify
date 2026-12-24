import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  ListMusic,
  Search,
  Share2,
} from 'lucide-react';
import { exportSharedPlaylist } from '../lib/api.ts';
import type {
  ClientSessionSnapshot,
  ExportedPlaylistRecord,
  RecommendationDTO,
} from '../types.ts';
import { LiquidGauge } from './LiquidGauge.tsx';

type ResultsTab = 'matched' | 'insights' | 'recommendations';

interface ResultsDashboardProps {
  session: ClientSessionSnapshot;
  onSessionUpdated: (next: ClientSessionSnapshot) => void;
  onStartOver: () => void;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ResultsDashboard({
  session,
  onSessionUpdated,
  onStartOver,
}: ResultsDashboardProps) {
  const results = session.results;
  const user1Name = session.users[1].profile?.displayName ?? 'User 1';
  const user2Name = session.users[2].profile?.displayName ?? 'User 2';

  const [activeTab, setActiveTab] = useState<ResultsTab>('matched');
  const [searchQuery, setSearchQuery] = useState('');
  const [artistFilter, setArtistFilter] = useState('all');

  const exportableUris = useMemo(() => {
    if (!results) return [];
    return results.matchedTracks
      .filter((t) => !t.isLocal && t.uri.startsWith('spotify:track:'))
      .map((t) => t.uri);
  }, [results]);

  const [selectedUris, setSelectedUris] = useState<Set<string>>(
    () => new Set(exportableUris),
  );

  const defaultPlaylistName =
    session.mode === 'public-playlist'
      ? `Compatify — ${user1Name} × ${user2Name}`
      : `Compatify — ${user1Name} + ${user2Name}`;

  const [playlistName, setPlaylistName] = useState(defaultPlaylistName);
  const [isPublic, setIsPublic] = useState(session.mode === 'public-playlist');
  const [exportTarget, setExportTarget] = useState<'both' | 'user1' | 'user2'>(
    session.mode === 'public-playlist' ? 'user1' : 'both',
  );
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exported, setExported] = useState<ExportedPlaylistRecord[]>(
    session.exportedPlaylists,
  );
  const [copiedSummary, setCopiedSummary] = useState(false);

  if (!results) return null;

  const uniqueArtistOptions = useMemo(() => {
    const names = new Set(results.matchedTracks.map((t) => t.primaryArtist));
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [results.matchedTracks]);

  const filteredMatchedTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return results.matchedTracks.filter((track) => {
      if (artistFilter !== 'all' && track.primaryArtist !== artistFilter) {
        return false;
      }
      if (!q) return true;
      return (
        track.name.toLowerCase().includes(q) ||
        track.artists.some((a) => a.toLowerCase().includes(q)) ||
        track.album.toLowerCase().includes(q)
      );
    });
  }, [results.matchedTracks, searchQuery, artistFilter]);

  const toggleTrackUri = (uri: string) => {
    setSelectedUris((prev) => {
      const next = new Set(prev);
      if (next.has(uri)) next.delete(uri);
      else next.add(uri);
      return next;
    });
  };

  const selectAllExportable = () => setSelectedUris(new Set(exportableUris));
  const clearAllExportable = () => setSelectedUris(new Set());

  const handleExport = async () => {
    if (selectedUris.size === 0 || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const res = await exportSharedPlaylist({
        trackUris: [...selectedUris],
        playlistName,
        isPublic,
        target: session.mode === 'public-playlist' ? 'user1' : exportTarget,
      });
      setExported(res.exportedPlaylists);
      onSessionUpdated(res.session);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to create playlist.',
      );
    } finally {
      setExporting(false);
    }
  };

  const handleCopySummary = async () => {
    const topArtistsLine =
      results.topArtists.length > 0
        ? results.topArtists.map((a) => `${a.name} (${a.count})`).join(', ')
        : 'None';
    const text = [
      `Compatify: ${user1Name} & ${user2Name}`,
      `Compatibility Score: ${results.overlapScore}% (${results.uniqueMatchedCount} songs matched · ${results.jaccardScore}% balanced similarity)`,
      `Top Shared Artists: ${topArtistsLine}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      // Clipboard unavailable
    }
  };

  const extraVersionsCount =
    results.totalMatchedVersions - results.uniqueMatchedCount;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      {/* Top Compatibility Overview */}
      <section className="rounded-xl border border-[#1E3A4A] bg-[#0B1E29]/90 p-6 backdrop-blur-md sm:p-8">
        <div className="flex flex-col items-center gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col items-center gap-6 sm:flex-row">
            <LiquidGauge score={results.overlapScore} label="Overlap Score" />

            <div className="text-center sm:text-left">
              <p className="text-sm font-medium text-[#B5E2F0]">
                {session.mode === 'demo' ? 'Demo Comparison · ' : ''}
                {user1Name} &amp; {user2Name}
              </p>
              <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#F1F8FB] sm:text-4xl">
                {results.uniqueMatchedCount}{' '}
                {results.uniqueMatchedCount === 1 ? 'song' : 'songs'} in common
              </h1>
              <p className="mt-2 max-w-md text-sm text-[#9BB7C4]">
                {extraVersionsCount > 0 ? (
                  <>
                    Counted once per unique song for scoring, with all{' '}
                    <span className="font-mono text-[#F1F8FB] tabular-nums">
                      {results.totalMatchedVersions}
                    </span>{' '}
                    shared track versions ready for your playlist.
                  </>
                ) : (
                  <>
                    Matched across deluxe albums, remasters, and featured artist
                    credits.
                  </>
                )}
              </p>

              {/* Clean unboxed secondary metrics */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#9BB7C4] sm:justify-start">
                <span>
                  Balanced Jaccard:{' '}
                  <strong className="font-mono text-[#F1F8FB] tabular-nums">
                    {results.jaccardScore}%
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {user1Name}:{' '}
                  <strong className="font-mono text-[#F1F8FB] tabular-nums">
                    {results.user1UniqueCount}
                  </strong>{' '}
                  unique
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {user2Name}:{' '}
                  <strong className="font-mono text-[#F1F8FB] tabular-nums">
                    {results.user2UniqueCount}
                  </strong>{' '}
                  unique
                </span>
              </div>
            </div>
          </div>

          {/* Right actions */}
          <div className="flex flex-wrap items-center justify-center gap-3 lg:flex-col lg:items-end">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#2A4C5E] bg-[#102937] px-4 py-2.5 text-sm font-medium text-[#F1F8FB] transition-colors hover:border-[#B5E2F0]/60 hover:bg-[#153547] whitespace-nowrap shrink-0"
            >
              {copiedSummary ? (
                <>
                  <Check className="h-4 w-4 text-[#1DB954]" aria-hidden="true" />
                  Summary Copied
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4 text-[#B5E2F0]" aria-hidden="true" />
                  Copy Summary
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onStartOver}
              className="cursor-pointer text-sm font-medium text-[#9BB7C4] hover:text-[#F1F8FB] hover:underline"
            >
              Run another comparison
            </button>
          </div>
        </div>
      </section>

      {/* Main Tabbed Workspace */}
      <section className="rounded-xl border border-[#1E3A4A] bg-[#0B1E29]/90 backdrop-blur-md">
        <div className="flex flex-col gap-4 border-b border-[#1E3A4A] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex items-center gap-1 rounded-lg border border-[#1E3A4A] bg-[#07151D] p-1"
            role="tablist"
            aria-label="Comparison details"
          >
            {(
              [
                ['matched', `Matched Songs (${results.totalMatchedVersions})`],
                ['insights', 'Top Artists & Albums'],
                ['recommendations', 'Songs to Share'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                onClick={() => setActiveTab(key)}
                className={`cursor-pointer rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
                  activeTab === key
                    ? 'bg-[#173647] text-[#F1F8FB]'
                    : 'text-[#9BB7C4] hover:text-[#F1F8FB]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {results.localTrackCount > 0 && activeTab === 'matched' && (
            <div className="flex items-center gap-2 text-xs text-[#F59E0B]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {results.localTrackCount} local{' '}
                {results.localTrackCount === 1 ? 'track' : 'tracks'} matched
                (Spotify API cannot add local files to playlists)
              </span>
            </div>
          )}
        </div>

        {/* TAB 1: MATCHED SONGS + SELECTIVE PLAYLIST EXPORT */}
        {activeTab === 'matched' && (
          <div className="grid grid-cols-1 divide-y divide-[#1E3A4A] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            {/* Left: Interactive Matched Tracks Table */}
            <div className="p-6 lg:col-span-8">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7B9AA8]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search matched songs, artists, or albums..."
                    aria-label="Search matched songs"
                    className="w-full rounded-lg border border-[#1E3A4A] bg-[#07151D] py-2 pr-3 pl-9 text-sm text-[#F1F8FB] placeholder:text-[#6A8B9B] focus:border-[#B5E2F0] focus:outline-none"
                  />
                </div>

                <select
                  value={artistFilter}
                  onChange={(e) => setArtistFilter(e.target.value)}
                  aria-label="Filter by artist"
                  className="rounded-lg border border-[#1E3A4A] bg-[#07151D] px-3 py-2 text-sm text-[#F1F8FB] focus:border-[#B5E2F0] focus:outline-none"
                >
                  <option value="all">All shared artists</option>
                  {uniqueArtistOptions.map((artist) => (
                    <option key={artist} value={artist}>
                      {artist}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-3 flex items-center justify-between text-xs text-[#9BB7C4]">
                <span className="font-mono tabular-nums">
                  {selectedUris.size} of {exportableUris.length} exportable
                  tracks selected
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={selectAllExportable}
                    className="cursor-pointer font-medium text-[#B5E2F0] hover:underline"
                  >
                    Select all
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={clearAllExportable}
                    className="cursor-pointer font-medium text-[#9BB7C4] hover:text-[#F1F8FB] hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {results.matchedTracks.length === 0 ? (
                <div className="mt-6 rounded-lg border border-[#1E3A4A] bg-[#07151D] p-10 text-center">
                  <p className="font-display text-lg font-semibold text-[#F1F8FB]">
                    No shared songs found yet
                  </p>
                  <p className="mt-1 text-sm text-[#9BB7C4]">
                    Try comparing Saved Songs or broader playlists, or check the
                    &ldquo;Songs to Share&rdquo; tab to trade favorites.
                  </p>
                </div>
              ) : filteredMatchedTracks.length === 0 ? (
                <div className="mt-6 rounded-lg border border-[#1E3A4A] bg-[#07151D] p-8 text-center text-sm text-[#9BB7C4]">
                  No matched tracks fit your current search or artist filter.
                </div>
              ) : (
                <div className="mt-3 max-h-[28rem] overflow-y-auto rounded-lg border border-[#1E3A4A] bg-[#07151D]/90 divide-y divide-[#152D3B]">
                  {filteredMatchedTracks.map((track) => {
                    const selectable =
                      !track.isLocal && track.uri.startsWith('spotify:track:');
                    const checked = selectable && selectedUris.has(track.uri);
                    return (
                      <div
                        key={track.uri + track.name}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[#0D2330]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <button
                            type="button"
                            disabled={!selectable}
                            onClick={() => toggleTrackUri(track.uri)}
                            aria-label={`Include ${track.name} in playlist`}
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                              !selectable
                                ? 'cursor-not-allowed border-[#2D4857] bg-[#0E202B] opacity-45'
                                : checked
                                  ? 'cursor-pointer border-[#1DB954] bg-[#1DB954] text-[#04140A]'
                                  : 'cursor-pointer border-[#396278] bg-transparent'
                            }`}
                          >
                            {checked && (
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            )}
                          </button>

                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[#F1F8FB]">
                              {track.name}
                            </p>
                            <p className="truncate text-xs text-[#9BB7C4]">
                              {track.artists.join(', ')} · {track.album}
                              {track.isAlternateVersion
                                ? ' · Alternate version'
                                : ''}
                              {track.isLocal ? ' · Local file (skip)' : ''}
                            </p>
                          </div>
                        </div>

                        <span className="shrink-0 font-mono text-xs text-[#8BA8B6] tabular-nums">
                          {formatDuration(track.durationMs)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Selective Playlist Export Panel */}
            <div className="flex flex-col justify-between p-6 lg:col-span-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F8FB]">
                  <ListMusic
                    className="h-4 w-4 text-[#B5E2F0]"
                    aria-hidden="true"
                  />
                  Build Shared Playlist
                </div>
                <p className="mt-1 text-xs text-[#9BB7C4]">
                  Customize your playlist name and export only the checked
                  tracks straight to Spotify.
                </p>

                <div className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="playlist-name-input"
                      className="block text-xs font-medium text-[#9BB7C4]"
                    >
                      Playlist Name
                    </label>
                    <input
                      id="playlist-name-input"
                      type="text"
                      maxLength={100}
                      value={playlistName}
                      onChange={(e) => setPlaylistName(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[#1E3A4A] bg-[#07151D] px-3 py-2 text-sm text-[#F1F8FB] focus:border-[#B5E2F0] focus:outline-none"
                    />
                  </div>

                  {session.mode !== 'public-playlist' && (
                    <div>
                      <span className="block text-xs font-medium text-[#9BB7C4]">
                        Save To Account
                      </span>
                      <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg border border-[#1E3A4A] bg-[#07151D] p-1">
                        {(
                          [
                            ['both', 'Both'],
                            ['user1', user1Name],
                            ['user2', user2Name],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setExportTarget(key)}
                            className={`cursor-pointer truncate rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                              exportTarget === key
                                ? 'bg-[#173647] text-[#F1F8FB]'
                                : 'text-[#9BB7C4] hover:text-[#F1F8FB]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#1E3A4A] bg-[#07151D] px-3.5 py-2.5">
                    <span className="text-xs font-medium text-[#F1F8FB]">
                      Make playlist public
                    </span>
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                      className="h-4 w-4 accent-[#1DB954]"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleExport}
                  disabled={selectedUris.size === 0 || exporting}
                  className="mt-5 w-full cursor-pointer rounded-lg bg-[#1DB954] px-4 py-3 text-sm font-semibold text-[#04140A] transition-colors hover:bg-[#22C95E] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {exporting
                    ? 'Creating Playlist...'
                    : selectedUris.size === 0
                      ? 'No Exportable Tracks Selected'
                      : `Create Playlist (${selectedUris.size} ${selectedUris.size === 1 ? 'track' : 'tracks'})`}
                </button>

                {exportError && (
                  <p role="alert" className="mt-3 text-xs text-[#F87171]">
                    {exportError}
                  </p>
                )}

                {exported.length > 0 && (
                  <div className="mt-5 space-y-2.5 rounded-lg border border-[#1DB954]/40 bg-[#1DB954]/10 p-4">
                    <p className="text-xs font-semibold text-[#86EFAC]">
                      {exported[0].simulated
                        ? 'Demo playlist created!'
                        : 'Playlist saved to Spotify!'}
                    </p>
                    {exported.map((item) => (
                      <div
                        key={item.ownerName + item.url}
                        className="flex items-center justify-between gap-2 text-xs text-[#F1F8FB]"
                      >
                        <span className="truncate">
                          {item.ownerName} ·{' '}
                          <span className="font-mono tabular-nums text-[#B5E2F0]">
                            {item.trackCount} tracks
                          </span>
                        </span>
                        {!item.simulated && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 font-medium text-[#B5E2F0] hover:underline"
                          >
                            Open
                            <ExternalLink
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: TOP ARTISTS & ALBUMS */}
        {activeTab === 'insights' && (
          <div className="grid grid-cols-1 gap-8 p-6 md:grid-cols-2">
            <div>
              <h3 className="font-display text-lg font-bold text-[#F1F8FB]">
                Top Shared Artists
              </h3>
              <p className="mt-1 text-xs text-[#9BB7C4]">
                Ranked by unique matched songs (alternate versions counted once).
              </p>

              {results.topArtists.length === 0 ? (
                <p className="mt-6 text-sm text-[#9BB7C4]">
                  No shared artists to rank yet.
                </p>
              ) : (
                <div className="mt-5 space-y-4">
                  {results.topArtists.map((artist, idx) => {
                    const max = results.topArtists[0]?.count || 1;
                    const pct = Math.max(8, Math.round((artist.count / max) * 100));
                    return (
                      <div key={artist.name}>
                        <div className="flex items-baseline justify-between text-sm">
                          <span className="font-medium text-[#F1F8FB]">
                            {idx + 1}. {artist.name}
                          </span>
                          <span className="font-mono text-xs text-[#B5E2F0] tabular-nums">
                            {artist.count}{' '}
                            {artist.count === 1 ? 'song' : 'songs'}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#07151D]">
                          <div
                            className="h-full rounded-full bg-[#B5E2F0]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-display text-lg font-bold text-[#F1F8FB]">
                Top Shared Albums
              </h3>
              <p className="mt-1 text-xs text-[#9BB7C4]">
                Albums where your saved libraries overlap the most.
              </p>

              {results.topAlbums.length === 0 ? (
                <p className="mt-6 text-sm text-[#9BB7C4]">
                  No shared albums to rank yet.
                </p>
              ) : (
                <div className="mt-5 space-y-4">
                  {results.topAlbums.map((album, idx) => {
                    const max = results.topAlbums[0]?.count || 1;
                    const pct = Math.max(8, Math.round((album.count / max) * 100));
                    return (
                      <div key={album.name}>
                        <div className="flex items-baseline justify-between text-sm">
                          <span className="truncate pr-3 font-medium text-[#F1F8FB]">
                            {idx + 1}. {album.name}
                          </span>
                          <span className="shrink-0 font-mono text-xs text-[#1DB954] tabular-nums">
                            {album.count}{' '}
                            {album.count === 1 ? 'song' : 'songs'}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#07151D]">
                          <div
                            className="h-full rounded-full bg-[#1DB954]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: EXCLUSIVE RECOMMENDATIONS ("SONGS TO SHARE") */}
        {activeTab === 'recommendations' && (
          <div className="grid grid-cols-1 divide-y divide-[#1E3A4A] md:grid-cols-2 md:divide-x md:divide-y-0">
            <RecommendationColumn
              heading={`For ${user1Name} (from ${user2Name})`}
              subtitle={`Unshared tracks from ${user2Name} — prioritizing artists ${user1Name} already likes.`}
              tracks={results.recommendationsForUser1}
            />
            <RecommendationColumn
              heading={`For ${user2Name} (from ${user1Name})`}
              subtitle={`Unshared tracks from ${user1Name} — prioritizing artists ${user2Name} already likes.`}
              tracks={results.recommendationsForUser2}
            />
          </div>
        )}
      </section>
    </div>
  );
}

function RecommendationColumn({
  heading,
  subtitle,
  tracks,
}: {
  heading: string;
  subtitle: string;
  tracks: RecommendationDTO[];
}) {
  const [copiedUri, setCopiedUri] = useState<string | null>(null);

  const handleCopyTrack = async (track: RecommendationDTO) => {
    try {
      await navigator.clipboard.writeText(
        `${track.name} — ${track.primaryArtist}`,
      );
      setCopiedUri(track.uri);
      window.setTimeout(() => setCopiedUri(null), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <div className="p-6">
      <h3 className="font-display text-lg font-bold text-[#F1F8FB]">
        {heading}
      </h3>
      <p className="mt-1 text-xs text-[#9BB7C4]">{subtitle}</p>

      {tracks.length === 0 ? (
        <p className="mt-6 text-sm text-[#9BB7C4]">
          No additional unshared tracks available to recommend.
        </p>
      ) : (
        <div className="mt-4 divide-y divide-[#152D3B] rounded-lg border border-[#1E3A4A] bg-[#07151D]/90">
          {tracks.map((track) => (
            <div
              key={track.uri + track.name}
              className="flex items-center justify-between gap-3 px-4 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#F1F8FB]">
                  {track.name}
                </p>
                <p className="truncate text-xs text-[#9BB7C4]">
                  {track.artists.join(', ')} · {track.album}
                  {track.matchesOtherUserArtist ? ' · Shared artist' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyTrack(track)}
                aria-label={`Copy ${track.name}`}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs text-[#B5E2F0] hover:bg-[#132E3D]"
              >
                {copiedUri === track.uri ? (
                  <Check className="h-3.5 w-3.5 text-[#1DB954]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
