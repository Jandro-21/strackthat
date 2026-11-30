# Strackthat Spotify Exporter

Script en Python para exportar tus playlists de **Spotify** de forma nativa hacia **YouTube Music / Strackthat**.

## Instalación

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux / macOS:
source .venv/bin/activate

pip install -e ".[dev]"
```

## Uso

### Modo 1: Directo desde tu cuenta de Spotify (OAuth)
Configura `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` y `SPOTIFY_REDIRECT_URI` en `.env` y ejecuta:

```bash
strackthat-export from-spotify --backend-url http://localhost:8080
```

### Modo 2: Desde CSV exportado (Exportify / respaldo)
```bash
strackthat-export from-csv mi_playlist.csv --name "Mi Playlist Spotify" --backend-url http://localhost:8080
```
