import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as ExpoCrypto from 'expo-crypto';

const SESSION_KEY = 'felis_catus_session_v1';
const DEVICE_ID_KEY = 'felis_catus_device_id_v1';
const PIN_KEY = 'felis_catus_pin_v1';
const PREFS_KEY = 'felis_catus_prefs_v1';
const CHAT_BG_KEY = 'felis_catus_chat_bg_v1';

async function secureSet(key, value) {
  try {
    const available = await SecureStore.isAvailableAsync();
    if (available) {
      await SecureStore.setItemAsync(key, value);
      return;
    }
  } catch (_err) {
    // Fallback below (e.g., web preview)
  }
  await AsyncStorage.setItem(key, value);
}

async function secureGet(key) {
  try {
    const available = await SecureStore.isAvailableAsync();
    if (available) {
      return await SecureStore.getItemAsync(key);
    }
  } catch (_err) {
    // Fallback below
  }
  return AsyncStorage.getItem(key);
}

async function secureDelete(key) {
  try {
    const available = await SecureStore.isAvailableAsync();
    if (available) {
      await SecureStore.deleteItemAsync(key);
      return;
    }
  } catch (_err) {
    // Fallback below
  }
  await AsyncStorage.removeItem(key);
}

export async function getOrCreateDeviceId() {
  const existing = await secureGet(DEVICE_ID_KEY);
  if (existing && existing.length >= 8) return existing;
  const bytes = await ExpoCrypto.getRandomBytesAsync(16);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const deviceId = `fc_${hex}`;
  await secureSet(DEVICE_ID_KEY, deviceId);
  return deviceId;
}

export async function clearDeviceId() {
  await secureDelete(DEVICE_ID_KEY);
}

export async function saveSession(session) {
  await secureSet(SESSION_KEY, JSON.stringify(session));
}

export async function loadSession() {
  const raw = await secureGet(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_err) {
    return null;
  }
}

export async function clearSession() {
  await secureDelete(SESSION_KEY);
}

export async function savePin(pin) {
  if (!pin) {
    await secureDelete(PIN_KEY);
    return;
  }
  await secureSet(PIN_KEY, pin);
}

export async function loadPin() {
  return secureGet(PIN_KEY);
}

export async function savePrefs(prefs) {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export async function saveChatBg(uri) {
  if (!uri) {
    await AsyncStorage.removeItem(CHAT_BG_KEY);
    return;
  }
  await AsyncStorage.setItem(CHAT_BG_KEY, uri);
}

export async function loadChatBg() {
  return AsyncStorage.getItem(CHAT_BG_KEY);
}

export async function loadPrefs() {
  const raw = await AsyncStorage.getItem(PREFS_KEY);
  if (!raw) return { themeMode: 'system', serverUrl: '' };
  try {
    return JSON.parse(raw);
  } catch (_err) {
    return { themeMode: 'system', serverUrl: '' };
  }
}
