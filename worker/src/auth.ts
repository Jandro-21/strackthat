import { MusicAccountOptionDto } from './types';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signSessionToken(userId: string, secret: string): Promise<string> {
  const issuedAt = Date.now();
  const payloadBytes = new TextEncoder().encode(`${userId}:${issuedAt}`);
  const payload = toBase64Url(payloadBytes);
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return `${payload}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifySessionToken(
  authHeader: string | undefined,
  secret: string
): Promise<string | null> {
  if (!authHeader) return null;
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payload = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);

  try {
    const key = await importHmacKey(secret);
    const sigBytes = fromBase64Url(sigB64);
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(payload)
    );
    if (!ok) return null;
    const decoded = new TextDecoder().decode(fromBase64Url(payload));
    const userId = decoded.split(':')[0];
    return userId || null;
  } catch {
    return null;
  }
}

export async function resolveGoogleProfile(params: {
  idToken?: string;
  accessToken?: string;
  email?: string;
  displayName?: string;
  avatarUrl?: string;
  googleClientId?: string;
}): Promise<{
  email: string;
  displayName: string;
  avatarUrl: string | null;
  accounts: MusicAccountOptionDto[];
}> {
  let email = params.email?.trim() ?? '';
  let displayName = params.displayName?.trim() ?? '';
  let avatarUrl = params.avatarUrl ?? null;
  const accounts: MusicAccountOptionDto[] = [];

  if (params.idToken) {
    try {
      const res = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(params.idToken)}`
      );
      if (res.ok) {
        const obj = (await res.json()) as Record<string, string>;
        if (!params.googleClientId || obj.aud === params.googleClientId) {
          email = obj.email || email;
          displayName = obj.name || displayName;
          avatarUrl = obj.picture || avatarUrl;
        }
      }
    } catch {
      // ignore network failure
    }
  }

  if (params.accessToken) {
    try {
      const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${params.accessToken}` },
      });
      if (userRes.ok) {
        const obj = (await userRes.json()) as Record<string, string>;
        email = obj.email || email;
        displayName = obj.name || displayName;
        avatarUrl = obj.picture || avatarUrl;
      }
    } catch {
      // ignore
    }

    try {
      const ytRes = await fetch(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
        { headers: { Authorization: `Bearer ${params.accessToken}` } }
      );
      if (ytRes.ok) {
        const data = (await ytRes.json()) as {
          items?: Array<{
            id: string;
            snippet?: {
              title?: string;
              customUrl?: string;
              thumbnails?: { default?: { url?: string } };
            };
          }>;
        };
        data.items?.forEach((ch, idx) => {
          accounts.push({
            accountId: ch.id,
            channelTitle: ch.snippet?.title || 'Canal YouTube',
            handle: ch.snippet?.customUrl ?? null,
            avatarUrl: ch.snippet?.thumbnails?.default?.url ?? avatarUrl,
            isDefault: idx === 0,
            hasInnerTubeSession: false,
          });
        });
      }
    } catch {
      // ignore
    }
  }

  if (!email) email = 'demo@strackthat.app';
  if (!displayName) {
    const prefix = email.split('@')[0] || 'Usuario';
    displayName = prefix.charAt(0).toUpperCase() + prefix.slice(1);
  }

  return { email, displayName, avatarUrl, accounts };
}
