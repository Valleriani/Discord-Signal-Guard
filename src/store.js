// Tiny JSON file store under ./data, encrypted at rest (see crypt.js).
// Writes go to a temp file first and then replace the real one, so a crash or
// power cut mid-write can't leave a half-written file. A file that is damaged
// anyway is set aside (kept as *.broken-<time>) instead of crashing the bot.
// A file that can't be decrypted is left alone and the bot stops, so a wrong
// DATA_KEY never throws data away.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { WrongKeyError, decrypt, encrypt, isEncrypted } from './crypt.js';

const DATA_DIR = new URL('../data/', import.meta.url);
const EXIT_DONT_RESTART = 78;

export function loadJson(name, fallback) {
  const file = new URL(name, DATA_DIR);
  if (!existsSync(file)) return fallback;
  try {
    const text = readFileSync(file, 'utf8').trim();
    const value = JSON.parse(decrypt(text));
    if (!isEncrypted(text)) saveJson(name, value); // saved before encryption was added
    return value;
  } catch (e) {
    if (e instanceof WrongKeyError) stopForWrongKey(name);
    return setAside(name, file, e, fallback);
  }
}

function stopForWrongKey(name) {
  console.error(`data/${name} can't be decrypted with the DATA_KEY in .env.`);
  console.error('Put back the .env that has the original DATA_KEY. The file was not changed.');
  process.exit(EXIT_DONT_RESTART);
}

function setAside(name, file, error, fallback) {
  renameSync(file, new URL(`${name}.broken-${Date.now()}`, DATA_DIR));
  console.error(`data/${name} was damaged (${error.message}). Moved it aside and started fresh.`);
  return fallback;
}

export function saveJson(name, value) {
  mkdirSync(DATA_DIR, { recursive: true });
  const file = new URL(name, DATA_DIR);
  const temp = new URL(`${name}.tmp`, DATA_DIR);
  try {
    writeFileSync(temp, encrypt(JSON.stringify(value)));
    renameSync(temp, file);
  } catch (e) {
    console.error(`Could not save data/${name}: ${e.message}`);
  }
}
