import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { connectSocket, disconnectSocket } from '../services/socket';
import { playSound } from '../services/sounds';

const BINGO_LETTERS = ['B', 'I', 'N', 'G', 'O'];

function createShuffledBoard() {
  const nums = Array.from({ length: 25 }, (_, i) => i + 1);
  for (let i = nums.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [nums[i], nums[j]] = [nums[j], nums[i]];
  }
  return nums;
}

function countLines(board, calledSet) {
  if (!board || board.length < 25) return 0;
  let lines = 0;
  for (let r = 0; r < 5; r += 1) {
    let rowFull = true;
    let colFull = true;
    for (let c = 0; c < 5; c += 1) {
      if (!calledSet.has(board[r * 5 + c])) rowFull = false;
      if (!calledSet.has(board[c * 5 + r])) colFull = false;
    }
    if (rowFull) lines += 1;
    if (colFull) lines += 1;
  }
  let d1 = true;
  let d2 = true;
  for (let i = 0; i < 5; i += 1) {
    if (!calledSet.has(board[i * 5 + i])) d1 = false;
    if (!calledSet.has(board[i * 5 + (4 - i)])) d2 = false;
  }
  if (d1) lines += 1;
  if (d2) lines += 1;
  return lines;
}

function pickCatNumber(board, calledSet) {
  const available = board.filter((n) => !calledSet.has(n));
  if (available.length === 0) return null;
  // Pick the number that gives the Cat the best immediate line progress
  let bestNum = available[0];
  let bestScore = -1;
  for (const candidate of available) {
    const testSet = new Set(calledSet);
    testSet.add(candidate);
    const score = countLines(board, testSet) * 10 + Math.random();
    if (score > bestScore) {
      bestScore = score;
      bestNum = candidate;
    }
  }
  return bestNum;
}

