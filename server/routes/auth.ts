import { Router } from 'express';
import { getCurrentUser } from '../spotify.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  getBaseCookieOptions,
  getOrCreateSession,
  getRedirectUri,
  getSessionByInviteCode,
  getStateCookieOptions,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  sanitizeReturnPath,
  type ComparisonMode,
  type UserSlot,
} from '../state.ts';

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SCOPE =
  'user-library-read playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private';

export const authRouter = Router();

function buildSpotifyAuthRedirect(
  req: import('express').Request,
  res: import('express').Response,
): { url: string; redirectUri: string; userSlot: UserSlot; returnPath: string } | { error: string; status: number; userSlot: UserSlot; returnPath: string } {
  const userSlot: UserSlot = String(req.query['user']) === '2' ? 2 : 1;
  const requestedMode: ComparisonMode =
    req.query['mode'] === 'match' ? 'match' : 'friends';
  const returnPath = sanitizeReturnPath(req.query['returnPath']);
  const inviteCode =
    typeof req.query['invite'] === 'string' ? req.query['invite'] : undefined;

  const clientId = process.env['SPOTIFY_CLIENT_ID']?.trim();
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET']?.trim();

  if (!clientId || !clientSecret) {
    return {
      error:
        'Spotify OAuth is not configured yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets (or Heroku Config Vars).',
      status: 500,
      userSlot,
      returnPath,
    };
  }

  let session;
  let shouldSetSessionCookie = false;

  if (inviteCode) {
    const invited = getSessionByInviteCode(inviteCode);
    if (!invited) {
      return {
        error:
          'This invite link has expired or does not exist. Start a fresh comparison instead.',
        status: 404,
        userSlot,
        returnPath,
      };
    }
    session = invited;
    shouldSetSessionCookie = true;
  } else {
    const existingSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const result = getOrCreateSession(existingSid, requestedMode);
    session = result.session;
    shouldSetSessionCookie = result.isNew;

    if (userSlot === 1 && session.mode !== requestedMode) {
      const fresh = getOrCreateSession(undefined, requestedMode);
      session = fresh.session;
      shouldSetSessionCookie = true;
    }
  }

  if (shouldSetSessionCookie) {
    res.cookie(SESSION_COOKIE_NAME, session.id, {
      ...getBaseCookieOptions(),
      maxAge: 24 * 60 * 60 * 1000,
    });
  }

  const { state, nonce } = createOAuthState(session.id, userSlot, returnPath);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...getStateCookieOptions(),
    maxAge: 10 * 60 * 1000,
  });

  const redirectUri = getRedirectUri('/auth/callback');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SPOTIFY_SCOPE,
    state,
    show_dialog: 'true',
  });

  return {
    url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}`,
    redirectUri,
    userSlot,
    returnPath,
  };
}

authRouter.get('/api/auth/url', (req, res) => {
  const result = buildSpotifyAuthRedirect(req, res);
  if ('error' in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ url: result.url, redirectUri: result.redirectUri });
});

authRouter.get('/auth/start', (req, res) => {
  const result = buildSpotifyAuthRedirect(req, res);
  if ('error' in result) {
    res
      .status(result.status)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          result.userSlot,
          result.returnPath,
          result.error,
        ),
      );
    return;
  }
  res.redirect(302, result.url);
});

authRouter.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error =
    typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code =
    typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const stateParam =
    typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, getStateCookieOptions());

  const pending = consumeOAuthState(stateParam, stateNonce);
  if (error || !code || !pending) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          undefined,
          pending?.returnPath ?? '/',
          error === 'access_denied'
            ? 'Spotify login was cancelled.'
            : error ||
                'Invalid or expired OAuth state. Please try connecting again.',
        ),
      );
    return;
  }

  const clientId = process.env['SPOTIFY_CLIENT_ID']?.trim() || '';
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET']?.trim() || '';

  try {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString(
      'base64',
    );
    const tokenResp = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      const detail =
        tokenData.error_description || tokenData.error || 'Token exchange failed';
      throw new Error(`Spotify token exchange failed: ${detail}`);
    }

    const profile = await getCurrentUser(tokenData.access_token);
    const { session } = getOrCreateSession(pending.sessionId);

    session.users[pending.userSlot].accessToken = tokenData.access_token;
    session.users[pending.userSlot].profile = profile;
    session.users[pending.userSlot].playlists = null;
    session.users[pending.userSlot].tracksLoaded = false;
    session.users[pending.userSlot].tracks = [];
    session.results = null;
    session.exportedPlaylists = [];

    res.cookie(SESSION_COOKIE_NAME, session.id, {
      ...getBaseCookieOptions(),
      maxAge: 24 * 60 * 60 * 1000,
    });

    res
      .type('html')
      .send(renderOAuthCallbackHtml(true, pending.userSlot, pending.returnPath));
  } catch (err) {
    console.error('Spotify OAuth callback error:', err);
    const rawMsg = err instanceof Error ? err.message : '';
    let userFacingError =
      'Could not complete Spotify login. Check your Spotify Client ID, Client Secret, and Redirect URI.';
    if (rawMsg.includes('(403)')) {
      userFacingError =
        'Spotify rejected access to this account (403). For Spotify Personal/Development apps, add your Spotify email under User Management in the Spotify Developer Dashboard.';
    } else if (rawMsg.toLowerCase().includes('invalid_client')) {
      userFacingError =
        'Spotify rejected the app credentials (invalid_client). Verify SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET match the same Spotify app.';
    } else if (rawMsg.toLowerCase().includes('redirect_uri')) {
      userFacingError =
        'Spotify Redirect URI mismatch. Add this app’s /auth/callback URL to your Spotify Developer Dashboard.';
    }
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          pending.userSlot,
          pending.returnPath,
          userFacingError,
        ),
      );
  }
});

authRouter.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, getBaseCookieOptions());
  res.json({ ok: true });
});
