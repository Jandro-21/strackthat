export interface Track {
  videoId: string;
  title: string;
  artist: string;
  album?: string | null;
  durationMs: number;
  thumbnailUrl: string;
  genre?: string | null;
  isLiked?: boolean;
}

export interface Mix {
  id: string;
  title: string;
  subtitle: string;
  genre: string;
  accentColor: string;
  coverUrl: string;
  tracks: Track[];
}

export interface SwipeCandidate {
  track: Track;
  previewStartMs: number;
  previewDurationMs: number;
  streamUrl: string;
  reason: string;
}

export type SwipeDirection = 'LEFT' | 'RIGHT';

export interface SwipeActionResponse {
  recorded: boolean;
  matched: boolean;
  syncedToYtMusic: boolean;
  message: string;
}

export interface MusicAccountOption {
  accountId: string;
  channelTitle: string;
  handle?: string | null;
  avatarUrl?: string | null;
  isDefault: boolean;
  hasInnerTubeSession: boolean;
}

export interface AuthResponse {
  sessionToken: string;
  userId: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  accounts: MusicAccountOption[];
  activeAccountId?: string | null;
}

export interface Playlist {
  id: string;
  title: string;
  description: string;
  source: string;
  ytPlaylistId?: string | null;
  trackCount: number;
  coverUrl?: string | null;
  tracks: Track[];
}
