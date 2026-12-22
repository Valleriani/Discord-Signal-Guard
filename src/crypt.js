// Encryption at rest for everything the bot saves under data/.
// AES-256-GCM with the DATA_KEY from .env (64 hex characters, made on first
// start). Each value gets its own random IV, and the auth tag means a wrong
// key or a changed file is noticed instead of read as garbage.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'enc1:';
const IV_BYTES = 12;
const TAG_BYTES = 16;

let cachedKey = null;

export class WrongKeyError extends Error {}

function key() {
  if (cachedKey) return cachedKey;
  const hex = process.env.DATA_KEY ?? '';
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('DATA_KEY in .env must be 64 hex characters');
  cachedKey = Buffer.from(hex, 'hex');
  return cachedKey;
}

export function newKeyHex() {
  return randomBytes(32).toString('hex');
}

export function encrypt(text) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

export function isEncrypted(text) {
  return text.startsWith(PREFIX);
}

// Plain text from before encryption was added is passed through, so old
// files still load; they are encrypted the next time they are saved.
export function decrypt(text) {
  if (!isEncrypted(text)) return text;
  const raw = Buffer.from(text.slice(PREFIX.length), 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, IV_BYTES));
  decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  try {
    return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
  } catch {
    throw new WrongKeyError('could not decrypt: DATA_KEY does not match, or the file was changed');
  }
}
