import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import CatMark from './CatMark';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export default function PinLockScreen({
  theme,
  mode = 'unlock', // 'unlock' | 'setup'
  expectedPin = '',
  onSuccess,
  onCancel,
}) {
  const [digits, setDigits] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState('');

  const handlePress = (key) => {
    if (!key) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setError('');

    if (key === 'del') {
      setDigits((prev) => prev.slice(0, -1));
      return;
    }

    if (digits.length >= 4) return;
    const next = digits + key;
    setDigits(next);

    if (next.length === 4) {
      setTimeout(() => {
        if (mode === 'unlock') {
          if (next === expectedPin) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setDigits('');
            onSuccess(next);
          } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            setError('Incorrect PIN. Try again.');
            setDigits('');
          }
        } else if (!firstPin) {
          setFirstPin(next);
          setDigits('');
        } else if (next === firstPin) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setDigits('');
          setFirstPin('');
          onSuccess(next);
        } else {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          setError('PINs did not match. Start over.');
          setFirstPin('');
          setDigits('');
        }
      }, 120);
    }
  };

  const title =
    mode === 'unlock'
      ? 'Felis Catus'
      : firstPin
        ? 'Confirm your PIN'
        : 'Set a 4-digit PIN';
  const subtitle =
    mode === 'unlock'
      ? 'Enter your passcode to unlock your private chat'
      : firstPin
        ? 'Re-enter the same 4 digits to lock this device'
        : 'Protects your messages whenever the app is opened';

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.bg }]}>
      {mode === 'setup' && onCancel ? (
        <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
          <Text style={[styles.cancelText, { color: theme.textMuted }]}>Cancel</Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.header}>
        <CatMark size={58} color={theme.accent} accent={theme.bg} />
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: error ? theme.danger : theme.textMuted }]}>
          {error || subtitle}
        </Text>

        <View style={styles.dotsRow}>
          {[0, 1, 2, 3].map((idx) => (
            <View
              key={idx}
              style={[
                styles.dot,
                {
                  borderColor: error ? theme.danger : theme.accent,
                  backgroundColor:
                    idx < digits.length
                      ? error
                        ? theme.danger
                        : theme.accent
                      : 'transparent',
                },
              ]}
            />
          ))}
        </View>
      </View>

      <View style={styles.keypad}>
        {KEYS.map((key, idx) => {
          if (key === '') return <View key={`empty-${idx}`} style={styles.keySpacer} />;
          if (key === 'del') {
            return (
              <TouchableOpacity
                key="del"
                onPress={() => handlePress('del')}
                style={[styles.keyBtn, { backgroundColor: 'transparent' }]}
              >
                <Ionicons name="backspace-outline" size={26} color={theme.text} />
              </TouchableOpacity>
            );
          }
          return (
            <TouchableOpacity
              key={key}
              onPress={() => handlePress(key)}
              activeOpacity={0.7}
              style={[
                styles.keyBtn,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.keyLabel, { color: theme.text }]}>{key}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: 32,
  },
  cancelBtn: {
    position: 'absolute',
    top: 54,
    right: 22,
    zIndex: 10,
    padding: 8,
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
  header: {
    alignItems: 'center',
    paddingTop: 52,
    paddingHorizontal: 32,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    marginTop: 14,
  },
  subtitle: {
    fontSize: 13.5,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 18,
    marginTop: 32,
  },
  dot: {
    width: 15,
    height: 15,
    borderRadius: 99,
    borderWidth: 2,
  },
  keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    paddingHorizontal: 34,
    paddingBottom: 24,
    gap: 16,
  },
  keyBtn: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keySpacer: {
    width: 74,
    height: 74,
  },
  keyLabel: {
    fontSize: 26,
    fontWeight: '500',
  },
});
