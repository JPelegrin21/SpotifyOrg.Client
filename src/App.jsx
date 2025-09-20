import { useState, useEffect } from 'react';
import Header from './components/Header';
import AuthGate from './components/AuthGate';
import PlaylistCarousel from './components/PlaylistCarousel';
import PlaylistWorkspace from './components/PlaylistWorkspace';
import { api } from './api/http';
import LikedSongsPanel from './components/LikedSongsPanel';
import './styles/base.css';

export default function App() {
  useEffect(() => {
    document.title = 'Spotify Playlists';
  }, []);

  const [openRequest, setOpenRequest] = useState(null);

  return (
    <>
      <Header />
      <AuthGate>
        {({ user, playlists }) => {
          const likedIds = new Set(); // “Me gusta” no es playlist

          return (
            <div className="container"
              style={{
                marginTop: 16,
                // ↓ menos aire a los lados
                paddingLeft: 12,
                paddingRight: 12,
                // ↓ ensancha el contenido para que haya menos blanco a los lados
                maxWidth: 1440,
                marginLeft: 'auto',
                marginRight: 'auto',
              }}>
              {/* Layout: card a la izquierda, liked a la derecha */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 360px',
                  gap: 16,
                  alignItems: 'start',
                }}
              >
                {/* IZQUIERDA: card con carrusel + workspace */}
                <div className="card" style={{ padding: 24, minWidth: 0 /* 👈 CLAVE para que el scroll funcione */ }}>
                  {/* Wrapper para forzar scroll horizontal del carrusel */}
                  <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                    <div style={{ width: 'max-content' }}>
                      <PlaylistCarousel
                        items={playlists.items}
                        title={`Playlists de ${user?.display_name ?? 'tú'}`}
                        onSelect={(pl) =>
                          setOpenRequest({
                            id: pl.id,
                            name: pl.name,
                            images: pl.images,
                            reqKey: Date.now(),
                          })
                        }
                      />
                    </div>
                  </div>

                  <div style={{ marginTop: 16 }}>
                    <PlaylistWorkspace
                      openRequest={openRequest}
                      likedIds={likedIds}
                      onNeedTracks={async (playlistId, { limit = 100, offset = 0 } = {}) => {
                        const res = await api.getPlaylistTracks(playlistId, { limit, offset });
                        // Spotify-like paging: res.items[], res.total, res.limit, res.offset, res.next
                        return {
                          tracks: (res.items || []).map(x => x.track),
                          total: res.total ?? (res.items?.length ?? 0),
                          limit: res.limit ?? limit,
                          offset: res.offset ?? offset,
                          hasMore: !!res.next || ((res.offset ?? offset) + (res.limit ?? limit) < (res.total ?? 0)),
                        };
                      }}
                      onSave={async (opsByPlaylist) => {
                        await api.applyPlaylistOps(opsByPlaylist);
                      }}
                    />

                  </div>
                </div>
                {/* DERECHA: panel de “Tus me gusta” independiente */}
                <div style={{ marginTop: 100 }}>
                  <LikedSongsPanel />
                </div>
              </div>
            </div>
          );
        }}
      </AuthGate>
    </>
  );
}
