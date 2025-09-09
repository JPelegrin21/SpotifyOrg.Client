import TrackRow from './TrackRow';

export default function PlaylistPanel({
    playlistId,
    title,
    isLiked = false,
    tracks,
    loading,
    onClose,
    onDragStart,
    onDragEnd,
    onDrop,
    onRemove,
}) {
    const handleDragOver = (e) => { e.preventDefault(); };
    const handleDropAtEnd = (e) => { e.preventDefault(); onDrop?.(tracks.length); };

    return (
        <div style={styles.panel} onDragOver={handleDragOver} onDrop={handleDropAtEnd}>
            <div style={styles.panelHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong title={title} style={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden', maxWidth: 180 }}>
                        {title || `Playlist ${playlistId}`}
                    </strong>
                    {isLiked && <span style={styles.likedChip} title="Esta playlist solo copia (no mueve)">♥ Me gusta</span>}
                </div>
                <button className="btn small" onClick={onClose}>Cerrar</button>
            </div>

            <div style={styles.count}>
                {loading ? 'Cargando…' : `${tracks.length} pistas`}
            </div>

            <div style={styles.helpRow}>
                Arrastra canciones entre paneles. <span style={{ opacity: .8 }}>Mantén <kbd>Alt</kbd> para copiar.</span>
            </div>

            <div style={styles.list} role="list">
                {tracks.map((t, i) => (
                    <TrackRow
                        key={t.uri}
                        track={t}
                        index={i}
                        onDragStart={(ev) => onDragStart?.(t, ev)}
                        onDragEnd={onDragEnd}
                        onDropHere={() => onDrop?.(i)}
                        onRemove={() => onRemove?.(t.uri)}
                    />
                ))}
            </div>
        </div>
    );
}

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
    likedChip: {
        fontSize: 11, padding: '2px 6px', borderRadius: 999,
        background: 'rgba(255, 80, 140, .12)', border: '1px solid rgba(255, 80, 140, .5)',
    },
    count: { padding: '6px 10px', fontSize: 12, opacity: .8 },
    helpRow: { padding: '0 10px 8px', fontSize: 12, opacity: .7 },
    list: { overflowY: 'auto', padding: 8, display: 'grid', gap: 8 },
};
