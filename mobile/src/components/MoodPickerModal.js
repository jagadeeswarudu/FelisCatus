import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Pressable,
} from 'react-native';
import { MOODS } from '../constants/theme';

export default function MoodPickerModal({ visible, currentMood, theme, onSelect, onClose }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.overlay }]} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <Text style={[styles.title, { color: theme.text }]}>How are you feeling?</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Only your partner sees your live mood
          </Text>

          <View style={styles.grid}>
            {MOODS.map((m) => {
              const active = currentMood === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => onSelect(m.id)}
                  style={[
                    styles.item,
                    {
                      backgroundColor: active ? theme.accentSoft : theme.surfaceAlt,
                      borderColor: active ? theme.accent : 'transparent',
                    },
                  ]}
                >
                  <Text style={styles.emoji}>{m.emoji}</Text>
                  <Text
                    style={[
                      styles.label,
                      { color: active ? theme.accent : theme.text },
                    ]}
                  >
                    {m.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 34,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    alignSelf: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 18,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    gap: 6,
  },
  emoji: {
    fontSize: 17,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
});
