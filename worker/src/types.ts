export interface WorkerBindings {
  DB: D1Database;
  /** HMAC key for session tokens. Required: requests fail closed when missing. */
  SESSION_SECRET?: string;
  /** Expected `aud` of Google idTokens. Required for Google login. */
  GOOGLE_CLIENT_ID?: string;
  /** Comma-separated list of origins allowed for cross-origin requests. */
  ALLOWED_ORIGINS?: string;
}

export interface TrackDto {
  videoId: string;
  title: string;
  artist: string;
  album?: string | null;
  durationMs: number;
  thumbnailUrl: string;
  genre?: string | null;
  isLiked?: boolean;
}

export interface MixDto {
  id: string;
  title: string;
  subtitle: string;
  genre: string;
  accentColor: string;
  coverUrl: string;
  tracks: TrackDto[];
}

export interface SwipeCandidateDto {
  track: TrackDto;
  previewStartMs: number;
  previewDurationMs: number;
  streamUrl: string;
  reason: string;
}

export type SwipeDirection = 'LEFT' | 'RIGHT';

export interface MusicAccountOptionDto {
  accountId: string;
  channelTitle: string;
  handle?: string | null;
  avatarUrl?: string | null;
  isDefault: boolean;
  hasInnerTubeSession: boolean;
}

export interface PlaylistDto {
  id: string;
  title: string;
  description: string;
  source: string;
  ytPlaylistId?: string | null;
  trackCount: number;
  coverUrl?: string | null;
  tracks: TrackDto[];
}
