// Deleted-message log. When a message the bot saw is deleted, or is about to
// be removed by one of the bot's bans, it is posted to the deleted-log channel
// (if one is set) and always saved to data/deleted/<server id>.jsonl, so
// /signals deleted can show it later. Each line is encrypted (crypt.js), and
// anything older than 30 days is removed from the files and never shown.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { getConfig } from './config.js';
import { WrongKeyError, decrypt, encrypt, isEncrypted } from './crypt.js';
import { take, takeByUser } from './messagecache.js';
import { postBatched } from './reporter.js';

const DIR = new URL('../data/deleted/', import.meta.url);
const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const KEEP_DELETED_MS = 30 * 24 * 60 * 60 * 1000;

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
    const lines = records.map((r) => encrypt(JSON.stringify({ ...r, how, loggedAt })));
    appendFileSync(fileFor(guildId), `${lines.join('\n')}\n`);
  } catch (e) {
    console.error(`Could not save deleted messages: ${e.message}`);
  }
}

function rotateIfBig(guildId) {
  const file = fileFor(guildId);
  if (!existsSync(file) || statSync(file).size < MAX_FILE_BYTES) return;
  renameSync(file, fileFor(guildId, '.old'));
}

// Everything saved for one member in the last 30 days, oldest first.
export function readDeletedFor(guildId, userId) {
  return [fileFor(guildId, '.old'), fileFor(guildId)]
    .flatMap(readEntries)
    .filter((entry) => entry.authorId === userId && isFresh(entry));
}

function readEntries(file) {
  if (!existsSync(file)) return [];
  return readLines(file).map(parseLine).filter(Boolean);
}

function readLines(file) {
  return readFileSync(file, 'utf8').split('\n').map((line) => line.trim()).filter(Boolean);
}

// A line cut short by a crash is skipped. A wrong DATA_KEY is not: it stops
// the caller, so the tidy-up below never throws away lines it can't read.
function parseLine(line) {
  try {
    return JSON.parse(decrypt(line));
  } catch (e) {
    if (e instanceof WrongKeyError) throw e;
    return null;
  }
}

function isFresh(entry, now = Date.now()) {
  return now - (entry.loggedAt ?? 0) < KEEP_DELETED_MS;
}

// Removes entries older than 30 days from every file (deleting files that end
// up empty) and encrypts any lines saved before encryption was added.
export function pruneDeletedLog() {
  if (!existsSync(DIR)) return;
  for (const name of readdirSync(DIR)) {
    if (name.endsWith('.jsonl')) pruneFile(new URL(name, DIR));
  }
}

function pruneFile(file) {
  try {
    const lines = readLines(file);
    const kept = lines.map(parseLine).filter((entry) => entry && isFresh(entry));
    if (kept.length === lines.length && lines.every(isEncrypted)) return;
    rewrite(file, kept);
  } catch (e) {
    console.error(`Could not tidy ${file.pathname}: ${e.message}`);
  }
}

function rewrite(file, entries) {
  if (entries.length === 0) return rmSync(file, { force: true });
  const temp = new URL(`${file.href}.tmp`);
  writeFileSync(temp, `${entries.map((e) => encrypt(JSON.stringify(e))).join('\n')}\n`);
  renameSync(temp, file);
}
