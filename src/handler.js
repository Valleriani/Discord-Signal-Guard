// Decides and carries out what happens to one flagged member, then reports it.
import { PermissionFlagsBits } from 'discord.js';
import { getConfig } from './config.js';
import { detectSignals, describeSignals } from './signals.js';
import { abilityGap, describePlan, pickPlan, runAction } from './actions.js';
import { flaggedIn, forEachMemberPage } from './members.js';
import { report } from './reporter.js';

// Remembers what was already handled (key → when), so scans and events don't
// repeat themselves. The key holds the plan and dry-run state, so changing
// either acts again. Entries older than a week are forgotten to cap memory.
const handled = new Map();
const FORGET_AFTER_MS = 7 * 86_400_000;

export function forgetOldHandled() {
  const cutoff = Date.now() - FORGET_AFTER_MS;
  for (const [key, at] of handled) {
    if (at < cutoff) handled.delete(key);
  }
}

export async function handleMember(guild, raw, { source, force = false }) {
  const signals = detectSignals(raw);
  if (signals.length === 0) return null;
  const cfg = getConfig(guild.id);
  const plan = pickPlan(signals, cfg);
  if (plan.action === 'off') return null;
  const key = handledKey(guild, raw, signals, plan, cfg);
  if (!force && handled.has(key)) return null;
  handled.set(key, Date.now());
  const outcome = await decideOutcome(guild, raw, cfg, plan);
  const line = formatLine(raw, signals, outcome, source);
  report(guild, cfg, line);
  return line;
}

function handledKey(guild, raw, signals, plan, cfg) {
  const until = raw.unusual_dm_activity_until ?? '';
  return [guild.id, raw.user.id, signals.join(','), plan.action, plan.lengthMs, until, cfg.dryRun].join('|');
}

async function decideOutcome(guild, raw, cfg, plan) {
  const plainSkip = basicSkipReason(guild, raw, cfg);
  if (plainSkip) return `skipped: ${plainSkip}`;
  if (plan.action === 'log') return 'logged';
  const member = await guild.members.fetch(raw.user.id).catch(() => null);
  const skip = memberSkipReason(member, plan.action);
  if (skip) return `skipped: ${skip}`;
  if (cfg.dryRun) return `dry run: would ${describePlan(plan)}`;
  const reason = `Signal Guard: ${describeSignals(detectSignals(raw))}`;
  return runAction(plan, { member, cfg, reason });
}

function basicSkipReason(guild, raw, cfg) {
  if (raw.user.bot) return 'is a bot';
  if (raw.user.id === guild.ownerId) return 'is the server owner';
  if (cfg.whitelist.includes(raw.user.id)) return 'is whitelisted';
  return null;
}

function memberSkipReason(member, action) {
  if (!member) return 'is no longer in the server';
  if (member.permissions.has(PermissionFlagsBits.ManageGuild)) return 'has Manage Server (staff)';
  return abilityGap(member, action);
}

function formatLine(raw, signals, outcome, source) {
  return `🚩 <@${raw.user.id}> (${raw.user.username}) · ${describeSignals(signals)} → **${outcome}** _(${source})_`;
}

// One sweep per server at a time: a scan, an alert and /signals sweep can't pile up.
const sweeping = new Set();

// Handles everyone flagged right now, a page at a time.
// Returns { busy, scanned, count, lines }; busy means a sweep was already running.
export async function sweepGuild(guild, { source, force }) {
  if (sweeping.has(guild.id)) return { busy: true, scanned: 0, count: 0, lines: [] };
  sweeping.add(guild.id);
  try {
    return await sweepPages(guild, source, force);
  } finally {
    sweeping.delete(guild.id);
  }
}

async function sweepPages(guild, source, force) {
  const lines = [];
  let count = 0;
  const scanned = await forEachMemberPage(guild.client.rest, guild.id, async (page) => {
    for (const { raw } of flaggedIn(page)) {
      count += 1;
      // One bad member must not stop the rest of the sweep.
      const line = await handleMember(guild, raw, { source, force }).catch((e) => {
        console.error(`[${guild.name}] could not handle ${raw.user?.id}: ${e.message}`);
        return null;
      });
      if (line) lines.push(line);
    }
  });
  return { busy: false, scanned, count, lines };
}
