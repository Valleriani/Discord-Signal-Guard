import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { MAX_MESSAGES, cachedCount, remember, take, takeByUser, updateEdited } from '../src/messagecache.js';
import { captureBeforeBan, formatEntry, onMessageDelete, readDeletedFor } from '../src/deletedlog.js';

const GUILD = 'test-guild-deleted';
after(() => rmSync(new URL(`../data/deleted/${GUILD}.jsonl`, import.meta.url), { force: true }));

let nextId = 1;
function message(authorId, content, { bot = false, minutesAgo = 0 } = {}) {
  return {
    id: `m${nextId++}`,
    guild_id: GUILD,
    channel_id: 'c1',
    author: { id: authorId, username: `user${authorId}`, bot },
    content,
    attachments: [{ filename: 'pic.png' }],
    timestamp: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  };
}

test('bot messages and DMs are not remembered', () => {
  const before = cachedCount();
  remember(message('b', 'beep', { bot: true }));
  remember({ ...message('u', 'dm'), guild_id: undefined });
  assert.equal(cachedCount(), before);
});

test('a deleted message comes back once, with its edited text', () => {
  const raw = message('u1', 'first');
  remember(raw);
  updateEdited({ id: raw.id, content: 'second' });
  const record = take(raw.id);
  assert.equal(record.content, 'second');
  assert.ok(record.editedAt);
  assert.equal(take(raw.id), null);
});

test('ban capture takes only that user\'s messages inside the delete window', () => {
  remember(message('spammer', 'buy now', { minutesAgo: 5 }));
  remember(message('spammer', 'old one', { minutesAgo: 120 }));
  remember(message('someone-else', 'hi'));
  const guild = { id: GUILD, name: 'Test', channels: { fetch: async () => null } };
  assert.equal(captureBeforeBan(guild, 'spammer', 60 * 60_000), 1);
  const saved = readDeletedFor(GUILD, 'spammer');
  assert.equal(saved.length, 1);
  assert.equal(saved[0].content, 'buy now');
  assert.equal(saved[0].how, 'removed by ban');
  assert.equal(takeByUser(GUILD, 'someone-else', 0).length, 1);
});

test('a normal delete is saved for the lookup command', () => {
  const raw = message('deleter', 'oops');
  remember(raw);
  const client = { guilds: { cache: new Map([[GUILD, { id: GUILD, name: 'Test' }]]) } };
  onMessageDelete(client, { id: raw.id, guild_id: GUILD });
  assert.equal(readDeletedFor(GUILD, 'deleter')[0].how, 'deleted');
});

test('log entry quotes every line and never pings', () => {
  const text = formatEntry({ authorId: '9', username: 'x', channelId: 'c', at: 0, content: 'a\n@everyone', attachments: [], editedAt: null }, 'deleted');
  assert.match(text, /> a\n> @everyone/);
});

test('memory is capped', () => {
  for (let i = 0; i < MAX_MESSAGES + 50; i++) remember(message('flood', 'x'));
  assert.equal(cachedCount(), MAX_MESSAGES);
  takeByUser(GUILD, 'flood', 0);
});
