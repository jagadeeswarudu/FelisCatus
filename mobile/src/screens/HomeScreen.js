import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import CatMark from '../components/CatMark';
import { playSound } from '../services/sounds';

export default function HomeScreen({
  theme,
  chatUnlocked,
  soundOn = true,
  onToggleSound,
  onOpenChat,
  onOpenScreen,
  onCycleTheme,
}) {
  const tiles = [
    {
      id: 'bingo',
      emoji: '🎯',
      title: 'Bingo',
      sub: chatUnlocked ? 'vs Cat · 2P · Online' : 'vs Cat · 2P · 🔒',
      bg: theme.accentSoft,
    },
    {
      id: 'tictactoe',
      emoji: '🐾',
      title: 'Tic-Tac-Paw',
      sub: chatUnlocked ? 'Solo · 2P · Online' : 'vs Cat · 2P · 🔒',
      bg: theme.sageSoft,
    },
    {
      id: 'memory',
      emoji: '🧶',
      title: 'Memory Match',
      sub: '4×4 cozy cards',
      bg: theme.surfaceAlt,
    },
    {
      id: 'catch',
      emoji: '🐟',
      title: 'Purr Catch',
      sub: '25s reflex game',
      bg: theme.accentSoft,
    },
  ];

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <CatMark size={48} color={theme.accent} />
            <View>
              <Text style={[styles.brandName, { color: theme.text }]}>Felis Catus</Text>
            </View>
          </View>
          <View style={styles.topActions}>
            <TouchableOpacity
              onPress={onToggleSound}
              style={[styles.themeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
              accessibilityLabel="Toggle sound effects"
            >
              <Ionicons
                name={soundOn ? 'volume-high-outline' : 'volume-mute-outline'}
                size={20}
                color={soundOn ? theme.accent : theme.textSoft}
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                playSound('tap');
                onCycleTheme();
              }}
              style={[styles.themeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Ionicons name="contrast-outline" size={20} color={theme.accent} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Featured Chat Card — ONLY this requires the secret code */}
        <TouchableOpacity
          activeOpacity={0.86}
          onPress={() => {
            playSound('tap');
            onOpenChat();
          }}
          style={[
            styles.chatCard,
            { backgroundColor: theme.accent },
          ]}
        >
          <View style={styles.chatTop}>
            <View style={styles.chatIconWrap}>
              <Ionicons
                name={chatUnlocked ? 'chatbubbles' : 'lock-closed'}
                size={22}
                color="#FFFFFF"
              />
            </View>
            <View style={styles.chatBadge}>
              <Text style={styles.chatBadgeText}>
                {chatUnlocked ? 'Unlocked' : 'Secret code'}
              </Text>
            </View>
          </View>

          <Text style={styles.chatTitle}>Hoii muchuuu Kothi 🐒</Text>
          <Text style={styles.chatSub}>
            {chatUnlocked
              ? 'Open your encrypted daily chat'
              : 'Enter your secret code to unlock chat'}
          </Text>
        </TouchableOpacity>

        {/* Games & Cozy grid */}
        <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
          PLAY & EXPLORE
        </Text>

        <View style={styles.grid}>
          {tiles.map((tile) => (
            <TouchableOpacity
              key={tile.id}
              activeOpacity={0.82}
              onPress={() => {
                playSound('tap');
                onOpenScreen(tile.id);
              }}
              style={[
                styles.tile,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.tileTopRow}>
                <View style={[styles.tileIcon, { backgroundColor: tile.bg }]}>
                  <Text style={styles.tileEmoji}>{tile.emoji}</Text>
                </View>
                {tile.locked ? (
                  <Ionicons name="lock-closed" size={14} color={theme.textSoft} />
                ) : null}
              </View>
              <Text style={[styles.tileTitle, { color: theme.text }]}>{tile.title}</Text>
              <Text style={[styles.tileSub, { color: theme.textMuted }]}>{tile.sub}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 32,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 22,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandName: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  themeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topActions: {
    flexDirection: 'row',
    gap: 8,
  },
  chatCard: {
    borderRadius: 26,
    padding: 22,
    marginBottom: 26,
  },
  chatTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  chatIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatBadge: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 99,
  },
  chatBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  chatTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
  },
  chatSub: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 13.5,
    marginTop: 4,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 12,
    marginLeft: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  tile: {
    width: '48%',
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
  },
  tileTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  tileIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  tileEmoji: {
    fontSize: 24,
  },
  tileTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  tileSub: {
    fontSize: 12,
    marginTop: 2,
  },
});
