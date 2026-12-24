import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ListMusic, Play, Users } from 'lucide-react';
import { InviteFriendPanel } from './components/InviteFriendPanel.tsx';
import { LoadingProgress } from './components/LoadingProgress.tsx';
import { MascotEmblem } from './components/MascotEmblem.tsx';
import { ResultsDashboard } from './components/ResultsDashboard.tsx';
import { SourcePicker } from './components/SourcePicker.tsx';
import { TopBar } from './components/TopBar.tsx';
import {
  fetchSession,
  joinInvite,
  launchSpotifyOAuth,
  logoutSession,
  pollJob,
  resetSession,
  startDemoSession,
  startLoadingSources,
} from './lib/api.ts';
import type {
  AppConfig,
  ClientSessionSnapshot,
  ComparisonMode,
  FetchJobStatus,
  UserSlot,
} from './types.ts';

function getInviteCodeFromPath(): string | null {
  const match = window.location.pathname.match(/^\/join\/([A-Za-z0-9]+)/);
  return match?.[1] ? match[1].toUpperCase() : null;
}

function getInitialModeFromPath(): ComparisonMode {
  if (window.location.pathname.toLowerCase().startsWith('/match')) {
    return 'public-playlist';
  }
  return 'friends';
}

export function App() {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<ClientSessionSnapshot | null>(null);
  const [config, setConfig] = useState<AppConfig>({
    spotifyConfigured: false,
    redirectUri: `${window.location.origin}/auth/callback`,
    defaultMatchPlaylistId: '10eJ5YNR0xdDUUgZkx48MP',
  });
  const [selectedMode, setSelectedMode] = useState<ComparisonMode>(
    getInitialModeFromPath,
  );
  const [inviteJoinCode, setInviteJoinCode] = useState<string | null>(
    getInviteCodeFromPath,
  );

  const [connectingSlot, setConnectingSlot] = useState<UserSlot | null>(null);
  const [activeJob, setActiveJob] = useState<FetchJobStatus | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pollRef = useRef<number | null>(null);

  const stopJobPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const code = getInviteCodeFromPath();
        if (code) {
          const data = await joinInvite(code);
          if (!active) return;
          setSession(data.session);
          setConfig(data.config);
          setSelectedMode(data.session.mode);
        } else {
          const data = await fetchSession();
          if (!active) return;
          setSession(data.session);
          setConfig(data.config);
          if (data.session) {
            setSelectedMode(data.session.mode);
          }
        }
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load session.',
        );
      } finally {
        if (active) setBooting(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
      stopJobPolling();
    };
  }, [stopJobPolling]);

  const handleSelectMode = async (mode: ComparisonMode) => {
    setErrorMessage(null);
    stopJobPolling();
    setActiveJob(null);
    setInviteJoinCode(null);
    if (window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
    }
    setSelectedMode(mode);
    if (session) {
      try {
        await logoutSession();
      } catch {
        // Ignore
      }
      setSession(null);
    }
  };

  const handleReset = async () => {
    setErrorMessage(null);
    stopJobPolling();
    setActiveJob(null);
    setInviteJoinCode(null);
    if (window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
    }
    try {
      await logoutSession();
    } catch {
      // Ignore
    }
    setSession(null);
  };

  const handleStartDemo = async (instant = false) => {
    setErrorMessage(null);
    stopJobPolling();
    setActiveJob(null);
    setInviteJoinCode(null);
    try {
      const data = await startDemoSession(instant);
      setSession(data.session);
      setConfig(data.config);
      setSelectedMode('demo');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not start Demo Mode.',
      );
    }
  };

  const handleConnectSpotify = async (userSlot: UserSlot) => {
    setErrorMessage(null);
    setConnectingSlot(userSlot);
    try {
      if (userSlot === 1 && !inviteJoinCode && !session) {
        await resetSession(selectedMode);
      }
      await launchSpotifyOAuth({
        userSlot,
        mode: selectedMode,
        inviteCode: userSlot === 2 ? (inviteJoinCode ?? undefined) : undefined,
      });
      const latest = await fetchSession();
      setSession(latest.session);
      setConfig(latest.config);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Spotify login failed.',
      );
    } finally {
      setConnectingSlot(null);
    }
  };

  const handleLoadSources = async (
    userSlot: UserSlot,
    selection: {
      includeSaved: boolean;
      playlistIds: string[];
      publicPlaylistInput?: string;
    },
  ) => {
    setErrorMessage(null);
    try {
      const { jobId } = await startLoadingSources({
        userSlot,
        includeSaved: selection.includeSaved,
        playlistIds: selection.playlistIds,
        publicPlaylistInput: selection.publicPlaylistInput,
      });

      setActiveJob({
        jobId,
        status: 'running',
        stageLabel: 'Starting Spotify library scan...',
        loadedCount: 0,
        errorMessage: null,
      });

      stopJobPolling();
      pollRef.current = window.setInterval(async () => {
        try {
          const data = await pollJob(jobId);
          setActiveJob(data.job);
          setSession(data.session);

          if (data.job.status === 'done') {
            stopJobPolling();
            setActiveJob(null);
          } else if (data.job.status === 'error') {
            stopJobPolling();
            setActiveJob(null);
            setErrorMessage(
              data.job.errorMessage || 'Error loading tracks from Spotify.',
            );
          }
        } catch (pollErr) {
          stopJobPolling();
          setActiveJob(null);
          setErrorMessage(
            pollErr instanceof Error
              ? pollErr.message
              : 'Lost connection while loading tracks.',
          );
        }
      }, 650);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to start loading songs.',
      );
    }
  };

  // Determine which workflow stage to display
  const renderStage = () => {
    if (booting) {
      return (
        <LoadingProgress
          stageLabel="Preparing Compatify..."
          loadedCount={0}
        />
      );
    }

    if (activeJob) {
      return (
        <LoadingProgress
          stageLabel={activeJob.stageLabel}
          loadedCount={activeJob.loadedCount}
        />
      );
    }

    // 1. Results ready!
    if (session?.results) {
      return (
        <ResultsDashboard
          session={session}
          onSessionUpdated={setSession}
          onStartOver={handleReset}
        />
      );
    }

    // 2. Friend arrived via /join/:code invite link
    if (inviteJoinCode && session && !session.users[2].connected) {
      const inviterName = session.users[1].profile?.displayName ?? 'Your friend';
      return (
        <div className="mx-auto w-full max-w-xl rounded-xl border border-[#1E3A4A] bg-[#0B1E29]/90 p-8 text-center backdrop-blur-md">
          <MascotEmblem size="md" alt="Compatify headphones mascot" />
          <p className="mt-4 text-sm font-medium text-[#B5E2F0]">
            Invite from {inviterName}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#F1F8FB]">
            Compare your music taste with {inviterName}
          </h1>
          <p className="mt-2 text-sm text-[#9BB7C4]">
            Connect your Spotify account to pick your playlists and see how
            compatible your libraries are.
          </p>

          <button
            type="button"
            onClick={() => handleConnectSpotify(2)}
            disabled={connectingSlot === 2}
            className="mt-7 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#1DB954] px-6 py-3 text-sm font-semibold text-[#04140A] transition-colors hover:bg-[#22C95E] disabled:opacity-60"
          >
            {connectingSlot === 2 ? 'Connecting...' : 'Log In with Spotify'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          {errorMessage && (
            <p role="alert" className="mt-4 text-sm text-[#F87171]">
              {errorMessage}
            </p>
          )}
        </div>
      );
    }

    // 3. User 2 connected, needs to pick their sources
    if (session && session.users[2].connected && !session.users[2].tracksLoaded && session.users[1].tracksLoaded) {
      return (
        <SourcePicker
          userSlot={2}
          displayName={session.users[2].profile?.displayName ?? 'Friend'}
          mode={session.mode}
          defaultMatchPlaylistId={config.defaultMatchPlaylistId}
          onSubmit={(sel) => handleLoadSources(2, sel)}
        />
      );
    }

    // 4. User 1 connected & loaded, waiting for User 2 (Friends mode)
    if (session && session.users[1].tracksLoaded && !session.users[2].connected) {
      return (
        <InviteFriendPanel
          session={session}
          connectingUser2={connectingSlot === 2}
          error={errorMessage}
          onSessionUpdated={setSession}
          onConnectSameDevice={() => handleConnectSpotify(2)}
        />
      );
    }

    // 5. User 1 connected, needs to pick their sources
    if (session && session.users[1].connected && !session.users[1].tracksLoaded) {
      return (
        <SourcePicker
          userSlot={1}
          displayName={session.users[1].profile?.displayName ?? 'You'}
          mode={session.mode}
          defaultMatchPlaylistId={config.defaultMatchPlaylistId}
          onSubmit={(sel) => handleLoadSources(1, sel)}
        />
      );
    }

    // 6. Default Landing Hero — built right around the custom headphones art & concert backdrop
    return (
      <div className="mx-auto w-full max-w-4xl">
        <div className="rounded-2xl border border-[#1E3A4A]/90 bg-[#0B1E29]/82 px-6 py-10 text-center backdrop-blur-md sm:px-12 sm:py-14">
          <MascotEmblem size="lg" alt="Two musical notes wearing headphones" />

          <h1
            className="mx-auto mt-5 max-w-2xl font-display text-4xl font-extrabold tracking-tight text-[#F1F8FB] sm:text-5xl"
            style={{ textWrap: 'balance' }}
          >
            How compatible are your music tastes?
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#B6CED9]">
            Compare Spotify saved libraries and playlists with a friend—even
            across deluxe albums, remasters, and acoustic versions—and build a
            shared playlist of everything you both love.
          </p>

          {/* Clean segmented mode selector */}
          <div className="mt-8 inline-flex rounded-lg border border-[#1E3A4A] bg-[#07151D]/90 p-1">
            <button
              type="button"
              onClick={() => setSelectedMode('friends')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedMode === 'friends'
                  ? 'bg-[#173647] text-[#F1F8FB]'
                  : 'text-[#9BB7C4] hover:text-[#F1F8FB]'
              }`}
            >
              <Users className="h-4 w-4 text-[#B5E2F0]" aria-hidden="true" />
              Compare with a Friend
            </button>
            <button
              type="button"
              onClick={() => setSelectedMode('public-playlist')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedMode === 'public-playlist'
                  ? 'bg-[#173647] text-[#F1F8FB]'
                  : 'text-[#9BB7C4] hover:text-[#F1F8FB]'
              }`}
            >
              <ListMusic
                className="h-4 w-4 text-[#B5E2F0]"
                aria-hidden="true"
              />
              Match a Public Playlist
            </button>
          </div>

          {/* Primary CTA + Secondary Demo Action */}
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => handleConnectSpotify(1)}
              disabled={connectingSlot === 1}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1DB954] px-7 py-3.5 text-sm font-semibold text-[#04140A] transition-colors hover:bg-[#22C95E] disabled:opacity-60 sm:w-auto whitespace-nowrap shrink-0"
            >
              {connectingSlot === 1
                ? 'Connecting to Spotify...'
                : 'Log In with Spotify'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleStartDemo(true)}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#2A4C5E] bg-[#0F2633]/90 px-6 py-3.5 text-sm font-medium text-[#F1F8FB] transition-colors hover:border-[#B5E2F0]/60 hover:bg-[#153547] sm:w-auto whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4 text-[#B5E2F0]" aria-hidden="true" />
              Try Demo Comparison
            </button>
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="mx-auto mt-5 max-w-lg text-sm text-[#F87171]"
            >
              {errorMessage}
            </p>
          )}

          {!config.spotifyConfigured && (
            <p className="mx-auto mt-5 max-w-lg text-xs text-[#9BB7C4]">
              Spotify API keys are not configured yet — try{' '}
              <button
                type="button"
                onClick={() => handleStartDemo(false)}
                className="cursor-pointer font-medium text-[#B5E2F0] hover:underline"
              >
                Interactive Demo Mode
              </button>{' '}
              or add <span className="font-mono">SPOTIFY_CLIENT_ID</span> &amp;{' '}
              <span className="font-mono">SPOTIFY_CLIENT_SECRET</span> in
              Secrets.
            </p>
          )}

          {/* Three concise capability summaries */}
          <div className="mt-10 grid grid-cols-1 gap-6 border-t border-[#1E3A4A]/80 pt-8 text-left sm:grid-cols-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F1F8FB]">
                Smart Version Matching
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9BB7C4]">
                Recognizes remasters, deluxe albums, and featured artists while
                keeping alternate versions ready for your shared playlist.
              </p>
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F1F8FB]">
                Remote Invite Links
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9BB7C4]">
                Send a friend a quick link to connect from their own phone or
                laptop, or sign in side-by-side on the same screen.
              </p>
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F1F8FB]">
                Curated Playlist Export
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9BB7C4]">
                Filter matched tracks, discover unshared songs from each
                other&apos;s libraries, and export straight to Spotify.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const useBlurredBackdrop = Boolean(session?.results || session?.users[1].connected);

  return (
    <div className="relative min-h-screen flex flex-col">
      {/* Original Compatify concert photography with measured dark-teal contrast scrim */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <img
          src={
            useBlurredBackdrop
              ? '/static/concert_background_blurred.png'
              : '/static/concert_background.png'
          }
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#071B24]/82 via-[#09202B]/88 to-[#06121A]/96" />
      </div>

      <TopBar
        activeNav={
          session?.mode === 'demo'
            ? 'demo'
            : selectedMode === 'public-playlist'
              ? 'public-playlist'
              : 'friends'
        }
        hasActiveSession={Boolean(session)}
        onSelectMode={handleSelectMode}
        onStartDemo={() => handleStartDemo(false)}
        onReset={handleReset}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
        {renderStage()}
      </main>

      <footer className="border-t border-[#1E3A4A]/50 py-5 text-center text-xs text-[#7D9DAC]">
        Compatify · Built for comparing Spotify libraries and sharing playlists
      </footer>
    </div>
  );
}

export default App;
