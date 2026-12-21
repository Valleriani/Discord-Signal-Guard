// Tiny JSON file store under ./data.
// Writes go to a temp file first and then replace the real one, so a crash or
// power cut mid-write can't leave a half-written file. A file that is damaged
// anyway is set aside (kept as *.broken-<time>) instead of crashing the bot.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const DATA_DIR = new URL('../data/', import.meta.url);

export function loadJson(name, fallback) {
  const file = new URL(name, DATA_DIR);
  if (!existsSync(file)) return fallback;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    const aside = new URL(`${name}.broken-${Date.now()}`, DATA_DIR);
    renameSync(file, aside);
    console.error(`data/${name} was damaged (${e.message}). Moved it aside and started fresh.`);
    return fallback;
  }
}

export function saveJson(name, value) {
  mkdirSync(DATA_DIR, { recursive: true });
  const file = new URL(name, DATA_DIR);
  const temp = new URL(`${name}.tmp`, DATA_DIR);
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2));
    renameSync(temp, file);
  } catch (e) {
    console.error(`Could not save data/${name}: ${e.message}`);
  }
}
