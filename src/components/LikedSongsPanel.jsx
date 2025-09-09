// components/LikedSongsPanel.jsx
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/http';
import PlaylistPanel from './PlaylistPanel';

export default function LikedSongsPanel() {
  const [tracks, setTracks] = useState([]);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(null);
  const [loading, setLoading] = useState(false);

  const limit = 50;
  const didInit = useRef(false);
  const canLoadMore = useMemo(() => total == null || tracks.length < total, [tracks.length, total]);

  // Normaliza el track para asegurar uri y estructura
  const normalize = (t) => {
    if (!t) return null;
    const uri = t.uri || (t.id ? `spotify:track:${t.id}` : undefined);
    return { ...t, uri };
  };

  async function loadMore() {
    setLoading(true);
    try {
      const data = await api.getLikedTracks({ limit, offset });
      const pageTracks = (data.items || [])
        .map((x) => normalize(x.track))
        .filter(Boolean);

      setTracks((prev) => [...prev, ...pageTracks]);
      setTotal(typeof data.total === 'number' ? data.total : total);
      setOffset((prev) => prev + limit);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (didInit.current) return;   // ← bloquea el segundo montaje de StrictMode
    didInit.current = true;
    loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Arrastre: adjuntamos payload útil para que otros paneles lo lean
  const handleDragStart = (track, ev) => {
    try {
      const payload = { type: 'track', uri: track.uri, track };
      ev.dataTransfer.setData('application/json', JSON.stringify(payload));
      ev.dataTransfer.setData('text/plain', track.uri); // fallback sencillo
      ev.dataTransfer.effectAllowed = 'copyMove';
      // si se mantiene Alt, algunos navegadores cambiarán el dropEffect a 'copy'
    } catch {}
  };

  const handleDragEnd = () => {};
  const handleDrop = () => {};     // no aceptamos drop en “Me gusta”
  const handleRemove = () => {};   // no permitimos “quitar” de Me Gusta desde aquí

  return (
    <div>
      <PlaylistPanel
        playlistId="liked"
        title="Tus me gusta"
        isLiked
        tracks={tracks}
        loading={loading && tracks.length === 0}
        onClose={() => {}}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDrop={handleDrop}
        onRemove={handleRemove}
      />

      {/* Botón cargar más (si hay) */}
      {canLoadMore && (
        <button
          className="btn small"
          onClick={loadMore}
          disabled={loading}
          style={{ marginTop: 8, width: '100%' }}
        >
          {loading ? 'Cargando…' : 'Cargar más'}
        </button>
      )}
    </div>
  );
}
