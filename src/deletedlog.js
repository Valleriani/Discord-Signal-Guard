// Deleted-message log. When a message the bot saw is deleted, or is about to
// be removed by one of the bot's bans, it is posted to the deleted-log channel
// (if one is set) and always saved to data/deleted/<server id>.jsonl, so
// /signals deleted can show it later.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { getConfig } from './config.js';
import { take, takeByUser } from './messagecache.js';
import { postBatched } from './reporter.js';

const DIR = new URL('../data/deleted/', import.meta.url);
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export function onMessageDelete(client, data) {
  logDeleted(client, data.guild_id, [data.id], 'deleted');
}

export function onBulkDelete(client, data) {
  logDeleted(client, data.guild_id, data.ids ?? [], 'bulk deleted');
}

function logDeleted(client, guildId, ids, how) {
  if (!guildId) return;
  const records = ids.map(take).filter(Boolean);
  if (records.length === 0) return;
  const guild = client.guilds.cache.get(guildId);
  const cfg = getConfig(guildId);
  if (!guild || !cfg.logAllDeletes) return;
  writeEntries(guild, cfg, records, how);
}

// Called just before the bot bans someone with message deletion on.
// Returns how many of their messages were saved.
export function captureBeforeBan(guild, userId, deleteMs) {
  if (!deleteMs) return 0;
  const records = takeByUser(guild.id, userId, Date.now() - deleteMs);
  if (records.length > 0) writeEntries(guild, getConfig(guild.id), records, 'removed by ban');
  return records.length;
}

function writeEntries(guild, cfg, records, how) {
  saveToFile(guild.id, records, how);
  for (const record of records) postBatched(guild, cfg.deletedLogChannelId, formatEntry(record, how));
}

export function formatEntry(record, how) {
  const when = `<t:${Math.floor(record.at / 1000)}:f>`;
  const edited = record.editedAt ? ' (edited)' : '';
  const body = record.content ? quote(record.content) : '> *(no text)*';
  const files = record.attachments.length ? `\n📎 ${record.attachments.join(', ')}` : '';
  return `🗑️ **${record.username}** (<@${record.authorId}>) in <#${record.channelId}> · ${when}${edited} · ${how}\n${body}${files}`;
}

function quote(text) {
  return text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

function fileFor(guildId, suffix = '') {
  return new URL(`${guildId}${suffix}.jsonl`, DIR);
}

function saveToFile(guildId, records, how) {
  try {
    mkdirSync(DIR, { recursive: true });
    rotateIfBig(guildId);
    const loggedAt = Date.now();
    const lines = records.map((r) => JSON.stringify({ ...r, how, loggedAt })).join('\n');
    appendFileSync(fileFor(guildId), `${lines}\n`);
  } catch (e) {
    console.error(`Could not save deleted messages: ${e.message}`);
  }
}

function rotateIfBig(guildId) {
  const file = fileFor(guildId);
  if (!existsSync(file) || statSync(file).size < MAX_FILE_BYTES) return;
  renameSync(file, fileFor(guildId, '.old'));
}

// Everything saved for one member, oldest first.
export function readDeletedFor(guildId, userId) {
  return [fileFor(guildId, '.old'), fileFor(guildId)].flatMap((file) => readEntries(file, userId));
}

function readEntries(file, userId) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.includes(userId))
    .map(parseLine)
    .filter((entry) => entry?.authorId === userId);
}

function parseLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null; // a line cut short by a crash is skipped
  }
}
