import { io } from 'socket.io-client';
import { normalizeServerUrl } from './config';

let activeSocket = null;

export function connectSocket(serverUrl, token) {
  disconnectSocket();
  activeSocket = io(normalizeServerUrl(serverUrl), {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1200,
    reconnectionDelayMax: 6000,
    timeout: 30000,
  });
  return activeSocket;
}

export function getSocket() {
  return activeSocket;
}

export function disconnectSocket() {
  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
    activeSocket = null;
  }
}
