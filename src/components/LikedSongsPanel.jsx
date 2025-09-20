// components/LikedSongsPanel.jsx
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/http';
import PlaylistPanel from './PlaylistPanel';

export default function LikedSongsPanel() {
  const [tracks, setTracks] = useState([]);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(null);

  // loading: primera página; loadingMore: páginas siguientes
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const limit = 50; // Spotify para liked suele ir con 50
  const didInit = useRef(false);

  const hasMore = useMemo(
    () => total == null || tracks.length < total,
    [tracks.length, total]
  );

  // Normaliza el track para asegurar uri y estructura
  const normalize = (t) => {
    if (!t) return null;
    const uri = t.uri || (t.id ? `spotify:track:${t.id}` : undefined);
    return { ...t, uri };
  };

  // Carga de una página (reutilizable para 1ª y siguientes)
  async function fetchPage({ isFirstPage = false } = {}) {
    // Evita concurrencia
    if (isFirstPage ? loading : loadingMore) return;

    isFirstPage ? setLoading(true) : setLoadingMore(true);
    try {
      const data = await api.getLikedTracks({ limit, offset });
      const pageTracks = (data.items || [])
        .map((x) => normalize(x.track))
        .filter(Boolean);

      setTracks((prev) => (isFirstPage ? pageTracks : [...prev, ...pageTracks]));
      if (typeof data.total === 'number') setTotal(data.total);

      setOffset((prev) => prev + limit);
    } finally {
      isFirstPage ? setLoading(false) : setLoadingMore(false);
    }
  }

  // 1ª carga
  useEffect(() => {
    if (didInit.current) return; // ← bloquea el segundo montaje de StrictMode
    didInit.current = true;
    fetchPage({ isFirstPage: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handlers DnD (idénticos a tu versión, con payload útil)
  const handleDragStart = (track, ev) => {
    try {
      const payload = { type: 'track', uri: track.uri, track };
      ev.dataTransfer.setData('application/json', JSON.stringify(payload));
      ev.dataTransfer.setData('text/plain', track.uri);
      ev.dataTransfer.effectAllowed = 'copyMove';
    } catch {}
  };

  const handleDragEnd = () => {};
  const handleDrop = () => {};   // no aceptamos drop en “Me gusta”
  const handleRemove = () => {}; // no permitimos “quitar” desde aquí

  return (
    <div>
      <PlaylistPanel
        playlistId="liked"
        title="Tus me gusta"
        isLiked
        tracks={tracks}
        totalCount={total ?? tracks.length}
        loading={loading && tracks.length === 0}
        loadingMore={loadingMore}
        hasMore={hasMore}
        onLoadMore={() => fetchPage({ isFirstPage: false })}
        onClose={() => {}}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDrop={handleDrop}
        onRemove={handleRemove}
        // Opcional: puedes ajustar estas props del panel virtualizado
        // rowHeight={56}
        // viewportHeight={460}
        // prefetchThreshold={5}
      />

      {/* Botón fallback “Cargar más” por si alguien prefiere click manual */}
      {hasMore && (
        <button
          className="btn small"
          onClick={() => fetchPage({ isFirstPage: false })}
          disabled={loadingMore}
          style={{ marginTop: 8, width: '100%' }}
        >
          {loadingMore ? 'Cargando…' : 'Cargar más'}
        </button>
      )}
    </div>
  );
}
