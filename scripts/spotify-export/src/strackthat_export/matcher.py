"""Fuzzy matching utilities to pair Spotify tracks with YouTube Music candidates."""

from dataclasses import dataclass
from typing import Sequence
from rapidfuzz import fuzz


@dataclass(frozen=True)
class SourceTrack:
    title: str
    artist: str
    album: str | None = None
    duration_ms: int = 0
    isrc: str | None = None


@dataclass(frozen=True)
class YtCandidate:
    video_id: str
    title: str
    artist: str
    album: str | None = None
    duration_ms: int = 0
    thumbnail_url: str = ""


def normalize_text(value: str) -> str:
    cleaned = value.lower().strip()
    for token in ("(official video)", "(official audio)", "(lyrics)", "(feat.", "[official"):
        if token in cleaned:
            cleaned = cleaned.split(token)[0].strip()
    return " ".join(cleaned.split())


def score_candidate(source: SourceTrack, candidate: YtCandidate) -> float:
    """Returns a confidence score between 0.0 and 100.0."""
    title_score = fuzz.token_set_ratio(
        normalize_text(source.title),
        normalize_text(candidate.title),
    )
    artist_score = fuzz.token_set_ratio(
        normalize_text(source.artist),
        normalize_text(candidate.artist),
    )

    duration_bonus = 0.0
    if source.duration_ms > 0 and candidate.duration_ms > 0:
        diff_sec = abs(source.duration_ms - candidate.duration_ms) / 1000.0
        if diff_sec <= 3.0:
            duration_bonus = 10.0
        elif diff_sec <= 7.0:
            duration_bonus = 5.0
        elif diff_sec > 25.0:
            duration_bonus = -15.0

    weighted = (title_score * 0.55) + (artist_score * 0.45) + duration_bonus
    return max(0.0, min(100.0, weighted))


def pick_best_match(
    source: SourceTrack,
    candidates: Sequence[YtCandidate],
    min_score: float = 58.0,
) -> tuple[YtCandidate | None, float]:
    if not candidates:
        return None, 0.0

    best_cand: YtCandidate | None = None
    best_score = -1.0
    for cand in candidates:
        sc = score_candidate(source, cand)
        if sc > best_score:
            best_score = sc
            best_cand = cand

    if best_cand is None or best_score < min_score:
        return None, max(0.0, best_score)
    return best_cand, best_score
