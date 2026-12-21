// A short memory of recent messages, so a deleted message can still be shown.
// Discord only tells a bot a message's ID when it is deleted, never its text.
// Capped by age and by count, so a 56k-member server can't fill memory.
export const KEEP_MS = 24 * 3_600_000;
export const MAX_MESSAGES = 100_000;

const messages = new Map(); // id → record, oldest first

export function remember(raw) {
  if (!raw.guild_id || !raw.author || raw.author.bot || raw.webhook_id) return;
  messages.set(raw.id, toRecord(raw));
  if (messages.size > MAX_MESSAGES) messages.delete(messages.keys().next().value);
}

function toRecord(raw) {
  return {
    id: raw.id,
    guildId: raw.guild_id,
    channelId: raw.channel_id,
    authorId: raw.author.id,
    username: raw.author.username,
    content: raw.content ?? '',
    attachments: (raw.attachments ?? []).map((a) => a.filename),
    at: Date.parse(raw.timestamp) || Date.now(),
    editedAt: null,
  };
}

export function updateEdited(raw) {
  const record = messages.get(raw.id);
  if (!record || raw.content == null) return;
  record.content = raw.content;
  record.editedAt = Date.now();
}

// Removes and returns the record, or null if the bot never saw that message.
export function take(id) {
  const record = messages.get(id) ?? null;
  messages.delete(id);
  return record;
}

export function takeByUser(guildId, userId, sinceMs) {
  const found = [];
  for (const record of messages.values()) {
    if (record.guildId !== guildId || record.authorId !== userId || record.at < sinceMs) continue;
    found.push(record);
  }
  for (const record of found) messages.delete(record.id);
  return found;
}

export function forgetOld() {
  const cutoff = Date.now() - KEEP_MS;
  for (const [id, record] of messages) {
    if (record.at >= cutoff) return; // oldest first: the rest are newer
    messages.delete(id);
  }
}

export function cachedCount() {
  return messages.size;
}
