// Loads DISCORD_TOKEN from the .env file next to package.json, wherever the bot
// is started from. A token already set in the environment (for example by
// systemd) wins. If there is none, says exactly what to do instead of Node's
// bare "exit code 9".
import { fileURLToPath } from 'node:url';
import { EXIT_DONT_RESTART } from './lock.js';

const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));

export function loadSettings() {
  readEnvFile();
  if (process.env.DISCORD_TOKEN?.trim()) return;
  console.error(`No bot token found. Create ${ENV_FILE} with this one line:`);
  console.error('  DISCORD_TOKEN=your-bot-token');
  console.error('(Copy .env.example to .env and paste your token after the =.)');
  process.exit(EXIT_DONT_RESTART);
}

function readEnvFile() {
  try {
    process.loadEnvFile(ENV_FILE);
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(`Could not read ${ENV_FILE}: ${e.message}`);
  }
}
