import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectSignals, SPAMMER_FLAG } from '../src/signals.js';
import { pickPlan } from '../src/actions.js';
import { formatDuration, parseDuration, UNITS } from '../src/duration.js';
import { signalsCommand } from '../src/commands.js';

const hourFromNow = () => new Date(Date.now() + 3_600_000).toISOString();
const hourAgo = () => new Date(Date.now() - 3_600_000).toISOString();
const member = (fields = {}, publicFlags = 0) => ({ user: { id: '1', username: 'x', public_flags: publicFlags }, ...fields });
const cfg = (actions, lengths = {}) => ({ actions, lengths });

test('no signals on a normal member', () => {
  assert.deepEqual(detectSignals(member()), []);
});

test('unusual DM flag only while its timestamp is in the future', () => {
  assert.deepEqual(detectSignals(member({ unusual_dm_activity_until: hourFromNow() })), ['unusualDm']);
  assert.deepEqual(detectSignals(member({ unusual_dm_activity_until: hourAgo() })), []);
  assert.deepEqual(detectSignals(member({ unusual_dm_activity_until: null })), []);
});

test('spammer bit 1<<20 is read from public_flags, other bits ignored', () => {
  assert.deepEqual(detectSignals(member({}, SPAMMER_FLAG | 64)), ['spammer']);
  assert.deepEqual(detectSignals(member({}, 64)), []);
});

test('both signals at once', () => {
  assert.deepEqual(detectSignals(member({ unusual_dm_activity_until: hourFromNow() }, SPAMMER_FLAG)), ['unusualDm', 'spammer']);
});

test('strongest action wins across signals', () => {
  const both = ['unusualDm', 'spammer'];
  assert.equal(pickPlan(['unusualDm'], cfg({ unusualDm: 'kick', spammer: 'ban' })).action, 'kick');
  assert.equal(pickPlan(both, cfg({ unusualDm: 'kick', spammer: 'ban' })).action, 'ban');
  assert.equal(pickPlan(['spammer'], cfg({ spammer: 'off' })).action, 'off');
  assert.equal(pickPlan(both, cfg({ unusualDm: 'tempban', spammer: 'timeout' })).action, 'tempban');
});

test('length comes from the signal whose action won', () => {
  const plan = pickPlan(['unusualDm', 'spammer'], cfg({ unusualDm: 'timeout', spammer: 'tempban' }, { unusualDm: '2w', spammer: '3d' }));
  assert.deepEqual(plan, { action: 'tempban', lengthMs: 3 * UNITS.d });
});

test('same action on both signals: longest length wins', () => {
  const plan = pickPlan(['unusualDm', 'spammer'], cfg({ unusualDm: 'tempban', spammer: 'tempban' }, { unusualDm: '12h', spammer: '7d' }));
  assert.equal(plan.lengthMs, 7 * UNITS.d);
});

test('durations parse and print', () => {
  assert.equal(parseDuration('30m'), 30 * UNITS.m);
  assert.equal(parseDuration('12h'), 12 * UNITS.h);
  assert.equal(parseDuration('3D'), 3 * UNITS.d);
  assert.equal(parseDuration('1d 12h'), 36 * UNITS.h);
  assert.equal(parseDuration('2w'), 14 * UNITS.d);
  assert.equal(parseDuration('0'), 0);
  for (const bad of ['', 'forever', '12', 'h', '-1d', '1y', '1.5d']) assert.equal(parseDuration(bad), null, bad);
  assert.equal(formatDuration(36 * UNITS.h), '1d12h');
  assert.equal(formatDuration(14 * UNITS.d), '2w');
});

test('slash command definition is valid for Discord', () => {
  const json = signalsCommand.toJSON();
  assert.equal(json.name, 'signals');
  const names = json.options.map((o) => o.name);
  assert.ok(names.includes('deletehistory'));
  assert.ok(json.options.find((o) => o.name === 'action').options.some((o) => o.name === 'length'));
});
