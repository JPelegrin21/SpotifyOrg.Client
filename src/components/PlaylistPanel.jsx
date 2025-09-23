// components/PlaylistPanel.jsx
import { memo, useEffect, useMemo, useRef } from 'react';
import { Virtuoso } from 'react-virtuoso';
import TrackRow from './TrackRow';

export default function PlaylistPanel({
    playlistId,
    title,
    isLiked = false,
    tracks = [],
    totalCount,
    loading,
    loadingMore,
    hasMore,
    onClose,            // si no viene, no se muestra botón
    onDragStart,
    onDragEnd,
    onDrop,             // (toIndex, event?) =>
    onRemove,
    onLoadMore,
    highlightUris,      // Set<string> con URIs a resaltar en azul
    onContextMenuTrack, // (track, MouseEvent) => void
    containerProps = {},

    // focus helpers
    focusUri,           // opcional (fallback por URI)
    focusReqKey,        // cambia para forzar el efecto por URI
    focusIndex,         // 👈 índice ya resuelto por el padre (preferente)

    viewportHeight = 460,
    prefetchPx = 300,   // px antes del fondo para disparar endReached
}) {
    const listRef = useRef(null);

    const handleDragOver = (e) => { e.preventDefault(); };
    const handleDropAtEnd = (e) => { e.preventDefault(); onDrop?.(tracks.length, e); };

    const itemData = useMemo(() => ({
        onDragStart, onDragEnd, onDrop, onRemove, onContextMenuTrack, highlightUris
    }), [onDragStart, onDragEnd, onDrop, onRemove, onContextMenuTrack, highlightUris]);

    // 📌 Scroll preferente por índice (más fiable con lista virtualizada)
    useEffect(() => {
        if (!Number.isInteger(focusIndex)) return;
        const id = requestAnimationFrame(() => {
            listRef.current?.scrollToIndex?.({ index: focusIndex, align: 'center', behavior: 'smooth' });
        });
        return () => cancelAnimationFrame(id);
    }, [focusIndex]);

    // Fallback: scroll por URI si no hay índice
    useEffect(() => {
        if (!focusUri || !tracks?.length) return;
        const idx = tracks.findIndex(t => t?.uri === focusUri);
        if (idx < 0) return;
        listRef.current?.scrollToIndex?.({ index: idx, align: 'center', behavior: 'smooth' });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focusReqKey, focusUri, tracks]);

    return (
        <div
            style={styles.panel}
            onDragOver={handleDragOver}
            onDrop={handleDropAtEnd}
            {...containerProps} // permite inyectar onDragOver/onDrop externos (LikedSongsPanel, etc.)
        >
            <div style={styles.panelHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong title={title} style={styles.title}>
                        {title || `Playlist ${playlistId}`}
                    </strong>
                    {isLiked && (
                        <span style={styles.likedChip} title="Esta playlist solo copia (no mueve)">
                            ♥ Me gusta
                        </span>
                    )}
                </div>
                {onClose && (
                    <button className="btn small" onClick={onClose}>Cerrar</button>
                )}
            </div>

            <div style={styles.count}>
                {loading ? 'Cargando…' : `${tracks.length} / ${totalCount ?? tracks.length} pistas`}
            </div>

            <div style={styles.helpRow}>
                Arrastra canciones entre paneles. <span style={{ opacity: .8 }}>Mantén <kbd>Alt</kbd> para copiar.</span>
            </div>

            <div style={{ height: viewportHeight }}>
                <Virtuoso
                    ref={listRef}
                    style={{ height: '100%' }}
                    data={tracks}
                    endReached={() => { if (hasMore && !loadingMore) onLoadMore?.(); }}
                    increaseViewportBy={{ top: 0, bottom: prefetchPx }}
                    itemContent={(index, t) => (
                        <Row
                            key={`${t?.uri ?? 'row'}-${index}`}
                            track={t}
                            index={index}
                            itemData={itemData}
                        />
                    )}
                    components={{
                        Footer: () => hasMore ? (
                            <div style={rowStyles.loader}>
                                {loadingMore ? 'Cargando más…' : ' '}
                            </div>
                        ) : null
                    }}
                />
            </div>
        </div>
    );
}

const Row = memo(function Row({ track, index, itemData }) {
    const { onDragStart, onDragEnd, onDrop, onRemove, onContextMenuTrack, highlightUris } = itemData;
    const isHighlighted = !!highlightUris?.has?.(track?.uri);

    return (
        <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => onDrop?.(index, e)}
            onContextMenu={(e) => onContextMenuTrack?.(track, e)}
            style={{
                borderRadius: 10,
                background: isHighlighted ? 'rgba(83, 155, 255, .22)' : 'rgba(255,255,255,.06)', // 👈 “zona gris” → azul
                outline: isHighlighted ? '1px solid rgba(83, 155, 255, .55)' : '1px solid rgba(255,255,255,.08)',
                transition: 'background .18s ease',
            }}
        >
            <TrackRow
                track={track}
                index={index}
                onDragStart={(ev) => onDragStart?.(track, ev)}
                onDragEnd={onDragEnd}
                onDropHere={() => { }}
                onRemove={() => onRemove?.(track.uri)}
            />
        </div>
    );
});

const styles = {
    panel: {
        border: '1px solid rgba(255,255,255,.1)',
        borderRadius: 12,
        background: 'rgba(255,255,255,.03)',
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 560,
        overflow: 'hidden',
    },
    panelHeader: {
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: 10, borderBottom: '1px solid rgba(255,255,255,.08)',
    },
    title: { whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden', maxWidth: 180 },
    likedChip: {
        fontSize: 11, padding: '2px 6px', borderRadius: 999,
        background: 'rgba(255, 80, 140, .12)', border: '1px solid rgba(255, 80, 140, .5)',
    },
    count: { padding: '6px 10px', fontSize: 12, opacity: .8 },
    helpRow: { padding: '0 10px 8px', fontSize: 12, opacity: .7 },
};

const rowStyles = {
    loader: { height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: .7, fontSize: 12 }
};
