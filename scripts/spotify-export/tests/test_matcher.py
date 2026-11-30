from pathlib import Path
from strackthat_export.matcher import SourceTrack, YtCandidate, pick_best_match
from strackthat_export.spotify_source import load_playlist_from_csv


def test_pick_best_match_prefers_exact_artist_and_duration():
    src = SourceTrack(title="Blinding Lights", artist="The Weeknd", duration_ms=200_000)
    candidates = [
        YtCandidate("wrong1", "Blinding Lights (Cover)", "Piano Tribute", duration_ms=240_000),
        YtCandidate("best1", "Blinding Lights (Official Audio)", "The Weeknd", duration_ms=201_000),
    ]
    match, score = pick_best_match(src, candidates)
    assert match is not None
    assert match.video_id == "best1"
    assert score >= 85.0


def test_load_playlist_from_csv(tmp_path: Path):
    csv_file = tmp_path / "rock.csv"
    csv_file.write_text(
        "Track Name,Artist Name(s),Album Name,Duration (ms)\n"
        "Creep,Radiohead,Pablo Honey,238640\n",
        encoding="utf-8",
    )
    pl = load_playlist_from_csv(csv_file, name="Rock 90s")
    assert pl.name == "Rock 90s"
    assert len(pl.tracks) == 1
    assert pl.tracks[0].title == "Creep"
    assert pl.tracks[0].duration_ms == 238640
