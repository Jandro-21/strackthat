# Strackthat

Aplicación de música móvil inspirada en **YouTube Music**, **Metrolist**, **Spotify** y el modo **Swipe** de **Tinder**, construida con estética **neobrutalista** y fondos personalizables (**Negro** por defecto, **Blanco** y **Azul Oscuro**).

## Arquitectura del Monorepo

- `mobile/` — Frontend en **React Native + Expo** (TypeScript, `expo-router`, Reanimated, Gesture Handler, iconos SVG Lucide).
- `backend/` — Backend en **Kotlin + Ktor** con cliente **InnerTube** (estilo Metrolist), proxy de audio con soporte HTTP `Range` (para streaming en segundo plano y previews de 15s aleatorios), Mixes diarios, Auth con Google y persistencia SQLite/Exposed.
- `scripts/spotify-export/` — Script CLI en **Python** para exportar nativamente playlists de Spotify hacia YouTube Music / Strackthat mediante matching difuso + duración.

## Features Principales

- **Conexión YouTube Music (InnerTube):** Búsqueda, streams de audio, biblioteca, Mixes diarios personalizados por género/historial y sincronización de *Me gusta*.
- **Reproducción en segundo plano:** Motor de audio híbrido compatible con Expo Go (`expo-audio` / `expo-av`) y preparado para controles nativos en pantalla de bloqueo mediante Expo Development Build (`react-native-track-player`).
- **Modo Swipe (descubrimiento):** Tarjetas con carátula y preview aleatorio de **15 segundos** de cada canción. **Swipe a la izquierda (`←`) = Match** (se añade automáticamente a tu playlist *Me gusta*); **Swipe a la derecha (`→`) = Descartar**.
- **Mixes Diarios:** Recomendaciones dinámicas basadas en los géneros, artistas escuchados y matches del Swipe.
- **Auth con Google & Selector de Cuenta YT Music:** Inicio de sesión con Google OAuth + selección de canal/cuenta de YouTube Music y vinculación de sesión InnerTube (`SAPISID` / cookies o headers).
- **Exportación nativa desde Spotify (Python):** Convierte playlists de Spotify (via API OAuth o CSV de Exportify como fallback) a playlists de YouTube Music.
- **Estética Neobrutalista:** Bordes gruesos, sombras duras, tipografía audaz y 3 temas configurables (**Negro**, **Blanco**, **Azul Oscuro**).

## Arranque Rápido

### 1. Variables de entorno
```bash
cp .env.example .env
```

### 2. Backend Kotlin (Ktor)
```bash
cd backend
./gradlew run
```

### 3. App Móvil (Expo)
```bash
cd mobile
npm install
npx expo start
```

### 4. Exportador de Spotify (Python)
```bash
cd scripts/spotify-export
python -m venv .venv
# Windows: .venv\Scripts\activate | Linux/macOS: source .venv/bin/activate
pip install -e .
strackthat-export --help
```
