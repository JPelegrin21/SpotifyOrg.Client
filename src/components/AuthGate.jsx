import { useEffect, useMemo, useRef, useState } from 'react';
import { api, API_BASE } from '../api/http';
import Loading from './Loading';


export default function AuthGate({ children }) {
  const [loading, setLoading] = useState(true);
  const [loginUrl, setLoginUrl] = useState(null);
  const [error, setError] = useState(null);

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [playlists, setPlaylists] = useState(null);

  const [attempt, setAttempt] = useState(0);
  const redirectTimer = useRef(null);

  const isCallbackRoute =
    typeof window !== 'undefined' &&
    window.location.pathname.startsWith('/auth/callback');

  const clearTimer = () => {
    if (redirectTimer.current) {
      clearTimeout(redirectTimer.current);
      redirectTimer.current = null;
    }
  };

  // 1) Comprobar estado de sesión al montar
  useEffect(() => {

    console.log("Comienza AuthGate");
    debugger;

    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        // Evita comprobar status si estás en /auth/callback (deja cargar la página)
        if (isCallbackRoute) {
          setLoading(false);
          return;
        }

        const { authenticated, user } = await api.getAuthStatus(); // GET /auth/status
        if (!alive) return;
        setIsAuthenticated(!!authenticated);
        setUser(user || null);

        // Si ya estás autenticado, carga playlists
        if (authenticated) {
          const data = await api.getMyPlaylists();
          if (!alive) return;
          setPlaylists(data);
        }
        else if (sessionStorage.getItem('oauth_in_progress') !== '1') {
          await startLogin(alive);
        }
      } catch (e) {
        if (!alive) return;
        setError(e?.message || 'No se pudo comprobar el estado de autenticación');
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
      clearTimer();
    };

  }, [attempt]);

  const startLogin = async (aliveFlag = true) => {
    try {
      setError(null);
      setLoginUrl(null);
      clearTimer();

      // Marca que el flujo OAuth está en curso (evita bucles si el user vuelve atrás)
      sessionStorage.setItem('oauth_in_progress', '1');

      const { url } = await api.getLoginUrl();
      if (!aliveFlag) return;

      setLoginUrl(url);
      redirectTimer.current = setTimeout(() => {
        if (url) window.location.href = url;
      }, 800);
    } catch (err) {
      if (!aliveFlag) return;
      setError(err?.message || 'No se pudo obtener la URL de login');
      // si falla, libera la bandera para permitir reintento
      sessionStorage.removeItem('oauth_in_progress');
    }
  };

  const handleRetry = () => setAttempt(n => n + 1);

  const hint = useMemo(() => `Servidor: ${API_BASE}`, []);

  // 2) Estados de UI
  if (isCallbackRoute) {
    return <Loading label="Procesando credenciales de Spotify…" />;
  }

  if (loading) {
    return <Loading label="Comprobando sesión…" />;
  }

  if (!isAuthenticated) {

    return (
      <div className="container">
        <div className="card" style={{ padding: 28 }}>
          <h1 style={{ marginTop: 0 }}>Conectar con Spotify</h1>
          <p className="subtitle" style={{ marginTop: 8 }}>
            Vamos a iniciar sesión para que el servidor pueda operar con tu cuenta (OAuth).
          </p>

          {error ? (
            <div
              style={{
                background: 'rgba(255,0,0,.06)',
                border: '1px solid #6b2b2b',
                color: '#f2c6c6',
                borderRadius: 12,
                padding: 14,
                margin: '16px 0',
              }}
            >
              <strong>Problema al contactar con el backend.</strong>
              <div className="small" style={{ marginTop: 6 }}>{error}</div>
              <div className="small" style={{ marginTop: 4 }}>
                ¿Está corriendo en <span className="code">{hint}</span>?
              </div>
              <div style={{ marginTop: 10 }}>
                <button className="btn" onClick={handleRetry}>
                  Reintentar
                </button>
              </div>
            </div>
          ) : (
            <div className="card" style={{ marginTop: 16, background: 'transparent', borderStyle: 'dashed' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div className="small">Redirigiendo a Spotify…</div>
                  <div className="small">{hint}</div>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  {loginUrl && (
                    <a className="btn" href={loginUrl}>
                      Ir ahora
                    </a>
                  )}
                  <button className="btn secondary" onClick={handleRetry}>
                    Reintentar
                  </button>
                </div>
              </div>
            </div>
          )}

          <details style={{ marginTop: 14 }}>
            <summary className="small">Detalles técnicos</summary>
            <ul className="small">
              <li>Primero se llama <span className="code">GET /auth/status</span>.</li>
              <li>Si no hay sesión, se pide <span className="code">GET /auth/login</span> y se redirige a Spotify.</li>
              <li>Tras autorizar, el backend crea cookie y redirige de vuelta; entonces cargamos <span className="code">/api/me/playlists</span>.</li>
            </ul>
          </details>
        </div>
      </div>
    );
  }

  //Authenticated
  
  if (typeof children === 'function') {
    return children({ user, playlists });
  }

  if (!playlists) {
    return <Loading label="Cargando tus playlists…" />;
  }

  return (
    <div className="container">
      {children || (
        <div className="card" style={{ padding: 24 }}>
          <h2 style={{ marginTop: 0 }}>Tus playlists</h2>
          <ul style={{ marginTop: 10 }}>
            {playlists.items?.map((p) => (
              <li key={p.id} style={{ padding: '8px 0', borderBottom: '1px solid #3333' }}>
                <strong>{p.name}</strong>
                <div className="small">{p.tracks?.total ?? 0} pistas</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
