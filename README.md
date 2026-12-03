# Spotify Playlists – Cliente

Interfaz web en **React + Vite** para organizar tus playlists de Spotify de forma visual: abre varias playlists a la vez, arrastra canciones entre ellas, reordénalas y guarda todos los cambios de golpe.

Es el frontend de [spotifyOrg.Server](https://github.com/JPelegrin21/spotifyOrg.Server), que gestiona el login con Spotify y actúa de intermediario con su API.

## Funcionalidades

- **Login con Spotify** a través del backend (sesión por cookie, el cliente nunca ve los tokens).
- **Carrusel** con todas tus playlists.
- **Espacio de trabajo multi-playlist**: abre varias playlists en paneles lado a lado.
- **Drag & drop** de canciones entre playlists y dentro de la misma playlist para reordenar.
- Panel de **Canciones que te gustan** con resaltado de canciones y salto directo a una canción.
- **Listas virtualizadas** con `react-virtuoso` y scroll infinito: playlists de miles de canciones sin perder fluidez.
- **Cambios en lote**: cada movimiento se guarda como operación pendiente (añadir / quitar / reordenar) y se envían todas juntas al pulsar *Guardar cambios*.

## Ejecutar

Necesitas el backend arrancado (por defecto en `https://localhost:7227`).

```bash
npm install
npm run dev        # http://localhost:5173
```

La URL del backend se configura con la variable `VITE_API_BASE_URL` (archivo `.env.local`).

## Estructura

```
src/
  api/http.js          Cliente HTTP (fetch con credenciales) hacia el backend
  components/
    AuthGate.jsx       Comprueba la sesión y redirige al login de Spotify
    PlaylistCarousel   Carrusel de playlists
    PlaylistWorkspace  Paneles abiertos, operaciones pendientes y guardado
    PlaylistPanel      Lista virtualizada de canciones con drag & drop
    LikedSongsPanel    Canciones favoritas con paginación incremental
```

## Stack

React 18 · Vite · react-virtuoso · API Web de Spotify (vía backend propio)
