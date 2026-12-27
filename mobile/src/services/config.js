import Constants from 'expo-constants';

export const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  Constants.expoConfig?.extra?.apiUrl ||
  'https://felis-catus-backend.onrender.com';

// Shared encryption key bundled into the app for zero-login E2EE.
// Override with EXPO_PUBLIC_ROOM_KEY when building your private APK.
export const SHARED_ROOM_KEY =
  process.env.EXPO_PUBLIC_ROOM_KEY ||
  Constants.expoConfig?.extra?.roomKey ||
  'felis-catus-private-2person-key';

export function normalizeServerUrl(url) {
  if (!url || typeof url !== 'string') return DEFAULT_API_URL;
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_API_URL;
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}
