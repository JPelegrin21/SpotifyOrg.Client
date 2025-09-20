// components/PlaylistPanel.jsx
import { memo, useMemo, useRef } from 'react';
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
    onClose,
    onDragStart,
    onDragEnd,
    onDrop,
    onRemove,
    onLoadMore,
    // Opcionales:
    viewportHeight = 460,
    prefetchPx = 300, // “acolchado” inferior para pre-cargar
}) {
    const listRef = useRef(null);

    const handleDragOver = (e) => { e.preventDefault(); };
    const handleDropAtEnd = (e) => { e.preventDefault(); onDrop?.(tracks.length); };

    const itemData = useMemo(() => ({
        onDragStart, onDragEnd, onDrop, onRemove
    }), [onDragStart, onDragEnd, onDrop, onRemove]);

    return (
        <div style={styles.panel} onDragOver={handleDragOver} onDrop={handleDropAtEnd}>
            <div style={styles.panelHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong title={title} style={styles.title}>
                        {title || `Playlist ${playlistId}`}
                    </strong>
                    {isLiked && <span style={styles.likedChip} title="Esta playlist solo copia (no mueve)">♥ Me gusta</span>}
                </div>
                {/* 👇 Renderiza el botón solo si hay onClose */}
                {onClose && (
                    <button className="btn small" onClick={onClose}>
                        Cerrar
                    </button>
                )}
            </div>

            <div style={styles.count}>
                {loading ? 'Cargando…' : `${tracks.length} / ${totalCount ?? tracks.length} pistas`}
            </div>

            <div style={styles.helpRow}>
                Arrastra canciones entre paneles. <span style={{ opacity: .8 }}>Mantén <kbd>Alt</kbd> para copiar.</span>
            </div>

            {/* Viewport fijo; Virtuoso virtualiza dentro */}
            <div style={{ height: viewportHeight }}>
                <Virtuoso
                    ref={listRef}
                    style={{ height: '100%' }}
                    data={tracks}
                    // Se dispara al llegar al final (con margen inferior):
                    endReached={() => { if (hasMore && !loadingMore) onLoadMore?.(); }}
                    increaseViewportBy={{ top: 0, bottom: prefetchPx }}
                    // Render de cada fila:
                    itemContent={(index, t) => (
                        <Row
                            key={`${t?.uri ?? 'row'}-${index}`}
                            track={t}
                            index={index}
                            itemData={itemData}
                        />
                    )}
                    // Footer opcional con loader:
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
    const { onDragStart, onDragEnd, onDrop, onRemove } = itemData;
    return (
        <TrackRow
            track={track}
            index={index}
            onDragStart={(ev) => onDragStart?.(track, ev)}
            onDragEnd={onDragEnd}
            onDropHere={() => onDrop?.(index)}
            onRemove={() => onRemove?.(track.uri)}
        />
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
    loader: {
        height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center',
        opacity: .7, fontSize: 12
    }
};
