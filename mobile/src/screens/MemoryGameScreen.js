import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { playSound } from '../services/sounds';

const EMOJIS = ['🐱', '🐾', '🧶', '🐟', '🥛', '🌙', '⭐', '💐'];

function buildDeck() {
  const doubled = [...EMOJIS, ...EMOJIS].map((emoji, idx) => ({
    id: `${idx}_${emoji}`,
    emoji,
    matched: false,
  }));
  for (let i = doubled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [doubled[i], doubled[j]] = [doubled[j], doubled[i]];
  }
  return doubled;
}

export default function MemoryGameScreen({ theme, onBack }) {
  const [deck, setDeck] = useState(() => buildDeck());
  const [flipped, setFlipped] = useState([]); // indices
  const [moves, setMoves] = useState(0);
  const [bestMoves, setBestMoves] = useState(null);
  const [busy, setBusy] = useState(false);

  const allMatched = deck.every((c) => c.matched);

  const resetGame = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    setDeck(buildDeck());
    setFlipped([]);
    setMoves(0);
    setBusy(false);
  }, []);

  useEffect(() => {
    if (allMatched && moves > 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      playSound('win');
      setBestMoves((prev) => (prev === null || moves < prev ? moves : prev));
    }
  }, [allMatched, moves]);

  const handleFlip = (index) => {
    if (busy || deck[index].matched || flipped.includes(index)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    playSound('tap');

    const nextFlipped = [...flipped, index];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      setMoves((m) => m + 1);
      const [first, second] = nextFlipped;
      if (deck[first].emoji === deck[second].emoji) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        playSound('match');
        setDeck((prev) =>
          prev.map((card, i) =>
            i === first || i === second ? { ...card, matched: true } : card
          )
        );
        setFlipped([]);
      } else {
        setBusy(true);
        playSound('bonk');
        setTimeout(() => {
          setFlipped([]);
          setBusy(false);
        }, 620);
      }
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: theme.text }]}>Memory Match</Text>
        <TouchableOpacity onPress={resetGame} style={styles.backBtn}>
          <Ionicons name="refresh" size={21} color={theme.accent} />
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        <View style={styles.stats}>
          <View style={[styles.statPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>Moves</Text>
            <Text style={[styles.statVal, { color: theme.text }]}>{moves}</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>Best</Text>
            <Text style={[styles.statVal, { color: theme.accent }]}>{bestMoves ?? '—'}</Text>
          </View>
        </View>

        <View style={styles.grid}>
          {deck.map((card, idx) => {
            const revealed = card.matched || flipped.includes(idx);
            return (
              <TouchableOpacity
                key={card.id}
                activeOpacity={0.82}
                onPress={() => handleFlip(idx)}
                style={[
                  styles.card,
                  {
                    backgroundColor: card.matched
                      ? theme.sageSoft
                      : revealed
                        ? theme.surface
                        : theme.accent,
                    borderColor: card.matched ? theme.sage : revealed ? theme.border : theme.accent,
                  },
                ]}
              >
                <Text style={revealed ? styles.emoji : styles.hiddenMark}>
                  {revealed ? card.emoji : '·'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {allMatched ? (
          <View style={[styles.winBanner, { backgroundColor: theme.accentSoft }]}>
            <Text style={[styles.winText, { color: theme.text }]}>
              Purrfect! Matched all pairs in {moves} moves
            </Text>
            <TouchableOpacity
              onPress={resetGame}
              style={[styles.playAgainBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={[styles.playAgainText, { color: theme.accentText }]}>Play again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={[styles.tip, { color: theme.textSoft }]}>
            Tap any two tiles to find matching pairs
          </Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backBtn: { padding: 6 },
  title: { fontSize: 18, fontWeight: '700' },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  stats: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 22,
  },
  statPill: {
    width: 110,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statLabel: { fontSize: 12, fontWeight: '600' },
  statVal: { fontSize: 22, fontWeight: '800', marginTop: 2 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 312,
    gap: 8,
    justifyContent: 'center',
  },
  card: {
    width: 72,
    height: 78,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 30 },
  hiddenMark: { fontSize: 28, color: 'rgba(255,255,255,0.65)', fontWeight: '800' },
  winBanner: {
    marginTop: 24,
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 16,
    alignItems: 'center',
    width: '100%',
    maxWidth: 312,
  },
  winText: { fontSize: 14.5, fontWeight: '700', textAlign: 'center', marginBottom: 12 },
  playAgainBtn: { paddingHorizontal: 22, paddingVertical: 10, borderRadius: 12 },
  playAgainText: { fontSize: 14, fontWeight: '700' },
  tip: { marginTop: 22, fontSize: 13 },
});
