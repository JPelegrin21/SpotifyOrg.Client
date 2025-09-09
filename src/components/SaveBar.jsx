export default function SaveBar({ visible, saving, onSave }) {
    if (!visible) return null;
    return (
        <div style={styles.bar}>
            <div style={{ opacity: .8 }}>Tienes cambios sin guardar</div>
            <button className="btn" onClick={onSave} disabled={saving}>
                {saving ? 'Guardando…' : 'Guardar cambios'}
            </button>
        </div>
    );
}

const styles = {
    bar: {
        position: 'sticky',
        bottom: 0,
        marginTop: 12,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        background: 'rgba(20,20,20,.85)',
        border: '1px solid rgba(255,255,255,.08)',
        borderRadius: 10,
        backdropFilter: 'blur(4px)',
    },
};
