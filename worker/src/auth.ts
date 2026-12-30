import { MusicAccountOptionDto } from './types';

/**
 * Typed authentication failure. Routes translate this into an HTTP response:
 * 401 for missing/invalid credentials, or the given status for server-side
 * auth misconfiguration (e.g. missing GOOGLE_CLIENT_ID).
 */
export class AuthError extends Error {
  readonly status: 401 | 500;

  constructor(message: string, status: 401 | 500 = 401) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

/** Session tokens are valid for 30 days. */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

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

/**
 * Signs a session token. Payload format: `userId:issuedAt:exp` (epoch ms),
 * where exp = now + 30 days. Signature: HMAC-SHA256 over the base64url payload.
 */
export async function signSessionToken(userId: string, secret: string): Promise<string> {
  const issuedAt = Date.now();
  const exp = issuedAt + SESSION_TTL_MS;
  const payloadBytes = new TextEncoder().encode(`${userId}:${issuedAt}:${exp}`);
  const payload = toBase64Url(payloadBytes);
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return `${payload}.${toBase64Url(new Uint8Array(sig))}`;
}

/**
 * Verifies a session token from the Authorization header. Checks the HMAC via
 * crypto.subtle.verify (constant-time comparison) and that `exp` is in the
 * future. Returns the userId, or null when the token is missing, malformed,
 * tampered with, or expired.
 */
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
    const parts = decoded.split(':');
    const userId = parts[0];
    const expRaw = parts[parts.length - 1];
    if (!userId || !expRaw) return null;
    const exp = Number(expRaw);
    if (!Number.isFinite(exp) || exp <= Date.now()) return null;
    return userId;
  } catch {
    return null;
  }
}

export interface GoogleProfile {
  email: string;
  displayName: string;
  avatarUrl: string | null;
  accounts: MusicAccountOptionDto[];
}

/**
 * Verifies a Google idToken against Google's tokeninfo endpoint and returns
 * the user identity sourced ONLY from the verified token.
 *
 * Fails closed: a missing/unverifiable idToken, a missing GOOGLE_CLIENT_ID,
 * an `aud` that does not match our client, a foreign `iss`, or an expired
 * token all throw AuthError. `accessToken`, when provided, is used only to
 * enumerate YouTube channels for the multi-account selector — it is never an
 * identity source.
 */
export async function resolveGoogleProfile(params: {
  idToken?: string;
  accessToken?: string;
  googleClientId?: string;
}): Promise<GoogleProfile> {
  const idToken = params.idToken?.trim();
  if (!idToken) {
    throw new AuthError('Valid Google idToken required');
  }

  const googleClientId = params.googleClientId?.trim();
  if (!googleClientId) {
    // Fail closed: never accept tokens whose audience we cannot verify.
    throw new AuthError('Server auth not configured (GOOGLE_CLIENT_ID missing)', 500);
  }

  let tokenInfo: Record<string, string>;
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
    );
    if (!res.ok) {
      throw new AuthError('Valid Google idToken required');
    }
    tokenInfo = (await res.json()) as Record<string, string>;
  } catch (err) {
    if (err instanceof AuthError) throw err;
    // Network failure or malformed response: treat as invalid token.
    throw new AuthError('Valid Google idToken required');
  }

  // Audience must match our OAuth client.
  if (tokenInfo.aud !== googleClientId) {
    throw new AuthError('Valid Google idToken required');
  }
  // Issuer must be Google.
  const iss = tokenInfo.iss;
  if (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') {
    throw new AuthError('Valid Google idToken required');
  }
  // Token must not be expired (tokeninfo returns `exp` in seconds).
  const expSec = Number(tokenInfo.exp);
  if (!Number.isFinite(expSec) || expSec * 1000 <= Date.now()) {
    throw new AuthError('Valid Google idToken required');
  }

  const email = tokenInfo.email?.trim() ?? '';
  if (!email) {
    // Without a verified email we cannot establish a unique account.
    throw new AuthError('Valid Google idToken required');
  }

  // Identity comes exclusively from the verified token above.
  const emailPrefix = email.split('@')[0] || 'Usuario';
  const displayName =
    tokenInfo.name?.trim() || emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1);
  const avatarUrl = tokenInfo.picture ?? null;

  const accounts: MusicAccountOptionDto[] = [];

  // The accessToken only powers the YouTube channel selector (multi-account);
  // it is never used to derive or override the user identity.
  if (params.accessToken) {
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
      // Channel enumeration is best-effort; identity is already established.
    }
  }

  return { email, displayName, avatarUrl, accounts };
}