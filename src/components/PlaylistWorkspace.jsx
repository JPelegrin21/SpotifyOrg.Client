import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import PlaylistPanel from './PlaylistPanel';
import SaveBar from './SaveBar';

const clone = (x) => JSON.parse(JSON.stringify(x));

/**
 * props:
 *  - likedIds?: Set<string>                        // ids que se tratan como "Me gusta"
 *  - onNeedTracks(playlistId): Promise<{tracks}>
 *  - onSave(opsByPlaylist): Promise<void>
 */
export default function PlaylistWorkspace({ openRequest, likedIds = new Set(), onNeedTracks, onSave }) {
    const [openIds, setOpenIds] = useState([]);
    const [metaById, setMetaById] = useState({});    // opcional: nombre/portada si lo quieres mostrar en header
    const [tracksByPl, setTracksByPl] = useState({});
    const [dirtyOps, setDirtyOps] = useState({});
    const [loadingPl, setLoadingPl] = useState({});
    const [saving, setSaving] = useState(false);

    // 🔘 Toggle global: copiar en lugar de mover
    const [copyMode, setCopyMode] = useState(false);

    // Estado visual para mostrar badge "Copiando" cuando el drag puntual es con Alt
    const [copyOnceActive, setCopyOnceActive] = useState(false);

    // Info del drag en curso
    const lastDrag = useRef(null); // { track, fromPlId, copyOnce:boolean }

    const isDirty = useMemo(
        () => Object.values(dirtyOps).some(arr => arr?.length),
        [dirtyOps]
    );

    // API pública: abre una playlist (por ejemplo desde el carrusel)
    const openPlaylist = useCallback(async (playlist) => {
        if (!playlist?.id) return;
        const id = playlist.id;
        setOpenIds(ids => (ids.includes(id) ? ids : [...ids, id]));
        setMetaById(m => ({ ...m, [id]: { name: playlist.name, images: playlist.images } }));

        if (!tracksByPl[id] && !loadingPl[id]) {
            setLoadingPl(s => ({ ...s, [id]: true }));
            try {
                const { tracks } = await onNeedTracks(id);
                setTracksByPl(prev => ({ ...prev, [id]: tracks || [] }));
            } finally {
                setLoadingPl(s => ({ ...s, [id]: false }));
            }
        }
    }, [tracksByPl, loadingPl, onNeedTracks]);

    const closePanel = (id) => setOpenIds(ids => ids.filter(x => x !== id));

    // ===== Drag & Drop =====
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

        // Regla de copia
        const isCopy = likedIds.has(fromId) || copyMode || copyOnce;

        setTracksByPl(prev => {
            const next = clone(prev);

            // Si es MOVE, quitar del origen
            if (!isCopy) {
                const fromList = next[fromId] || [];
                const idx = fromList.findIndex(t => t.uri === track.uri);
                if (idx >= 0) fromList.splice(idx, 1);
                next[fromId] = fromList;
            }

            // Insertar en destino
            const toList = next[toPlaylistId] || [];
            const insertAt = Math.max(0, Math.min(toIndex ?? toList.length, toList.length));
            // evitar duplicado contiguo si copias en el mismo panel
            if (!(isCopy && toPlaylistId === fromId)) {
                toList.splice(insertAt, 0, track);
            }
            next[toPlaylistId] = toList;

            return next;
        });

        // Registrar operaciones
        setDirtyOps(prev => {
            const next = clone(prev);
            next[toPlaylistId] = next[toPlaylistId] || [];

            if (fromId === toPlaylistId) {
                if (isCopy) {
                    // si quieres permitir duplicado explícito, podrías:
                    // next[toPlaylistId].push({ type: 'add', trackUri: track.uri, toIndex });
                } else {
                    next[toPlaylistId].push({ type: 'reorder', trackUri: track.uri, toIndex });
                }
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

    // === UX extra ===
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
                    cursor: isCopyingUX ? 'copy' : 'default', // ← cursor de copia
                }}
            >
                {openIds.map((id) => {
                    const meta = metaById[id] || {};
                    const isLiked = likedIds.has(id);
                    return (
                        <PlaylistPanel
                            key={id}
                            playlistId={id}
                            title={meta.name || `Playlist ${id}`}
                            isLiked={isLiked}
                            loading={!!loadingPl[id]}
                            tracks={tracksByPl[id] || []}
                            onClose={() => closePanel(id)}
                            onDragStart={(track, ev) => handleDragStart(id, track, ev)}
                            onDragEnd={handleDragEnd}
                            onDrop={(toIndex) => handleDrop(id, toIndex)}
                            onRemove={(trackUri) => handleRemove(id, trackUri)}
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

// Exporta esto si quieres detectar por nombre en otro sitio
export function isLikedName(name = '') {
    const n = name.toLowerCase();
    return n.includes('me gusta') || n.includes('liked');
}
