// Loads DISCORD_TOKEN and DATA_KEY from the .env file next to package.json,
// wherever the bot is started from. Values already set in the environment (for
// example by systemd) win. Runs before anything reads the data files.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EXIT_DONT_RESTART } from './lock.js';
import { newKeyHex } from './crypt.js';

const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
const KEY_FORMAT = /^[0-9a-f]{64}$/i;

export function loadSettings() {
  readEnvFile();
  requireToken();
  ensureDataKey();
}

function readEnvFile() {
  try {
    process.loadEnvFile(ENV_FILE);
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(`Could not read ${ENV_FILE}: ${e.message}`);
  }
}

function requireToken() {
  if (process.env.DISCORD_TOKEN?.trim()) return;
  console.error(`No bot token found. Create ${ENV_FILE} with this one line:`);
  console.error('  DISCORD_TOKEN=your-bot-token');
  console.error('(Copy .env.example to .env and paste your token after the =.)');
  process.exit(EXIT_DONT_RESTART);
}

// The key that encrypts data/. Made once and added to .env on first start.
function ensureDataKey() {
  const current = process.env.DATA_KEY?.trim();
  if (current && KEY_FORMAT.test(current)) return;
  if (current) stopForBadKey();
  const key = newKeyHex();
  appendFileSync(ENV_FILE, `${needsNewline() ? '\n' : ''}DATA_KEY=${key}\n`);
  process.env.DATA_KEY = key;
  console.log(`Made a new DATA_KEY and added it to ${ENV_FILE}. It encrypts data/: keep a copy of .env somewhere safe.`);
}

function needsNewline() {
  if (!existsSync(ENV_FILE)) return false;
  const text = readFileSync(ENV_FILE, 'utf8');
  return text.length > 0 && !text.endsWith('\n');
}

function stopForBadKey() {
  console.error(`DATA_KEY in ${ENV_FILE} must be 64 hex characters (0-9, a-f).`);
  console.error('Put back the original key. Removing the line only works if data/ is empty.');
  process.exit(EXIT_DONT_RESTART);
}
