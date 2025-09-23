// components/PlaylistWorkspace.jsx
import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { api } from '../api/http';
import PlaylistPanel from './PlaylistPanel';
import SaveBar from './SaveBar';

const clone = (x) => JSON.parse(JSON.stringify(x));
const PAGE_SIZE = 100;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Normaliza cada track para asegurar t.uri
const normalizeTrack = (t) => {
    if (!t) return null;
    const uri = t.uri || (t.id ? `spotify:track:${t.id}` : undefined);
    return uri ? { ...t, uri } : null;
};

// Lee un Set de forma inmutable desde un diccionario { [id]: Set }
const getSet = (obj, id) => (obj?.[id] ? new Set(obj[id]) : new Set());

export default function PlaylistWorkspace({ openRequest, likedIds = new Set(), onNeedTracks, onSave }) {
    // ===== Estado base =====
    const [openIds, setOpenIds] = useState([]);
    const [metaById, setMetaById] = useState({});     // { [id]: { name, images } }

    const [tracksByPl, setTracksByPl] = useState({}); // { [id]: Track[] visibles (filtrados) }
    const [dirtyOps, setDirtyOps] = useState({});     // { [id]: Op[] }
    const [loadingPl, setLoadingPl] = useState({});   // { [id]: bool }
    const [saving, setSaving] = useState(false);

    // Paginación por playlist
    const [pagingByPl, setPagingByPl] = useState({}); // { [id]: { total, offset, limit, hasMore, loadingMore } }

    // Totales base (servidor; se fijan 1ª vez) y deltas locales
    const [baseTotalByPl, setBaseTotalByPl] = useState({}); // { [id]: number }
    const [removedByPl, setRemovedByPl] = useState({});     // { [id]: Set<uri> }
    const [addedByPl, setAddedByPl] = useState({});         // { [id]: Set<uri> }
    const [seenByPl, setSeenByPl] = useState({});           // { [id]: Set<uri> } anti-duplicados

    // Índice: uri -> Set de playlists donde está (según lo cargado/modificado)
    const [uriIndex, setUriIndex] = useState(new Map());

    // Copiar / mover (UX)
    const [copyMode, setCopyMode] = useState(false);
    const [copyOnceActive, setCopyOnceActive] = useState(false);
    const lastDrag = useRef(null); // { playlistId, track, copyOnce }

    // ===== Scroller horizontal =====
    const scrollerRef = useRef(null);
    const [canLeft, setCanLeft] = useState(false);
    const [canRight, setCanRight] = useState(false);
    const panelWidth = 340;                 // px
    const scrollStep = panelWidth * 1.2;

    const updateArrows = useCallback(() => {
        const el = scrollerRef.current;
        if (!el) return;
        const { scrollLeft, scrollWidth, clientWidth } = el;
        setCanLeft(scrollLeft > 0);
        setCanRight(scrollLeft + clientWidth < scrollWidth - 1);
    }, []);

    const scrollByDir = (dir) => {
        const el = scrollerRef.current;
        if (!el) return;
        el.scrollBy({ left: dir * scrollStep, behavior: 'smooth' });
    };

    // ===== Menu contextual + highlight + focus =====
    const [ctxMenu, setCtxMenu] = useState({ open: false, x: 0, y: 0, uri: null });
    const [highlightByPl, setHighlightByPl] = useState({}); // { [plId]: Set<uri> }

    // Foco por URI (compat) y por índice (fiable con virtualización)
    const [focusUriByPl, setFocusUriByPl] = useState({}); // { [plId]: uri }
    const [focusKeyByPl, setFocusKeyByPl] = useState({}); // { [plId]: number }
    const [focusIdxByPl, setFocusIdxByPl] = useState({}); // { [plId]: number }

    const setPanelFocus = (plId, uri) => {
        setFocusUriByPl(prev => ({ ...prev, [plId]: uri }));
        setFocusKeyByPl(prev => ({ ...prev, [plId]: Date.now() }));
    };
    const setPanelFocusIndex = (plId, idx) =>
        setFocusIdxByPl(prev => ({ ...prev, [plId]: idx }));

    // Abre menú contextual en la posición del cursor (también lo lanza LikedSongsPanel vía CustomEvent)
    const openContextMenu = (playlistId, track, e) => {
        e.preventDefault();
        setCtxMenu({ open: true, x: e.clientX, y: e.clientY, uri: track?.uri });
    };
    const closeContextMenu = () => setCtxMenu({ open: false, x: 0, y: 0, uri: null });

    // ===== Guard doble drop =====
    const recentDropGuardRef = useRef(new Set());
    const guardKey = (plId, uri) => `${plId}::${uri}`;
    const armRecentGuard = (plId, uri) => {
        const k = guardKey(plId, uri);
        recentDropGuardRef.current.add(k);
        setTimeout(() => recentDropGuardRef.current.delete(k), 800);
    };
    const isGuarded = (plId, uri) => recentDropGuardRef.current.has(guardKey(plId, uri));

    // ===== Helpers índice uri <-> playlists =====
    const addToIndex = (plId, uri) => {
        setUriIndex(prev => {
            const next = new Map(prev);
            const set = new Set(next.get(uri) || []);
            set.add(plId);
            next.set(uri, set);
            return next;
        });
    };
    const removeFromIndex = (plId, uri) => {
        setUriIndex(prev => {
            const next = new Map(prev);
            const set = new Set(next.get(uri) || []);
            set.delete(plId);
            if (set.size) next.set(uri, set);
            else next.delete(uri);
            return next;
        });
    };

    // ===== Coalescers (opsByPlaylist) =====
    const stripReordersOf = (ops = [], uri) => ops.filter(op => !(op.type === 'reorder' && op.trackUri === uri));

    const queueAddOp = (plId, uri, toIndex) => {
        // deltas
        setRemovedByPl(prev => {
            const r = getSet(prev, plId);
            if (r.has(uri)) r.delete(uri);
            return { ...prev, [plId]: r };
        });
        setAddedByPl(prev => {
            const a = getSet(prev, plId);
            a.add(uri);
            return { ...prev, [plId]: a };
        });
        setSeenByPl(prev => {
            const s = getSet(prev, plId); s.add(uri);
            return { ...prev, [plId]: s };
        });

        // ops
        setDirtyOps(prev => {
            const next = clone(prev);
            const arr = stripReordersOf(next[plId] || [], uri);
            const alreadyAdd = arr.some(op => op.type === 'add' && op.trackUri === uri);
            if (!alreadyAdd) arr.push({ type: 'add', trackUri: uri, toIndex });
            next[plId] = arr;
            return next;
        });
    };

    const queueRemoveOp = (plId, uri) => {
        const wasLocalAdd = !!addedByPl[plId]?.has?.(uri);
        if (wasLocalAdd) {
            setAddedByPl(prev => {
                const a = getSet(prev, plId);
                if (a.has(uri)) a.delete(uri);
                return { ...prev, [plId]: a };
            });
            setDirtyOps(prev => {
                const arr = (prev[plId] || []).filter(op =>
                    !(op.type === 'add' && op.trackUri === uri) &&
                    !(op.type === 'reorder' && op.trackUri === uri)
                );
                return { ...prev, [plId]: arr };
            });
        } else {
            setRemovedByPl(prev => {
                const r = getSet(prev, plId);
                r.add(uri);
                return { ...prev, [plId]: r };
            });
            setDirtyOps(prev => {
                const arr = stripReordersOf(prev[plId] || [], uri);
                const already = arr.some(op => op.type === 'remove' && op.trackUri === uri);
                if (!already) arr.push({ type: 'remove', trackUri: uri });
                return { ...prev, [plId]: arr };
            });
        }

        setSeenByPl(prev => {
            const s = getSet(prev, plId); s.add(uri);
            return { ...prev, [plId]: s };
        });
    };

    const queueReorderOp = (plId, uri, toIndex) => {
        setDirtyOps(prev => {
            const arr = stripReordersOf(prev[plId] || [], uri);
            arr.push({ type: 'reorder', trackUri: uri, toIndex });
            return { ...prev, [plId]: arr };
        });
        setSeenByPl(prev => {
            const s = getSet(prev, plId); s.add(uri);
            return { ...prev, [plId]: s };
        });
    };

    // ===== Totales visibles por playlist =====
    const getVisualTotal = useCallback((id) => {
        const base = baseTotalByPl[id];
        const add = addedByPl[id]?.size || 0;
        const rem = removedByPl[id]?.size || 0;
        const fallback = (tracksByPl[id]?.length || 0);
        return (typeof base === 'number' ? base : fallback) + add - rem;
    }, [baseTotalByPl, addedByPl, removedByPl, tracksByPl]);

    // ===== FIX: no reabrir playlists cerradas manualmente =====
    const openPlaylistRef = useRef(null);
    const closedByUserRef = useRef(new Set());

    // ===== Refs vivos (evita “estado stale” en bucles) =====
    const pagingByPlRef = useRef(pagingByPl);
    const tracksByPlRef = useRef(tracksByPl);
    useEffect(() => { pagingByPlRef.current = pagingByPl; }, [pagingByPl]);
    useEffect(() => { tracksByPlRef.current = tracksByPl; }, [tracksByPl]);

    // ===== Abrir playlist + 1ª página =====
    const openPlaylist = useCallback(async (playlist) => {
        if (!playlist?.id) return;
        if (closedByUserRef.current.has(playlist.id)) return;

        const id = playlist.id;

        setOpenIds(ids => (ids.includes(id) ? ids : [...ids, id]));
        setMetaById(m => ({ ...m, [id]: { name: playlist.name, images: playlist.images } }));

        if (!tracksByPl[id] && !loadingPl[id]) {
            setLoadingPl(s => ({ ...s, [id]: true }));
            try {
                const page = await onNeedTracks(id, { limit: PAGE_SIZE, offset: 0 });

                setBaseTotalByPl(prev =>
                    prev[id] == null ? { ...prev, [id]: page.total } : prev
                );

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

                    filtered.forEach(t => addToIndex(id, t.uri));
                    setSeenByPl(sp => ({ ...sp, [id]: seen }));
                    return { ...prev, [id]: filtered };
                });

                setPagingByPl(prev => {
                    const total = page.total ?? prev[id]?.total ?? 0;
                    const offset = (page.offset ?? 0) + (page.limit ?? PAGE_SIZE);
                    const limit = page.limit ?? PAGE_SIZE;
                    const hasMore = typeof total === 'number' && total > 0 ? offset < total : !!page.hasMore;
                    return {
                        ...prev,
                        [id]: { total, offset, limit, hasMore, loadingMore: false }
                    };
                });
            } finally {
                setLoadingPl(s => ({ ...s, [id]: false }));
            }
        }
    }, [tracksByPl, loadingPl, onNeedTracks, removedByPl, seenByPl]);

    // ===== Efectos =====
    useEffect(() => { openPlaylistRef.current = openPlaylist; }, [openPlaylist]);

    useEffect(() => {
        if (!openRequest?.id) return;
        closedByUserRef.current.delete(openRequest.id);
        openPlaylistRef.current?.(openRequest);
    }, [openRequest?.reqKey]);

    useEffect(() => {
        const el = scrollerRef.current;
        if (!el) return;
        updateArrows();

        let ticking = false;
        const onScroll = () => {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(() => {
                updateArrows();
                ticking = false;
            });
        };
        const onResize = () => updateArrows();

        el.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onResize);
        return () => {
            el.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onResize);
        };
    }, [updateArrows, openIds.length]);

    useEffect(() => { updateArrows(); }, [openIds.length, updateArrows]);

    useEffect(() => {
        const handler = (ev) => {
            const { uri, clientX, clientY } = ev.detail || {};
            if (!uri) return;
            setCtxMenu({ open: true, x: clientX, y: clientY, uri });
        };
        window.addEventListener('track-contextmenu', handler);
        return () => window.removeEventListener('track-contextmenu', handler);
    }, []);

    // ===== Cerrar panel =====
    const closePanel = (id) => {
        setOpenIds(ids => ids.filter(x => x !== id));
        closedByUserRef.current.add(id);
    };

    // ===== Cargar más (scroll infinito) =====
    const handleLoadMore = useCallback(async (playlistId) => {
        const page = pagingByPlRef.current[playlistId];
        if (!page) return false;

        const { total = 0, offset = 0, limit = PAGE_SIZE, loadingMore } = page;
        const hasMoreByMath = offset < total;
        if (!hasMoreByMath || loadingMore) return false;

        setPagingByPl(prev => ({
            ...prev,
            [playlistId]: { ...prev[playlistId], loadingMore: true }
        }));

        try {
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

                toAppend.forEach(t => addToIndex(playlistId, t.uri));
                setSeenByPl(sp => ({ ...sp, [playlistId]: seen }));

                return { ...prev, [playlistId]: [...(prev[playlistId] || []), ...toAppend] };
            });

            setPagingByPl(prev => {
                const prevPage = prev[playlistId] || page;
                const total2 = next.total ?? prevPage.total ?? 0;
                const newOffset = (next.offset ?? offset) + (next.limit ?? limit);
                const newLimit = next.limit ?? limit;
                const hasMore2 = newOffset < total2;
                return {
                    ...prev,
                    [playlistId]: {
                        total: total2,
                        offset: newOffset,
                        limit: newLimit,
                        hasMore: hasMore2,
                        loadingMore: false,
                    }
                };
            });

            return true;
        } catch (e) {
            console.error(e);
            setPagingByPl(prev => ({
                ...prev,
                [playlistId]: { ...prev[playlistId], loadingMore: false }
            }));
            return false;
        }
    }, [onNeedTracks, removedByPl, seenByPl]);

    // ===== Ensure: cargar páginas hasta cubrir índice (robusto y FINITO) =====
    const ensureIndexVisible = useCallback(async (plId, targetIndex) => {
        let loops = 0;
        const maxLoops = 30;

        while (loops++ < maxLoops) {
            const page = pagingByPlRef.current[plId];
            if (!page) return false;

            const { total = 0, offset = 0 } = page;
            if (total <= 0) return false;

            const cappedIndex = Math.min(Math.max(0, targetIndex), total - 1);

            const visibleLen = (tracksByPlRef.current[plId] || []).length;
            if (visibleLen > cappedIndex) return true; // ya cubierto

            // ¿Quedan páginas? (según matemáticas)
            const hasMoreByMath = offset < total;
            if (!hasMoreByMath) {
                // No hay más páginas que pedir; sal con lo que haya
                return visibleLen > cappedIndex;
            }

            // Si ya hay una carga en curso, espera un poquito
            const loadingMore = pagingByPlRef.current[plId]?.loadingMore;
            if (loadingMore) {
                await sleep(60);
                continue;
            }

            // Pide una página más
            const ok = await handleLoadMore(plId);
            if (!ok) {
                // No se pudo cargar más (error o sin más páginas)
                return (tracksByPlRef.current[plId] || []).length > cappedIndex;
            }

            // Deja respirar al render
            await sleep(0);
        }

        // Tope de seguridad alcanzado
        const finalLen = (tracksByPlRef.current[plId] || []).length;
        const total = pagingByPlRef.current[plId]?.total ?? 0;
        const cappedIndex = Math.min(Math.max(0, targetIndex), Math.max(0, total - 1));
        return finalLen > cappedIndex;
    }, [handleLoadMore]);

    // ===== Drag & Drop =====
    const handleDragStart = (playlistId, track, ev) => {
        const copyOnce = !!ev?.altKey;
        setCopyOnceActive(copyOnce);
        lastDrag.current = { playlistId, track, copyOnce };

        try {
            const payload = { type: 'track', fromPlaylistId: playlistId, uri: track?.uri, track };
            ev?.dataTransfer?.setData('application/json', JSON.stringify(payload));
            ev?.dataTransfer?.setData('text/plain', track?.uri || '');
            if (ev?.dataTransfer) ev.dataTransfer.effectAllowed = 'copyMove';
        } catch { }
    };

    const handleDragEnd = () => { setCopyOnceActive(false); lastDrag.current = null; };

    const handleDrop = (toPlaylistId, toIndex, ev) => {
        const drag = lastDrag.current;

        let fromId = null;
        let track = null;
        let copyOnce = false;

        if (drag) {
            ({ playlistId: fromId, track, copyOnce } = drag);
        } else {
            try {
                const json = ev?.dataTransfer?.getData('application/json');
                const data = json ? JSON.parse(json) : null;
                const uri = data?.uri || ev?.dataTransfer?.getData('text/plain');
                if (!uri) return;
                fromId = data?.fromPlaylistId || 'external';
                const t = data?.track || { uri };
                track = { ...t, uri: t.uri || uri };
                copyOnce = true;
            } catch {
                return;
            }
        }

        if (!track?.uri || !toPlaylistId) return;

        const isCopy = likedIds.has(fromId) || copyMode || copyOnce;

        if (isGuarded(toPlaylistId, track.uri)) {
            handleDragEnd();
            return;
        }

        setTracksByPl(prev => {
            const next = clone(prev);

            if (!isCopy && fromId && fromId !== 'external' && fromId !== toPlaylistId) {
                const fromList = next[fromId] || [];
                const idx = fromList.findIndex(t => t.uri === track.uri);
                if (idx >= 0) fromList.splice(idx, 1);
                next[fromId] = fromList;
            }

            const toList = next[toPlaylistId] || [];
            const wanted = Math.max(0, Math.min(toIndex ?? toList.length, toList.length));
            const existingIdx = toList.findIndex(t => t.uri === track.uri);

            if (existingIdx !== -1) {
                if (!isCopy && existingIdx !== wanted) {
                    const [item] = toList.splice(existingIdx, 1);
                    const adj = wanted > existingIdx ? wanted - 1 : wanted;
                    toList.splice(adj, 0, item);
                }
            } else {
                if (!(isCopy && toPlaylistId === fromId)) {
                    toList.splice(wanted, 0, track);
                }
            }

            next[toPlaylistId] = toList;
            return next;
        });

        if (fromId !== toPlaylistId) {
            // opcional: actualizar índice cruzado
            // if (!isCopy && fromId && fromId !== 'external') removeFromIndex(fromId, track.uri);
            // addToIndex(toPlaylistId, track.uri);
        }

        if (fromId === toPlaylistId) {
            if (!isCopy) queueReorderOp(toPlaylistId, track.uri, toIndex);
        } else {
            if (!isCopy && fromId && fromId !== 'external') {
                const wasLocalAdd = !!addedByPl[fromId]?.has?.(track.uri);
                if (wasLocalAdd) {
                    setAddedByPl(prev => { const a = getSet(prev, fromId); a.delete(track.uri); return { ...prev, [fromId]: a }; });
                    setDirtyOps(prev => {
                        const arr = (prev[fromId] || []).filter(op =>
                            !(op.type === 'add' && op.trackUri === track.uri) &&
                            !(op.type === 'reorder' && op.trackUri === track.uri)
                        );
                        return { ...prev, [fromId]: arr };
                    });
                } else {
                    queueRemoveOp(fromId, track.uri);
                }
            }

            const alreadyInDest = (tracksByPlRef.current[toPlaylistId] || []).some(t => t.uri === track.uri);
            if (alreadyInDest) {
                if (!isCopy) queueReorderOp(toPlaylistId, track.uri, toIndex);
            } else {
                queueAddOp(toPlaylistId, track.uri, toIndex);
            }
        }

        armRecentGuard(toPlaylistId, track.uri);
        handleDragEnd();
    };

    // ===== Quitar (local) =====
    const handleRemove = (playlistId, trackUri) => {
        if (!trackUri) return;

        setTracksByPl(prev => {
            const next = clone(prev);
            next[playlistId] = (next[playlistId] || []).filter(t => t.uri !== trackUri);
            return next;
        });

        queueRemoveOp(playlistId, trackUri);
    };

    // ===== Guardar =====
    const isDirty = useMemo(() => Object.values(dirtyOps).some(arr => arr?.length), [dirtyOps]);

    const handleSave = async () => {
        if (!isDirty || saving) return;
        setSaving(true);
        try {
            await onSave(dirtyOps);

            setBaseTotalByPl(prev => {
                const next = { ...prev };
                for (const id of Object.keys(tracksByPlRef.current)) {
                    const add = addedByPl[id]?.size || 0;
                    const rem = removedByPl[id]?.size || 0;
                    const base = typeof next[id] === 'number' ? next[id] : (tracksByPlRef.current[id]?.length || 0);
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

    // ===== Mostrar en playlists donde está (usa endpoint por playlist abierta) =====
    const revealInPlaylists = useCallback(async () => {
        const uri = ctxMenu.uri;
        if (!uri) return;

        const targets = [...openIds];

        const checks = await Promise.all(
            targets.map(async (plId) => {
                try {
                    const res = await api.getPlaylistContains(plId, uri);
                    // { found: bool, index: number|null, total: number }
                    return { plId, ...res };
                } catch {
                    const total = pagingByPlRef.current[plId]?.total ?? null;
                    return { plId, found: false, index: null, total };
                }
            })
        );

        for (const { plId, found, index, total } of checks) {
            if (!found || typeof index !== 'number' || index < 0) {
                console.info('[Reveal] No encontrado en', plId);
                continue;
            }

            // no paginar por encima del total
            const cappedIdx = Math.min(index, Math.max(0, (total ?? pagingByPlRef.current[plId]?.total ?? 0) - 1));

            const covered = await ensureIndexVisible(plId, cappedIdx);
            if (!covered) {
                console.info('[Reveal] No se pudo cubrir el índice', cappedIdx, 'en', plId);
                continue;
            }

            const list = tracksByPlRef.current[plId] || [];
            const visibleIdx = list.findIndex(t => t?.uri === uri);
            if (visibleIdx === -1) {
                console.info('[Reveal] Pista no visible (posible remove local) en', plId);
                continue;
            }

            setHighlightByPl(prev => {
                const s = new Set(prev[plId] || []);
                s.add(uri);
                return { ...prev, [plId]: s };
            });

            setPanelFocus(plId, uri);
            setPanelFocusIndex(plId, visibleIdx);
        }

        closeContextMenu();
    }, [ctxMenu.uri, openIds, ensureIndexVisible]);

    const isCopyingUX = copyMode || copyOnceActive;

    // ===== Render =====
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

            <div style={{ position: 'relative', marginTop: 16, cursor: isCopyingUX ? 'copy' : 'default' }}>
                <button
                    type="button"
                    aria-label="Izquierda"
                    disabled={!canLeft}
                    onClick={() => scrollByDir(-1)}
                    style={{ ...hstyles.arrowBtn, left: 6, opacity: canLeft ? 1 : .4 }}
                >‹</button>

                <div
                    ref={scrollerRef}
                    style={hstyles.scroller}
                    role="list"
                    tabIndex={0}
                    aria-label="Paneles de playlists"
                >
                    {openIds.map((id) => {
                        const meta = metaById[id] || {};
                        const isLiked = likedIds.has(id);
                        const page = pagingByPl[id] || {};
                        return (
                            <div key={id} style={{ ...hstyles.cell, flex: `0 0 ${panelWidth}px` }}>
                                <PlaylistPanel
                                    playlistId={id}
                                    title={meta.name || `Playlist ${id}`}
                                    isLiked={isLiked}
                                    loading={!!loadingPl[id]}
                                    tracks={tracksByPl[id] || []}
                                    totalCount={getVisualTotal(id)}
                                    loadingMore={!!page.loadingMore}
                                    hasMore={!!(page?.offset < page?.total)}
                                    onClose={() => closePanel(id)}
                                    onDragStart={(track, ev) => handleDragStart(id, track, ev)}
                                    onDragEnd={handleDragEnd}
                                    onDrop={(toIndex, ev) => handleDrop(id, toIndex, ev)}
                                    onRemove={(trackUri) => handleRemove(id, trackUri)}
                                    onLoadMore={() => handleLoadMore(id)}
                                    highlightUris={highlightByPl[id] || new Set()}
                                    onContextMenuTrack={(t, e) => openContextMenu(id, t, e)}
                                    focusUri={focusUriByPl[id] || null}
                                    focusReqKey={focusKeyByPl[id] || 0}
                                    focusIndex={Number.isInteger(focusIdxByPl[id]) ? focusIdxByPl[id] : null}
                                />
                            </div>
                        );
                    })}
                </div>

                <button
                    type="button"
                    aria-label="Derecha"
                    disabled={!canRight}
                    onClick={() => scrollByDir(+1)}
                    style={{ ...hstyles.arrowBtn, right: 6, opacity: canRight ? 1 : .4 }}
                >›</button>
            </div>

            {/* Context menu */}
            {ctxMenu.open && (
                <div
                    style={{
                        position: 'fixed', left: ctxMenu.x, top: ctxMenu.y, zIndex: 9999,
                        background: 'rgba(25,25,35,.98)', border: '1px solid rgba(255,255,255,.12)',
                        borderRadius: 8, padding: 8, minWidth: 220, boxShadow: '0 8px 24px rgba(0,0,0,.35)'
                    }}
                    onMouseLeave={closeContextMenu}
                >
                    <div style={{ fontSize: 12, opacity: .8, marginBottom: 6 }}>
                        Canción: <code style={{ opacity: .9 }}>{ctxMenu.uri}</code>
                    </div>

                    <button className="btn ghost" onClick={revealInPlaylists} style={{ width: '100%', textAlign: 'left' }}>
                        Mostrar en playlists donde está
                    </button>
                </div>
            )}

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

const hstyles = {
    scroller: {
        display: 'flex',
        gap: 20,
        overflowX: 'auto',
        overflowY: 'hidden',
        padding: '0 42px',
        scrollSnapType: 'x proximity',
        WebkitOverflowScrolling: 'touch',
        scrollbarGutter: 'stable',
        alignItems: 'flex-start',
        boxSizing: 'border-box',
    },
    cell: {
        scrollSnapAlign: 'start',
        scrollSnapStop: 'always',
        boxSizing: 'border-box',
    },
    arrowBtn: {
        position: 'absolute',
        top: '50%',
        transform: 'translateY(-50%)',
        width: 34,
        height: 34,
        borderRadius: 999,
        border: '1px solid rgba(255,255,255,0.18)',
        background: 'rgba(0,0,0,0.35)',
        backdropFilter: 'blur(2px)',
        display: 'grid',
        placeItems: 'center',
        fontSize: 20,
        cursor: 'pointer',
        zIndex: 5,
        userSelect: 'none',
    },
};
