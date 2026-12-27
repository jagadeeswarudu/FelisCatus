import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  ActivityIndicator,
  StyleSheet,
  useColorScheme,
  AppState,
  BackHandler,
  Alert,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { PALETTES } from './src/constants/theme';
import { DEFAULT_API_URL, normalizeServerUrl } from './src/services/config';
import {
  getOrCreateDeviceId,
  clearDeviceId,
  loadSession,
  saveSession,
  clearSession,
  loadPin,
  savePin,
  loadPrefs,
  savePrefs,
} from './src/services/storage';
import { api } from './src/services/api';
import { loadSoundEnabled, setSoundEnabled, playSound } from './src/services/sounds';
import { initNotifications, getExpoPushToken } from './src/services/notifications';
import { disconnectSocket } from './src/services/socket';

import CatMark from './src/components/CatMark';
import PinLockScreen from './src/components/PinLockScreen';
import HomeScreen from './src/screens/HomeScreen';
import ChatScreen from './src/screens/ChatScreen';
import TicTacToeScreen from './src/screens/TicTacToeScreen';
import BingoScreen from './src/screens/BingoScreen';
import MemoryGameScreen from './src/screens/MemoryGameScreen';
import CatCatchScreen from './src/screens/CatCatchScreen';

export default function App() {
  const systemScheme = useColorScheme();
  const [booting, setBooting] = useState(true);
  const [screen, setScreen] = useState('home'); // home | secretGate | chat | bingo | tictactoe | memory | catch
  const [gateTarget, setGateTarget] = useState('chat');

  const [submitting, setSubmitting] = useState(false);
  const [secretCode, setSecretCode] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [themeMode, setThemeMode] = useState('system');
  const [soundOn, setSoundOn] = useState(true);
  const [serverUrl, setServerUrl] = useState(DEFAULT_API_URL);

  const [pin, setPin] = useState('');
  const [locked, setLocked] = useState(false);
  const [settingUpPin, setSettingUpPin] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);
  const backgroundedAtRef = useRef(null);

  const resolvedMode =
    themeMode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : themeMode;
  const theme = PALETTES[resolvedMode];

  useEffect(() => {
    (async () => {
      try {
        const [savedSession, savedPin, savedPrefs, savedSound] = await Promise.all([
          loadSession(),
          loadPin(),
          loadPrefs(),
          loadSoundEnabled(),
        ]);
        setSoundOn(savedSound);
        initNotifications().catch(() => {});
        const initialUrl = savedPrefs?.serverUrl || DEFAULT_API_URL;
        if (savedPrefs?.themeMode) setThemeMode(savedPrefs.themeMode);
        setServerUrl(initialUrl);

        if (savedPin) {
          setPin(savedPin);
          setLocked(true);
        }

        if (savedSession?.token && savedSession?.secretKey && savedSession?.room) {
          setSession({
            ...savedSession,
            serverUrl: savedSession.serverUrl || initialUrl,
          });
        }
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  // Register Expo Push Token whenever a session is active (works on standalone .apk builds)
  useEffect(() => {
    if (!session?.token || !session?.serverUrl) return;
    getExpoPushToken()
      .then((pushToken) => {
        if (pushToken) {
          api.registerPushToken(session.serverUrl, session.token, pushToken).catch(() => {});
        }
      })
      .catch(() => {});
  }, [session?.token, session?.serverUrl]);

  // Handle Android hardware back button & swipe-back gesture
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (settingUpPin) {
        setSettingUpPin(false);
        return true;
      }
      if (locked && pin) {
        return false;
      }
      if (screen !== 'home') {
        setScreen('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [screen, settingUpPin, locked, pin]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background' || next === 'inactive') {
        backgroundedAtRef.current = Date.now();
      } else if (next === 'active' && pin) {
        const awayMs = backgroundedAtRef.current ? Date.now() - backgroundedAtRef.current : 0;
        if (awayMs > 4000) setLocked(true);
        backgroundedAtRef.current = null;
      }
      setAppState(next);
    });
    return () => sub.remove();
  }, [pin]);

  const requireSecretFor = useCallback(
    (target) => {
      setError('');
      if (session?.token) {
        setScreen(target);
      } else {
        setGateTarget(target);
        setScreen('secretGate');
      }
    },
    [session]
  );

  const handleOpenChat = useCallback(() => requireSecretFor('chat'), [requireSecretFor]);

  const handleOpenScreen = useCallback(
    (target) => {
      setScreen(target);
    },
    []
  );

  const handleEnterChat = useCallback(async () => {
    const cleanCode = secretCode.trim();
    if (!cleanCode) {
      setError('Enter the secret code.');
      return;
    }
    const activeUrl = normalizeServerUrl(serverUrl);
    setError('');
    setSubmitting(true);
    try {
      const deviceId = await getOrCreateDeviceId();
      const data = await api.enter(activeUrl, { deviceId, secretCode: cleanCode });
      const nextSession = {
        token: data.token,
        secretKey: cleanCode,
        serverUrl: activeUrl,
        room: data.room,
        me: data.me,
        partner: data.partner,
      };
      await savePrefs({ themeMode, serverUrl: activeUrl });
      await saveSession(nextSession);
      setServerUrl(activeUrl);
      setSecretCode('');
      setSession(nextSession);
      setScreen(gateTarget || 'chat');
    } catch (err) {
      setError(err.message || 'Incorrect secret code.');
    } finally {
      setSubmitting(false);
    }
  }, [secretCode, serverUrl, themeMode, gateTarget]);

  const handleChangeServerUrl = useCallback(
    async (nextUrl) => {
      const normalized = normalizeServerUrl(nextUrl);
      setServerUrl(normalized);
      await savePrefs({ themeMode, serverUrl: normalized });
      disconnectSocket();
      await clearSession();
      setSession(null);
      setScreen('secretGate');
    },
    [themeMode]
  );

  const handleToggleSound = useCallback(async () => {
    const next = !soundOn;
    setSoundOn(next);
    await setSoundEnabled(next);
  }, [soundOn]);

  const handleCycleTheme = useCallback(async () => {
    const order = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(themeMode) + 1) % order.length];
    setThemeMode(next);
    await savePrefs({ themeMode: next, serverUrl });
  }, [themeMode, serverUrl]);

  const handleUpdateRoomState = useCallback((patch) => {
    setSession((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, ...patch };
      saveSession(updated).catch(() => {});
      return updated;
    });
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      if (session?.token && session?.serverUrl) {
        await api.logout(session.serverUrl, session.token);
      }
    } catch (_err) {
      // Proceed locally even if unreachable
    }
    disconnectSocket();
    await clearSession();
    await clearDeviceId();
    setSession(null);
    setSecretCode('');
    setError('');
    setScreen('home');
  }, [session]);

  const handleSessionReset = useCallback(async () => {
    disconnectSocket();
    await clearSession();
    setSession(null);
    setScreen('secretGate');
  }, []);

  const handleTogglePin = useCallback(() => {
    if (pin) {
      Alert.alert('Disable App Lock?', 'Anyone with access to this phone can open the app.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Turn off PIN',
          style: 'destructive',
          onPress: async () => {
            await savePin('');
            setPin('');
            setLocked(false);
          },
        },
      ]);
    } else {
      setSettingUpPin(true);
    }
  }, [pin]);

  const handlePinCreated = useCallback(async (newPin) => {
    await savePin(newPin);
    setPin(newPin);
    setSettingUpPin(false);
    Alert.alert('App Lock enabled', 'Felis Catus will now ask for your PIN on open.');
  }, []);

  if (booting) {
    return (
      <SafeAreaProvider>
        <View style={[styles.splash, { backgroundColor: theme.bg }]}>
          <StatusBar style={theme.statusBar} />
          <CatMark size={84} color={theme.accent} />
          <ActivityIndicator style={styles.loader} color={theme.accent} />
        </View>
      </SafeAreaProvider>
    );
  }

  if (appState !== 'active' && screen === 'chat') {
    return (
      <SafeAreaProvider>
        <View style={[styles.splash, { backgroundColor: theme.bg }]}>
          <StatusBar style={theme.statusBar} />
          <CatMark size={88} color={theme.accent} />
          <Text style={[styles.brand, { color: theme.text }]}>Felis Catus</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  if (settingUpPin) {
    return (
      <SafeAreaProvider>
        <StatusBar style={theme.statusBar} />
        <PinLockScreen
          theme={theme}
          mode="setup"
          onSuccess={handlePinCreated}
          onCancel={() => setSettingUpPin(false)}
        />
      </SafeAreaProvider>
    );
  }

  if (locked && pin) {
    return (
      <SafeAreaProvider>
        <StatusBar style={theme.statusBar} />
        <PinLockScreen
          theme={theme}
          mode="unlock"
          expectedPin={pin}
          onSuccess={() => setLocked(false)}
        />
      </SafeAreaProvider>
    );
  }

  if (screen === 'tictactoe') {
    return (
      <SafeAreaProvider>
        <StatusBar style={theme.statusBar} />
        <TicTacToeScreen
          theme={theme}
          session={session}
          onRequireSecret={() => requireSecretFor('tictactoe')}
          onBack={() => setScreen('home')}
        />
      </SafeAreaProvider>
    );
  }

  if (screen === 'bingo') {
    return (
      <SafeAreaProvider>
        <StatusBar style={theme.statusBar} />
        <BingoScreen
          theme={theme}
          session={session}
          initialMode={gateTarget === 'bingo' && session?.token ? 'online' : 'cat'}
          onRequireSecret={() => requireSecretFor('bingo')}
          onSessionExpired={() => {
            setGateTarget('bingo');
            handleSessionReset();
          }}
          onBack={() => setScreen('home')}
        />
      </SafeAreaProvider>
    );
  }

  if (screen === 'memory') {
    return (
      <SafeAreaProvider>
        <StatusBar style={theme.statusBar} />
        <MemoryGameScreen theme={theme} onBack={() => setScreen('home')} />
      </SafeAreaProvider>
    );
  }

  if (screen === 'catch') {
    return (
      <SafeAreaProvider>
        <StatusBar style={theme.statusBar} />
        <CatCatchScreen theme={theme} onBack={() => setScreen('home')} />
      </SafeAreaProvider>
    );
  }

  if (screen === 'secretGate') {
    const gateTitle =
      gateTarget === 'bingo'
        ? 'Bingo'
        : gateTarget === 'tictactoe'
          ? 'Online Tic-Tac-Paw'
          : 'Hoii muchuuu Kothi 🐒';
    return (
      <SafeAreaProvider>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.bg }]}>
          <StatusBar style={theme.statusBar} />
          <View style={styles.gateHeader}>
            <TouchableOpacity onPress={() => setScreen('home')} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={24} color={theme.text} />
            </TouchableOpacity>
          </View>
          <KeyboardAvoidingView
            style={styles.gateWrap}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <CatMark size={84} color={theme.accent} />
            <Text style={[styles.brand, { color: theme.text }]}>{gateTitle}</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Enter the secret code to unlock online chat & games
            </Text>

            <View
              style={[
                styles.inputWrap,
                { backgroundColor: theme.surface, borderColor: error ? theme.danger : theme.border },
              ]}
            >
              <TextInput
                value={secretCode}
                onChangeText={(t) => {
                  setSecretCode(t);
                  if (error) setError('');
                }}
                placeholder="Secret code"
                placeholderTextColor={theme.textSoft}
                secureTextEntry={!showSecret}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={handleEnterChat}
                style={[styles.input, { color: theme.text }]}
              />
              <TouchableOpacity onPress={() => setShowSecret((v) => !v)} style={styles.eyeBtn}>
                <Ionicons
                  name={showSecret ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={theme.textSoft}
                />
              </TouchableOpacity>
            </View>

            {error ? (
              <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
            ) : null}

            <TouchableOpacity
              onPress={handleEnterChat}
              disabled={submitting}
              activeOpacity={0.85}
              style={[
                styles.enterBtn,
                { backgroundColor: theme.accent, opacity: submitting ? 0.7 : 1 },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={theme.accentText} />
              ) : (
                <Text style={[styles.enterText, { color: theme.accentText }]}>Unlock</Text>
              )}
            </TouchableOpacity>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (screen === 'chat' && session) {
    return (
      <SafeAreaProvider>
        <StatusBar style={theme.statusBar} />
        <ChatScreen
          theme={theme}
          themeMode={themeMode}
          session={session}
          hasPin={Boolean(pin)}
          onCycleTheme={handleCycleTheme}
          onTogglePin={handleTogglePin}
          onChangeServerUrl={handleChangeServerUrl}
          onSessionDestroyed={handleSessionReset}
          onLogout={handleLogout}
          onBack={() => setScreen('home')}
          onUpdateRoomState={handleUpdateRoomState}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={theme.statusBar} />
      <HomeScreen
        theme={theme}
        chatUnlocked={Boolean(session?.token)}
        soundOn={soundOn}
        onToggleSound={handleToggleSound}
        onOpenChat={handleOpenChat}
        onOpenScreen={handleOpenScreen}
        onCycleTheme={handleCycleTheme}
      />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gateHeader: {
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  backBtn: {
    padding: 6,
    alignSelf: 'flex-start',
  },
  gateWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingBottom: 40,
  },
  loader: { marginTop: 18 },
  brand: {
    fontSize: 25,
    fontWeight: '800',
    marginTop: 10,
  },
  subtitle: {
    fontSize: 13.5,
    marginTop: 6,
    marginBottom: 24,
    textAlign: 'center',
  },
  inputWrap: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
  },
  eyeBtn: { padding: 6 },
  errorText: {
    fontSize: 13,
    marginTop: 10,
    textAlign: 'center',
  },
  enterBtn: {
    width: '100%',
    marginTop: 16,
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  enterText: {
    fontSize: 16,
    fontWeight: '700',
  },
  urlToggle: {
    marginTop: 22,
    padding: 6,
  },
  urlToggleText: { fontSize: 12.5 },
  urlInput: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    marginTop: 8,
  },
});
