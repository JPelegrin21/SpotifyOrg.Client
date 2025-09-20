// components/LikedSongsPanel.jsx
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { api } from '../api/http';
import PlaylistPanel from './PlaylistPanel';

export default function LikedSongsPanel() {
  const [tracks, setTracks] = useState([]);
  const [offset, setOffset] = useState(0);

  // Totales (servidor base y visual con delta local)
  const [serverTotal, setServerTotal] = useState(null);
  const [visualTotal, setVisualTotal] = useState(null);

  // Flags de carga
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const limit = 50;
  const didInit = useRef(false);

  // Sets locales para no duplicar y no resucitar quitados
  const [removedUris] = useState(() => new Set());
  const [seenUris] = useState(() => new Set());

  const hasMore = useMemo(
    () => serverTotal == null || offset < serverTotal, // seguimos paginando mientras el servidor diga que quedan
    [offset, serverTotal]
  );

  const normalize = (t) => {
    if (!t) return null;
    const uri = t.uri || (t.id ? `spotify:track:${t.id}` : undefined);
    return { ...t, uri };
  };

  const filterNewPage = useCallback((arr) => {
    const out = [];
    for (const t of arr) {
      if (!t?.uri) continue;
      if (removedUris.has(t.uri)) continue;
      if (seenUris.has(t.uri)) continue;
      seenUris.add(t.uri);
      out.push(t);
    }
    return out;
  }, [removedUris, seenUris]);

  async function fetchPage({ isFirstPage = false } = {}) {
    if (isFirstPage ? loading : loadingMore) return;

    isFirstPage ? setLoading(true) : setLoadingMore(true);
    try {
      const data = await api.getLikedTracks({ limit, offset });

      if (typeof data.total === 'number' && serverTotal == null) {
        setServerTotal(data.total);
        setVisualTotal(data.total - removedUris.size);
      }

      const pageTracks = (data.items || [])
        .map((x) => normalize(x.track))
        .filter(Boolean);

      const filtered = filterNewPage(pageTracks);

      setTracks((prev) => (isFirstPage ? filtered : [...prev, ...filtered]));
      setOffset((prev) => prev + limit);
    } finally {
      isFirstPage ? setLoading(false) : setLoadingMore(false);
    }
  }

  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;
    fetchPage({ isFirstPage: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // DnD payload útil
  const handleDragStart = (track, ev) => {
    try {
      const payload = { type: 'track', uri: track.uri, track };
      ev.dataTransfer.setData('application/json', JSON.stringify(payload));
      ev.dataTransfer.setData('text/plain', track.uri);
      ev.dataTransfer.effectAllowed = 'copyMove';
    } catch { }
  };
  const handleDragEnd = () => { };
  const handleDrop = () => { };

  // Quitar local (no API): actualiza visualTotal y bloquea reaparición
  const handleRemove = (trackUri) => {
    if (!trackUri) return;
    removedUris.add(trackUri);
    setTracks(prev => prev.filter(t => t.uri !== trackUri));
    setVisualTotal(prev => (prev == null ? null : Math.max(0, prev - 1)));
    seenUris.add(trackUri); // evita reinsertarlo al paginar
  };

  return (
    <div>
      <PlaylistPanel
        playlistId="liked"
        title="Tus me gusta"
        isLiked
        tracks={tracks}
        totalCount={visualTotal ?? tracks.length}
        loading={loading && tracks.length === 0}
        loadingMore={loadingMore}
        hasMore={hasMore}
        onLoadMore={() => fetchPage({ isFirstPage: false })}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDrop={handleDrop}       // no aceptamos drop en “Me gusta”
        onRemove={handleRemove}
      // No pasamos onClose → el botón Cerrar NO aparece
      />

      {/* Botón fallback manual (opcional) */}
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
