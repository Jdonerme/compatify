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
  type ComparisonMode,
  type UserSlot,
} from '../state.ts';

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SCOPE =
  'user-library-read playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private';

export const authRouter = Router();

authRouter.get('/api/auth/url', (req, res) => {
  const clientId = process.env['SPOTIFY_CLIENT_ID']?.trim();
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET']?.trim();

  if (!clientId || !clientSecret) {
    res.status(500).json({
      error:
        'Spotify OAuth is not configured yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets (or Heroku Config Vars), or try Demo Mode.',
    });
    return;
  }

  const userSlot: UserSlot = String(req.query['user']) === '2' ? 2 : 1;
  const requestedMode: ComparisonMode =
    req.query['mode'] === 'public-playlist' ? 'public-playlist' : 'friends';
  const inviteCode =
    typeof req.query['invite'] === 'string' ? req.query['invite'] : undefined;

  let session;
  let shouldSetSessionCookie = false;

  if (inviteCode) {
    const invited = getSessionByInviteCode(inviteCode);
    if (!invited) {
      res.status(404).json({
        error: 'This invite link has expired or does not exist. Start a fresh comparison instead.',
      });
      return;
    }
    session = invited;
    shouldSetSessionCookie = true;
  } else {
    const existingSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const result = getOrCreateSession(existingSid, requestedMode);
    session = result.session;
    shouldSetSessionCookie = result.isNew;

    if (userSlot === 1 && session.mode === 'demo') {
      // Switching out of demo into live Spotify login starts a clean session
      const fresh = getOrCreateSession(undefined, requestedMode);
      session = fresh.session;
      shouldSetSessionCookie = true;
    } else if (userSlot === 1) {
      session.mode = requestedMode;
    }
  }

  if (shouldSetSessionCookie) {
    res.cookie(SESSION_COOKIE_NAME, session.id, {
      ...getBaseCookieOptions(),
      maxAge: 24 * 60 * 60 * 1000,
    });
  }

  const { state, nonce } = createOAuthState(session.id, userSlot);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...getStateCookieOptions(),
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: SPOTIFY_SCOPE,
    state,
    show_dialog: 'true',
  });

  res.json({
    url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}`,
    redirectUri: getRedirectUri('/auth/callback'),
  });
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
          error === 'access_denied'
            ? 'Spotify login was cancelled.'
            : error || 'Invalid or expired OAuth state. Please try connecting again.',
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
      throw new Error(
        tokenData.error_description || tokenData.error || 'Token exchange failed',
      );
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

    res.type('html').send(renderOAuthCallbackHtml(true, pending.userSlot));
  } catch (err) {
    console.error('Spotify OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          pending.userSlot,
          'Could not complete Spotify token exchange. Check your Spotify credentials and Redirect URI.',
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
