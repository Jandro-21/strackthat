"""Reads Spotify playlists via Spotipy OAuth or CSV exports."""

import csv
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import spotipy
from spotipy.oauth2 import SpotifyOAuth

from .matcher import SourceTrack


@dataclass(frozen=True)
class SpotifyPlaylist:
    id: str
    name: str
    description: str
    tracks: list[SourceTrack]


def create_spotify_client() -> spotipy.Spotify:
    client_id = os.getenv("SPOTIFY_CLIENT_ID")
    client_secret = os.getenv("SPOTIFY_CLIENT_SECRET")
    redirect_uri = os.getenv("SPOTIFY_REDIRECT_URI", "http://127.0.0.1:8888/callback")
    if not client_id or not client_secret:
        raise RuntimeError(
            "Faltan SPOTIFY_CLIENT_ID y SPOTIFY_CLIENT_SECRET en el entorno (.env)."
        )
    scope = "playlist-read-private playlist-read-collaborative user-library-read"
    return spotipy.Spotify(
        auth_manager=SpotifyOAuth(
            client_id=client_id,
            client_secret=client_secret,
            redirect_uri=redirect_uri,
            scope=scope,
        )
    )


def fetch_user_playlists(sp: spotipy.Spotify) -> list[dict[str, Any]]:
    playlists: list[dict[str, Any]] = []
    results = sp.current_user_playlists(limit=50)
    while results:
        playlists.extend(results.get("items", []))
        results = sp.next(results) if results.get("next") else None
    return playlists


def fetch_playlist_tracks(sp: spotipy.Spotify, playlist_id: str, name: str, description: str = "") -> SpotifyPlaylist:
    tracks: list[SourceTrack] = []
    results = sp.playlist_items(playlist_id, additional_types=("track",), limit=100)
    while results:
        for item in results.get("items", []):
            track = item.get("track")
            if not track or not track.get("name"):
                continue
            artists = ", ".join(a["name"] for a in track.get("artists", []) if a.get("name"))
            external_ids = track.get("external_ids") or {}
            tracks.append(
                SourceTrack(
                    title=track["name"],
                    artist=artists or "Unknown",
                    album=(track.get("album") or {}).get("name"),
                    duration_ms=int(track.get("duration_ms") or 0),
                    isrc=external_ids.get("isrc"),
                )
            )
        results = sp.next(results) if results.get("next") else None

    return SpotifyPlaylist(
        id=playlist_id,
        name=name,
        description=description,
        tracks=tracks,
    )


def load_playlist_from_csv(csv_path: Path, name: str | None = None) -> SpotifyPlaylist:
    """Parses standard Exportify or generic Spotify CSV (Track Name, Artist Name(s), Album Name, Duration (ms))."""
    tracks: list[SourceTrack] = []
    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            title = (row.get("Track Name") or row.get("title") or row.get("Title") or "").strip()
            artist = (
                row.get("Artist Name(s)")
                or row.get("Artist Name")
                or row.get("artist")
                or row.get("Artist")
                or ""
            ).strip()
            if not title:
                continue
            album = (row.get("Album Name") or row.get("album") or "").strip() or None
            raw_duration = row.get("Duration (ms)") or row.get("duration_ms") or "0"
            try:
                duration_ms = int(float(raw_duration))
            except ValueError:
                duration_ms = 0
            tracks.append(
                SourceTrack(
                    title=title,
                    artist=artist or "Unknown",
                    album=album,
                    duration_ms=duration_ms,
                    isrc=row.get("ISRC") or None,
                )
            )

    return SpotifyPlaylist(
        id=csv_path.stem,
        name=name or csv_path.stem,
        description="Exportada desde CSV hacia Strackthat",
        tracks=tracks,
    )
