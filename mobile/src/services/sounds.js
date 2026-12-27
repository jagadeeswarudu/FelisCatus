import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

const MUTE_KEY = 'felis_catus_sound_enabled_v1';

const SOUND_ASSETS = {
  tap: require('../../assets/sounds/tap.wav'),
  pop: require('../../assets/sounds/pop.wav'),
  send: require('../../assets/sounds/send.wav'),
  purr: require('../../assets/sounds/purr.wav'),
  meow: require('../../assets/sounds/meow.wav'),
  match: require('../../assets/sounds/match.wav'),
  win: require('../../assets/sounds/win.wav'),
  bonk: require('../../assets/sounds/bonk.wav'),
};

const playerCache = {};
let soundEnabled = true;
let audioInitialized = false;

async function ensureAudioReady() {
  if (audioInitialized) return;
  audioInitialized = true;
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
    });
  } catch (_err) {
    // Ignore on platforms where mode config is unsupported
  }
}

export async function loadSoundEnabled() {
  try {
    const val = await AsyncStorage.getItem(MUTE_KEY);
    if (val === '0') soundEnabled = false;
    else soundEnabled = true;
  } catch (_err) {
    soundEnabled = true;
  }
  return soundEnabled;
}

export function isSoundEnabled() {
  return soundEnabled;
}

export async function setSoundEnabled(next) {
  soundEnabled = Boolean(next);
  try {
    await AsyncStorage.setItem(MUTE_KEY, soundEnabled ? '1' : '0');
  } catch (_err) {
    // Ignore storage errors
  }
  if (soundEnabled) {
    playSound('meow');
  }
  return soundEnabled;
}

export function playSound(name) {
  if (!soundEnabled) return;
  const asset = SOUND_ASSETS[name];
  if (!asset) return;

  ensureAudioReady().catch(() => {});

  try {
    if (!playerCache[name]) {
      playerCache[name] = createAudioPlayer(asset);
    }
    const player = playerCache[name];
    player.seekTo(0);
    player.play();
  } catch (_err) {
    // Gracefully skip if device audio is busy or unsupported
  }
}
