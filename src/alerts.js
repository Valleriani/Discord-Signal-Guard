// Faster than the scan: when Discord marks the server as having DM spam
// (guild incidents_data.dm_spam_detected_at, sent in GUILD_UPDATE), scan at once.
// This field is documented, but whether Discord sets it for every flagged member is not.
import { sweepGuild } from './handler.js';

const lastAlert = new Map();

export function onGuildPacket(client, data) {
  const at = data.incidents_data?.dm_spam_detected_at;
  if (!at || lastAlert.get(data.id) === at) return;
  lastAlert.set(data.id, at);
  const guild = client.guilds.cache.get(data.id);
  if (!guild) return;
  console.log(`[${guild.name}] Discord reported DM spam at ${at}: scanning now`);
  sweepGuild(guild, { source: 'Discord DM-spam alert', force: false }).catch((e) =>
    console.error(`[${guild.name}] alert scan failed: ${e.message}`),
  );
}
