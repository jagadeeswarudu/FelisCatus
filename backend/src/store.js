'use strict';

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const config = require('./config');

/**
 * Dual-mode store:
 * - PostgreSQL when DATABASE_URL is configured (recommended for Render)
 * - Atomic JSON file store when DATABASE_URL is not configured (zero-setup local dev)
 */
class PostgresStore {
  constructor(connectionString) {
    const needsSsl =
      connectionString.includes('render.com') ||
      connectionString.includes('sslmode=require') ||
      config.isProd;
    this.pool = new Pool({
      connectionString,
      ssl: needsSsl ? { rejectUnauthorized: false } : false,
      max: 10,
    });
    this.kind = 'postgres';
  }

  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL DEFAULT 'Felis Catus',
        message_ttl_seconds INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS members (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        display_name TEXT NOT NULL,
        avatar TEXT NOT NULL DEFAULT 'calico',
        avatar_url TEXT,
        push_token TEXT,
        mood TEXT NOT NULL DEFAULT 'cozy',
        is_creator BOOLEAN NOT NULL DEFAULT FALSE,
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_members_room_id ON members(room_id);

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        sender_id TEXT NOT NULL,
        client_id TEXT,
        encrypted_payload JSONB NOT NULL,
        reply_to_id TEXT,
        reactions JSONB NOT NULL DEFAULT '{}'::jsonb,
        read_at TIMESTAMPTZ,
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_messages_room_created ON messages(room_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_expires ON messages(expires_at) WHERE expires_at IS NOT NULL;
    `);
    await this.pool.query('ALTER TABLE members ADD COLUMN IF NOT EXISTS avatar_url TEXT;');
    await this.pool.query('ALTER TABLE members ADD COLUMN IF NOT EXISTS push_token TEXT;');
  }

  mapRoom(row) {
    if (!row) return null;
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      messageTtlSeconds: Number(row.message_ttl_seconds) || 0,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  mapMember(row) {
    if (!row) return null;
    return {
      id: row.id,
      roomId: row.room_id,
      displayName: row.display_name,
      avatar: row.avatar,
      avatarUrl: row.avatar_url || null,
      pushToken: row.push_token || null,
      mood: row.mood,
      isCreator: Boolean(row.is_creator),
      lastSeenAt: new Date(row.last_seen_at).toISOString(),
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  mapMessage(row) {
    if (!row) return null;
    return {
      id: row.id,
      roomId: row.room_id,
      senderId: row.sender_id,
      clientId: row.client_id || null,
      encryptedPayload: row.encrypted_payload,
      replyToId: row.reply_to_id || null,
      reactions: row.reactions || {},
      readAt: row.read_at ? new Date(row.read_at).toISOString() : null,
      expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  async createRoomWithCreator({ room, member }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO rooms (id, code, name, message_ttl_seconds, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5)`,
        [room.id, room.code, room.name, room.messageTtlSeconds, room.createdAt]
      );
      await client.query(
        `INSERT INTO members (id, room_id, display_name, avatar, mood, is_creator, last_seen_at, created_at)
         VALUES ($1, $2, $3, $4, $5, TRUE, $6, $6)`,
        [member.id, room.id, member.displayName, member.avatar, member.mood, member.createdAt]
      );
      await client.query('COMMIT');
      return { room, member };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getRoomByCode(code) {
    const { rows } = await this.pool.query('SELECT * FROM rooms WHERE code = $1', [code]);
    return this.mapRoom(rows[0]);
  }

  async getRoomById(id) {
    const { rows } = await this.pool.query('SELECT * FROM rooms WHERE id = $1', [id]);
    return this.mapRoom(rows[0]);
  }

  async getMemberById(id) {
    const { rows } = await this.pool.query('SELECT * FROM members WHERE id = $1', [id]);
    return this.mapMember(rows[0]);
  }

  async getMembersByRoomId(roomId) {
    const { rows } = await this.pool.query(
      'SELECT * FROM members WHERE room_id = $1 ORDER BY created_at ASC',
      [roomId]
    );
    return rows.map((r) => this.mapMember(r));
  }

  async addMemberToRoomAtomic({ roomId, member, maxMembers }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const roomRes = await client.query('SELECT id FROM rooms WHERE id = $1 FOR UPDATE', [roomId]);
      if (roomRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return { error: 'NOT_FOUND' };
      }
      const countRes = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM members WHERE room_id = $1',
        [roomId]
      );
      if (countRes.rows[0].cnt >= maxMembers) {
        await client.query('ROLLBACK');
        return { error: 'ROOM_FULL' };
      }
      await client.query(
        `INSERT INTO members (id, room_id, display_name, avatar, mood, is_creator, last_seen_at, created_at)
         VALUES ($1, $2, $3, $4, $5, FALSE, $6, $6)`,
        [member.id, roomId, member.displayName, member.avatar, member.mood, member.createdAt]
      );
      await client.query('COMMIT');
      return { member };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async updateRoomSettings(roomId, { messageTtlSeconds, name }) {
    const now = new Date().toISOString();
    const { rows } = await this.pool.query(
      `UPDATE rooms
       SET message_ttl_seconds = COALESCE($2, message_ttl_seconds),
           name = COALESCE($3, name),
           updated_at = $4
       WHERE id = $1
       RETURNING *`,
      [roomId, messageTtlSeconds ?? null, name ?? null, now]
    );
    return this.mapRoom(rows[0]);
  }

  async updateMemberMood(memberId, mood) {
    const now = new Date().toISOString();
    const { rows } = await this.pool.query(
      `UPDATE members SET mood = $2, last_seen_at = $3 WHERE id = $1 RETURNING *`,
      [memberId, mood, now]
    );
    return this.mapMember(rows[0]);
  }

  async setMemberPushToken(memberId, pushToken) {
    const now = new Date().toISOString();
    const { rows } = await this.pool.query(
      'UPDATE members SET push_token = $2, last_seen_at = $3 WHERE id = $1 RETURNING *',
      [memberId, pushToken || null, now]
    );
    return this.mapMember(rows[0]);
  }

  async touchMemberLastSeen(memberId) {
    const now = new Date().toISOString();
    await this.pool.query('UPDATE members SET last_seen_at = $2 WHERE id = $1', [memberId, now]);
    return now;
  }

  async createMessage(msg) {
    const { rows } = await this.pool.query(
      `INSERT INTO messages (id, room_id, sender_id, client_id, encrypted_payload, reply_to_id, reactions, read_at, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, NULL, $8, $9)
       RETURNING *`,
      [
        msg.id,
        msg.roomId,
        msg.senderId,
        msg.clientId || null,
        JSON.stringify(msg.encryptedPayload),
        msg.replyToId || null,
        JSON.stringify(msg.reactions || {}),
        msg.expiresAt || null,
        msg.createdAt,
      ]
    );
    return this.mapMessage(rows[0]);
  }

  async getMessages(roomId, { limit = 60, before = null } = {}) {
    await this.purgeExpiredMessages(roomId);
    const safeLimit = Math.min(Math.max(Number(limit) || 60, 1), 150);
    const params = [roomId, safeLimit];
    let whereExtra = '';
    if (before) {
      params.push(before);
      whereExtra = `AND created_at < $3`;
    }
    const { rows } = await this.pool.query(
      `SELECT * FROM messages
       WHERE room_id = $1 ${whereExtra}
       ORDER BY created_at DESC
       LIMIT $2`,
      params
    );
    return rows.reverse().map((r) => this.mapMessage(r));
  }

  async getMessageCount(roomId) {
    await this.purgeExpiredMessages(roomId);
    const { rows } = await this.pool.query(
      'SELECT COUNT(*)::int AS cnt FROM messages WHERE room_id = $1',
      [roomId]
    );
    return rows[0].cnt;
  }

  async markMessagesRead(roomId, readerId) {
    const now = new Date().toISOString();
    const { rows } = await this.pool.query(
      `UPDATE messages
       SET read_at = $3
       WHERE room_id = $1 AND sender_id <> $2 AND read_at IS NULL
       RETURNING id`,
      [roomId, readerId, now]
    );
    return { count: rows.length, readAt: now, messageIds: rows.map((r) => r.id) };
  }

  async toggleReaction(roomId, messageId, memberId, emoji) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        'SELECT * FROM messages WHERE id = $1 AND room_id = $2 FOR UPDATE',
        [messageId, roomId]
      );
      if (res.rowCount === 0) {
        await client.query('ROLLBACK');
        return null;
      }
      const reactions = { ...(res.rows[0].reactions || {}) };
      if (reactions[memberId] === emoji) {
        delete reactions[memberId];
      } else {
        reactions[memberId] = emoji;
      }
      const upd = await client.query(
        'UPDATE messages SET reactions = $2::jsonb WHERE id = $1 RETURNING *',
        [messageId, JSON.stringify(reactions)]
      );
      await client.query('COMMIT');
      return this.mapMessage(upd.rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteMessage(roomId, messageId, requesterId) {
    const { rows } = await this.pool.query(
      `DELETE FROM messages WHERE id = $1 AND room_id = $2 AND sender_id = $3 RETURNING id`,
      [messageId, roomId, requesterId]
    );
    return rows.length > 0;
  }

  async clearRoomMessages(roomId) {
    const res = await this.pool.query('DELETE FROM messages WHERE room_id = $1', [roomId]);
    return res.rowCount;
  }

  async removeMember(memberId) {
    const res = await this.pool.query('DELETE FROM members WHERE id = $1', [memberId]);
    return res.rowCount > 0;
  }

  async destroyRoom(roomId) {
    const res = await this.pool.query('DELETE FROM rooms WHERE id = $1', [roomId]);
    return res.rowCount > 0;
  }

  async purgeExpiredMessages(roomId = null) {
    if (roomId) {
      const res = await this.pool.query(
        'DELETE FROM messages WHERE room_id = $1 AND expires_at IS NOT NULL AND expires_at <= NOW()',
        [roomId]
      );
      return res.rowCount;
    }
    const res = await this.pool.query(
      'DELETE FROM messages WHERE expires_at IS NOT NULL AND expires_at <= NOW()'
    );
    return res.rowCount;
  }

  async close() {
    await this.pool.end();
  }
}

class JsonFileStore {
  constructor(filePath) {
    this.filePath = path.resolve(filePath);
    this.kind = 'json-file';
    this.data = { rooms: {}, members: {}, messages: [] };
    this.writeQueue = Promise.resolve();
  }

