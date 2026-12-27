'use strict';

const jwt = require('jsonwebtoken');
const config = require('./config');

function signMemberToken({ roomId, memberId }) {
  return jwt.sign(
    {
      sub: memberId,
      roomId,
    },
    config.jwtSecret,
    { expiresIn: '180d' }
  );
}

function verifyMemberToken(token) {
  return jwt.verify(token, config.jwtSecret);
}

function extractBearerToken(headerValue) {
  if (typeof headerValue !== 'string') return null;
  const parts = headerValue.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  return parts[1].trim() || null;
}

function requireAuth(store) {
  return async (req, res, next) => {
    try {
      const token = extractBearerToken(req.headers.authorization);
      if (!token) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const payload = verifyMemberToken(token);
      const room = await store.getRoomById(payload.roomId);
      if (!room) {
        return res.status(401).json({ error: 'This private room no longer exists.' });
      }
      const member = await store.getMemberById(payload.sub);
      if (!member || member.roomId !== room.id) {
        return res.status(401).json({ error: 'Session is no longer valid.' });
      }
      req.auth = { roomId: room.id, memberId: member.id, room, member };
      return next();
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }
  };
}

module.exports = {
  signMemberToken,
  verifyMemberToken,
  extractBearerToken,
  requireAuth,
};
