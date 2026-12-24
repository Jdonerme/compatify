import { Router } from 'express';
import { compareLibraries } from '../algs.ts';
import { getDemoUser1, getDemoUser2 } from '../demoData.ts';
import type { Song } from '../song.ts';
import {
  addTracksToPlaylist,
  createPlaylist,
  extractSpotifyPlaylistId,
  getPlaylistTracks,
  getPublicPlaylist,
  getUserPlaylists,
  getUserSavedTracks,
} from '../spotify.ts';
import {
  SESSION_COOKIE_NAME,
  createJob,
  createSession,
  getBaseCookieOptions,
  getJob,
  getRedirectUri,
  getSession,
  getSessionByInviteCode,
  isAllowedRequestOrigin,
  toClientSessionSnapshot,
  type ComparisonMode,
  type ComparisonSession,
  type ExportedPlaylistRecord,
  type UserSlot,
} from '../state.ts';

const DEFAULT_MATCH_PLAYLIST_ID =
  process.env['MATCH_PLAYLIST_ID']?.trim() || '10eJ5YNR0xdDUUgZkx48MP';

export const comparisonRouter = Router();

function getConfigMeta() {
  const spotifyConfigured = Boolean(
    process.env['SPOTIFY_CLIENT_ID']?.trim() &&
      process.env['SPOTIFY_CLIENT_SECRET']?.trim(),
  );
  return {
    spotifyConfigured,
    redirectUri: getRedirectUri('/auth/callback'),
    defaultMatchPlaylistId: DEFAULT_MATCH_PLAYLIST_ID,
  };
}

function finalizeComparisonIfReady(session: ComparisonSession): void {
  if (session.users[1].tracksLoaded && session.users[2].tracksLoaded) {
    session.results = compareLibraries(
      session.users[1].tracks,
      session.users[2].tracks,
    );
  }
}

comparisonRouter.get('/api/session', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  res.json({
    session: session ? toClientSessionSnapshot(session) : null,
    config: getConfigMeta(),
  });
});

