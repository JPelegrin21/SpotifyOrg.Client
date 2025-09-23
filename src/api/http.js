export const API_BASE = import.meta.env.VITE_API_BASE_URL || 'https://localhost:7227';

async function request(path, init = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: { 'Accept': 'application/json', ...(init.headers || {}) },
    ...init,
  });
  const contentType = res.headers.get('content-type') || '';
  const isJSON = contentType.includes('application/json');
  const data = isJSON ? await res.json() : await res.text();
  if (!res.ok) {
    const message = isJSON ? (data.message || JSON.stringify(data)) : data;
    throw new Error(message || `HTTP ${res.status}`);
  }
  return data;
}

export const api = {
  // EXISTENTES
  getLoginUrl() {
    return request('/auth/login');
  },
  getAuthStatus() {
    return request('/auth/status');
  },
  getMyPlaylists() {
    return request('/user/me/playlists');
  },

  getPlaylistTracks(id, params = {}) {
    if (!id) throw new Error('playlistId requerido');
    const qs = new URLSearchParams(params).toString();
    const path = `/api/playlists/${encodeURIComponent(id)}/tracks${qs ? `?${qs}` : ''}`;
    return request(path);
  },

  applyPlaylistOps(opsByPlaylist) {
    if (!opsByPlaylist || typeof opsByPlaylist !== 'object') {
      throw new Error('opsByPlaylist inválido');
    }
    return request('/api/playlists/ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ opsByPlaylist }),
    });
  },

  getLikedTracks({ limit = 50, offset = 0 } = {}) {
    return request(`/api/me/tracks?limit=${limit}&offset=${offset}`);
  },

  getPlaylistContains(id, uri) {
    if (!id) throw new Error('playlistId requerido');
    if (!uri) throw new Error('uri requerido');
    const path = `/api/playlists/${encodeURIComponent(id)}/contains?uri=${encodeURIComponent(uri)}`;
    return request(path);
  },

};