  async init() {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.data = {
            rooms: parsed.rooms || {},
            members: parsed.members || {},
            messages: Array.isArray(parsed.messages) ? parsed.messages : [],
          };
        }
      } catch (err) {
        console.warn('[FelisCatus] Failed to read local store file, starting fresh.');
      }
    } else {
      await this.persist();
    }
  }

  persist() {
    const snapshot = JSON.stringify(this.data, null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      const tmpPath = `${this.filePath}.tmp`;
      await fs.promises.writeFile(tmpPath, snapshot, 'utf8');
      await fs.promises.rename(tmpPath, this.filePath);
    });
    return this.writeQueue;
  }

  async createRoomWithCreator({ room, member }) {
    this.data.rooms[room.id] = { ...room };
    this.data.members[member.id] = { ...member, roomId: room.id, isCreator: true };
    await this.persist();
    return { room: this.data.rooms[room.id], member: this.data.members[member.id] };
  }

  async getRoomByCode(code) {
    const found = Object.values(this.data.rooms).find((r) => r.code === code);
    return found ? { ...found } : null;
  }

  async getRoomById(id) {
    return this.data.rooms[id] ? { ...this.data.rooms[id] } : null;
  }

  async getMemberById(id) {
    return this.data.members[id] ? { ...this.data.members[id] } : null;
  }

  async getMembersByRoomId(roomId) {
    return Object.values(this.data.members)
      .filter((m) => m.roomId === roomId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => ({ ...m }));
  }

  async addMemberToRoomAtomic({ roomId, member, maxMembers }) {
    if (!this.data.rooms[roomId]) return { error: 'NOT_FOUND' };
    const existing = Object.values(this.data.members).filter((m) => m.roomId === roomId);
    if (existing.length >= maxMembers) return { error: 'ROOM_FULL' };
    const saved = { ...member, roomId, isCreator: false };
    this.data.members[saved.id] = saved;
    await this.persist();
    return { member: { ...saved } };
  }

  async updateRoomSettings(roomId, { messageTtlSeconds, name }) {
    const room = this.data.rooms[roomId];
    if (!room) return null;
    if (messageTtlSeconds !== undefined && messageTtlSeconds !== null) {
      room.messageTtlSeconds = messageTtlSeconds;
    }
    if (name !== undefined && name !== null) {
      room.name = name;
    }
    room.updatedAt = new Date().toISOString();
    await this.persist();
    return { ...room };
  }

  async updateMemberMood(memberId, mood) {
    const member = this.data.members[memberId];
    if (!member) return null;
    member.mood = mood;
    member.lastSeenAt = new Date().toISOString();
    await this.persist();
    return { ...member };
  }

  async setMemberPushToken(memberId, pushToken) {
    const member = this.data.members[memberId];
    if (!member) return null;
    member.pushToken = pushToken || null;
    member.lastSeenAt = new Date().toISOString();
    await this.persist();
    return { ...member };
  }

  async touchMemberLastSeen(memberId) {
    const now = new Date().toISOString();
    if (this.data.members[memberId]) {
      this.data.members[memberId].lastSeenAt = now;
      await this.persist();
    }
    return now;
  }

  async createMessage(msg) {
    const saved = {
      id: msg.id,
      roomId: msg.roomId,
      senderId: msg.senderId,
      clientId: msg.clientId || null,
      encryptedPayload: msg.encryptedPayload,
      replyToId: msg.replyToId || null,
      reactions: msg.reactions || {},
      readAt: null,
      expiresAt: msg.expiresAt || null,
      createdAt: msg.createdAt,
    };
    this.data.messages.push(saved);
    await this.persist();
    return { ...saved };
  }

  async getMessages(roomId, { limit = 60, before = null } = {}) {
    await this.purgeExpiredMessages(roomId);
    const safeLimit = Math.min(Math.max(Number(limit) || 60, 1), 150);
    let filtered = this.data.messages.filter((m) => m.roomId === roomId);
    if (before) {
      filtered = filtered.filter((m) => m.createdAt < before);
    }
    filtered.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return filtered.slice(-safeLimit).map((m) => ({ ...m }));
  }

  async getMessageCount(roomId) {
    await this.purgeExpiredMessages(roomId);
    return this.data.messages.filter((m) => m.roomId === roomId).length;
  }

  async markMessagesRead(roomId, readerId) {
    const now = new Date().toISOString();
    const messageIds = [];
    for (const m of this.data.messages) {
      if (m.roomId === roomId && m.senderId !== readerId && !m.readAt) {
        m.readAt = now;
        messageIds.push(m.id);
      }
    }
    if (messageIds.length > 0) await this.persist();
    return { count: messageIds.length, readAt: now, messageIds };
  }

  async toggleReaction(roomId, messageId, memberId, emoji) {
    const msg = this.data.messages.find((m) => m.id === messageId && m.roomId === roomId);
    if (!msg) return null;
    const reactions = { ...(msg.reactions || {}) };
    if (reactions[memberId] === emoji) {
      delete reactions[memberId];
    } else {
      reactions[memberId] = emoji;
    }
    msg.reactions = reactions;
    await this.persist();
    return { ...msg };
  }

  async deleteMessage(roomId, messageId, requesterId) {
    const idx = this.data.messages.findIndex(
      (m) => m.id === messageId && m.roomId === roomId && m.senderId === requesterId
    );
    if (idx === -1) return false;
    this.data.messages.splice(idx, 1);
    await this.persist();
    return true;
  }

  async clearRoomMessages(roomId) {
    const before = this.data.messages.length;
    this.data.messages = this.data.messages.filter((m) => m.roomId !== roomId);
    const removed = before - this.data.messages.length;
    if (removed > 0) await this.persist();
    return removed;
  }

  async removeMember(memberId) {
    if (!this.data.members[memberId]) return false;
    delete this.data.members[memberId];
    await this.persist();
    return true;
  }

  async destroyRoom(roomId) {
    if (!this.data.rooms[roomId]) return false;
    delete this.data.rooms[roomId];
    for (const [mid, member] of Object.entries(this.data.members)) {
      if (member.roomId === roomId) delete this.data.members[mid];
    }
    this.data.messages = this.data.messages.filter((m) => m.roomId !== roomId);
    await this.persist();
    return true;
  }

  async purgeExpiredMessages(roomId = null) {
    const now = Date.now();
    const before = this.data.messages.length;
    this.data.messages = this.data.messages.filter((m) => {
      if (roomId && m.roomId !== roomId) return true;
      if (!m.expiresAt) return true;
      return new Date(m.expiresAt).getTime() > now;
    });
    const removed = before - this.data.messages.length;
    if (removed > 0) await this.persist();
    return removed;
  }

  async close() {
    await this.writeQueue;
  }
}

function createStore() {
  if (config.databaseUrl) {
    return new PostgresStore(config.databaseUrl);
  }
  return new JsonFileStore(config.dataFilePath);
}

module.exports = { createStore };
