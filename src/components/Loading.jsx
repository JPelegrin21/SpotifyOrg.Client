export default function Loading({ label = 'Cargando…' }) {
    return (
        <div className="center">
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
                <div className="spinner" />
                <div className="small">{label}</div>
            </div>
        </div>
    );
}