'use strict';

const crypto = require('crypto');

// Visually unambiguous alphabet (excludes 0/O, 1/I/L)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function generateRoomCode(length = 6) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function generateId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
}

function sanitizeDisplayName(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 28);
}

function sanitizeAvatar(raw) {
  if (typeof raw !== 'string') return 'calico';
  const allowed = ['calico', 'ginger', 'tuxedo', 'siamese', 'russian', 'mocha'];
  return allowed.includes(raw) ? raw : 'calico';
}

function sanitizeMood(raw) {
  if (typeof raw !== 'string') return 'loving';
  const allowed = ['loving', 'clingy', 'miss', 'happy', 'sleepy', 'angry'];
  return allowed.includes(raw) ? raw : 'loving';
}

module.exports = {
  generateRoomCode,
  generateId,
  normalizeRoomCode,
  sanitizeDisplayName,
  sanitizeAvatar,
  sanitizeMood,
};
