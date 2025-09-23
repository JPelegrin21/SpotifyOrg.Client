// components/TrackRow.jsx
// ⬇️ Esta versión acepta 'highlighted' y 'selected' para teñir el tile.
// Si tu TrackRow ya tenía estilos propios, integra la lógica de background donde pintas el contenedor del tile.

export default function TrackRow({
    track,
    index,
    onDragStart,
    onDragEnd,
    onDropHere,
    onRemove,
    highlighted = false, // azul fuerte (reveal)
    selected = false,    // azul suave (selección normal)
}) {
    if (!track) return null;

    const tileBg = highlighted
        ? 'rgba(80,160,255,.22)'
        : selected
            ? 'rgba(80,160,255,.12)'
            : 'rgba(255,255,255,.08)'; // ← tu gris original (ajústalo si usabas otro)

    const tileBorder = highlighted
        ? '1px solid rgba(80,160,255,.45)'
        : '1px solid rgba(255,255,255,.12)';

    return (
        <div
            role="listitem"
            draggable
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onDrop={onDropHere}
            style={{
                display: 'grid',
                gridTemplateColumns: '40px 1fr auto',
                gap: 10,
                alignItems: 'center',
                padding: 10,
                borderRadius: 12,
                background: tileBg,      // 👈 el tile gris pasa a azul aquí
                border: tileBorder,
            }}
            title={track?.name || track?.uri}
        >
            {/* cover */}
            <img
                src={track?.album?.images?.[2]?.url || track?.album?.images?.[1]?.url || track?.album?.images?.[0]?.url || ''}
                alt=""
                style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover', background: '#222' }}
                loading="lazy"
                decoding="async"
            />

            {/* meta */}
            <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                    {track?.name || track?.uri}
                </div>
                <div style={{ opacity: .8, fontSize: 12, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                    {(track?.artists?.map?.(a => a?.name).join(', ') || '—')}{track?.album?.name ? ` · ${track.album.name}` : ''}
                </div>
            </div>

            {/* quitar */}
            {onRemove && (
                <button className="btn small" onClick={onRemove}>
                    Quitar
                </button>
            )}
        </div>
    );
}
