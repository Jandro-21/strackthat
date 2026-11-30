"""CLI entrypoint for Strackthat's native Spotify playlist exporter."""

from pathlib import Path
import typer
from rich.console import Console
from rich.prompt import Prompt
from rich.table import Table

from .exporter import StrackthatExporter
from .spotify_source import (
    create_spotify_client,
    fetch_playlist_tracks,
    fetch_user_playlists,
    load_playlist_from_csv,
)

app = typer.Typer(help="Exporta playlists de Spotify nativamente a YouTube Music / Strackthat.")
console = Console()


@app.command("from-spotify")
def export_from_spotify(
    backend_url: str = typer.Option("http://localhost:8080", help="URL del backend Kotlin de Strackthat"),
    session_token: str | None = typer.Option(None, envvar="STRACKTHAT_TOKEN", help="Bearer token de Strackthat"),
    ytmusic_auth: Path | None = typer.Option(None, help="Ruta opcional a browser.json / oauth.json de ytmusicapi"),
    report_out: Path = typer.Option(Path("export_report.json"), help="Archivo de salida del reporte"),
) -> None:
    """Conecta con tu cuenta de Spotify, te deja elegir playlists y las exporta a YT Music / Strackthat."""
    sp = create_spotify_client()
    raw_playlists = fetch_user_playlists(sp)
    if not raw_playlists:
        console.print("[yellow]No se encontraron playlists en tu cuenta de Spotify.[/yellow]")
        raise typer.Exit(code=0)

    table = Table(title="Tus Playlists de Spotify")
    table.add_column("#", style="bold cyan")
    table.add_column("Nombre", style="bold white")
    table.add_column("Canciones", justify="right")

    for idx, pl in enumerate(raw_playlists, start=1):
        table.add_row(str(idx), pl["name"], str(pl["tracks"]["total"]))
    console.print(table)

    selection = Prompt.ask(
        "Elige los números separados por coma (o 'all' para todas)",
        default="1",
    )
    if selection.strip().lower() == "all":
        chosen = raw_playlists
    else:
        indices = [int(x.strip()) - 1 for x in selection.split(",") if x.strip().isdigit()]
        chosen = [raw_playlists[i] for i in indices if 0 <= i < len(raw_playlists)]

    exporter = StrackthatExporter(
        backend_url=backend_url,
        session_token=session_token,
        ytmusic_auth_file=ytmusic_auth,
    )

    for pl in chosen:
        full_pl = fetch_playlist_tracks(sp, pl["id"], pl["name"], pl.get("description") or "")
        report = exporter.export_playlist(full_pl, report_path=report_out)
        console.print(
            f"[bold green]✓ {report.playlist_name}[/bold green]: "
            f"{report.matched_count}/{report.total_source_tracks} emparejadas "
            f"(YT Playlist: {report.yt_playlist_id or 'solo local Strackthat'})"
        )


@app.command("from-csv")
def export_from_csv(
    csv_file: Path = typer.Argument(..., exists=True, readable=True, help="CSV exportado de Spotify (p.ej. Exportify)"),
    name: str | None = typer.Option(None, help="Nombre de la playlist destino"),
    backend_url: str = typer.Option("http://localhost:8080", help="URL del backend Kotlin de Strackthat"),
    session_token: str | None = typer.Option(None, envvar="STRACKTHAT_TOKEN", help="Bearer token de Strackthat"),
    ytmusic_auth: Path | None = typer.Option(None, help="Ruta opcional a browser.json / oauth.json de ytmusicapi"),
    report_out: Path = typer.Option(Path("export_report.json"), help="Archivo de salida del reporte"),
) -> None:
    """Importa un archivo CSV de Spotify y crea la playlist en YouTube Music / Strackthat."""
    playlist = load_playlist_from_csv(csv_file, name=name)
    exporter = StrackthatExporter(
        backend_url=backend_url,
        session_token=session_token,
        ytmusic_auth_file=ytmusic_auth,
    )
    report = exporter.export_playlist(playlist, report_path=report_out)
    console.print(
        f"[bold green]✓ {report.playlist_name}[/bold green]: "
        f"{report.matched_count}/{report.total_source_tracks} emparejadas "
        f"(ID Strackthat: {report.created_playlist_id})"
    )


if __name__ == "__main__":
    app()
