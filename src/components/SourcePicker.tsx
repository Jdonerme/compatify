import { useEffect, useMemo, useState } from 'react';
import { Check, Disc3, Heart, Link2, Search } from 'lucide-react';
import { fetchUserPlaylists } from '../lib/api.ts';
import type { ComparisonMode, PlaylistSummary, UserSlot } from '../types.ts';

type SortMode = 'default' | 'alpha' | 'tracks';

interface SourcePickerProps {
  userSlot: UserSlot;
  displayName: string;
  mode: ComparisonMode;
  defaultMatchPlaylistId: string;
  onSubmit: (selection: {
    includeSaved: boolean;
    playlistIds: string[];
    publicPlaylistInput?: string;
  }) => void;
}

export function SourcePicker({
  userSlot,
  displayName,
  mode,
  defaultMatchPlaylistId,
  onSubmit,
}: SourcePickerProps) {
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [includeSaved, setIncludeSaved] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const [publicPlaylistInput, setPublicPlaylistInput] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchUserPlaylists(userSlot)
      .then(({ playlists: list }) => {
        if (!active) return;
        setPlaylists(list);
        if (mode === 'demo') {
          setSelectedIds(new Set(list.map((p) => p.id)));
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Unable to load playlists.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [userSlot, mode]);

  // Filtering and sorting NEVER discards selectedIds
  const visiblePlaylists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? playlists.filter((p) => p.name.toLowerCase().includes(q))
      : [...playlists];

    if (sortMode === 'alpha') {
      filtered.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      );
    } else if (sortMode === 'tracks') {
      filtered.sort((a, b) => b.trackCount - a.trackCount);
    }
    return filtered;
  }, [playlists, searchQuery, sortMode]);

  const togglePlaylist = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const p of visiblePlaylists) next.add(p.id);
      return next;
    });
  };

  const clearPlaylists = () => {
    setSelectedIds(new Set());
  };

  const totalSelectedSources = (includeSaved ? 1 : 0) + selectedIds.size;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (totalSelectedSources === 0) return;
    onSubmit({
      includeSaved,
      playlistIds: [...selectedIds],
      publicPlaylistInput:
        mode === 'public-playlist' ? publicPlaylistInput.trim() : undefined,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto w-full max-w-3xl rounded-xl border border-[#1E3A4A] bg-[#0B1E29]/90 p-6 backdrop-blur-md sm:p-8"
    >
      <div className="flex flex-col gap-1 border-b border-[#1E3A4A] pb-5">
        <p className="text-sm font-medium text-[#B5E2F0]">
          Step {userSlot === 1 ? '1' : '2'} of 2 · {displayName}
        </p>
        <h2 className="font-display text-2xl font-bold tracking-tight text-[#F1F8FB]">
          Choose which music to include
        </h2>
        <p className="text-sm text-[#9BB7C4]">
          Pick your Saved Songs, any playlists you want to compare, or both. Your selections stay intact when you sort or search.
        </p>
      </div>

      {mode === 'public-playlist' && userSlot === 1 && (
        <div className="mt-6 rounded-lg border border-[#1E3A4A] bg-[#07151D] p-4">
          <label
            htmlFor="public-playlist-input"
            className="flex items-center gap-2 text-sm font-medium text-[#F1F8FB]"
          >
            <Link2 className="h-4 w-4 text-[#B5E2F0]" aria-hidden="true" />
            Target Public Spotify Playlist (optional)
          </label>
          <input
            id="public-playlist-input"
            type="text"
            value={publicPlaylistInput}
            onChange={(e) => setPublicPlaylistInput(e.target.value)}
            placeholder={`Paste a Spotify playlist URL or ID (defaults to ${defaultMatchPlaylistId})`}
            className="mt-2 w-full rounded-lg border border-[#244354] bg-[#0B1E29] px-3.5 py-2.5 text-sm text-[#F1F8FB] placeholder:text-[#6A8B9B] focus:border-[#B5E2F0] focus:outline-none"
          />
        </div>
      )}

      {/* Saved Songs toggle */}
      <div className="mt-6">
        <button
          type="button"
          onClick={() => setIncludeSaved((v) => !v)}
          className={`flex w-full cursor-pointer items-center justify-between gap-4 rounded-lg border px-4 py-3.5 text-left transition-colors ${
            includeSaved
              ? 'border-[#1DB954]/70 bg-[#1DB954]/10'
              : 'border-[#1E3A4A] bg-[#07151D]/80 hover:border-[#2C5267]'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
                includeSaved
                  ? 'bg-[#1DB954] text-[#04140A]'
                  : 'bg-[#132C3A] text-[#9BB7C4]'
              }`}
            >
              <Heart className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#F1F8FB]">
                Your Saved Songs
              </p>
              <p className="text-xs text-[#9BB7C4]">
                All liked tracks in {displayName}&apos;s Spotify library
              </p>
            </div>
          </div>
          <div
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
              includeSaved
                ? 'border-[#1DB954] bg-[#1DB954] text-[#04140A]'
                : 'border-[#396278] bg-transparent'
            }`}
            aria-hidden="true"
          >
            {includeSaved && <Check className="h-3.5 w-3.5 stroke-[3]" />}
          </div>
        </button>
      </div>

      {/* Playlist search & sort controls */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7B9AA8]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter playlists by name..."
            aria-label="Filter playlists by name"
            className="w-full rounded-lg border border-[#1E3A4A] bg-[#07151D] py-2 pr-3 pl-9 text-sm text-[#F1F8FB] placeholder:text-[#6A8B9B] focus:border-[#B5E2F0] focus:outline-none"
          />
        </div>

        <div
          className="flex items-center gap-1 rounded-lg border border-[#1E3A4A] bg-[#07151D] p-1"
          role="group"
          aria-label="Sort playlists"
        >
          {(
            [
              ['default', 'Default'],
              ['alpha', 'A–Z'],
              ['tracks', 'Most Tracks'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSortMode(key)}
              className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                sortMode === key
                  ? 'bg-[#173647] text-[#F1F8FB]'
                  : 'text-[#9BB7C4] hover:text-[#F1F8FB]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Bulk actions & summary */}
      <div className="mt-3 flex items-center justify-between text-xs text-[#9BB7C4]">
        <span className="font-mono tabular-nums">
          {playlists.length} playlists · {selectedIds.size} selected
        </span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={selectAllVisible}
            className="cursor-pointer font-medium text-[#B5E2F0] hover:underline"
          >
            Select all
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={clearPlaylists}
            className="cursor-pointer font-medium text-[#9BB7C4] hover:text-[#F1F8FB] hover:underline"
          >
            Clear playlists
          </button>
        </div>
      </div>

      {/* Checklist area */}
      <div className="mt-3 max-h-80 overflow-y-auto rounded-lg border border-[#1E3A4A] bg-[#07151D]/90 divide-y divide-[#152D3B]">
        {loading ? (
          <div className="space-y-2 p-3">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-11 animate-pulse rounded-md bg-[#0E2532]"
              />
            ))}
          </div>
        ) : error ? (
          <div className="p-6 text-center">
            <p className="text-sm font-medium text-[#F87171]">{error}</p>
          </div>
        ) : visiblePlaylists.length === 0 ? (
          <div className="p-6 text-center text-sm text-[#9BB7C4]">
            {playlists.length === 0
              ? 'No playlists found on this account — you can still compare Saved Songs.'
              : 'No playlists match your search filter.'}
          </div>
        ) : (
          visiblePlaylists.map((playlist) => {
            const isChecked = selectedIds.has(playlist.id);
            return (
              <button
                key={playlist.id}
                type="button"
                onClick={() => togglePlaylist(playlist.id)}
                className={`flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                  isChecked ? 'bg-[#122D3C]' : 'hover:bg-[#0C212E]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {playlist.imageUrl ? (
                    <img
                      src={playlist.imageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#132C3A] text-[#7DA6B8]">
                      <Disc3 className="h-4 w-4" aria-hidden="true" />
                    </div>
                  )}
                  <span className="truncate text-sm font-medium text-[#F1F8FB]">
                    {playlist.name}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-mono text-xs text-[#9BB7C4] tabular-nums">
                    {playlist.trackCount}{' '}
                    {playlist.trackCount === 1 ? 'track' : 'tracks'}
                  </span>
                  <div
                    className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                      isChecked
                        ? 'border-[#1DB954] bg-[#1DB954] text-[#04140A]'
                        : 'border-[#396278] bg-transparent'
                    }`}
                    aria-hidden="true"
                  >
                    {isChecked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Footer CTA */}
      <div className="mt-6 flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-xs text-[#9BB7C4]">
          {totalSelectedSources === 0
            ? 'Select Saved Songs or at least one playlist to continue.'
            : `${totalSelectedSources} ${totalSelectedSources === 1 ? 'source' : 'sources'} ready to load`}
        </p>
        <button
          type="submit"
          disabled={totalSelectedSources === 0}
          className="cursor-pointer rounded-lg bg-[#1DB954] px-6 py-2.5 text-sm font-semibold text-[#04140A] transition-colors hover:bg-[#22C95E] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5E2F0]"
        >
          {mode === 'public-playlist'
            ? 'Compare with Playlist'
            : userSlot === 1
              ? 'Load My Music'
              : 'Load & Compare Now'}
        </button>
      </div>
    </form>
  );
}
