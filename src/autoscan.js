// Checks each server's whole member list every N minutes (per-server setting).
// A 56k-member server takes about a minute to read, so ticks never overlap.
import { getConfig } from './config.js';
import { forgetOldHandled, sweepGuild } from './handler.js';

const lastScan = new Map();
let ticking = false;

export function startAutoScan(client) {
  const run = () => tick(client);
  run();
  setInterval(run, 60_000);
}

async function tick(client) {
  if (ticking) return;
  ticking = true;
  try {
    forgetOldHandled();
    await scanDueGuilds(client);
  } catch (e) {
    console.error('auto-scan:', e);
  } finally {
    ticking = false;
  }
}

async function scanDueGuilds(client) {
  for (const guild of client.guilds.cache.values()) {
    if (!isDue(guild.id)) continue;
    lastScan.set(guild.id, Date.now());
    await scanGuild(guild);
  }
}

function isDue(guildId) {
  const minutes = getConfig(guildId).autoScanMinutes;
  if (!minutes) return false;
  return Date.now() - (lastScan.get(guildId) ?? 0) >= minutes * 60_000;
}

async function scanGuild(guild) {
  const started = Date.now();
  try {
    const result = await sweepGuild(guild, { source: 'auto-scan', force: false });
    if (result.busy) return;
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`[${guild.name}] auto-scan: ${result.scanned} members in ${seconds}s, ${result.count} flagged`);
  } catch (e) {
    console.error(`[${guild.name}] auto-scan failed: ${e.message}`);
  }
}
