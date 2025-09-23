// components/PlaylistCarousel.jsx
import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * props:
 *  - items: array de playlists de Spotify (p.ej. playlists.items del payload original)
 *  - title?: string
 *  - onSelect?: (playlist) => any
 */
export default function PlaylistCarousel({ items = [], title = 'Tus playlists', onSelect }) {
  const containerRef = useRef(null);
  const snapTimerRef = useRef(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [noSnap, setNoSnap] = useState(false);

  // OVERRIDES de totales recibidos del Workspace
  const [totalsOverride, setTotalsOverride] = useState({}); // { [playlistId]: totalReal }

  const cardWidth = 220;
  const scrollStep = cardWidth * 2.5;

  const playlists = useMemo(() => {
    const seen = new Set();
    return (items || []).filter(p => {
      if (!p || !p.id || seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
  }, [items]);

  const updateArrows = () => {
    const el = containerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const nextLeft = scrollLeft > 0;
    const nextRight = scrollLeft + clientWidth < scrollWidth - 1;
    setCanLeft(prev => (prev !== nextLeft ? nextLeft : prev));
    setCanRight(prev => (prev !== nextRight ? nextRight : prev));
  };

  const kickNoSnap = () => {
    if (!noSnap) setNoSnap(true);
    clearTimeout(snapTimerRef.current);
    snapTimerRef.current = setTimeout(() => setNoSnap(false), 180);
  };

  // Escuchar eventos del Workspace con el total real
  useEffect(() => {
    const handler = (e) => {
      const { id, total } = e.detail || {};
      if (!id || typeof total !== 'number') return;
      setTotalsOverride(prev => (prev[id] === total ? prev : { ...prev, [id]: total }));
    };
    window.addEventListener('playlist-total-update', handler);
    return () => window.removeEventListener('playlist-total-update', handler);
  }, []);

  useEffect(() => {
    updateArrows();
    const el = containerRef.current;
    if (!el) return;

    let ticking = false;
    const onScroll = () => {
      kickNoSnap();
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { updateArrows(); ticking = false; });
    };

    const onScrollEnd = () => {
      clearTimeout(snapTimerRef.current);
      setNoSnap(false);
    };

    const onWheel = () => kickNoSnap();
    const onPointerDown = () => kickNoSnap();
    const onTouchStart = () => kickNoSnap();

    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: true });
    el.addEventListener('pointerdown', onPointerDown, { passive: true });
    el.addEventListener('touchstart', onTouchStart);
    if ('onscrollend' in el) el.addEventListener('scrollend', onScrollEnd);

    const onResize = () => updateArrows();
    window.addEventListener('resize', onResize);

    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('touchstart', onTouchStart);
      if ('onscrollend' in el) el.removeEventListener('scrollend', onScrollEnd);
      window.removeEventListener('resize', onResize);
      clearTimeout(snapTimerRef.current);
    };
  }, [playlists.length, noSnap]);

  const scrollByDir = (dir) => {
    const el = containerRef.current;
    if (!el) return;
    kickNoSnap();
    el.scrollBy({ left: dir * scrollStep, behavior: 'smooth' });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); scrollByDir(+1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); scrollByDir(-1); }
  };

  const getCover = (p) =>
    p?.images?.[0]?.url || p?.images?.[1]?.url || p?.images?.[2]?.url || '';

  return (
    <div style={styles.wrapper}>
      <div style={styles.header}>
        <h2 style={styles.title}>{title}</h2>
        <div style={styles.hint}>Usa las flechas o arrastra con el trackpad/ratón</div>
      </div>

      <div style={styles.carouselBox} onKeyDown={handleKeyDown}>
        <button
          type="button"
          aria-label="Desplazar a la izquierda"
          disabled={!canLeft}
          onClick={() => scrollByDir(-1)}
          style={{ ...styles.arrowBtn, ...styles.leftBtn, opacity: canLeft ? 1 : 0.4 }}
        >‹</button>

        <div
          ref={containerRef}
          style={{ ...styles.scroller, ...(noSnap ? styles.noSnap : null) }}
          role="list"
          tabIndex={0}
          aria-label="Carrusel de playlists"
        >
          {playlists.map((p) => {
            const img = getCover(p);
            const tracks = (typeof totalsOverride[p.id] === 'number')
              ? totalsOverride[p.id]
              : (p?.tracks?.total ?? 0);
            const owner = p?.owner?.display_name || p?.owner?.id || '—';
            return (
              <button
                key={p.id}
                role="listitem"
                style={styles.card}
                className="playlist-card"
                onClick={() => onSelect?.(p)}
                title={`${p.name} · ${tracks} pistas · por ${owner}`}
              >
                <div style={styles.coverBox}>
                  {img ? (
                    <img
                      src={img}
                      alt={`Portada de la playlist ${p.name}`}
                      style={styles.coverImg}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div style={styles.coverFallback}>♫</div>
                  )}
                </div>

                <div style={styles.meta}>
                  <div style={styles.name} className="line-clamp-2">{p.name}</div>
                  <div style={styles.sub}>
                    {tracks} {tracks === 1 ? 'canción' : 'canciones'} · {owner}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-label="Desplazar a la derecha"
          disabled={!canRight}
          onClick={() => scrollByDir(+1)}
          style={{ ...styles.arrowBtn, ...styles.rightBtn, opacity: canRight ? 1 : 0.4 }}
        >›</button>
      </div>
    </div>
  );
}

const styles = {
  wrapper: { width: '100%', marginTop: 8 },
  header: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 16,
    marginBottom: 8,
  },
  title: { margin: 0, fontSize: 20, fontWeight: 700 },
  hint: { fontSize: 12, opacity: 0.7 },
  carouselBox: { position: 'relative' },
  scroller: {
    display: 'grid',
    gridAutoFlow: 'column',
    gridAutoColumns: 'minmax(200px, 220px)',
    gap: 14,
    overflowX: 'auto',
    overflowY: 'hidden',
    padding: '6px 42px',
    scrollBehavior: 'smooth',
    scrollSnapType: 'x proximity',
    WebkitOverflowScrolling: 'touch',
    willChange: 'scroll-position',
    overscrollBehaviorX: 'contain',
    scrollbarGutter: 'stable',
  },
  noSnap: { scrollSnapType: 'none' },
  card: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
    textAlign: 'left',
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 14,
    padding: 10,
    cursor: 'pointer',
    scrollSnapAlign: 'start',
    outline: 'none',
  },
  coverBox: {
    position: 'relative',
    width: '100%',
    aspectRatio: '1 / 1',
    borderRadius: 12,
    overflow: 'hidden',
    background: 'linear-gradient(45deg, #222, #333)',
    border: '1px solid rgba(255,255,255,0.06)',
  },
  coverImg: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
  coverFallback: { width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontSize: 42, opacity: 0.5 },
  meta: { display: 'grid', gap: 4 },
  name: { fontWeight: 600, fontSize: 14, lineHeight: 1.2 },
  sub: { fontSize: 12, opacity: 0.8 },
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
    lineHeight: 1,
    cursor: 'pointer',
    zIndex: 1,
    userSelect: 'none',
  },
  leftBtn: { left: 6 },
  rightBtn: { right: 6 },
};
