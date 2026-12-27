'use strict';

require('dotenv').config();
const crypto = require('crypto');

const isProd = process.env.NODE_ENV === 'production';

// Use a stable fallback in local dev so server restarts don't invalidate phone sessions.
// In production (Render), JWT_SECRET is set automatically via render.yaml.
const jwtSecret =
  process.env.JWT_SECRET ||
  (isProd ? crypto.randomBytes(32).toString('hex') : 'felis-catus-local-dev-jwt-secret-v1');

if (isProd && !process.env.JWT_SECRET) {
  console.warn(
    '[FelisCatus] WARNING: JWT_SECRET is not set in production. Sessions will invalidate on restart.'
  );
}

const rawOrigin = (process.env.CORS_ORIGIN || '*').trim();
const corsOrigin =
  rawOrigin === '*'
    ? '*'
    : rawOrigin
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

module.exports = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  jwtSecret,
  corsOrigin,
  databaseUrl: process.env.DATABASE_URL || '',
  dataFilePath: process.env.DATA_FILE_PATH || './data/felis-catus.json',
  maxRoomMembers: 2,
  accessSecret: process.env.ACCESS_SECRET || 'felis2026',
  allowedTtlSeconds: [0, 86400, 604800], // Off, 24h, 7d
  allowedReactions: ['❤️', '😻', '😂', '🥺', '👍', '🐾'],
};
