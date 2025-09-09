export default function TrackRow({ track, index, onDragStart, onDragEnd, onDropHere, onRemove }) {
    const onDragStartLocal = (e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStart?.(e); // ← pasamos el evento para detectar Alt en el contenedor
    };
    const onDragOverLocal = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; };
    const onDropLocal = (e) => { e.preventDefault(); onDropHere?.(); };
    const onDragEndLocal = () => onDragEnd?.();

    const img = track.album?.images?.[2]?.url || track.album?.images?.[1]?.url || track.album?.images?.[0]?.url || '';

    return (
        <div style={styles.rowWrapper}>
            {/* Zona de caída antes de la fila */}
            <div onDragOver={onDragOverLocal} onDrop={onDropLocal} style={styles.dropZone} aria-hidden="true" />

            <div
                draggable
                onDragStart={onDragStartLocal}
                onDragEnd={onDragEndLocal}
                style={styles.row}
                role="listitem"
                title={`${track.name} · ${track.artists?.map(a => a.name).join(', ')}`}
            >
                <img src={img} alt="" width={40} height={40} style={{ borderRadius: 6, objectFit: 'cover' }} />
                <div style={{ display: 'grid', gap: 2 }}>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{track.name}</div>
                    <div style={{ fontSize: 12, opacity: .8 }}>
                        {track.artists?.map(a => a.name).join(', ')} · {track.album?.name}
                    </div>
                </div>
                <button className="btn small" onClick={onRemove} style={{ marginLeft: 'auto' }}>Quitar</button>
            </div>
        </div>
    );
}

const styles = {
    rowWrapper: { display: 'grid', gap: 6 },
    dropZone: { height: 10, borderRadius: 6, border: '1px dashed transparent' },
    row: {
        display: 'grid', gridTemplateColumns: '40px 1fr auto', alignItems: 'center',
        gap: 10, padding: 8, borderRadius: 8, background: 'rgba(0,0,0,.25)', border: '1px solid rgba(255,255,255,.06)',
    },
};
