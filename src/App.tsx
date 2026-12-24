import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { InviteFriendPanel } from './components/InviteFriendPanel.tsx';
import { LoadingProgress } from './components/LoadingProgress.tsx';
import { MascotEmblem } from './components/MascotEmblem.tsx';
import { ResultsDashboard } from './components/ResultsDashboard.tsx';
import { SourcePicker } from './components/SourcePicker.tsx';
import {
  fetchSession,
  joinInvite,
  launchSpotifyOAuth,
  logoutSession,
  pollJob,
  startLoadingSources,
} from './lib/api.ts';
import type {
  ClientSessionSnapshot,
  ComparisonMode,
  FetchJobStatus,
  UserSlot,
} from './types.ts';

function getInviteCodeFromPath(): string | null {
  const match = window.location.pathname.match(/^\/join\/([A-Za-z0-9]+)/);
  return match?.[1] ? match[1].toUpperCase() : null;
}

function isHiddenMatchPath(): boolean {
  return window.location.pathname.toLowerCase().replace(/\/+$/, '') === '/match';
}

export function App() {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<ClientSessionSnapshot | null>(null);
  const [isMatchRoute] = useState<boolean>(isHiddenMatchPath);
  const [inviteJoinCode, setInviteJoinCode] = useState<string | null>(
    getInviteCodeFromPath,
  );

  const activeMode: ComparisonMode = isMatchRoute ? 'match' : 'friends';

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

    // Pick up any OAuth error returned from a same-window redirect and clean the URL
    const urlParams = new URLSearchParams(window.location.search);
    const oauthError = urlParams.get('oauth_error');
    if (oauthError) {
      setErrorMessage(oauthError);
      window.history.replaceState({}, '', window.location.pathname);
    }

    async function bootstrap() {
      try {
        const code = getInviteCodeFromPath();
        if (code) {
          const data = await joinInvite(code);
          if (!active) return;
          setSession(data.session);
        } else {
          const data = await fetchSession();
          if (!active) return;
          // Keep hidden /match sessions strictly isolated from normal / sessions
          if (data.session && data.session.mode === activeMode) {
            setSession(data.session);
          } else {
            setSession(null);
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
  }, [activeMode, stopJobPolling]);

  const handleReset = async () => {
    setErrorMessage(null);
    stopJobPolling();
    setActiveJob(null);
    setInviteJoinCode(null);
    const targetPath = isMatchRoute ? '/match' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.replaceState({}, '', targetPath);
    }
    try {
      await logoutSession();
    } catch {
      // Ignore
    }
    setSession(null);
  };

  const handleConnectSpotify = async (userSlot: UserSlot) => {
    setErrorMessage(null);
    setConnectingSlot(userSlot);
    try {
      const inviteCodeForSlot =
        userSlot === 2
          ? (inviteJoinCode ?? session?.inviteCode ?? undefined)
          : undefined;
      await launchSpotifyOAuth({
        userSlot,
        mode: activeMode,
        inviteCode: inviteCodeForSlot,
      });
      const latest = await fetchSession();
      setSession(latest.session);
      if (!latest.session?.users[userSlot].connected) {
        setErrorMessage(
          'Spotify connected, but your browser blocked cookies inside this preview frame. Open the app in its own tab or allow cookies to continue.',
        );
      }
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
    },
  ) => {
    setErrorMessage(null);
    try {
      const { jobId } = await startLoadingSources({
        userSlot,
        includeSaved: selection.includeSaved,
        playlistIds: selection.playlistIds,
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

    // 1. Results ready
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
      const inviterName =
        session.users[1].profile?.displayName ?? 'Your friend';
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
    if (
      session &&
      session.users[2].connected &&
      !session.users[2].tracksLoaded &&
      session.users[1].tracksLoaded
    ) {
      return (
        <SourcePicker
          userSlot={2}
          displayName={session.users[2].profile?.displayName ?? 'Friend'}
          mode={session.mode}
          onStartOver={handleReset}
          onSubmit={(sel) => handleLoadSources(2, sel)}
        />
      );
    }

    // 4. User 1 connected & loaded, waiting for User 2 (Friends mode)
    if (
      session &&
      session.mode === 'friends' &&
      session.users[1].tracksLoaded &&
      !session.users[2].connected
    ) {
      return (
        <InviteFriendPanel
          session={session}
          connectingUser2={connectingSlot === 2}
          error={errorMessage}
          onSessionUpdated={setSession}
          onConnectSameDevice={() => handleConnectSpotify(2)}
          onStartOver={handleReset}
        />
      );
    }

    // 5. User 1 connected, needs to pick their sources
    if (
      session &&
      session.users[1].connected &&
      !session.users[1].tracksLoaded
    ) {
      return (
        <SourcePicker
          userSlot={1}
          displayName={session.users[1].profile?.displayName ?? 'You'}
          mode={session.mode}
          onStartOver={handleReset}
          onSubmit={(sel) => handleLoadSources(1, sel)}
        />
      );
    }

    // 6. Landing Hero — clean, focused, no top nav bar, no demo mode, no public playlist toggle
    return (
      <div className="mx-auto w-full max-w-4xl">
        <div className="rounded-2xl border border-[#1E3A4A]/90 bg-[#0B1E29]/82 px-6 py-10 text-center backdrop-blur-md sm:px-12 sm:py-14">
          <MascotEmblem size="lg" alt="Two musical notes wearing headphones" />

          <h1
            className="mx-auto mt-5 max-w-2xl font-display text-4xl font-extrabold tracking-tight text-[#F1F8FB] sm:text-5xl"
            style={{ textWrap: 'balance' }}
          >
            {isMatchRoute
              ? 'How compatible are our music tastes?'
              : 'How compatible are your music tastes?'}
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#B6CED9]">
            {isMatchRoute
              ? 'Connect your Spotify account to compare your saved library and playlists, see your compatibility score, and build a shared playlist of the songs we both love.'
              : 'Compare Spotify saved libraries and playlists with a friend—even across deluxe albums, remasters, and acoustic versions—and build a shared playlist of everything you both love.'}
          </p>

          {/* Single focused primary CTA */}
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={() => handleConnectSpotify(1)}
              disabled={connectingSlot === 1}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1DB954] px-8 py-3.5 text-sm font-semibold text-[#04140A] transition-colors hover:bg-[#22C95E] disabled:opacity-60 sm:w-auto whitespace-nowrap shrink-0"
            >
              {connectingSlot === 1
                ? 'Connecting to Spotify...'
                : 'Log In with Spotify'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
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
                {isMatchRoute ? 'Top Shared Insights' : 'Remote Invite Links'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9BB7C4]">
                {isMatchRoute
                  ? 'See your top shared artists, albums, and personalized tracks from each library.'
                  : 'Send a friend a quick link to connect from their own phone or laptop, or sign in side-by-side on the same screen.'}
              </p>
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F1F8FB]">
                Curated Playlist Export
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9BB7C4]">
                Filter matched tracks, discover unshared songs from each
                library, and export straight to Spotify.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const useBlurredBackdrop = Boolean(
    session?.results || session?.users[1].connected,
  );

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