comparisonRouter.post('/api/session/reset', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const mode: ComparisonMode =
    req.body?.mode === 'public-playlist' ? 'public-playlist' : 'friends';
  const session = createSession(mode);

  res.cookie(SESSION_COOKIE_NAME, session.id, {
    ...getBaseCookieOptions(),
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.json({
    session: toClientSessionSnapshot(session),
    config: getConfigMeta(),
  });
});

comparisonRouter.post('/api/demo/start', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const instant = Boolean(req.body?.instant);
  const demo1 = getDemoUser1();
  const demo2 = getDemoUser2();
  const session = createSession('demo');

  session.users[1].profile = demo1.user;
  session.users[1].playlists = demo1.playlists;
  session.users[2].profile = demo2.user;
  session.users[2].playlists = demo2.playlists;

  if (instant) {
    session.users[1].tracks = [
      ...demo1.savedTracks,
      ...demo1.playlistTracks['demo-pl-roadtrip'],
      ...demo1.playlistTracks['demo-pl-latenight'],
    ];
    session.users[1].tracksLoaded = true;
    session.users[1].selectedSourceLabel = 'Saved Songs + 2 playlists';

    session.users[2].tracks = [
      ...demo2.savedTracks,
      ...demo2.playlistTracks['demo-pl-indie'],
    ];
    session.users[2].tracksLoaded = true;
    session.users[2].selectedSourceLabel = 'Saved Songs + 1 playlist';

    finalizeComparisonIfReady(session);
  }

  res.cookie(SESSION_COOKIE_NAME, session.id, {
    ...getBaseCookieOptions(),
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.json({
    session: toClientSessionSnapshot(session),
    config: getConfigMeta(),
  });
});

comparisonRouter.get('/api/invites/:code', (req, res) => {
  const code = req.params['code'];
  const session = getSessionByInviteCode(code);
  if (!session) {
    res.status(404).json({
      error: 'Invite link not found or expired. Ask your friend to start a new Compatify session.',
    });
    return;
  }

  res.cookie(SESSION_COOKIE_NAME, session.id, {
    ...getBaseCookieOptions(),
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.json({
    session: toClientSessionSnapshot(session),
    config: getConfigMeta(),
  });
});

comparisonRouter.get('/api/playlists', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({ error: 'No active session found.' });
    return;
  }

  const userSlot: UserSlot = String(req.query['user']) === '2' ? 2 : 1;
  const slotData = session.users[userSlot];

  if (!slotData.profile) {
    res.status(400).json({ error: `User ${userSlot} is not connected yet.` });
    return;
  }

  if (slotData.playlists) {
    res.json({ playlists: slotData.playlists });
    return;
  }

  if (session.mode === 'demo') {
    const bundle = userSlot === 1 ? getDemoUser1() : getDemoUser2();
    slotData.playlists = bundle.playlists;
    res.json({ playlists: bundle.playlists });
    return;
  }

  if (!slotData.accessToken) {
    res.status(401).json({ error: 'Spotify token missing. Please reconnect.' });
    return;
  }

  try {
    const playlists = await getUserPlaylists(slotData.accessToken);
    slotData.playlists = playlists;
    res.json({ playlists });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to load Spotify playlists.';
    res.status(500).json({ error: message });
  }
});

comparisonRouter.post('/api/sources/load', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Session expired. Please start again.' });
    return;
  }

  const userSlot: UserSlot = Number(req.body?.userSlot) === 2 ? 2 : 1;
  const includeSaved = Boolean(req.body?.includeSaved);
  const playlistIds: string[] = Array.isArray(req.body?.playlistIds)
    ? req.body.playlistIds.map(String)
    : [];
  const publicPlaylistInput =
    typeof req.body?.publicPlaylistInput === 'string'
      ? req.body.publicPlaylistInput
      : '';

  if (!includeSaved && playlistIds.length === 0) {
    res.status(400).json({
      error: 'Select Saved Songs or at least one playlist before continuing.',
    });
    return;
  }

  const slotData = session.users[userSlot];
  if (!slotData.profile) {
    res.status(400).json({ error: `User ${userSlot} must connect first.` });
    return;
  }

  const displayName = slotData.profile.displayName;
  const job = createJob(
    session.id,
    userSlot,
    `Loading ${displayName}'s selected music...`,
  );

  void (async () => {
    try {
      const collected: Song[] = [];

      if (session.mode === 'demo') {
        const bundle = userSlot === 1 ? getDemoUser1() : getDemoUser2();
        if (includeSaved) {
          job.stageLabel = `Loading ${displayName}'s Saved Songs...`;
          await new Promise((r) => setTimeout(r, 250));
          collected.push(...bundle.savedTracks);
          job.loadedCount = collected.length;
        }
        for (const pid of playlistIds) {
          const pl = bundle.playlists.find((p) => p.id === pid);
          if (!pl) continue;
          job.stageLabel = `Loading playlist "${pl.name}"...`;
          await new Promise((r) => setTimeout(r, 200));
          collected.push(...(bundle.playlistTracks[pid] ?? []));
          job.loadedCount = collected.length;
        }
      } else {
        const token = slotData.accessToken;
        if (!token) {
          throw new Error('Spotify session expired. Please reconnect.');
        }

        if (includeSaved) {
          job.stageLabel = `Loading ${displayName}'s Saved Songs...`;
          const saved = await getUserSavedTracks(token, (count) => {
            job.loadedCount = collected.length + count;
          });
          collected.push(...saved);
          job.loadedCount = collected.length;
        }

        const playlistMap = new Map(
          (slotData.playlists ?? []).map((p) => [p.id, p.name]),
        );
        for (let i = 0; i < playlistIds.length; i++) {
          const pid = playlistIds[i];
          const plName = playlistMap.get(pid) ?? `Playlist ${i + 1}`;
          job.stageLabel = `Loading "${plName}" (${i + 1}/${playlistIds.length})...`;
          const tracks = await getPlaylistTracks(token, pid, (count) => {
            job.loadedCount = collected.length + count;
          });
          collected.push(...tracks);
          job.loadedCount = collected.length;
        }

        // In Public Playlist Match Mode, immediately load the target public playlist as User 2
        if (session.mode === 'public-playlist' && userSlot === 1) {
          const parsedId =
            extractSpotifyPlaylistId(publicPlaylistInput) ||
            DEFAULT_MATCH_PLAYLIST_ID;
          job.stageLabel = 'Loading target public Spotify playlist...';
          const targetPlaylist = await getPublicPlaylist(token, parsedId);
          const targetTracks = await getPlaylistTracks(
            token,
            targetPlaylist.id,
            (count) => {
              job.loadedCount = collected.length + count;
            },
          );
          session.publicPlaylistName = targetPlaylist.name;
          session.users[2].profile = {
            id: targetPlaylist.id,
            displayName: targetPlaylist.name,
            avatarUrl: targetPlaylist.imageUrl,
          };
          session.users[2].tracks = targetTracks;
          session.users[2].tracksLoaded = true;
          session.users[2].selectedSourceLabel = 'Public Spotify Playlist';
        }
      }

      const sourceParts: string[] = [];
      if (includeSaved) sourceParts.push('Saved Songs');
      if (playlistIds.length === 1) sourceParts.push('1 playlist');
      else if (playlistIds.length > 1)
        sourceParts.push(`${playlistIds.length} playlists`);

      slotData.tracks = collected;
      slotData.tracksLoaded = true;
      slotData.selectedSourceLabel = sourceParts.join(' + ');

      if (session.users[1].tracksLoaded && session.users[2].tracksLoaded) {
        job.stageLabel = 'Matching songs across editions and versions...';
        finalizeComparisonIfReady(session);
      }

      job.status = 'done';
    } catch (err) {
      job.status = 'error';
      job.errorMessage =
        err instanceof Error
          ? err.message
          : 'Failed to load tracks from Spotify.';
    }
  })();

  res.status(202).json({ jobId: job.jobId });
});

