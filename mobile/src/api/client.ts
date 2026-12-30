import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  AuthResponse,
  Mix,
  MusicAccountOption,
  Playlist,
  SwipeActionResponse,
  SwipeCandidate,
  SwipeDirection,
  Track,
} from '../types/music';

/**
 * Error tipado para respuestas 401: el cliente ya ha limpiado la sesión local
 * (useAuthStore.logout()) y la UI debe invitar a iniciar sesión de nuevo con
 * Google OAuth. Usa `instanceof AuthError` para distinguir "sesión expirada".
 */
export class AuthError extends Error {
  readonly status = 401;
  /** Mensaje crudo del backend, si lo había (para depuración). */
  readonly detail?: string;

  constructor(
    message = 'Sesión expirada o no válida. Vuelve a iniciar sesión con Google.',
    detail?: string
  ) {
    super(message);
    this.name = 'AuthError';
    this.detail = detail;
  }
}

const LOCAL_DEV_HOSTNAMES = new Set(['localhost', '127.0.0.1']);

/**
 * Exige https:// para la URL del API salvo hosts locales de desarrollo,
 * para no viajar con el Bearer token de sesión en texto claro por la red.
 */
function assertSecureApiUrl(baseUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`URL de API inválida: "${baseUrl}"`);
  }
  if (parsed.protocol !== 'https:' && !LOCAL_DEV_HOSTNAMES.has(parsed.hostname)) {
    throw new Error(
      `apiUrl debe usar https:// (salvo localhost/127.0.0.1 en desarrollo). Recibido: "${baseUrl}"`
    );
  }
}

function extractErrorMessage(text: string): string | undefined {
  if (!text) return undefined;
  try {
    const parsed = JSON.parse(text) as { error?: unknown; message?: unknown };
    if (typeof parsed.error === 'string' && parsed.error) return parsed.error;
    if (typeof parsed.message === 'string' && parsed.message) return parsed.message;
  } catch {
    // Respuesta no JSON: se usa el texto tal cual.
  }
  return text;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const baseUrl = useSettingsStore.getState().apiUrl;
  assertSecureApiUrl(baseUrl);
  const token = useAuthStore.getState().sessionToken;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${baseUrl}${path}`, { ...init, headers });
  if (res.status === 401) {
    // Manejo global de 401: sesión inválida/expirada → limpiar estado local
    // (SecureStore + AsyncStorage) y lanzar un error tipado para la UI.
    const errText = await res.text().catch(() => '');
    await useAuthStore.getState().logout();
    throw new AuthError(undefined, extractErrorMessage(errText));
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(extractErrorMessage(errText) || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export const strackthatApi = {
  getStreamUrl(videoId: string): string {
    const baseUrl = useSettingsStore.getState().apiUrl;
    return `${baseUrl}/api/stream/audio/${videoId}`;
  },

  authWithGoogle(payload: {
    idToken?: string;
    accessToken?: string;
    email?: string;
    displayName?: string;
    avatarUrl?: string;
  }): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  selectAccount(
    accountId: string,
    ytMusicCookie?: string,
    sessionMeta?: {
      visitorData?: string;
      dataSyncId?: string;
      authUser?: string;
      delegatedSessionId?: string;
    }
  ): Promise<{ activeAccountId: string | null; accounts: MusicAccountOption[] }> {
    return request('/api/auth/select-account', {
      method: 'POST',
      body: JSON.stringify({ accountId, ytMusicCookie, ...sessionMeta }),
    });
  },

  /**
   * Vincula la cookie de YouTube Music a la sesión actual.
   * El Bearer token se adjunta automáticamente desde el store (la sesión ya
   * debe existir; el backend responde 401 si falta o no es válida).
   */
  linkYtMusicCookie(
    cookie: string,
    accountId?: string,
    sessionMeta?: {
      visitorData?: string;
      dataSyncId?: string;
      authUser?: string;
      delegatedSessionId?: string;
    }
  ): Promise<{
    linked: boolean;
    email?: string;
    displayName?: string;
    avatarUrl?: string | null;
    accounts?: MusicAccountOption[];
    activeAccountId?: string | null;
  }> {
    return request('/api/auth/ytmusic-cookie', {
      method: 'POST',
      body: JSON.stringify({ cookie, accountId, ...sessionMeta }),
    });
  },

  getDailyMixes(): Promise<Mix[]> {
    return request<Mix[]>('/api/music/mixes');
  },

  searchSongs(query: string): Promise<Track[]> {
    return request<Track[]>(`/api/music/search?q=${encodeURIComponent(query)}`);
  },

  getLikedTracks(): Promise<Track[]> {
    return request<Track[]>('/api/music/liked');
  },

  likeTrack(track: Track): Promise<{ liked: boolean; syncedToYtMusic: boolean }> {
    return request('/api/music/like', {
      method: 'POST',
      body: JSON.stringify({ videoId: track.videoId, track }),
    });
  },

  unlikeTrack(videoId: string): Promise<{ unliked: boolean; syncedToYtMusic: boolean }> {
    return request('/api/music/unlike', {
      method: 'POST',
      body: JSON.stringify({ videoId }),
    });
  },

  recordPlay(track: Track): Promise<{ recorded: boolean }> {
    return request('/api/music/history', {
      method: 'POST',
      body: JSON.stringify(track),
    });
  },

  getSwipeDeck(limit = 15, genre?: string): Promise<SwipeCandidate[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (genre) params.set('genre', genre);
    return request<SwipeCandidate[]>(`/api/swipe/deck?${params.toString()}`);
  },

  sendSwipeAction(
    videoId: string,
    direction: SwipeDirection,
    track?: Track
  ): Promise<SwipeActionResponse> {
    return request<SwipeActionResponse>('/api/swipe/action', {
      method: 'POST',
      body: JSON.stringify({ videoId, direction, track }),
    });
  },

  getPlaylists(): Promise<Playlist[]> {
    return request<Playlist[]>('/api/playlists');
  },

  getPlaylistTracks(playlistId: string): Promise<Track[]> {
    return request<Track[]>(`/api/playlists/${encodeURIComponent(playlistId)}/tracks`);
  },

  exportPlaylistToYtMusic(playlistId: string): Promise<Playlist> {
    return request<Playlist>(`/api/playlists/${encodeURIComponent(playlistId)}/export`, {
      method: 'POST',
    });
  },
};
