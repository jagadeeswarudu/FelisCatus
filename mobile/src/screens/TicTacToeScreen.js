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
import { connectSocket, disconnectSocket } from '../services/socket';
import { playSound } from '../services/sounds';

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkWinner(board) {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: [a, b, c] };
    }
  }
  if (board.every(Boolean)) return { winner: 'draw', line: [] };
  return { winner: null, line: [] };
}

function getCatMove(board) {
  for (let i = 0; i < 9; i += 1) {
    if (!board[i]) {
      const copy = [...board];
      copy[i] = 'O';
      if (checkWinner(copy).winner === 'O') return i;
    }
  }
  for (let i = 0; i < 9; i += 1) {
    if (!board[i]) {
      const copy = [...board];
      copy[i] = 'X';
      if (checkWinner(copy).winner === 'X') return i;
    }
  }
  if (!board[4]) return 4;
  const open = board.map((v, i) => (v ? null : i)).filter((v) => v !== null);
  return open[Math.floor(Math.random() * open.length)];
}

export default function TicTacToeScreen({
  theme,
  session,
  onRequireSecret,
  onBack,
}) {
  const [mode, setMode] = useState('cat'); // 'cat' | 'duo' | 'online'
  const [board, setBoard] = useState(Array(9).fill(null));
  const [turn, setTurn] = useState('X');
  const [scores, setScores] = useState({ X: 0, O: 0 });
  const [onlineState, setOnlineState] = useState(null);
  const socketRef = useRef(null);

  // Live Socket.IO sync only when playing Online mode
  useEffect(() => {
    if (mode !== 'online' || !session?.token) return undefined;

    const socket = connectSocket(session.serverUrl, session.token);
    socketRef.current = socket;

    const fetchState = () => socket.emit('game:ttt:get');
    socket.on('connect', fetchState);
    socket.on('game:ttt:state', (next) => setOnlineState(next));
    if (socket.connected) fetchState();

    return () => {
      disconnectSocket();
      socketRef.current = null;
    };
  }, [mode, session?.serverUrl, session?.token]);

  const localRes = checkWinner(board);
  const isOnline = mode === 'online';
  const activeBoard = isOnline ? onlineState?.board || Array(9).fill(null) : board;
  const activeLine = isOnline ? onlineState?.winLine || [] : localRes.line;

  const myId = session?.me?.id;
  const partnerId = onlineState
    ? Object.keys(onlineState.symbols || {}).find((id) => id !== myId)
    : null;
  const isMyOnlineTurn =
    isOnline &&
    onlineState &&
    !onlineState.winnerMemberId &&
    !onlineState.isDraw &&
    onlineState.turnMemberId === myId;

  const handleSwitchMode = (nextMode) => {
    if (nextMode === 'online' && !session?.token) {
      onRequireSecret();
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    setMode(nextMode);
    if (nextMode !== 'online') {
      setBoard(Array(9).fill(null));
      setTurn('X');
    }
  };

  const handleReset = () => {
    Haptics.selectionAsync().catch(() => {});
    if (isOnline) {
      socketRef.current?.emit('game:ttt:reset');
      return;
    }
    setBoard(Array(9).fill(null));
    setTurn('X');
  };

  const applyLocalMove = (nextBoard, player) => {
    const res = checkWinner(nextBoard);
    setBoard(nextBoard);
    if (res.winner === 'X' || res.winner === 'O') {
      setScores((prev) => ({ ...prev, [res.winner]: prev[res.winner] + 1 }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      playSound(res.winner === 'X' || mode === 'duo' ? 'win' : 'bonk');
      return true;
    }
    if (res.winner === 'draw') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      playSound('bonk');
      return true;
    }
    setTurn(player === 'X' ? 'O' : 'X');
    return false;
  };

  const handlePress = (index) => {
    if (isOnline) {
      if (!isMyOnlineTurn || activeBoard[index]) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      playSound('pop');
      socketRef.current?.emit('game:ttt:move', { index });
      return;
    }

    if (board[index] || localRes.winner) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    playSound('pop');

    const nextBoard = [...board];
    nextBoard[index] = turn;
    const ended = applyLocalMove(nextBoard, turn);

    if (!ended && mode === 'cat' && turn === 'X') {
      setTimeout(() => {
        const aiIdx = getCatMove(nextBoard);
        if (aiIdx !== undefined && aiIdx !== null) {
          const aiBoard = [...nextBoard];
          aiBoard[aiIdx] = 'O';
          applyLocalMove(aiBoard, 'O');
        }
      }, 260);
    }
  };

  const statusText = isOnline
    ? onlineState?.winnerMemberId
      ? onlineState.winnerMemberId === myId
        ? 'You won! 🐾'
        : `${session?.partner?.displayName || 'Partner'} won! ♡`
      : onlineState?.isDraw
        ? "It's a tie! 🐱"
        : isMyOnlineTurn
          ? 'Your turn · Tap a square'
          : `Waiting for ${session?.partner?.displayName || 'partner'}...`
    : localRes.winner
      ? localRes.winner === 'draw'
        ? "It's a tie! 🐱"
        : `${localRes.winner === 'X' ? '🐾 Paw' : mode === 'cat' ? '♡ Cat' : '♡ Heart'} wins!`
      : `${turn === 'X' ? '🐾 Paw' : mode === 'cat' ? '♡ Cat' : '♡ Heart'}'s turn`;

  const scoreLeftLabel = isOnline ? 'You' : '🐾 Paw';
  const scoreRightLabel = isOnline
    ? session?.partner?.displayName || 'Partner'
    : mode === 'cat'
      ? '♡ Cat'
      : '♡ Heart';
  const scoreLeft = isOnline ? onlineState?.scores?.[myId] || 0 : scores.X;
  const scoreRight = isOnline
    ? partnerId
      ? onlineState?.scores?.[partnerId] || 0
      : 0
    : scores.O;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: theme.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: theme.text }]}>Tic-Tac-Paw</Text>
        <TouchableOpacity onPress={handleReset} style={styles.backBtn}>
          <Ionicons name="refresh" size={21} color={theme.accent} />
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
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

        <View style={styles.scores}>
          <View style={[styles.scoreCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.scoreLabel, { color: theme.textMuted }]}>{scoreLeftLabel}</Text>
            <Text style={[styles.scoreVal, { color: theme.accent }]}>{scoreLeft}</Text>
          </View>
          <View style={[styles.scoreCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.scoreLabel, { color: theme.textMuted }]}>{scoreRightLabel}</Text>
            <Text style={[styles.scoreVal, { color: theme.sage }]}>{scoreRight}</Text>
          </View>
        </View>

        <Text style={[styles.status, { color: theme.text }]}>{statusText}</Text>

        <View style={styles.grid}>
          {activeBoard.map((cell, idx) => {
            const isWinCell = activeLine.includes(idx);
            return (
              <TouchableOpacity
                key={idx}
                activeOpacity={0.8}
                onPress={() => handlePress(idx)}
                style={[
                  styles.cell,
                  {
                    backgroundColor: isWinCell ? theme.accentSoft : theme.surface,
                    borderColor: isWinCell ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={styles.symbol}>
                  {cell === 'X' ? '🐾' : cell === 'O' ? '♡' : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          onPress={handleReset}
          style={[styles.newBtn, { backgroundColor: theme.accent }]}
        >
          <Text style={[styles.newBtnText, { color: theme.accentText }]}>Play again</Text>
        </TouchableOpacity>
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
    paddingHorizontal: 24,
  },
  modeBar: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    width: '100%',
    maxWidth: 310,
    marginBottom: 18,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  modeText: { fontSize: 13, fontWeight: '600' },
  scores: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    maxWidth: 294,
    marginBottom: 18,
  },
  scoreCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  scoreLabel: { fontSize: 12.5, fontWeight: '600' },
  scoreVal: { fontSize: 26, fontWeight: '800', marginTop: 2 },
  status: { fontSize: 16.5, fontWeight: '700', marginBottom: 18, textAlign: 'center' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 294,
    gap: 9,
    justifyContent: 'center',
  },
  cell: {
    width: 92,
    height: 92,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbol: { fontSize: 38, fontWeight: '700' },
  newBtn: {
    marginTop: 26,
    paddingHorizontal: 30,
    paddingVertical: 13,
    borderRadius: 16,
  },
  newBtnText: { fontSize: 15, fontWeight: '700' },
});
