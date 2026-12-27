import { normalizeServerUrl } from './config';

async function request(baseUrl, path, { method = 'GET', token = null, body = null, timeoutMs = 45000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(`${normalizeServerUrl(baseUrl)}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    let data = null;
    try {
      data = await res.json();
    } catch (_err) {
      data = null;
    }

    if (!res.ok) {
      const msg = data?.error || `Request failed (${res.status})`;
      const error = new Error(msg);
      error.status = res.status;
      throw error;
    }

    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Server is waking up or unreachable. Please try again in a few seconds.');
    }
    if (err.status) throw err;
    throw new Error('Could not reach the server. Check your internet or server URL.');
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  health(baseUrl) {
    return request(baseUrl, '/health', { timeoutMs: 20000 });
  },
  enter(baseUrl, { deviceId, secretCode, displayName, avatar }) {
    return request(baseUrl, '/api/enter', {
      method: 'POST',
      body: { deviceId, secretCode, displayName, avatar },
    });
  },
  updateProfile(baseUrl, token, patch) {
    return request(baseUrl, '/api/rooms/me/profile', {
      method: 'PATCH',
      token,
      body: patch,
    });
  },
  uploadMessage(baseUrl, token, { encryptedPayload, clientId, replyToId }) {
    return request(baseUrl, '/api/messages/upload', {
      method: 'POST',
      token,
      body: { encryptedPayload, clientId, replyToId },
      timeoutMs: 60000,
    });
  },
  createRoom(baseUrl, { displayName, avatar, roomName }) {
    return request(baseUrl, '/api/rooms', {
      method: 'POST',
      body: { displayName, avatar, roomName },
    });
  },
  joinRoom(baseUrl, { roomCode, displayName, avatar }) {
    return request(baseUrl, '/api/rooms/join', {
      method: 'POST',
      body: { roomCode, displayName, avatar },
    });
  },
  getMyRoom(baseUrl, token) {
    return request(baseUrl, '/api/rooms/me', { token });
  },
  updateSettings(baseUrl, token, patch) {
    return request(baseUrl, '/api/rooms/me/settings', {
      method: 'PATCH',
      token,
      body: patch,
    });
  },
  updateMood(baseUrl, token, mood) {
    return request(baseUrl, '/api/rooms/me/mood', {
      method: 'PATCH',
      token,
      body: { mood },
    });
  },
  getMessages(baseUrl, token, limit = 80) {
    return request(baseUrl, `/api/messages?limit=${limit}`, { token });
  },
  logout(baseUrl, token) {
    return request(baseUrl, '/api/logout', { method: 'POST', token });
  },
  registerPushToken(baseUrl, token, pushToken) {
    return request(baseUrl, '/api/push/register', {
      method: 'POST',
      token,
      body: { pushToken },
    });
  },
  clearMessages(baseUrl, token) {
    return request(baseUrl, '/api/messages', { method: 'DELETE', token });
  },
  destroyRoom(baseUrl, token) {
    return request(baseUrl, '/api/rooms/me', { method: 'DELETE', token });
  },
};
