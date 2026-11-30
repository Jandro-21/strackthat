"""Exports matched tracks into Strackthat backend and/or directly into YouTube Music."""

import json
from dataclasses import asdict, dataclass
from pathlib import Path

import httpx
from rich.console import Console
from rich.progress import track as progress_track

from .matcher import SourceTrack, YtCandidate, pick_best_match
from .spotify_source import SpotifyPlaylist

console = Console()


@dataclass
class ExportReport:
    playlist_name: str
    total_source_tracks: int
    matched_count: int
    unmatched_tracks: list[dict[str, str]]
    created_playlist_id: str | None = None
    yt_playlist_id: str | None = None


class StrackthatExporter:
    def __init__(
        self,
        backend_url: str = "http://localhost:8080",
        session_token: str | None = None,
        ytmusic_auth_file: Path | None = None,
    ) -> None:
        self.backend_url = backend_url.rstrip("/")
        self.session_token = session_token
        self.ytmusic_auth_file = ytmusic_auth_file
        self.headers: dict[str, str] = {}
        if session_token:
            self.headers["Authorization"] = f"Bearer {session_token}"

    def search_candidates(self, client: httpx.Client, source: SourceTrack) -> list[YtCandidate]:
        query = f"{source.title} {source.artist}".strip()
        resp = client.get(
            f"{self.backend_url}/api/music/search",
            params={"q": query},
            headers=self.headers,
            timeout=20.0,
        )
        resp.raise_for_status()
        items = resp.json()
        return [
            YtCandidate(
                video_id=item["videoId"],
                title=item["title"],
                artist=item["artist"],
                album=item.get("album"),
                duration_ms=int(item.get("durationMs") or 0),
                thumbnail_url=item.get("thumbnailUrl") or "",
            )
            for item in items
        ]

    def export_playlist(
        self,
        playlist: SpotifyPlaylist,
        create_on_ytmusic: bool = True,
        report_path: Path | None = None,
    ) -> ExportReport:
        matched_payload: list[dict] = []
        unmatched: list[dict[str, str]] = []

        with httpx.Client() as client:
            for src in progress_track(playlist.tracks, description=f"Emparejando '{playlist.name}'"):
                try:
                    candidates = self.search_candidates(client, src)
                except Exception as exc:
                    unmatched.append({"title": src.title, "artist": src.artist, "reason": str(exc)})
                    continue

                best, score = pick_best_match(src, candidates)
                if best is None:
                    unmatched.append({
                        "title": src.title,
                        "artist": src.artist,
                        "reason": f"Sin coincidencia fiable (mejor score={score:.1f})",
                    })
                    continue

                matched_payload.append(
                    {
                        "videoId": best.video_id,
                        "title": best.title,
                        "artist": best.artist,
                        "album": best.album,
                        "durationMs": best.duration_ms,
                        "thumbnailUrl": best.thumbnail_url,
                    }
                )

            created_id: str | None = None
            yt_playlist_id: str | None = None

            if matched_payload:
                res = client.post(
                    f"{self.backend_url}/api/playlists/import",
                    headers=self.headers,
                    json={
                        "name": playlist.name,
                        "description": playlist.description or "Exported from Spotify via Strackthat",
                        "source": "SPOTIFY",
                        "createOnYtMusic": create_on_ytmusic,
                        "tracks": matched_payload,
                    },
                    timeout=30.0,
                )
                res.raise_for_status()
                body = res.json()
                created_id = body.get("id")
                yt_playlist_id = body.get("ytPlaylistId")

        # Optional direct ytmusicapi fallback if user supplied oauth/browser headers JSON
        if create_on_ytmusic and not yt_playlist_id and self.ytmusic_auth_file and self.ytmusic_auth_file.exists():
            from ytmusicapi import YTMusic

            ytm = YTMusic(str(self.ytmusic_auth_file))
            video_ids = [t["videoId"] for t in matched_payload]
            if video_ids:
                yt_playlist_id = ytm.create_playlist(
                    title=playlist.name,
                    description=playlist.description or "Exported from Spotify via Strackthat",
                    video_ids=video_ids,
                )

        report = ExportReport(
            playlist_name=playlist.name,
            total_source_tracks=len(playlist.tracks),
            matched_count=len(matched_payload),
            unmatched_tracks=unmatched,
            created_playlist_id=created_id,
            yt_playlist_id=yt_playlist_id,
        )

        if report_path:
            report_path.write_text(json.dumps(asdict(report), indent=2, ensure_ascii=False), encoding="utf-8")

        return report
