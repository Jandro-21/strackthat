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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const baseUrl = useSettingsStore.getState().apiUrl;
  const token = useAuthStore.getState().sessionToken;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${baseUrl}${path}`, { ...init, headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `HTTP ${res.status}`);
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

  linkYtMusicCookie(
    cookie: string,
    accountId?: string,
    sessionMeta?: {
      visitorData?: string;
      dataSyncId?: string;
      authUser?: string;
      delegatedSessionId?: string;
    },
    sessionToken?: string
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
      headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : undefined,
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
