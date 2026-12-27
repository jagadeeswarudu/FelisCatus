'use strict';

const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { Server } = require('socket.io');

const config = require('./config');
const { createStore } = require('./store');
const { signMemberToken, verifyMemberToken, requireAuth } = require('./auth');
const crypto = require('crypto');
const {
  generateRoomCode,
  generateId,
  normalizeRoomCode,
  sanitizeDisplayName,
  sanitizeAvatar,
  sanitizeMood,
} = require('./crypto');

const DEFAULT_ROOM_ID = 'rm_felis_catus_default';
const DEFAULT_ROOM_CODE = 'FELIS1';

async function bootstrap() {
  const store = createStore();
  await store.init();
  console.log(`[FelisCatus] Storage ready (${store.kind})`);

  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: false,
    })
  );
  app.use(express.json({ limit: '6mb' }));

  const roomLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many room requests. Please try again in a few minutes.' },
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api', apiLimiter);

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: config.corsOrigin,
      methods: ['GET', 'POST'],
    },
    pingInterval: 20000,
    pingTimeout: 25000,
  });

  // Track live socket counts per memberId so multiple reconnects stay accurate
  const onlineSocketsByMember = new Map(); // memberId -> Set<socketId>
  // Track live online games per room (Tic-Tac-Paw & Bingo)
  const gamesByRoom = new Map();

  const TTT_WIN_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];

  function createShuffledBingoBoard() {
    const nums = Array.from({ length: 25 }, (_, i) => i + 1);
    for (let i = nums.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [nums[i], nums[j]] = [nums[j], nums[i]];
    }
    return nums;
  }

  function countBingoLines(board, calledSet) {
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
    let diag1 = true;
    let diag2 = true;
    for (let i = 0; i < 5; i += 1) {
      if (!calledSet.has(board[i * 5 + i])) diag1 = false;
      if (!calledSet.has(board[i * 5 + (4 - i)])) diag2 = false;
    }
    if (diag1) lines += 1;
    if (diag2) lines += 1;
    return lines;
  }

  function checkTttWinner(board) {
    for (const [a, b, c] of TTT_WIN_LINES) {
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], line: [a, b, c] };
      }
    }
    if (board.every(Boolean)) return { winner: 'draw', line: [] };
    return { winner: null, line: [] };
  }

  function ensureRoomGames(roomId, starterId) {
    if (!gamesByRoom.has(roomId)) {
      gamesByRoom.set(roomId, {
        ttt: {
          board: Array(9).fill(null),
          turnMemberId: starterId,
          symbols: { [starterId]: 'X' },
          winnerMemberId: null,
          isDraw: false,
          winLine: [],
          scores: {},
        },
        bingo: {
          boards: { [starterId]: createShuffledBingoBoard() },
          calledNumbers: [],
          turnMemberId: starterId,
          winnerMemberId: null,
          isDraw: false,
        },
      });
    }
    return gamesByRoom.get(roomId);
  }

  function assignTttSymbol(ttt, memberId) {
    if (!ttt.symbols[memberId]) {
      const used = Object.values(ttt.symbols);
      ttt.symbols[memberId] = used.includes('X') ? 'O' : 'X';
    }
    if (!ttt.turnMemberId) ttt.turnMemberId = memberId;
    return ttt.symbols[memberId];
  }

  function serializeBingoForRoom(bingo, memberIds) {
    const calledSet = new Set(bingo.calledNumbers);
    const linesByMember = {};
    for (const mid of memberIds) {
      if (bingo.boards[mid]) {
        linesByMember[mid] = countBingoLines(bingo.boards[mid], calledSet);
      }
    }
    return {
      boards: bingo.boards,
      calledNumbers: bingo.calledNumbers,
      turnMemberId: bingo.turnMemberId,
      winnerMemberId: bingo.winnerMemberId,
      isDraw: bingo.isDraw,
      linesByMember,
    };
  }

  function isMemberOnline(memberId) {
    const set = onlineSocketsByMember.get(memberId);
    return Boolean(set && set.size > 0);
  }

  async function sendPushToPartner({ roomId, senderId, title, body }) {
    try {
      const members = await store.getMembersByRoomId(roomId);
      const partner = members.find((m) => m.id !== senderId);
      if (!partner || !partner.pushToken) return;
      if (
        !partner.pushToken.startsWith('ExponentPushToken[') &&
        !partner.pushToken.startsWith('ExpoPushToken[')
      ) {
        return;
      }

      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: partner.pushToken,
          title,
          body,
          sound: 'default',
          priority: 'high',
          channelId: 'felis-catus-chat',
        }),
      });
    } catch (_err) {
      // Non-fatal: never break chat delivery if push fails
    }
  }

  function formatMember(member) {
    if (!member) return null;
    return {
      id: member.id,
      displayName: member.displayName,
      avatar: member.avatar,
      avatarUrl: member.avatarUrl || null,
      mood: member.mood,
      isCreator: member.isCreator,
      online: isMemberOnline(member.id),
      lastSeenAt: member.lastSeenAt,
      createdAt: member.createdAt,
    };
  }

  async function buildRoomSnapshot(roomId, currentMemberId) {
    const room = await store.getRoomById(roomId);
    if (!room) return null;
    const members = await store.getMembersByRoomId(roomId);
    const me = members.find((m) => m.id === currentMemberId) || null;
    const partner = members.find((m) => m.id !== currentMemberId) || null;
    const messageCount = await store.getMessageCount(roomId);
    return {
      room: {
        id: room.id,
        code: room.code,
        name: room.name,
        messageTtlSeconds: room.messageTtlSeconds,
        memberCount: members.length,
        isFull: members.length >= config.maxRoomMembers,
        messageCount,
        createdAt: room.createdAt,
      },
      me: formatMember(me),
      partner: formatMember(partner),
    };
  }

  function isValidEncryptedPayload(payload, maxLength = 32000) {
    if (!payload || typeof payload !== 'object') return false;
    if (typeof payload.ciphertext !== 'string' || payload.ciphertext.length === 0) return false;
    if (payload.ciphertext.length > maxLength) return false;
    if (typeof payload.iv !== 'string' || payload.iv.length < 16 || payload.iv.length > 128) {
      return false;
    }
    if (typeof payload.mac !== 'string' || payload.mac.length < 32 || payload.mac.length > 128) {
      return false;
    }
    return true;
  }

  // ---- Health check (for Render & cold-start wake-up) ----
  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'Felis Catus',
      storage: store.kind,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/', (_req, res) => {
    res.json({
      name: 'Felis Catus API',
      description: 'Private two-person chat server',
      status: 'running',
    });
  });

  // ---- Secret-code entry into the single private 2-person space ----
  app.post('/api/enter', roomLimiter, async (req, res) => {
    try {
      const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
      const rawSecret = typeof req.body?.secretCode === 'string' ? req.body.secretCode.trim() : '';

      if (rawDeviceId.length < 8 || rawDeviceId.length > 128) {
        return res.status(400).json({ error: 'Valid device identifier is required.' });
      }
      if (!rawSecret) {
        return res.status(401).json({ error: 'Please enter the secret code.' });
      }

      // Constant-time comparison against configured ACCESS_SECRET
      const providedHash = crypto.createHash('sha256').update(rawSecret).digest();
      const expectedHash = crypto.createHash('sha256').update(config.accessSecret).digest();
      if (!crypto.timingSafeEqual(providedHash, expectedHash)) {
        return res.status(403).json({ error: 'Incorrect secret code.' });
      }

      const memberId = `mb_${crypto.createHash('sha256').update(rawDeviceId).digest('hex').slice(0, 24)}`;
      const displayName = sanitizeDisplayName(req.body?.displayName);
      const avatar = sanitizeAvatar(req.body?.avatar);

      let room = await store.getRoomById(DEFAULT_ROOM_ID);
      const now = new Date().toISOString();

      // Returning device already inside the room
      const existingMember = await store.getMemberById(memberId);
      if (existingMember && room && existingMember.roomId === room.id) {
        const token = signMemberToken({ roomId: room.id, memberId: existingMember.id });
        const snapshot = await buildRoomSnapshot(room.id, existingMember.id);
        return res.status(200).json({ token, ...snapshot });
      }

      // First-ever launch creates the single private room + member #1
      if (!room) {
        room = {
          id: DEFAULT_ROOM_ID,
          code: DEFAULT_ROOM_CODE,
          name: 'Felis Catus',
          messageTtlSeconds: 0,
          createdAt: now,
          updatedAt: now,
        };
        const member = {
          id: memberId,
          roomId: room.id,
          displayName: displayName || 'Me',
          avatar: avatar || 'calico',
          mood: 'cozy',
          isCreator: true,
          lastSeenAt: now,
          createdAt: now,
        };
        await store.createRoomWithCreator({ room, member });
        const token = signMemberToken({ roomId: room.id, memberId: member.id });
        const snapshot = await buildRoomSnapshot(room.id, member.id);
        return res.status(201).json({ token, ...snapshot });
      }

      // Second device joins the single private room (hard-capped at 2)
      const member = {
        id: memberId,
        roomId: room.id,
        displayName: displayName || 'Partner',
        avatar: avatar || 'mocha',
        mood: 'happy',
        isCreator: false,
        lastSeenAt: now,
        createdAt: now,
      };
      const result = await store.addMemberToRoomAtomic({
        roomId: room.id,
        member,
        maxMembers: config.maxRoomMembers,
      });

      if (result.error === 'ROOM_FULL') {
        return res.status(403).json({ error: 'This private space already has two people.' });
      }

      const token = signMemberToken({ roomId: room.id, memberId: result.member.id });
      const snapshot = await buildRoomSnapshot(room.id, result.member.id);

      io.to(room.id).emit('partner:joined', {
        partner: formatMember(result.member),
      });

      return res.status(200).json({ token, ...snapshot });
    } catch (err) {
      console.error('[FelisCatus] Auto-enter error:', err.message);
      return res.status(500).json({ error: 'Could not open private chat.' });
    }
  });

  // ---- Create a new private 2-person room ----
  app.post('/api/rooms', roomLimiter, async (req, res) => {
    try {
      const displayName = sanitizeDisplayName(req.body?.displayName);
      if (displayName.length < 1) {
        return res.status(400).json({ error: 'Please enter a display name.' });
      }
      const avatar = sanitizeAvatar(req.body?.avatar);
      const roomName = sanitizeDisplayName(req.body?.roomName) || 'Our Little Space';

      // Ensure unique room code
      let code = '';
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = generateRoomCode(6);
        const existing = await store.getRoomByCode(candidate);
        if (!existing) {
          code = candidate;
          break;
        }
      }
      if (!code) {
        return res.status(500).json({ error: 'Could not allocate a unique room code.' });
      }

      const now = new Date().toISOString();
      const room = {
        id: generateId('rm'),
        code,
        name: roomName,
        messageTtlSeconds: 0,
        createdAt: now,
        updatedAt: now,
      };
      const member = {
        id: generateId('mb'),
        roomId: room.id,
        displayName,
        avatar,
        mood: 'cozy',
        isCreator: true,
        lastSeenAt: now,
        createdAt: now,
      };

      await store.createRoomWithCreator({ room, member });
      const token = signMemberToken({ roomId: room.id, memberId: member.id });
      const snapshot = await buildRoomSnapshot(room.id, member.id);

      return res.status(201).json({
        token,
        ...snapshot,
      });
    } catch (err) {
      console.error('[FelisCatus] Create room error:', err.message);
      return res.status(500).json({ error: 'Failed to create private room.' });
    }
  });

  // ---- Join an existing room (hard-capped at 2 members) ----
  app.post('/api/rooms/join', roomLimiter, async (req, res) => {
    try {
      const code = normalizeRoomCode(req.body?.roomCode);
      const displayName = sanitizeDisplayName(req.body?.displayName);
      const avatar = sanitizeAvatar(req.body?.avatar);

      if (code.length < 4) {
        return res.status(400).json({ error: 'Please enter a valid invite code.' });
      }
      if (displayName.length < 1) {
        return res.status(400).json({ error: 'Please enter a display name.' });
      }

      const room = await store.getRoomByCode(code);
      if (!room) {
        return res.status(404).json({ error: 'No private room found for that code.' });
      }

      const now = new Date().toISOString();
      const member = {
        id: generateId('mb'),
        roomId: room.id,
        displayName,
        avatar,
        mood: 'happy',
        isCreator: false,
        lastSeenAt: now,
        createdAt: now,
      };

      const result = await store.addMemberToRoomAtomic({
        roomId: room.id,
        member,
        maxMembers: config.maxRoomMembers,
      });

      if (result.error === 'ROOM_FULL') {
        return res
          .status(403)
          .json({ error: 'This private room already has two people.' });
      }
      if (result.error === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Room not found.' });
      }

      const token = signMemberToken({ roomId: room.id, memberId: result.member.id });
      const snapshot = await buildRoomSnapshot(room.id, result.member.id);

      // Notify the creator live that their partner arrived!
      io.to(room.id).emit('partner:joined', {
        partner: formatMember(result.member),
      });

      return res.status(200).json({
        token,
        ...snapshot,
      });
    } catch (err) {
      console.error('[FelisCatus] Join room error:', err.message);
      return res.status(500).json({ error: 'Failed to join room.' });
    }
  });

  // ---- Authenticated routes ----
  const auth = requireAuth(store);

  app.get('/api/rooms/me', auth, async (req, res) => {
    try {
      const snapshot = await buildRoomSnapshot(req.auth.roomId, req.auth.memberId);
      return res.json(snapshot);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load room details.' });
    }
  });

  app.patch('/api/rooms/me/settings', auth, async (req, res) => {
    try {
      const patch = {};
      if (req.body?.messageTtlSeconds !== undefined) {
        const ttl = Number(req.body.messageTtlSeconds);
        if (!config.allowedTtlSeconds.includes(ttl)) {
          return res.status(400).json({ error: 'Invalid disappearing message timer.' });
        }
        patch.messageTtlSeconds = ttl;
      }
      if (req.body?.roomName !== undefined) {
        const name = sanitizeDisplayName(req.body.roomName);
        if (name.length >= 1) patch.name = name;
      }

      const updated = await store.updateRoomSettings(req.auth.roomId, patch);
      io.to(req.auth.roomId).emit('room:settings', {
        room: {
          id: updated.id,
          code: updated.code,
          name: updated.name,
          messageTtlSeconds: updated.messageTtlSeconds,
        },
        updatedBy: req.auth.memberId,
      });

      return res.json({ room: updated });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to update room settings.' });
    }
  });

  app.patch('/api/rooms/me/profile', auth, async (req, res) => {
    try {
      const member = await store.getMemberById(req.auth.memberId);
      if (!member) return res.status(404).json({ error: 'Member not found.' });
      const nextName =
        req.body?.displayName !== undefined
          ? sanitizeDisplayName(req.body.displayName) || member.displayName
          : member.displayName;
      const nextAvatar =
        req.body?.avatar !== undefined ? sanitizeAvatar(req.body.avatar) : member.avatar;

      let nextAvatarUrl = member.avatarUrl || null;
      if (req.body?.avatarUrl !== undefined) {
        if (req.body.avatarUrl === null || req.body.avatarUrl === '') {
          nextAvatarUrl = null;
        } else if (
          typeof req.body.avatarUrl === 'string' &&
          req.body.avatarUrl.startsWith('data:image/') &&
          req.body.avatarUrl.length <= 800000
        ) {
          nextAvatarUrl = req.body.avatarUrl;
        } else {
          return res.status(400).json({ error: 'Profile image is too large or invalid.' });
        }
      }

      // Reuse update-friendly store helper when available
      if (store.kind === 'postgres') {
        const now = new Date().toISOString();
        const { rows } = await store.pool.query(
          `UPDATE members SET display_name = $2, avatar = $3, avatar_url = $4, last_seen_at = $5 WHERE id = $1 RETURNING *`,
          [member.id, nextName, nextAvatar, nextAvatarUrl, now]
        );
        const updated = store.mapMember(rows[0]);
        io.to(req.auth.roomId).emit('profile:update', { member: formatMember(updated) });
        return res.json({ me: formatMember(updated) });
      }

      store.data.members[member.id].displayName = nextName;
      store.data.members[member.id].avatar = nextAvatar;
      store.data.members[member.id].avatarUrl = nextAvatarUrl;
      store.data.members[member.id].lastSeenAt = new Date().toISOString();
      await store.persist();
      const updated = { ...store.data.members[member.id] };
      io.to(req.auth.roomId).emit('profile:update', { member: formatMember(updated) });
      return res.json({ me: formatMember(updated) });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  app.post('/api/push/register', auth, async (req, res) => {
    try {
      const pushToken = typeof req.body?.pushToken === 'string' ? req.body.pushToken.trim() : '';
      if (
        !pushToken.startsWith('ExponentPushToken[') &&
        !pushToken.startsWith('ExpoPushToken[')
      ) {
        return res.status(400).json({ error: 'Invalid Expo push token.' });
      }
      await store.setMemberPushToken(req.auth.memberId, pushToken);
      return res.json({ ok: true });
    } catch (_err) {
      return res.status(500).json({ error: 'Failed to save push token.' });
    }
  });

  app.patch('/api/rooms/me/mood', auth, async (req, res) => {
    try {
      const mood = sanitizeMood(req.body?.mood);
      const updated = await store.updateMemberMood(req.auth.memberId, mood);
      io.to(req.auth.roomId).emit('mood:update', {
        memberId: updated.id,
        mood: updated.mood,
      });
      return res.json({ me: formatMember(updated) });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to update mood.' });
    }
  });

  app.get('/api/messages', auth, async (req, res) => {
    try {
      const limit = Number(req.query.limit) || 60;
      const before = typeof req.query.before === 'string' ? req.query.before : null;
      const messages = await store.getMessages(req.auth.roomId, { limit, before });
      return res.json({ messages });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load messages.' });
    }
  });

  // HTTP upload for encrypted images & files (keeps Socket.IO fast & reliable on Render)
  app.post('/api/messages/upload', auth, async (req, res) => {
    try {
      const room = await store.getRoomById(req.auth.roomId);
      if (!room) {
        return res.status(404).json({ error: 'Room no longer exists.' });
      }
      const { encryptedPayload, clientId, replyToId } = req.body || {};
      if (!isValidEncryptedPayload(encryptedPayload, 4500000)) {
        return res.status(400).json({ error: 'Encrypted file payload is invalid or too large.' });
      }
      const now = new Date();
      const expiresAt =
        room.messageTtlSeconds > 0
          ? new Date(now.getTime() + room.messageTtlSeconds * 1000).toISOString()
          : null;

      const message = await store.createMessage({
        id: generateId('msg'),
        roomId: req.auth.roomId,
        senderId: req.auth.memberId,
        clientId: typeof clientId === 'string' ? clientId.slice(0, 64) : null,
        encryptedPayload: {
          ciphertext: encryptedPayload.ciphertext,
          iv: encryptedPayload.iv,
          mac: encryptedPayload.mac,
          v: 1,
        },
        replyToId: typeof replyToId === 'string' ? replyToId.slice(0, 64) : null,
        reactions: {},
        expiresAt,
        createdAt: now.toISOString(),
      });

      io.to(req.auth.roomId).emit('message:new', message);
      const sender = await store.getMemberById(req.auth.memberId);
      sendPushToPartner({
        roomId: req.auth.roomId,
        senderId: req.auth.memberId,
        title: sender?.displayName || 'Felis Catus',
        body: 'Sent an attachment',
      });
      return res.status(201).json({ ok: true, message });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to upload encrypted file.' });
    }
  });

  // Panic wipe: delete all messages for both partners immediately
  app.delete('/api/messages', auth, async (req, res) => {
    try {
      const removed = await store.clearRoomMessages(req.auth.roomId);
      io.to(req.auth.roomId).emit('room:wiped', {
        byMemberId: req.auth.memberId,
        at: new Date().toISOString(),
      });
      return res.json({ ok: true, removed });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to clear chat history.' });
    }
  });

  // Release this device's slot so another person can join (chat history is kept)
  app.post('/api/logout', auth, async (req, res) => {
    try {
      const { roomId, memberId } = req.auth;
      onlineSocketsByMember.delete(memberId);
      await store.removeMember(memberId);
      io.to(roomId).emit('partner:left', { memberId });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to log out.' });
    }
  });

  // Destroy room and all data permanently
  app.delete('/api/rooms/me', auth, async (req, res) => {
    try {
      const roomId = req.auth.roomId;
      io.to(roomId).emit('room:destroyed', {
        byMemberId: req.auth.memberId,
      });
      await store.destroyRoom(roomId);
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete room.' });
    }
  });

  // ---- Socket.IO Real-time Messaging ----
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) return next(new Error('Authentication required'));
      const payload = verifyMemberToken(token);
      const room = await store.getRoomById(payload.roomId);
      const member = await store.getMemberById(payload.sub);
      if (!room || !member || member.roomId !== room.id) {
        return next(new Error('Invalid session'));
      }
      socket.data.roomId = room.id;
      socket.data.memberId = member.id;
      return next();
    } catch (err) {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', async (socket) => {
    const { roomId, memberId } = socket.data;
    socket.join(roomId);

    if (!onlineSocketsByMember.has(memberId)) {
      onlineSocketsByMember.set(memberId, new Set());
    }
    onlineSocketsByMember.get(memberId).add(socket.id);

    const lastSeenAt = await store.touchMemberLastSeen(memberId);
    io.to(roomId).emit('presence:update', {
      memberId,
      online: true,
      lastSeenAt,
    });

    socket.on('message:send', async (payload, ack) => {
      try {
        const room = await store.getRoomById(roomId);
        if (!room) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Room no longer exists.' });
          return;
        }
        if (!isValidEncryptedPayload(payload?.encryptedPayload)) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Invalid encrypted payload.' });
          return;
        }

        const now = new Date();
        const expiresAt =
          room.messageTtlSeconds > 0
            ? new Date(now.getTime() + room.messageTtlSeconds * 1000).toISOString()
            : null;

        const message = await store.createMessage({
          id: generateId('msg'),
          roomId,
          senderId: memberId,
          clientId: typeof payload.clientId === 'string' ? payload.clientId.slice(0, 64) : null,
          encryptedPayload: {
            ciphertext: payload.encryptedPayload.ciphertext,
            iv: payload.encryptedPayload.iv,
            mac: payload.encryptedPayload.mac,
            v: 1,
          },
          replyToId: typeof payload.replyToId === 'string' ? payload.replyToId.slice(0, 64) : null,
          reactions: {},
          expiresAt,
          createdAt: now.toISOString(),
        });

        io.to(roomId).emit('message:new', message);
        if (typeof ack === 'function') ack({ ok: true, message });

        const partner = (await store.getMembersByRoomId(roomId)).find((m) => m.id !== memberId);
        if (partner && !isMemberOnline(partner.id)) {
          const sender = await store.getMemberById(memberId);
          sendPushToPartner({
            roomId,
            senderId: memberId,
            title: sender?.displayName || 'Felis Catus',
            body: 'New encrypted message',
          });
        }
      } catch (err) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Message could not be sent.' });
      }
    });

    socket.on('message:read', async () => {
      try {
        const result = await store.markMessagesRead(roomId, memberId);
        if (result.count > 0) {
          io.to(roomId).emit('message:read', {
            readerId: memberId,
            readAt: result.readAt,
            messageIds: result.messageIds,
          });
        }
      } catch (_err) {
        // Silent retry on next open
      }
    });

    socket.on('message:react', async (payload, ack) => {
      try {
        const messageId = typeof payload?.messageId === 'string' ? payload.messageId : '';
        const emoji = typeof payload?.emoji === 'string' ? payload.emoji : '';
        if (!messageId || !config.allowedReactions.includes(emoji)) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Invalid reaction.' });
          return;
        }
        const updated = await store.toggleReaction(roomId, messageId, memberId, emoji);
        if (!updated) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Message not found.' });
          return;
        }
        io.to(roomId).emit('message:reaction', {
          messageId: updated.id,
          reactions: updated.reactions,
        });
        if (typeof ack === 'function') ack({ ok: true, message: updated });
      } catch (_err) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Could not update reaction.' });
      }
    });

    socket.on('message:delete', async (payload, ack) => {
      try {
        const messageId = typeof payload?.messageId === 'string' ? payload.messageId : '';
        if (!messageId) {
          if (typeof ack === 'function') ack({ ok: false });
          return;
        }
        const deleted = await store.deleteMessage(roomId, messageId, memberId);
        if (deleted) {
          io.to(roomId).emit('message:deleted', { messageId });
        }
        if (typeof ack === 'function') ack({ ok: deleted });
      } catch (_err) {
        if (typeof ack === 'function') ack({ ok: false });
      }
    });

    socket.on('typing:start', () => {
      socket.to(roomId).emit('typing:update', { memberId, isTyping: true });
    });

    socket.on('typing:stop', () => {
      socket.to(roomId).emit('typing:update', { memberId, isTyping: false });
    });

    socket.on('mood:update', async (payload) => {
      try {
        const mood = sanitizeMood(payload?.mood);
        const updated = await store.updateMemberMood(memberId, mood);
        if (updated) {
          io.to(roomId).emit('mood:update', {
            memberId: updated.id,
            mood: updated.mood,
          });
        }
      } catch (_err) {
        // Ignore transient mood errors
      }
    });

    socket.on('nudge:send', async (payload) => {
      const kind = payload?.kind === 'purr' ? 'purr' : 'meow';
      socket.to(roomId).emit('nudge:receive', {
        fromMemberId: memberId,
        kind,
        at: new Date().toISOString(),
      });
      const sender = await store.getMemberById(memberId);
      sendPushToPartner({
        roomId,
        senderId: memberId,
        title: sender?.displayName || 'Felis Catus',
        body: kind === 'purr' ? '🤍 Thinking of you' : '🐾 Meow! Nudged you',
      });
    });

    // ---- Online Couple Games: Tic-Tac-Paw ----
    socket.on('game:ttt:get', () => {
      const games = ensureRoomGames(roomId, memberId);
      assignTttSymbol(games.ttt, memberId);
      socket.emit('game:ttt:state', games.ttt);
    });

    socket.on('game:ttt:move', ({ index }) => {
      const idx = Number(index);
      if (!Number.isInteger(idx) || idx < 0 || idx > 8) return;
      const games = ensureRoomGames(roomId, memberId);
      const ttt = games.ttt;
      const symbol = assignTttSymbol(ttt, memberId);
      if (ttt.winnerMemberId || ttt.isDraw) return;
      if (ttt.turnMemberId !== memberId) return;
      if (ttt.board[idx]) return;

      ttt.board[idx] = symbol;
      const res = checkTttWinner(ttt.board);
      if (res.winner === 'draw') {
        ttt.isDraw = true;
        ttt.winLine = [];
      } else if (res.winner) {
        ttt.winnerMemberId = memberId;
        ttt.winLine = res.line;
        ttt.scores[memberId] = (ttt.scores[memberId] || 0) + 1;
      } else {
        const other = Object.keys(ttt.symbols).find((id) => id !== memberId);
        ttt.turnMemberId = other || memberId;
      }
      io.to(roomId).emit('game:ttt:state', ttt);
    });

    socket.on('game:ttt:reset', async () => {
      const games = ensureRoomGames(roomId, memberId);
      const members = await store.getMembersByRoomId(roomId);
      const other = members.find((m) => m.id !== memberId);
      games.ttt.board = Array(9).fill(null);
      games.ttt.winnerMemberId = null;
      games.ttt.isDraw = false;
      games.ttt.winLine = [];
      games.ttt.turnMemberId = other ? other.id : memberId;
      io.to(roomId).emit('game:ttt:state', games.ttt);
    });

    // ---- Online Couple Games: 5×5 Bingo ----
    socket.on('game:bingo:get', async () => {
      const games = ensureRoomGames(roomId, memberId);
      if (!games.bingo.boards[memberId]) {
        games.bingo.boards[memberId] = createShuffledBingoBoard();
      }
      if (!games.bingo.turnMemberId) games.bingo.turnMemberId = memberId;
      const members = await store.getMembersByRoomId(roomId);
      io.to(roomId).emit(
        'game:bingo:state',
        serializeBingoForRoom(games.bingo, members.map((m) => m.id))
      );
    });

    socket.on('game:bingo:call', async ({ number }) => {
      const num = Number(number);
      if (!Number.isInteger(num) || num < 1 || num > 25) return;
      const games = ensureRoomGames(roomId, memberId);
      const bingo = games.bingo;
      if (bingo.winnerMemberId || bingo.isDraw) return;
      if (!bingo.boards[memberId]) {
        bingo.boards[memberId] = createShuffledBingoBoard();
      }
      const members = await store.getMembersByRoomId(roomId);
      const memberIds = members.map((m) => m.id);
      if (memberIds.length >= 2 && bingo.turnMemberId !== memberId) return;
      if (bingo.calledNumbers.includes(num)) return;

      bingo.calledNumbers.push(num);
      const calledSet = new Set(bingo.calledNumbers);

      const winners = memberIds.filter(
        (mid) => bingo.boards[mid] && countBingoLines(bingo.boards[mid], calledSet) >= 5
      );
      if (winners.length === 1) {
        bingo.winnerMemberId = winners[0];
      } else if (winners.length >= 2) {
        bingo.winnerMemberId = memberId;
      } else if (bingo.calledNumbers.length >= 25) {
        bingo.isDraw = true;
      } else {
        const other = memberIds.find((id) => id !== memberId);
        bingo.turnMemberId = other || memberId;
      }

      io.to(roomId).emit('game:bingo:state', serializeBingoForRoom(bingo, memberIds));
    });

    socket.on('game:bingo:reset', async () => {
      const games = ensureRoomGames(roomId, memberId);
      const members = await store.getMembersByRoomId(roomId);
      const memberIds = members.map((m) => m.id);
      const boards = {};
      for (const mid of memberIds) {
        boards[mid] = createShuffledBingoBoard();
      }
      if (!boards[memberId]) boards[memberId] = createShuffledBingoBoard();
      games.bingo = {
        boards,
        calledNumbers: [],
        turnMemberId: memberId,
        winnerMemberId: null,
        isDraw: false,
      };
      io.to(roomId).emit('game:bingo:state', serializeBingoForRoom(games.bingo, memberIds));
    });

    socket.on('disconnect', async () => {
      const set = onlineSocketsByMember.get(memberId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineSocketsByMember.delete(memberId);
          const seenAt = await store.touchMemberLastSeen(memberId);
          io.to(roomId).emit('presence:update', {
            memberId,
            online: false,
            lastSeenAt: seenAt,
          });
        }
      }
      socket.to(roomId).emit('typing:update', { memberId, isTyping: false });
    });
  });

  // Periodic cleanup for expiring disappearing messages (every 10 minutes)
  const cleanupTimer = setInterval(() => {
    store.purgeExpiredMessages().catch(() => {});
  }, 10 * 60 * 1000);
  cleanupTimer.unref();

  server.listen(config.port, () => {
    console.log(`[FelisCatus] Backend listening on port ${config.port}`);
  });

  const shutdown = async () => {
    clearInterval(cleanupTimer);
    io.close();
    server.close();
    await store.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

bootstrap().catch((err) => {
  console.error('[FelisCatus] Fatal startup error:', err);
  process.exit(1);
});
