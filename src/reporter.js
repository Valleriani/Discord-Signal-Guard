// Posts to log channels in batches: during a raid, 300 lines become a handful
// of messages instead of 300 (which Discord would rate-limit for minutes).
const FLUSH_MS = 2000;
const MAX_MESSAGE = 1900;

const queues = new Map(); // channelId → { guild, lines, timer }

// Actions log: console plus the server's action log channel.
export function report(guild, cfg, line) {
  console.log(`[${guild.name}] ${line}`);
  postBatched(guild, cfg.logChannelId, line);
}

export function postBatched(guild, channelId, text) {
  if (!channelId) return;
  const queue = queues.get(channelId) ?? { guild, lines: [], timer: null };
  queues.set(channelId, queue);
  queue.lines.push(text);
  if (!queue.timer) queue.timer = setTimeout(() => flush(channelId, queue), FLUSH_MS);
}

async function flush(channelId, queue) {
  queue.timer = null;
  const lines = queue.lines.splice(0);
  const { guild } = queue;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  for (const content of chunkLines(lines)) {
    await channel
      .send({ content, allowedMentions: { parse: [] } })
      .catch((e) => console.warn(`[${guild.name}] posting to log channel failed: ${e.message}`));
  }
}

export function chunkLines(lines, max = MAX_MESSAGE) {
  const chunks = [];
  let current = '';
  for (const whole of lines) {
    const line = whole.length > max ? `${whole.slice(0, max - 1)}…` : whole;
    if (current && current.length + line.length + 1 > max) {
      chunks.push(current);
      current = '';
    }
    current = current ? `${current}\n${line}` : line;
  }
  if (current) chunks.push(current);
  return chunks;
}