comparisonRouter.get('/api/jobs/:jobId', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  const job = getJob(req.params['jobId']);

  if (!job || !session || job.sessionId !== session.id) {
    res.status(404).json({ error: 'Job not found or session expired.' });
    return;
  }

  res.json({
    job: {
      jobId: job.jobId,
      status: job.status,
      stageLabel: job.stageLabel,
      loadedCount: job.loadedCount,
      errorMessage: job.errorMessage,
    },
    session: toClientSessionSnapshot(session),
  });
});

comparisonRouter.post('/api/export', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session || !session.results) {
    res.status(400).json({ error: 'No comparison results available to export.' });
    return;
  }

  const rawUris: string[] = Array.isArray(req.body?.trackUris)
    ? req.body.trackUris.map(String)
    : [];
  const validUris = rawUris.filter(
    (uri) => uri.startsWith('spotify:track:') && !uri.startsWith('spotify:local:'),
  );

  if (validUris.length === 0) {
    res.status(400).json({
      error: 'Select at least one non-local Spotify track to create a playlist.',
    });
    return;
  }

  const user1Name = session.users[1].profile?.displayName ?? 'User 1';
  const user2Name = session.users[2].profile?.displayName ?? 'User 2';
  const defaultName =
    session.mode === 'public-playlist'
      ? `Compatify — ${user1Name} × ${user2Name}`
      : `Compatify — ${user1Name} + ${user2Name}`;

  const playlistName =
    typeof req.body?.playlistName === 'string' && req.body.playlistName.trim()
      ? req.body.playlistName.trim().slice(0, 100)
      : defaultName;
  const isPublic = Boolean(req.body?.isPublic);
  const target: 'both' | 'user1' | 'user2' =
    req.body?.target === 'user1' || req.body?.target === 'user2'
      ? req.body.target
      : 'both';

  // Demo mode simulates playlist creation cleanly
  if (session.mode === 'demo') {
    const simulated: ExportedPlaylistRecord[] = [];
    if (target === 'both' || target === 'user1') {
      simulated.push({
        ownerName: user1Name,
        name: playlistName,
        url: 'https://open.spotify.com/',
        trackCount: validUris.length,
        simulated: true,
      });
    }
    if (target === 'both' || target === 'user2') {
      simulated.push({
        ownerName: user2Name,
        name: playlistName,
        url: 'https://open.spotify.com/',
        trackCount: validUris.length,
        simulated: true,
      });
    }
    session.exportedPlaylists = simulated;
    res.json({
      exportedPlaylists: simulated,
      session: toClientSessionSnapshot(session),
    });
    return;
  }

  try {
    const created: ExportedPlaylistRecord[] = [];
    const user1 = session.users[1];
    const user2 = session.users[2];

    const shouldCreateForUser1 =
      (target === 'both' || target === 'user1') &&
      Boolean(user1.accessToken && user1.profile);
    const shouldCreateForUser2 =
      session.mode === 'friends' &&
      (target === 'both' || target === 'user2') &&
      Boolean(user2.accessToken && user2.profile) &&
      user2.profile?.id !== user1.profile?.id;

    if (shouldCreateForUser1 && user1.accessToken && user1.profile) {
      const pl = await createPlaylist(
        user1.accessToken,
        user1.profile.id,
        playlistName,
        isPublic,
      );
      await addTracksToPlaylist(user1.accessToken, pl.id, validUris);
      created.push({
        ownerName: user1.profile.displayName,
        name: playlistName,
        url: pl.url,
        trackCount: validUris.length,
        simulated: false,
      });
    }

    if (shouldCreateForUser2 && user2.accessToken && user2.profile) {
      const pl = await createPlaylist(
        user2.accessToken,
        user2.profile.id,
        playlistName,
        isPublic,
      );
      await addTracksToPlaylist(user2.accessToken, pl.id, validUris);
      created.push({
        ownerName: user2.profile.displayName,
        name: playlistName,
        url: pl.url,
        trackCount: validUris.length,
        simulated: false,
      });
    }

    if (created.length === 0) {
      res.status(400).json({
        error: 'No connected Spotify account available to receive the playlist.',
      });
      return;
    }

    session.exportedPlaylists = created;
    res.json({
      exportedPlaylists: created,
      session: toClientSessionSnapshot(session),
    });
  } catch (err) {
    console.error('Playlist export error:', err);
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : 'Failed to create Spotify playlist.',
    });
  }
});
