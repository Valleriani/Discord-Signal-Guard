import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forEachMemberPage } from '../src/members.js';
import { sweepGuild } from '../src/handler.js';
import { chunkLines } from '../src/reporter.js';
import { SPAMMER_FLAG } from '../src/signals.js';

// A fake Discord REST that serves `total` members, every 500th one a spammer.
function fakeRest(total, delayMs = 0) {
  const members = Array.from({ length: total }, (_, i) => ({
    user: { id: String(1000 + i), username: `u${i}`, bot: false, public_flags: i % 500 === 0 ? SPAMMER_FLAG : 0 },
  }));
  const calls = [];
  return {
    calls,
    async get(_route, { query }) {
      calls.push(query.get('after'));
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      const after = BigInt(query.get('after'));
      return members.filter((m) => BigInt(m.user.id) > after).slice(0, Number(query.get('limit')));
    },
  };
}

const fakeGuild = (rest) => ({ id: 'g1', name: 'Test', ownerId: '0', client: { rest } });

test('pages through 2500 members in 3 requests', async () => {
  const rest = fakeRest(2500);
  let biggestPage = 0;
  const total = await forEachMemberPage(rest, 'g1', (page) => { biggestPage = Math.max(biggestPage, page.length); });
  assert.equal(total, 2500);
  assert.equal(rest.calls.length, 3);
  assert.equal(biggestPage, 1000);
});

test('exactly 2000 members ends with an empty page, no endless loop', async () => {
  const rest = fakeRest(2000);
  assert.equal(await forEachMemberPage(rest, 'g1', () => {}), 2000);
  assert.equal(rest.calls.length, 3);
});

test('sweep finds every flagged member across pages, and a second sweep at once is refused', async () => {
  const guild = fakeGuild(fakeRest(2500, 20));
  const [first, second] = await Promise.all([
    sweepGuild(guild, { source: 'test', force: true }),
    sweepGuild(guild, { source: 'test', force: true }),
  ]);
  assert.equal(first.busy, false);
  assert.equal(first.scanned, 2500);
  assert.equal(first.count, 5);
  assert.equal(second.busy, true);
});

test('log lines are batched into messages under 2000 chars', () => {
  const lines = Array.from({ length: 300 }, (_, i) => `line ${i} `.padEnd(80, 'x'));
  const chunks = chunkLines(lines);
  assert.ok(chunks.length < 20);
  assert.ok(chunks.every((c) => c.length <= 1900));
  assert.equal(chunks.join('\n').split('\n').length, 300);
});
