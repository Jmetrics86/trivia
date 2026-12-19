const HOST_SESSION_KEY = 'ivcf_mp_host_v1';
const PLAYER_SESSION_KEY = 'ivcf_mp_player_v1';

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function createRoom(payload) {
  return apiJson('/api/rooms', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function fetchRoom(code, { hostToken = null, playerId = null } = {}) {
  const clean = encodeURIComponent(String(code || '').trim().toUpperCase());
  const params = new URLSearchParams();
  if (playerId) params.set('playerId', playerId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const headers = hostToken ? { Authorization: `Bearer ${hostToken}` } : {};
  return apiJson(`/api/rooms/${clean}${qs}`, { method: 'GET', headers });
}

export async function syncHostRoom(code, hostToken, payload) {
  const clean = encodeURIComponent(String(code || '').trim().toUpperCase());
  return apiJson(`/api/rooms/${clean}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${hostToken}` },
    body: JSON.stringify({ action: 'sync', ...payload })
  });
}

export async function closeHostRoom(code, hostToken) {
  const clean = encodeURIComponent(String(code || '').trim().toUpperCase());
  return apiJson(`/api/rooms/${clean}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${hostToken}` },
    body: JSON.stringify({ action: 'close' })
  });
}

export async function joinRoom(code, payload) {
  const clean = encodeURIComponent(String(code || '').trim().toUpperCase());
  return apiJson(`/api/rooms/${clean}/join`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function submitPlayerAnswer(code, payload) {
  const clean = encodeURIComponent(String(code || '').trim().toUpperCase());
  return apiJson(`/api/rooms/${clean}/answer`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function saveHostSession(session) {
  try {
    localStorage.setItem(HOST_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export function loadHostSession() {
  try {
    const raw = localStorage.getItem(HOST_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearHostSession() {
  try {
    localStorage.removeItem(HOST_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function savePlayerSession(session) {
  try {
    localStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function loadPlayerSession() {
  try {
    const raw = localStorage.getItem(PLAYER_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearPlayerSession() {
  try {
    localStorage.removeItem(PLAYER_SESSION_KEY);
  } catch {
    // ignore
  }
}
