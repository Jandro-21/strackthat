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

## Autenticación contra el API de Strackthat

Desde la política de **cuentas únicas** (login solo con Google verificado), la
búsqueda (`/api/music/search`) sigue siendo pública, pero importar playlists
(`/api/playlists/import`) exige un token de sesión Bearer. Pásalo mediante la
variable `STRACKTHAT_TOKEN` (o la opción `--session-token`):

```bash
# Windows PowerShell
$env:STRACKTHAT_TOKEN = "<tu-token-de-sesion>"
# bash
export STRACKTHAT_TOKEN="<tu-token-de-sesion>"
```

Sin token, la importación responderá `401 Unauthorized`. El token caduca a los
30 días; vuelve a generarlo iniciando sesión en la app con Google.
