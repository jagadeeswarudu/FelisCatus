import * as ExpoCrypto from 'expo-crypto';
import CryptoJS from 'crypto-js';

/**
 * End-to-End Encryption (E2EE) using pure-JS AES-256-CBC + HMAC-SHA256 (Encrypt-then-MAC)
 * with cryptographically secure random bytes from expo-crypto.
 *
 * Works 100% inside Expo Go and standalone Android .apk builds with zero native setup.
 * The server only ever sees { ciphertext, iv, mac, v } — never plaintext or the room key.
 */

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

const SECRET_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/**
 * Generates a short human-friendly secret key fragment (12 chars ≈ 60 bits of entropy)
 * that stays strictly inside the invite code on the two devices and is NEVER sent to the server.
 */
export async function generateRoomSecret(length = 12) {
  const bytes = await ExpoCrypto.getRandomBytesAsync(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += SECRET_ALPHABET[bytes[i] % SECRET_ALPHABET.length];
  }
  return out;
}

/**
 * Invite code format: FC-<ROOMCODE>-<SECRET>
 * Only ROOMCODE is sent to the server. SECRET stays on both devices for E2EE.
 */
export function buildInviteString(roomCode, secretKey) {
  return `FC-${roomCode.toUpperCase()}-${secretKey}`;
}

export function parseInviteString(raw) {
  if (typeof raw !== 'string') return { roomCode: '', secretKey: '' };
  const cleaned = raw.trim().replace(/\s+/g, '');
  // Support "FC-ABC123-xxxxxxxxxxxx" or "ABC123-xxxxxxxxxxxx"
  const parts = cleaned.split('-').filter(Boolean);
  if (parts.length >= 3 && parts[0].toUpperCase() === 'FC') {
    return {
      roomCode: parts[1].toUpperCase(),
      secretKey: parts.slice(2).join('').toLowerCase(),
    };
  }
  if (parts.length === 2) {
    return {
      roomCode: parts[0].toUpperCase(),
      secretKey: parts[1].toLowerCase(),
    };
  }
  return {
    roomCode: cleaned.toUpperCase(),
    secretKey: '',
  };
}

function deriveKeys(secretKey) {
  const master = CryptoJS.SHA256(`felis-catus-e2ee-v1::${secretKey}`);
  const encKey = CryptoJS.HmacSHA256('enc-key', master);
  const macKey = CryptoJS.HmacSHA256('mac-key', master);
  return { encKey, macKey };
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function encryptMessage(plaintextObj, secretKey) {
  if (!secretKey) {
    throw new Error('Missing room encryption key.');
  }
  const jsonText = JSON.stringify(plaintextObj);
  const ivBytes = await ExpoCrypto.getRandomBytesAsync(16);
  const ivHex = bytesToHex(ivBytes);
  const iv = CryptoJS.enc.Hex.parse(ivHex);
  const { encKey, macKey } = deriveKeys(secretKey);

  const encrypted = CryptoJS.AES.encrypt(jsonText, encKey, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });

  const ciphertext = encrypted.ciphertext.toString(CryptoJS.enc.Base64);
  const mac = CryptoJS.HmacSHA256(`${ivHex}:${ciphertext}`, macKey).toString(
    CryptoJS.enc.Hex
  );

  return {
    ciphertext,
    iv: ivHex,
    mac,
    v: 1,
  };
}

export function decryptMessage(encryptedPayload, secretKey) {
  try {
    if (
      !encryptedPayload ||
      !encryptedPayload.ciphertext ||
      !encryptedPayload.iv ||
      !encryptedPayload.mac ||
      !secretKey
    ) {
      return { text: '🔒 Unable to decrypt message', error: true };
    }

    const { encKey, macKey } = deriveKeys(secretKey);
    const expectedMac = CryptoJS.HmacSHA256(
      `${encryptedPayload.iv}:${encryptedPayload.ciphertext}`,
      macKey
    ).toString(CryptoJS.enc.Hex);

    if (!constantTimeEqual(expectedMac, encryptedPayload.mac)) {
      return { text: '🔒 Message could not be verified', error: true };
    }

    const iv = CryptoJS.enc.Hex.parse(encryptedPayload.iv);
    const cipherParams = CryptoJS.lib.CipherParams.create({
      ciphertext: CryptoJS.enc.Base64.parse(encryptedPayload.ciphertext),
    });

    const decrypted = CryptoJS.AES.decrypt(cipherParams, encKey, {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    });

    const utf8 = decrypted.toString(CryptoJS.enc.Utf8);
    if (!utf8) {
      return { text: '🔒 Wrong encryption key', error: true };
    }

    const parsed = JSON.parse(utf8);
    return {
      text: typeof parsed.text === 'string' ? parsed.text : '',
      replyPreview: parsed.replyPreview || null,
      type: parsed.type || 'text',
      file: parsed.file || null,
      error: false,
    };
  } catch (_err) {
    return { text: '🔒 Encrypted message (key mismatch)', error: true };
  }
}
