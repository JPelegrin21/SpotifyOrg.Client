// components/LikedSongsPanel.jsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const tracksRef = useRef([]);
  useEffect(() => { tracksRef.current = tracks; }, [tracks]);

  // Sets locales para no duplicar y no resucitar quitados
  const [removedUris] = useState(() => new Set());
  const [seenUris] = useState(() => new Set());

  const hasMore = useMemo(
    () => serverTotal == null || offset < serverTotal,
    [offset, serverTotal]
  );

  // Selección / highlight y focus programático
  const [highlightUris, setHighlightUris] = useState(new Set());
  const [selectedUri, setSelectedUri] = useState(null);
  const [focusUri, setFocusUri] = useState(null);
  const [focusReqKey, setFocusReqKey] = useState(0);
  const [focusIndex, setFocusIndex] = useState(null);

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

  // DnD payload útil hacia otros paneles
  const handleDragStart = (track, ev) => {
    try {
      const payload = { type: 'track', fromPlaylistId: 'liked', uri: track.uri, track };
      ev.dataTransfer.setData('application/json', JSON.stringify(payload));
      ev.dataTransfer.setData('text/plain', track.uri);
      ev.dataTransfer.effectAllowed = 'copyMove';
    } catch { }
  };
  const handleDragEnd = () => { };

  // Permitir drop desde Workspace → añade a liked localmente
  const handleDragOver = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; };

  const handleDrop = (e) => {
    e.preventDefault();
    try {
      const json = e.dataTransfer.getData('application/json');
      const data = json ? JSON.parse(json) : null;
      const uri = data?.uri || e.dataTransfer.getData('text/plain');
      if (!uri) return;

      if (tracksRef.current.some(t => t.uri === uri)) return;

      const track = data?.track || { uri };
      const norm = { ...track, uri: track.uri || uri };

      setTracks(prev => [norm, ...prev]);
      setVisualTotal(prev => (prev == null ? null : prev + 1));

      seenUris.add(norm.uri);
      removedUris.delete(norm.uri);
    } catch { }
  };

  // Quitar local (no API)
  const handleRemove = (trackUri) => {
    if (!trackUri) return;
    removedUris.add(trackUri);
    setTracks(prev => prev.filter(t => t.uri !== trackUri));
    setVisualTotal(prev => (prev == null ? null : Math.max(0, prev - 1)));
    seenUris.add(trackUri);
  };

  // Context menu: reusa el mismo evento global que escucha PlaylistWorkspace
  const onContextMenuTrack = (track, e) => {
    e.preventDefault();
    try {
      const detail = { uri: track?.uri, clientX: e.clientX, clientY: e.clientY, fromPlId: 'liked' };
      window.dispatchEvent(new CustomEvent('track-contextmenu', { detail }));
    } catch { }
  };

  // “Revelar”: calcula índice y fuerza highlight + scroll
  const revealAndScroll = (uri) => {
    if (!uri) return;
    const found = tracksRef.current.some(t => t.uri === uri);
    if (!found) return; // si no está paginada aún, el Workspace hará fetch y re-intentará allí

    const idx = tracksRef.current.findIndex(t => t.uri === uri);
    setSelectedUri(uri);
    setHighlightUris(new Set([uri]));
    setFocusUri(uri);
    setFocusIndex(idx);         // 👈 índice real
    setFocusReqKey(Date.now()); // fallback por URI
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
        onDrop={handleDrop}
        onRemove={handleRemove}
        onContextMenuTrack={onContextMenuTrack}
        highlightUris={highlightUris}
        // focus
        focusUri={focusUri}
        focusReqKey={focusReqKey}
        focusIndex={focusIndex}
        // Para aceptar drops desde Workspace
        containerProps={{ onDragOver: handleDragOver, onDrop: handleDrop }}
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
