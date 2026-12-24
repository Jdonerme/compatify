/**
 * Optional Mailgun email notification helper for Compatify's hidden match link.
 * Reads Heroku's Mailgun add-on environment variables without hardcoding secrets:
 * - MAILGUN_API_KEY
 * - MAILGUN_DOMAIN and/or MAIL_GUN_URL
 * - MATCH_EMAIL
 */

function resolveMailgunEndpoint(): { url: string; domain: string } | null {
  const rawUrl = process.env['MAIL_GUN_URL']?.trim();
  const envDomain = process.env['MAILGUN_DOMAIN']?.trim();

  if (rawUrl) {
    const cleaned = rawUrl.replace(/\/+$/, '');
    const url = cleaned.endsWith('/messages') ? cleaned : `${cleaned}/messages`;
    const domainMatch = cleaned.match(/\/v3\/([^/]+)/);
    const domain = envDomain || domainMatch?.[1] || 'compatify.herokuapp.com';
    return { url, domain };
  }

  if (envDomain) {
    return {
      url: `https://api.mailgun.net/v3/${envDomain}/messages`,
      domain: envDomain,
    };
  }

  return null;
}

export async function sendMatchNotificationEmail(params: {
  subject: string;
  text: string;
}): Promise<boolean> {
  const apiKey = process.env['MAILGUN_API_KEY']?.trim();
  const recipient = process.env['MATCH_EMAIL']?.trim();
  const endpoint = resolveMailgunEndpoint();

  if (!apiKey || !recipient || !endpoint) {
    return false;
  }

  const from = `Compatify <postmaster@${endpoint.domain}>`;
  const auth = Buffer.from(`api:${apiKey}`, 'utf8').toString('base64');
  const body = new URLSearchParams({
    from,
    to: recipient,
    subject: params.subject,
    text: params.text,
  });

  try {
    const response = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      console.error(
        `Mailgun notification failed (${response.status}): ${errText.slice(0, 200)}`,
      );
      return false;
    }

    return true;
  } catch (err) {
    console.error('Mailgun notification request error:', err);
    return false;
  }
}
