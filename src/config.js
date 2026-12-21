// Per-server settings, saved to data/config.json.
// Only what you change is saved, so new defaults still reach unchanged settings.
import { loadJson, saveJson } from './store.js';

const FILE = 'config.json';

// Safe defaults: only log, and dry run on, until you choose otherwise.
export const DEFAULTS = {
  actions: { unusualDm: 'log', spammer: 'log' },
  // How long "Timeout" and "Ban for a time" last, per signal.
  lengths: { unusualDm: '1d', spammer: '1d' },
  deleteMessages: '1h',
  dryRun: true,
  logChannelId: null,
  // Deleted messages: posted here if set; always saved for /signals deleted.
  deletedLogChannelId: null,
  // Log every deleted message, not only the ones the bot's bans remove.
  logAllDeletes: true,
  autoScanMinutes: 5,
  whitelist: [],
};

let store = loadJson(FILE, {});

export function getConfig(guildId) {
  const saved = store[guildId] ?? {};
  return {
    ...DEFAULTS,
    ...saved,
    actions: { ...DEFAULTS.actions, ...saved.actions },
    lengths: { ...DEFAULTS.lengths, ...saved.lengths },
    whitelist: saved.whitelist ?? [],
  };
}

// `change` gets the current settings and returns only the keys to change.
export function updateConfig(guildId, change) {
  const patch = change(getConfig(guildId));
  store = { ...store, [guildId]: { ...store[guildId], ...patch } };
  saveJson(FILE, store);
  return getConfig(guildId);
}
