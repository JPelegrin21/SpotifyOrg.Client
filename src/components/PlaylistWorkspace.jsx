import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import PlaylistPanel from './PlaylistPanel';
import SaveBar from './SaveBar';

const clone = (x) => JSON.parse(JSON.stringify(x));
const PAGE_SIZE = 100; // Spotify permite 100 máx

export default function PlaylistWorkspace({ openRequest, likedIds = new Set(), onNeedTracks, onSave }) {
  const [openIds, setOpenIds] = useState([]);
  const [metaById, setMetaById] = useState({});
  const [tracksByPl, setTracksByPl] = useState({});
  const [pagingByPl, setPagingByPl] = useState({}); // { [id]: { total, offset, limit, hasMore, loadingMore } }
  const [dirtyOps, setDirtyOps] = useState({});
  const [loadingPl, setLoadingPl] = useState({});
  const [saving, setSaving] = useState(false);

  const [copyMode, setCopyMode] = useState(false);
  const [copyOnceActive, setCopyOnceActive] = useState(false);
  const lastDrag = useRef(null);

  const isDirty = useMemo(() => Object.values(dirtyOps).some(arr => arr?.length), [dirtyOps]);

  const openPlaylist = useCallback(async (playlist) => {
    if (!playlist?.id) return;
    const id = playlist.id;
    setOpenIds(ids => (ids.includes(id) ? ids : [...ids, id]));
    setMetaById(m => ({ ...m, [id]: { name: playlist.name, images: playlist.images } }));

    if (!tracksByPl[id] && !loadingPl[id]) {
      setLoadingPl(s => ({ ...s, [id]: true }));
      try {
        const page = await onNeedTracks(id, { limit: PAGE_SIZE, offset: 0 });
        setTracksByPl(prev => ({ ...prev, [id]: page.tracks || [] }));
        setPagingByPl(prev => ({
          ...prev,
          [id]: {
            total: page.total ?? (page.tracks?.length ?? 0),
            offset: (page.offset ?? 0) + (page.limit ?? PAGE_SIZE),
            limit: page.limit ?? PAGE_SIZE,
            hasMore: !!page.hasMore,
            loadingMore: false,
          }
        }));
      } finally {
        setLoadingPl(s => ({ ...s, [id]: false }));
      }
    }
  }, [tracksByPl, loadingPl, onNeedTracks]);

  const closePanel = (id) => setOpenIds(ids => ids.filter(x => x !== id));

  // ===== Scroll infinito / cargar más =====
  const handleLoadMore = useCallback(async (playlistId) => {
    const page = pagingByPl[playlistId];
    if (!page?.hasMore || page.loadingMore) return;

    setPagingByPl(prev => ({ ...prev, [playlistId]: { ...prev[playlistId], loadingMore: true } }));
    try {
      const { offset = 0, limit = PAGE_SIZE } = page;
      const next = await onNeedTracks(playlistId, { limit, offset });
      setTracksByPl(prev => ({
        ...prev,
        [playlistId]: [...(prev[playlistId] || []), ...(next.tracks || [])]
      }));
      setPagingByPl(prev => ({
        ...prev,
        [playlistId]: {
          total: next.total ?? prev[playlistId].total,
          offset: (next.offset ?? offset) + (next.limit ?? limit),
          limit: next.limit ?? limit,
          hasMore: !!next.hasMore,
          loadingMore: false,
        }
      }));
    } catch (e) {
      // En error, soltamos el flag de loadingMore
      setPagingByPl(prev => ({ ...prev, [playlistId]: { ...prev[playlistId], loadingMore: false } }));
      console.error(e);
    }
  }, [pagingByPl, onNeedTracks]);

  // ===== Drag & Drop (igual que antes) =====
  const handleDragStart = (playlistId, track, ev) => {
    const copyOnce = !!ev?.altKey;
    setCopyOnceActive(copyOnce);
    lastDrag.current = { playlistId, track, copyOnce };
  };

  const handleDragEnd = () => {
    setCopyOnceActive(false);
    lastDrag.current = null;
  };

  const handleDrop = (toPlaylistId, toIndex) => {
    const drag = lastDrag.current;
    if (!drag) return;
    const { playlistId: fromId, track, copyOnce } = drag;
    if (!track || !fromId || !toPlaylistId) return;

    const isCopy = likedIds.has(fromId) || copyMode || copyOnce;

    setTracksByPl(prev => {
      const next = clone(prev);

      if (!isCopy) {
        const fromList = next[fromId] || [];
        const idx = fromList.findIndex(t => t.uri === track.uri);
        if (idx >= 0) fromList.splice(idx, 1);
        next[fromId] = fromList;
      }

      const toList = next[toPlaylistId] || [];
      const insertAt = Math.max(0, Math.min(toIndex ?? toList.length, toList.length));
      if (!(isCopy && toPlaylistId === fromId)) {
        toList.splice(insertAt, 0, track);
      }
      next[toPlaylistId] = toList;

      return next;
    });

    setDirtyOps(prev => {
      const next = clone(prev);
      next[toPlaylistId] = next[toPlaylistId] || [];

      if (fromId === toPlaylistId) {
        if (!isCopy) {
          next[toPlaylistId].push({ type: 'reorder', trackUri: track.uri, toIndex });
        }
      } else {
        if (!isCopy) {
          next[fromId] = next[fromId] || [];
          next[fromId].push({ type: 'remove', trackUri: track.uri });
          // si quieres reflejar el “total” visual de origen:
          setPagingByPl(p => ({
            ...p,
            [fromId]: p[fromId] ? { ...p[fromId], total: Math.max(0, (p[fromId].total ?? 0) - 1) } : p[fromId]
          }));
        }
        next[toPlaylistId].push({ type: 'add', trackUri: track.uri, toIndex });
        // reflejar total en destino si es copia o move:
        setPagingByPl(p => ({
          ...p,
          [toPlaylistId]: p[toPlaylistId]
            ? { ...p[toPlaylistId], total: (p[toPlaylistId].total ?? 0) + 1 }
            : p[toPlaylistId]
        }));
      }
      return next;
    });

    handleDragEnd();
  };

  const handleRemove = (playlistId, trackUri) => {
    setTracksByPl(prev => {
      const next = clone(prev);
      next[playlistId] = (next[playlistId] || []).filter(t => t.uri !== trackUri);
      return next;
    });
    setDirtyOps(prev => {
      const next = clone(prev);
      next[playlistId] = next[playlistId] || [];
      next[playlistId].push({ type: 'remove', trackUri });
      return next;
    });
    // refleja total visual
    setPagingByPl(prev => ({
      ...prev,
      [playlistId]: prev[playlistId]
        ? { ...prev[playlistId], total: Math.max(0, (prev[playlistId].total ?? 0) - 1) }
        : prev[playlistId]
    }));
  };

  const handleSave = async () => {
    if (!isDirty || saving) return;
    setSaving(true);
    try {
      await onSave(dirtyOps);
      setDirtyOps({});
    } finally {
      setSaving(false);
    }
  };

  const isCopyingUX = copyMode || copyOnceActive;

  useEffect(() => {
    if (openRequest?.id) {
      openPlaylist(openRequest);
    }
  }, [openRequest?.reqKey, openPlaylist]);

  return (
    <div style={{ marginTop: 16 }}>
      {/* Controles superiores */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
        <label style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={copyMode}
            onChange={e => setCopyMode(e.target.checked)}
          />
          Copiar en lugar de mover
        </label>
        <span style={{ fontSize: 12, opacity: .7 }}>
          Consejo: mantén <kbd>Alt</kbd> al empezar a arrastrar para copiar solo ese movimiento.
        </span>

        {isCopyingUX && (
          <span style={badgeStyles.copyBadge} title="Modo copia activo">
            ⧉ Copiando
          </span>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.min(openIds.length || 1, 4)}, minmax(260px, 1fr))`,
          gap: 12,
          alignItems: 'start',
          cursor: isCopyingUX ? 'copy' : 'default',
        }}
      >
        {openIds.map((id) => {
          const meta = metaById[id] || {};
          const isLiked = likedIds.has(id);
          const page = pagingByPl[id] || {};
          return (
            <PlaylistPanel
              key={id}
              playlistId={id}
              title={meta.name || `Playlist ${id}`}
              isLiked={isLiked}
              loading={!!loadingPl[id]}
              tracks={tracksByPl[id] || []}
              totalCount={page.total ?? (tracksByPl[id]?.length ?? 0)}
              loadingMore={!!page.loadingMore}
              hasMore={!!page.hasMore}
              onClose={() => closePanel(id)}
              onDragStart={(track, ev) => handleDragStart(id, track, ev)}
              onDragEnd={handleDragEnd}
              onDrop={(toIndex) => handleDrop(id, toIndex)}
              onRemove={(trackUri) => handleRemove(id, trackUri)}
              onLoadMore={() => handleLoadMore(id)}
            />
          );
        })}
      </div>

      <SaveBar visible={isDirty} saving={saving} onSave={handleSave} />
    </div>
  );
}

const badgeStyles = {
  copyBadge: {
    fontSize: 12,
    padding: '4px 8px',
    borderRadius: 999,
    background: 'rgba(80, 180, 255, .15)',
    border: '1px solid rgba(80, 180, 255, .45)',
  },
};

export function isLikedName(name = '') {
  const n = name.toLowerCase();
  return n.includes('me gusta') || n.includes('liked');
}
