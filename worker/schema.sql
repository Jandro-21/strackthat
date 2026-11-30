CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  active_account_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS music_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  channel_title TEXT NOT NULL,
  handle TEXT,
  avatar_url TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  yt_music_cookie TEXT,
  oauth_access_token TEXT,
  visitor_data TEXT,
  data_sync_id TEXT,
  auth_user TEXT,
  delegated_session_id TEXT
);

CREATE TABLE IF NOT EXISTS liked_tracks (
  user_id TEXT NOT NULL REFERENCES users(id),
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  album TEXT,
  duration_ms INTEGER NOT NULL,
  thumbnail_url TEXT NOT NULL,
  genre TEXT,
  liked_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, video_id)
);

CREATE TABLE IF NOT EXISTS swipe_history (
  user_id TEXT NOT NULL REFERENCES users(id),
  video_id TEXT NOT NULL,
  direction TEXT NOT NULL,
  genre TEXT,
  artist TEXT,
  swiped_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, video_id)
);

CREATE TABLE IF NOT EXISTS listening_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  genre TEXT,
  played_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  source TEXT NOT NULL,
  yt_playlist_id TEXT,
  cover_url TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id TEXT NOT NULL REFERENCES playlists(id),
  position INTEGER NOT NULL,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  album TEXT,
  duration_ms INTEGER NOT NULL,
  thumbnail_url TEXT NOT NULL,
  PRIMARY KEY (playlist_id, position)
);
