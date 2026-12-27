import React, { useState, useEffect, useRef } from 'react';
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

const ITEMS = ['🧶', '🐟', '🐾', '🐭'];
const GRID_SIZE = 9;
const ROUND_SECONDS = 25;

export default function CatCatchScreen({ theme, onBack }) {
  const [playing, setPlaying] = useState(false);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [activeCell, setActiveCell] = useState(4);
  const [activeEmoji, setActiveEmoji] = useState('🧶');
  const [finished, setFinished] = useState(false);

  const timerRef = useRef(null);
  const hopRef = useRef(null);

  const randomSpot = (current) => {
    let next = Math.floor(Math.random() * GRID_SIZE);
    if (next === current) next = (next + 1) % GRID_SIZE;
    setActiveCell(next);
    setActiveEmoji(ITEMS[Math.floor(Math.random() * ITEMS.length)]);
  };

  const stopGame = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (hopRef.current) clearInterval(hopRef.current);
    setPlaying(false);
  };

  useEffect(() => {
    return () => stopGame();
  }, []);

  const startGame = () => {
    Haptics.selectionAsync().catch(() => {});
    setScore(0);
    setTimeLeft(ROUND_SECONDS);
    setFinished(false);
    setPlaying(true);
    randomSpot(-1);

    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          stopGame();
          setFinished(true);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          playSound('win');
          return 0;
        }
        return t - 1;
      });
    }, 1000);

    hopRef.current = setInterval(() => {
      setActiveCell((curr) => {
        let next = Math.floor(Math.random() * GRID_SIZE);
        if (next === curr) next = (next + 2) % GRID_SIZE;
        return next;
      });
      setActiveEmoji(ITEMS[Math.floor(Math.random() * ITEMS.length)]);
    }, 950);
  };

  const handleTap = (idx) => {
    if (!playing) return;
    if (idx === activeCell) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      playSound('pop');
      setScore((s) => {
        const next = s + 1;
        setBest((b) => (next > b ? next : b));
        return next;
      });
      randomSpot(activeCell);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => { stopGame(); onBack(); }} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: theme.text }]}>Purr Catch</Text>
        <View style={styles.backBtn} />
      </View>

      <View style={styles.body}>
        <View style={styles.stats}>
          <View style={[styles.statPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>Score</Text>
            <Text style={[styles.statVal, { color: theme.accent }]}>{score}</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>Time</Text>
            <Text style={[styles.statVal, { color: timeLeft <= 5 && playing ? theme.danger : theme.text }]}>
              {timeLeft}s
            </Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>Best</Text>
            <Text style={[styles.statVal, { color: theme.sage }]}>{best}</Text>
          </View>
        </View>

        <View style={styles.grid}>
          {Array.from({ length: GRID_SIZE }).map((_, idx) => {
            const isActive = playing && idx === activeCell;
            return (
              <TouchableOpacity
                key={idx}
                activeOpacity={0.75}
                onPress={() => handleTap(idx)}
                style={[
                  styles.pad,
                  {
                    backgroundColor: isActive ? theme.accentSoft : theme.surface,
                    borderColor: isActive ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={styles.emoji}>{isActive ? activeEmoji : ''}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {!playing ? (
          <View style={styles.ctaWrap}>
            {finished ? (
              <Text style={[styles.resultText, { color: theme.text }]}>
                Time's up! You caught {score} 🐾
              </Text>
            ) : (
              <Text style={[styles.resultSub, { color: theme.textMuted }]}>
                Tap the yarn, fish, or paw before it hops away!
              </Text>
            )}
            <TouchableOpacity
              onPress={startGame}
              style={[styles.startBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={[styles.startText, { color: theme.accentText }]}>
                {finished ? 'Play again' : 'Start round'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={[styles.resultSub, { color: theme.textSoft, marginTop: 22 }]}>
            Go fast! Tap every pop-up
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
  backBtn: { padding: 6, width: 36 },
  title: { fontSize: 18, fontWeight: '700' },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  stats: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 22,
    width: '100%',
    maxWidth: 300,
  },
  statPill: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statLabel: { fontSize: 11.5, fontWeight: '600' },
  statVal: { fontSize: 21, fontWeight: '800', marginTop: 2 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 294,
    gap: 9,
    justifyContent: 'center',
  },
  pad: {
    width: 92,
    height: 92,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 38 },
  ctaWrap: {
    marginTop: 24,
    alignItems: 'center',
  },
  resultText: { fontSize: 17, fontWeight: '700', marginBottom: 14 },
  resultSub: { fontSize: 13.5, textAlign: 'center', marginBottom: 16, maxWidth: 260 },
  startBtn: { paddingHorizontal: 32, paddingVertical: 13, borderRadius: 16 },
  startText: { fontSize: 15.5, fontWeight: '700' },
});
