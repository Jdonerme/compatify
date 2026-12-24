import { Router } from 'express';
import { compareLibraries } from '../algs.ts';
import { sendMatchNotificationEmail } from '../notifications.ts';
import type { Song } from '../song.ts';
import {
  addTracksToPlaylist,
  createPlaylist,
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

const HIDDEN_MATCH_PLAYLIST_ID =
  process.env['MATCH_PLAYLIST_ID']?.trim() || '26qkIrdsW11IJinhck996S';

export const comparisonRouter = Router();

function getConfigMeta() {
  const spotifyConfigured = Boolean(
    process.env['SPOTIFY_CLIENT_ID']?.trim() &&
      process.env['SPOTIFY_CLIENT_SECRET']?.trim(),
  );
  return {
    spotifyConfigured,
    redirectUri: getRedirectUri('/auth/callback'),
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
    req.body?.mode === 'match' ? 'match' : 'friends';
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

comparisonRouter.get('/api/invites/:code', (req, res) => {
  const code = req.params['code'];
  const session = getSessionByInviteCode(code);
  if (!session) {
    res.status(404).json({
      error:
        'Invite link not found or expired. Ask your friend to start a new Compatify session.',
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
      const token = slotData.accessToken;
      if (!token) {
        throw new Error('Spotify session expired. Please reconnect.');
      }

      const collected: Song[] = [];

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

      // In hidden custom match mode (/match), compare against the configured playlist
      if (session.mode === 'match' && userSlot === 1) {
        job.stageLabel = 'Loading comparison playlist...';
        const targetPlaylist = await getPublicPlaylist(
          token,
          HIDDEN_MATCH_PLAYLIST_ID,
        );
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
        session.users[2].selectedSourceLabel = targetPlaylist.name;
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

        // Notify via Mailgun when someone completes a match using the hidden /match link
        if (session.mode === 'match' && session.results) {
          const r = session.results;
          const topArtistsText =
            r.topArtists.length > 0
              ? r.topArtists
                  .map((a, idx) => `${idx + 1}. ${a.name} (${a.count})`)
                  .join('\n')
              : 'None';
          const userId = slotData.profile?.id ?? 'unknown';
          void sendMatchNotificationEmail({
            subject: `Compatify Match: ${displayName} (${r.overlapScore}% compatibility)`,
            text: [
              `Someone just ran a Compatify match using your custom /match link!`,
              ``,
              `User: ${displayName} (Spotify ID: ${userId})`,
              `Sources included: ${slotData.selectedSourceLabel || 'Unknown'} (${r.user1UniqueCount} unique songs)`,
              `Target playlist: ${session.publicPlaylistName || 'Match Playlist'} (${r.user2UniqueCount} unique songs)`,
              `Overlap Score: ${r.overlapScore}%`,
              `Balanced Jaccard Score: ${r.jaccardScore}%`,
              `Matched Songs: ${r.uniqueMatchedCount} unique (${r.totalMatchedVersions} total versions)`,
              ``,
              `Top Shared Artists:`,
              topArtistsText,
            ].join('\n'),
          });
        }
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
    (uri) =>
      uri.startsWith('spotify:track:') && !uri.startsWith('spotify:local:'),
  );

  if (validUris.length === 0) {
    res.status(400).json({
      error:
        'Select at least one non-local Spotify track to create a playlist.',
    });
    return;
  }

  const user1Name = session.users[1].profile?.displayName ?? 'User 1';
  const user2Name = session.users[2].profile?.displayName ?? 'User 2';
  const defaultName =
    session.mode === 'match'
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
      });
    }

    if (created.length === 0) {
      res.status(400).json({
        error: 'No connected Spotify account available to receive the playlist.',
      });
      return;
    }

    if (session.mode === 'match' && created[0]) {
      void sendMatchNotificationEmail({
        subject: `Compatify Match Playlist Created by ${user1Name}`,
        text: [
          `${user1Name} exported a shared playlist from your custom /match link!`,
          ``,
          `Playlist: ${created[0].name}`,
          `Tracks: ${created[0].trackCount}`,
          `Link: ${created[0].url}`,
        ].join('\n'),
      });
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