export default function BingoScreen({
  theme,
  session,
  initialMode = 'cat',
  onRequireSecret,
  onSessionExpired,
  onBack,
}) {
  const [mode, setMode] = useState(
    initialMode === 'online' && session?.token ? 'online' : 'cat'
  ); // 'cat' | 'duo' | 'online'

  // Local state for vs Cat & 2P Local
  const [localP1Board, setLocalP1Board] = useState(() => createShuffledBoard());
  const [localP2Board, setLocalP2Board] = useState(() => createShuffledBoard());
  const [localCalled, setLocalCalled] = useState([]);
  const [localTurn, setLocalTurn] = useState('P1'); // 'P1' | 'P2'
  const [localWinner, setLocalWinner] = useState(null); // 'P1' | 'P2' | 'draw' | null

  // Online state via Socket.IO
  const [onlineState, setOnlineState] = useState(null);
  const [connected, setConnected] = useState(false);
  const [connError, setConnError] = useState('');
  const socketRef = useRef(null);
  const catTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (catTimerRef.current) clearTimeout(catTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (mode !== 'online' || !session?.token) return undefined;

    const socket = connectSocket(session.serverUrl, session.token);
    socketRef.current = socket;

    const requestState = () => {
      setConnected(true);
      setConnError('');
      socket.emit('game:bingo:get');
    };

    socket.on('connect', requestState);
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (err) => {
      setConnected(false);
      const msg = err?.message || '';
      if (msg === 'Unauthorized' || msg === 'Invalid session' || msg === 'Authentication required') {
        setConnError('Session expired. Tap below to re-enter your code.');
      } else {
        setConnError('Connecting to server...');
      }
    });
    socket.on('game:bingo:state', (next) => {
      setConnError('');
      setOnlineState(next);
    });

    if (socket.connected) requestState();

    return () => {
      disconnectSocket();
      socketRef.current = null;
    };
  }, [mode, session?.serverUrl, session?.token]);

  const resetLocal = () => {
    if (catTimerRef.current) clearTimeout(catTimerRef.current);
    setLocalP1Board(createShuffledBoard());
    setLocalP2Board(createShuffledBoard());
    setLocalCalled([]);
    setLocalTurn('P1');
    setLocalWinner(null);
  };

  const handleSwitchMode = (nextMode) => {
    if (nextMode === 'online' && !session?.token) {
      onRequireSecret();
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    setMode(nextMode);
    if (nextMode !== 'online') {
      resetLocal();
    }
  };

  const handleReset = () => {
    Haptics.selectionAsync().catch(() => {});
    if (mode === 'online') {
      socketRef.current?.emit('game:bingo:reset');
      return;
    }
    resetLocal();
  };

  const finishLocalTurn = (nextCalled, caller) => {
    const calledSet = new Set(nextCalled);
    const p1L = countLines(localP1Board, calledSet);
    const p2L = countLines(localP2Board, calledSet);

    if (p1L >= 5 && p2L >= 5) {
      setLocalWinner(caller);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      playSound('win');
      return true;
    }
    if (p1L >= 5) {
      setLocalWinner('P1');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      playSound('win');
      return true;
    }
    if (p2L >= 5) {
      setLocalWinner('P2');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      playSound(mode === 'cat' ? 'bonk' : 'win');
      return true;
    }
    if (nextCalled.length >= 25) {
      setLocalWinner('draw');
      playSound('bonk');
      return true;
    }
    setLocalTurn(caller === 'P1' ? 'P2' : 'P1');
    return false;
  };

  const handleLocalCall = (num) => {
    if (localWinner) return;
    if (mode === 'cat' && localTurn !== 'P1') return;
    if (localCalled.includes(num)) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const nextCalled = [...localCalled, num];
    setLocalCalled(nextCalled);
    const ended = finishLocalTurn(nextCalled, localTurn);

    if (!ended && mode === 'cat' && localTurn === 'P1') {
      catTimerRef.current = setTimeout(() => {
        const catNum = pickCatNumber(localP2Board, new Set(nextCalled));
        if (catNum === null) return;
        const afterCat = [...nextCalled, catNum];
        setLocalCalled(afterCat);
        finishLocalTurn(afterCat, 'P2');
      }, 480);
    }
  };

  const isOnline = mode === 'online';
  const myId = session?.me?.id;
  const partnerId = onlineState
    ? Object.keys(onlineState.linesByMember || {}).find((id) => id !== myId)
    : null;

  const calledNumbers = isOnline ? onlineState?.calledNumbers || [] : localCalled;
  const calledSet = new Set(calledNumbers);
  const lastCalled = calledNumbers.length > 0 ? calledNumbers[calledNumbers.length - 1] : null;

  const displayedBoard = isOnline
    ? onlineState?.boards?.[myId] || []
    : mode === 'duo' && localTurn === 'P2'
      ? localP2Board
      : localP1Board;

  const myLines = isOnline
    ? Math.min(5, onlineState?.linesByMember?.[myId] || 0)
    : Math.min(5, countLines(localP1Board, calledSet));

  const oppLines = isOnline
    ? partnerId
      ? Math.min(5, onlineState?.linesByMember?.[partnerId] || 0)
      : 0
    : Math.min(5, countLines(localP2Board, calledSet));

  const activeProgressLines =
    mode === 'duo' && localTurn === 'P2' ? oppLines : myLines;

  const hasWinner = isOnline ? Boolean(onlineState?.winnerMemberId) : Boolean(localWinner && localWinner !== 'draw');
  const isDraw = isOnline ? Boolean(onlineState?.isDraw) : localWinner === 'draw';
  const isMyOnlineTurn =
    isOnline && onlineState && !hasWinner && !isDraw && onlineState.turnMemberId === myId;

  const isTurnActive = isOnline
    ? isMyOnlineTurn
    : mode === 'cat'
      ? !localWinner && localTurn === 'P1'
      : !localWinner;

  const statusText = isOnline
    ? hasWinner
      ? onlineState.winnerMemberId === myId
        ? 'BINGO! You won! 🐾'
        : `${session?.partner?.displayName || 'Partner'} got BINGO!`
      : isDraw
        ? 'All numbers called — tie!'
        : isMyOnlineTurn
          ? 'Your turn · Tap any number'
          : `Waiting for ${session?.partner?.displayName || 'partner'}...`
    : localWinner === 'P1'
      ? mode === 'cat'
        ? 'BINGO! You beat the Cat! 🐾'
        : 'BINGO! Player 1 wins! 🐾'
      : localWinner === 'P2'
        ? mode === 'cat'
          ? 'Cat got BINGO! 🐱'
          : 'BINGO! Player 2 wins! ♡'
        : localWinner === 'draw'
          ? 'All numbers called — tie!'
          : mode === 'cat'
            ? localTurn === 'P1'
              ? 'Your turn · Tap a number'
              : 'Cat is picking...'
            : localTurn === 'P1'
              ? 'Player 1 turn · Tap a number'
              : 'Player 2 turn · Tap a number';

  const handleCellPress = (num) => {
    if (isOnline) {
      if (!isMyOnlineTurn || calledSet.has(num)) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      playSound('tap');
      socketRef.current?.emit('game:bingo:call', { number: num });
      return;
    }
    playSound('tap');
    handleLocalCall(num);
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: theme.text }]}>Bingo</Text>
        <TouchableOpacity onPress={handleReset} style={styles.iconBtn}>
          <Ionicons name="refresh" size={21} color={theme.accent} />
        </TouchableOpacity>
      </View>

      <View style={styles.modeWrap}>
        <View style={[styles.modeBar, { backgroundColor: theme.surfaceAlt }]}>
          {[
            { id: 'cat', label: 'vs Cat' },
            { id: 'duo', label: '2P Local' },
            { id: 'online', label: session?.token ? 'Online' : 'Online 🔒' },
          ].map((item) => (
            <TouchableOpacity
              key={item.id}
              onPress={() => handleSwitchMode(item.id)}
              style={[styles.modeBtn, mode === item.id && { backgroundColor: theme.surface }]}
            >
              <Text
                style={[
                  styles.modeText,
                  { color: mode === item.id ? theme.text : theme.textMuted },
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {isOnline && (!onlineState || displayedBoard.length < 25) ? (
        <View style={styles.loadingWrap}>
          {connError.includes('Session expired') ? (
            <>
              <Ionicons name="lock-open-outline" size={38} color={theme.accent} />
              <Text style={[styles.loadingText, { color: theme.text, textAlign: 'center', paddingHorizontal: 28 }]}>
                {connError}
              </Text>
              <TouchableOpacity
                onPress={onSessionExpired}
                style={[styles.newBtn, { backgroundColor: theme.accent, marginTop: 8 }]}
              >
                <Text style={[styles.newBtnText, { color: theme.accentText }]}>Re-enter code</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <ActivityIndicator color={theme.accent} size="large" />
              <Text style={[styles.loadingText, { color: theme.textMuted }]}>
                {connected ? 'Shuffling your 5×5 board...' : connError || 'Connecting to your game...'}
              </Text>
            </>
          )}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          {/* B-I-N-G-O Progress */}
          <View style={styles.bingoRow}>
            {BINGO_LETTERS.map((letter, idx) => {
              const lit = idx < activeProgressLines;
              return (
                <View
                  key={letter}
                  style={[
                    styles.bingoBadge,
                    {
                      backgroundColor: lit ? theme.accent : theme.surface,
                      borderColor: lit ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.bingoLetter,
                      { color: lit ? theme.accentText : theme.textSoft },
                    ]}
                  >
                    {letter}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Line counts */}
          <View style={styles.metaBar}>
            <View style={[styles.metaPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.metaLabel, { color: theme.textMuted }]}>
                {mode === 'duo' ? 'P1' : 'You'}
              </Text>
              <Text style={[styles.metaVal, { color: theme.accent }]}>{myLines}/5</Text>
            </View>
            <View style={[styles.metaPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.metaLabel, { color: theme.textMuted }]}>Last</Text>
              <Text style={[styles.metaVal, { color: theme.text }]}>{lastCalled ?? '—'}</Text>
            </View>
            <View style={[styles.metaPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.metaLabel, { color: theme.textMuted }]}>
                {isOnline
                  ? session?.partner?.displayName || 'Partner'
                  : mode === 'cat'
                    ? 'Cat'
                    : 'P2'}
              </Text>
              <Text style={[styles.metaVal, { color: theme.sage }]}>{oppLines}/5</Text>
            </View>
          </View>

          <View
            style={[
              styles.turnBanner,
              {
                backgroundColor: hasWinner
                  ? theme.sageSoft
                  : isTurnActive
                    ? theme.accentSoft
                    : theme.surfaceAlt,
              },
            ]}
          >
            <Text
              style={[
                styles.turnText,
                {
                  color: hasWinner
                    ? theme.sage
                    : isTurnActive
                      ? theme.accent
                      : theme.textMuted,
                },
              ]}
            >
              {statusText}
            </Text>
          </View>

          {/* 5×5 Grid */}
          <View style={styles.grid}>
            {displayedBoard.map((num, idx) => {
              const marked = calledSet.has(num);
              return (
                <TouchableOpacity
                  key={`${idx}_${num}`}
                  activeOpacity={0.78}
                  onPress={() => handleCellPress(num)}
                  style={[
                    styles.cell,
                    {
                      backgroundColor: marked ? theme.accent : theme.surface,
                      borderColor: marked ? theme.accent : isTurnActive ? theme.border : theme.surfaceAlt,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.cellText,
                      { color: marked ? theme.accentText : theme.text },
                    ]}
                  >
                    {num}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {calledNumbers.length > 0 ? (
            <View style={styles.historyWrap}>
              <Text style={[styles.historyLabel, { color: theme.textSoft }]}>
                CALLED ({calledNumbers.length}/25)
              </Text>
              <View style={styles.historyRow}>
                {calledNumbers
                  .slice(-8)
                  .reverse()
                  .map((n) => (
                    <View
                      key={n}
                      style={[
                        styles.historyChip,
                        { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                      ]}
                    >
                      <Text style={[styles.historyText, { color: theme.text }]}>{n}</Text>
                    </View>
                  ))}
              </View>
            </View>
          ) : null}

          <TouchableOpacity
            onPress={handleReset}
            style={[styles.newBtn, { backgroundColor: theme.accent }]}
          >
            <Text style={[styles.newBtnText, { color: theme.accentText }]}>New Bingo Game</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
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
  iconBtn: { padding: 6 },
  title: { fontSize: 18, fontWeight: '700' },
  modeWrap: {
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  modeBar: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    width: '100%',
    maxWidth: 326,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  modeText: { fontSize: 13, fontWeight: '600' },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: { fontSize: 14 },
  body: {
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 34,
  },
  bingoRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  bingoBadge: {
    width: 48,
    height: 48,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bingoLetter: {
    fontSize: 22,
    fontWeight: '800',
  },
  metaBar: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    maxWidth: 326,
    marginBottom: 10,
  },
  metaPill: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 8,
    alignItems: 'center',
  },
  metaLabel: { fontSize: 11, fontWeight: '600' },
  metaVal: { fontSize: 17, fontWeight: '800', marginTop: 1 },
  turnBanner: {
    width: '100%',
    maxWidth: 326,
    paddingVertical: 9,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 14,
  },
  turnText: { fontSize: 13.5, fontWeight: '700' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 326,
    gap: 7,
    justifyContent: 'center',
  },
  cell: {
    width: 59,
    height: 59,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellText: { fontSize: 19, fontWeight: '800' },
  historyWrap: {
    width: '100%',
    maxWidth: 326,
    marginTop: 16,
    alignItems: 'center',
  },
  historyLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 7,
  },
  historyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  historyChip: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyText: { fontSize: 12, fontWeight: '700' },
  newBtn: {
    marginTop: 20,
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 16,
  },
  newBtnText: { fontSize: 15, fontWeight: '700' },
});
