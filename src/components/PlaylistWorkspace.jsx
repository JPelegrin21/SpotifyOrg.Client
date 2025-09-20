// components/PlaylistWorkspace.jsx
import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import PlaylistPanel from './PlaylistPanel';
import SaveBar from './SaveBar';

const clone = (x) => JSON.parse(JSON.stringify(x));
const PAGE_SIZE = 100;

// Normaliza cada track para asegurar t.uri
const normalizeTrack = (t) => {
    if (!t) return null;
    const uri = t.uri || (t.id ? `spotify:track:${t.id}` : undefined);
    return uri ? { ...t, uri } : null;
};

// Lee un Set de forma inmutable desde un diccionario { [id]: Set }
const getSet = (obj, id) => (obj?.[id] ? new Set(obj[id]) : new Set());

export default function PlaylistWorkspace({ openRequest, likedIds = new Set(), onNeedTracks, onSave }) {
    const [openIds, setOpenIds] = useState([]);
    const [metaById, setMetaById] = useState({});

    const [tracksByPl, setTracksByPl] = useState({});   // { [id]: Track[] visibles (filtrados) }
    const [dirtyOps, setDirtyOps] = useState({});       // { [id]: Op[] }
    const [loadingPl, setLoadingPl] = useState({});     // { [id]: bool }
    const [saving, setSaving] = useState(false);

    // Paginación por playlist
    const [pagingByPl, setPagingByPl] = useState({});   // { [id]: { total, offset, limit, hasMore, loadingMore } }

    // Totales base (servidor; se fijan 1ª vez) y deltas locales
    const [baseTotalByPl, setBaseTotalByPl] = useState({}); // { [id]: number }
    const [removedByPl, setRemovedByPl] = useState({});     // { [id]: Set<uri> }
    const [addedByPl, setAddedByPl] = useState({});         // { [id]: Set<uri> }
    const [seenByPl, setSeenByPl] = useState({});           // { [id]: Set<uri> } anti-duplicados

    // Copiar / mover (UX)
    const [copyMode, setCopyMode] = useState(false);
    const [copyOnceActive, setCopyOnceActive] = useState(false);
    const lastDrag = useRef(null); // { playlistId, track, copyOnce }

    // === FIX: evitar que se reabra una playlist cerrada por cambios de estado ===
    const openPlaylistRef = useRef(null);
    const closedByUserRef = useRef(new Set());

    const isDirty = useMemo(() => Object.values(dirtyOps).some(arr => arr?.length), [dirtyOps]);

    const getVisualTotal = useCallback((id) => {
        const base = baseTotalByPl[id];
        const add = addedByPl[id]?.size || 0;
        const rem = removedByPl[id]?.size || 0;
        const fallback = (tracksByPl[id]?.length || 0);
        return (typeof base === 'number' ? base : fallback) + add - rem;
    }, [baseTotalByPl, addedByPl, removedByPl, tracksByPl]);

    // ===== Abrir playlist + 1ª página (callback)
    const openPlaylist = useCallback(async (playlist) => {
        if (!playlist?.id) return;

        // Blindaje extra: no reabrir si se marcó como cerrada por el usuario
        if (closedByUserRef.current.has(playlist.id)) return;

        const id = playlist.id;
        setOpenIds(ids => (ids.includes(id) ? ids : [...ids, id]));
        setMetaById(m => ({ ...m, [id]: { name: playlist.name, images: playlist.images } }));

        if (!tracksByPl[id] && !loadingPl[id]) {
            setLoadingPl(s => ({ ...s, [id]: true }));
            try {
                const page = await onNeedTracks(id, { limit: PAGE_SIZE, offset: 0 });

                // Fija total base solo si aún no estaba
                setBaseTotalByPl(prev => (prev[id] == null ? { ...prev, [id]: page.total } : prev));

                // Normaliza y filtra contra removed/seen
                setTracksByPl(prev => {
                    const removed = getSet(removedByPl, id);
                    const seen = getSet(seenByPl, id);

                    const raw = (page.tracks || []).map(normalizeTrack).filter(Boolean);
                    const filtered = raw.filter(t => {
                        if (removed.has(t.uri)) return false;
                        if (seen.has(t.uri)) return false;
                        seen.add(t.uri);
                        return true;
                    });

                    setSeenByPl(sp => ({ ...sp, [id]: seen }));
                    return { ...prev, [id]: filtered };
                });

                setPagingByPl(prev => ({
                    ...prev,
                    [id]: {
                        total: page.total,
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
    }, [tracksByPl, loadingPl, onNeedTracks, removedByPl, seenByPl]);

    // Mantener ref estable a openPlaylist
    useEffect(() => { openPlaylistRef.current = openPlaylist; }, [openPlaylist]);

    // Efecto estable: abre solo cuando cambia reqKey (y no depende de openPlaylist)
    useEffect(() => {
        if (!openRequest?.id) return;
        // Es una petición explícita, permite reabrir
        closedByUserRef.current.delete(openRequest.id);
        openPlaylistRef.current?.(openRequest);
    }, [openRequest?.reqKey]);

    const closePanel = (id) => {
        setOpenIds(ids => ids.filter(x => x !== id));
        closedByUserRef.current.add(id); // marca cierre manual
    };

    // ===== Cargar más (scroll infinito)
    const handleLoadMore = useCallback(async (playlistId) => {
        const page = pagingByPl[playlistId];
        if (!page?.hasMore || page.loadingMore) return;

        setPagingByPl(prev => ({ ...prev, [playlistId]: { ...prev[playlistId], loadingMore: true } }));
        try {
            const { offset = 0, limit = PAGE_SIZE } = page;
            const next = await onNeedTracks(playlistId, { limit, offset });

            setBaseTotalByPl(prev => (prev[playlistId] == null ? { ...prev, [playlistId]: next.total } : prev));

            setTracksByPl(prev => {
                const removed = getSet(removedByPl, playlistId);
                const seen = getSet(seenByPl, playlistId);

                const raw = (next.tracks || []).map(normalizeTrack).filter(Boolean);
                const toAppend = raw.filter(t => {
                    if (removed.has(t.uri)) return false;
                    if (seen.has(t.uri)) return false;
                    seen.add(t.uri);
                    return true;
                });

                setSeenByPl(sp => ({ ...sp, [playlistId]: seen }));
                return { ...prev, [playlistId]: [...(prev[playlistId] || []), ...toAppend] };
            });

            setPagingByPl(prev => ({
                ...prev,
                [playlistId]: {
                    total: next.total,
                    offset: (next.offset ?? offset) + (next.limit ?? limit),
                    limit: next.limit ?? limit,
                    hasMore: !!next.hasMore,
                    loadingMore: false,
                }
            }));
        } catch (e) {
            console.error(e);
            setPagingByPl(prev => ({ ...prev, [playlistId]: { ...prev[playlistId], loadingMore: false } }));
        }
    }, [pagingByPl, onNeedTracks, removedByPl, seenByPl]);

    // ===== Drag & Drop =====
    const handleDragStart = (playlistId, track, ev) => {
        const copyOnce = !!ev?.altKey;
        setCopyOnceActive(copyOnce);
        lastDrag.current = { playlistId, track, copyOnce };
    };
    const handleDragEnd = () => { setCopyOnceActive(false); lastDrag.current = null; };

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

        // Deltas y anti-duplicados
        if (fromId === toPlaylistId) {
            setSeenByPl(prev => {
                const s = getSet(prev, fromId);
                s.add(track.uri);
                return { ...prev, [fromId]: s };
            });
        } else {
            if (!isCopy) {
                // Origen -- (remove local)
                setRemovedByPl(prev => {
                    const s = getSet(prev, fromId);
                    s.add(track.uri);
                    return { ...prev, [fromId]: s };
                });
                // Si estaba añadido localmente en origen, cancelarlo
                setAddedByPl(prev => {
                    const a = getSet(prev, fromId);
                    if (a.has(track.uri)) a.delete(track.uri);
                    return { ...prev, [fromId]: a };
                });
            }
            // Destino ++ (add local)
            setAddedByPl(prev => {
                const a = getSet(prev, toPlaylistId);
                a.add(track.uri);
                return { ...prev, [toPlaylistId]: a };
            });
            // Si estaba quitado local en destino, des-quitarlo
            setRemovedByPl(prev => {
                const r = getSet(prev, toPlaylistId);
                if (r.has(track.uri)) r.delete(track.uri);
                return { ...prev, [toPlaylistId]: r };
            });
            // Vistos en ambos
            setSeenByPl(prev => {
                const sFrom = getSet(prev, fromId); sFrom.add(track.uri);
                const sTo = getSet(prev, toPlaylistId); sTo.add(track.uri);
                return { ...prev, [fromId]: sFrom, [toPlaylistId]: sTo };
            });
        }

        // Registrar operaciones
        setDirtyOps(prev => {
            const next = clone(prev);
            next[toPlaylistId] = next[toPlaylistId] || [];
            if (fromId === toPlaylistId) {
                if (!isCopy) next[toPlaylistId].push({ type: 'reorder', trackUri: track.uri, toIndex });
            } else {
                if (!isCopy) {
                    next[fromId] = next[fromId] || [];
                    next[fromId].push({ type: 'remove', trackUri: track.uri });
                }
                next[toPlaylistId].push({ type: 'add', trackUri: track.uri, toIndex });
            }
            return next;
        });

        handleDragEnd();
    };

    const handleRemove = (playlistId, trackUri) => {
        if (!trackUri) return;

        setTracksByPl(prev => {
            const next = clone(prev);
            next[playlistId] = (next[playlistId] || []).filter(t => t.uri !== trackUri);
            return next;
        });

        // remove++
        setRemovedByPl(prev => {
            const s = getSet(prev, playlistId);
            s.add(trackUri);
            return { ...prev, [playlistId]: s };
        });
        // Si estaba añadido localmente, cancelarlo
        setAddedByPl(prev => {
            const a = getSet(prev, playlistId);
            if (a.has(trackUri)) a.delete(trackUri);
            return { ...prev, [playlistId]: a };
        });
        // Marcar visto para no reinsertarlo en próximas páginas
        setSeenByPl(prev => {
            const s = getSet(prev, playlistId);
            s.add(trackUri);
            return { ...prev, [playlistId]: s };
        });

        // Registrar op
        setDirtyOps(prev => {
            const next = clone(prev);
            next[playlistId] = next[playlistId] || [];
            next[playlistId].push({ type: 'remove', trackUri });
            return next;
        });
    };

    const handleSave = async () => {
        if (!isDirty || saving) return;
        setSaving(true);
        try {
            await onSave(dirtyOps); // <- tu applyPlaylistOps

            // Consolidar delta en base y resetear deltas
            setBaseTotalByPl(prev => {
                const next = { ...prev };
                for (const id of Object.keys(tracksByPl)) {
                    const add = addedByPl[id]?.size || 0;
                    const rem = removedByPl[id]?.size || 0;
                    const base = typeof next[id] === 'number' ? next[id] : (tracksByPl[id]?.length || 0);
                    next[id] = base + add - rem;
                }
                return next;
            });
            setAddedByPl({});
            setRemovedByPl({});
            setDirtyOps({});
        } finally {
            setSaving(false);
        }
    };

    const isCopyingUX = copyMode || copyOnceActive;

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
                    <span style={badgeStyles.copyBadge} title="Modo copia activo">⧉ Copiando</span>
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
                            totalCount={getVisualTotal(id)}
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
