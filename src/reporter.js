// Posts to the log channel in batches: during a raid, 300 actions become a
// handful of messages instead of 300 (which Discord would rate-limit for minutes).
const FLUSH_MS = 2000;
const MAX_MESSAGE = 1900;

const queues = new Map();

export function report(guild, cfg, line) {
  console.log(`[${guild.name}] ${line}`);
  if (!cfg.logChannelId) return;
  const queue = queues.get(guild.id) ?? { lines: [], timer: null };
  queues.set(guild.id, queue);
  queue.lines.push(line);
  queue.channelId = cfg.logChannelId;
  if (!queue.timer) queue.timer = setTimeout(() => flush(guild, queue), FLUSH_MS);
}

async function flush(guild, queue) {
  queue.timer = null;
  const lines = queue.lines.splice(0);
  const channel = await guild.channels.fetch(queue.channelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  for (const content of chunkLines(lines)) {
    await channel
      .send({ content, allowedMentions: { parse: [] } })
      .catch((e) => console.warn(`[${guild.name}] log channel send failed: ${e.message}`));
  }
}

export function chunkLines(lines, max = MAX_MESSAGE) {
  const chunks = [];
  let current = '';
  for (const whole of lines) {
    const line = whole.slice(0, max);
    if (current && current.length + line.length + 1 > max) {
      chunks.push(current);
      current = '';
    }
    current = current ? `${current}\n${line}` : line;
  }
  if (current) chunks.push(current);
  return chunks;
}
