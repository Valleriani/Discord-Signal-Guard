// Temporary bans: remembered in data/tempbans.json, lifted when they expire.
import { loadJson, saveJson } from './store.js';

const FILE = 'tempbans.json';
let bans = loadJson(FILE, []);

export function addTempBan(guildId, userId, until) {
  bans = [...withoutUser(guildId, userId), { guildId, userId, until }];
  saveJson(FILE, bans);
}

export function clearTempBan(guildId, userId) {
  bans = withoutUser(guildId, userId);
  saveJson(FILE, bans);
}

function withoutUser(guildId, userId) {
  return bans.filter((b) => b.guildId !== guildId || b.userId !== userId);
}

export function startTempBanExpiry(client) {
  const run = () => expireDue(client).catch((e) => console.error('temp-ban expiry:', e));
  run();
  setInterval(run, 60_000);
}

async function expireDue(client) {
  const now = Date.now();
  const due = bans.filter((b) => b.until <= now);
  if (due.length === 0) return;
  for (const ban of due) await liftBan(client, ban);
  bans = bans.filter((b) => b.until > now);
  saveJson(FILE, bans);
}

async function liftBan(client, ban) {
  const guild = client.guilds.cache.get(ban.guildId);
  if (!guild) return;
  await guild.bans
    .remove(ban.userId, 'Temporary ban expired')
    .then(() => console.log(`[${guild.name}] lifted temp ban on ${ban.userId}`))
    .catch((e) => console.warn(`[${guild.name}] could not lift ban on ${ban.userId}: ${e.message}`));
}
