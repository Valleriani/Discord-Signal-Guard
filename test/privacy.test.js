// Encryption at rest and the 30-day limit on saved data.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { decrypt, encrypt, isEncrypted } from '../src/crypt.js';
import { loadJson, saveJson } from '../src/store.js';
import { KEEP_DELETED_MS, pruneDeletedLog, readDeletedFor } from '../src/deletedlog.js';
import { MAX_TEMPBAN_MS } from '../src/actions.js';

const DATA = new URL('../data/', import.meta.url);
const DELETED = new URL('deleted/', DATA);
const GUILD = 'test-guild-privacy';
const STORE_FILE = 'test-privacy.json';
const logFile = new URL(`${GUILD}.jsonl`, DELETED);

after(() => {
  rmSync(logFile, { force: true });
  rmSync(new URL(STORE_FILE, DATA), { force: true });
});

const entry = (authorId, daysAgo, content) => ({
  id: `m-${authorId}-${daysAgo}`,
  authorId,
  username: `user${authorId}`,
  channelId: 'c1',
  content,
  attachments: [],
  at: Date.now() - daysAgo * 86_400_000,
  how: 'deleted',
  loggedAt: Date.now() - daysAgo * 86_400_000,
});

test('encrypt and decrypt round-trip, with a new IV every time', () => {
  const a = encrypt('secret message');
  assert.ok(isEncrypted(a));
  assert.ok(!a.includes('secret'));
  assert.notEqual(a, encrypt('secret message'));
  assert.equal(decrypt(a), 'secret message');
});

test('a changed file is noticed, not read as garbage', () => {
  const a = encrypt('secret message');
  const flipped = a.slice(0, -4) + (a.at(-4) === 'A' ? 'B' : 'A') + a.slice(-3);
  assert.throws(() => decrypt(flipped), /could not decrypt/);
});

test('the store writes encrypted files and re-encrypts plain old ones', () => {
  saveJson(STORE_FILE, { whitelist: ['123'] });
  const onDisk = readFileSync(new URL(STORE_FILE, DATA), 'utf8');
  assert.ok(isEncrypted(onDisk) && !onDisk.includes('123'));
  assert.deepEqual(loadJson(STORE_FILE, null), { whitelist: ['123'] });

  writeFileSync(new URL(STORE_FILE, DATA), JSON.stringify({ old: true }));
  assert.deepEqual(loadJson(STORE_FILE, null), { old: true });
  assert.ok(isEncrypted(readFileSync(new URL(STORE_FILE, DATA), 'utf8')));
});

test('deleted messages older than 30 days are never shown and are removed from disk', () => {
  mkdirSync(DELETED, { recursive: true });
  const lines = [
    JSON.stringify(entry('u1', 45, 'very old plain line')),
    encrypt(JSON.stringify(entry('u1', 31, 'old encrypted line'))),
    JSON.stringify(entry('u1', 2, 'recent plain line')),
    encrypt(JSON.stringify(entry('u2', 1, 'someone else'))),
  ];
  writeFileSync(logFile, `${lines.join('\n')}\n`);

  assert.deepEqual(readDeletedFor(GUILD, 'u1').map((e) => e.content), ['recent plain line']);

  pruneDeletedLog();
  const kept = readFileSync(logFile, 'utf8').trim().split('\n');
  assert.equal(kept.length, 2);
  assert.ok(kept.every(isEncrypted));
  assert.ok(!kept.some((line) => line.includes('plain')));
  assert.deepEqual(readDeletedFor(GUILD, 'u2').map((e) => e.content), ['someone else']);
});

test('a file with only expired entries is deleted', () => {
  mkdirSync(DELETED, { recursive: true });
  writeFileSync(logFile, `${encrypt(JSON.stringify(entry('u1', 40, 'gone')))}\n`);
  pruneDeletedLog();
  assert.equal(existsSync(logFile), false);
});

test('nothing is kept longer than 30 days', () => {
  assert.equal(KEEP_DELETED_MS, 30 * 86_400_000);
  assert.equal(MAX_TEMPBAN_MS, 30 * 86_400_000);
});
