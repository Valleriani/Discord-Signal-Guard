// What the bot can do to a flagged member, weakest to strongest.
import { addTempBan, clearTempBan } from './tempbans.js';
import { UNITS, formatDuration, parseDuration } from './duration.js';
import { captureBeforeBan } from './deletedlog.js';

export const ACTIONS = ['off', 'log', 'timeout', 'kick', 'tempban', 'ban'];

export const ACTION_LABELS = {
  off: 'Ignore',
  log: 'Log only',
  timeout: 'Timeout',
  kick: 'Kick',
  tempban: 'Ban for a time',
  ban: 'Ban forever',
};

// Actions that use the signal's length.
export const TIMED_ACTIONS = new Set(['timeout', 'tempban']);

// Discord's own limits.
export const MAX_TIMEOUT_MS = 28 * UNITS.d;
export const MAX_DELETE_MS = 7 * UNITS.d;
// 30 days, so no saved data (data/tempbans.json) is kept longer than that.
export const MAX_TEMPBAN_MS = 30 * UNITS.d;
const FALLBACK_LENGTH_MS = UNITS.d;

function strongest(actions) {
  return actions.reduce((best, next) => (ACTIONS.indexOf(next) > ACTIONS.indexOf(best) ? next : best), 'off');
}

// A member with several signals gets the strongest action you set for any of them.
// If more than one signal picked that action, the longest length wins.
export function pickPlan(signals, cfg) {
  const action = strongest(signals.map((signal) => cfg.actions[signal] ?? 'off'));
  const lengths = signals
    .filter((signal) => cfg.actions[signal] === action)
    .map((signal) => parseDuration(cfg.lengths[signal]) || FALLBACK_LENGTH_MS);
  return { action, lengthMs: Math.max(0, ...lengths) };
}

export function describePlan({ action, lengthMs }) {
  return TIMED_ACTIONS.has(action) ? `${action} ${formatDuration(lengthMs)}` : action;
}

const HANDLERS = {
  off: async () => 'ignored',
  log: async () => 'logged',
  timeout: timeoutMember,
  kick: async ({ member, reason }) => {
    await member.kick(reason);
    return 'kicked';
  },
  tempban: async (ctx) => {
    await banMember(ctx);
    addTempBan(ctx.member.guild.id, ctx.member.id, Date.now() + ctx.lengthMs);
    return `banned for ${formatDuration(ctx.lengthMs)}`;
  },
  ban: async (ctx) => {
    await banMember(ctx);
    clearTempBan(ctx.member.guild.id, ctx.member.id);
    return 'banned forever';
  },
};

async function timeoutMember({ member, lengthMs, reason }) {
  const ms = Math.min(lengthMs, MAX_TIMEOUT_MS);
  await member.timeout(ms, reason);
  return `timed out for ${formatDuration(ms)}`;
}

async function banMember({ member, cfg, reason }) {
  const deleteMs = Math.min(parseDuration(cfg.deleteMessages) ?? 0, MAX_DELETE_MS);
  // Save what the ban is about to delete, so it can be checked later.
  captureBeforeBan(member.guild, member.id, deleteMs);
  await member.guild.bans.create(member.id, { reason, deleteMessageSeconds: Math.floor(deleteMs / 1000) });
}

export async function runAction(plan, ctx) {
  try {
    return await HANDLERS[plan.action]({ ...ctx, lengthMs: plan.lengthMs });
  } catch (e) {
    return `FAILED to ${plan.action}: ${e.message}`;
  }
}

// What the bot must be able to do for each action (role order and permissions).
const ABILITY = {
  timeout: (m) => m.moderatable,
  kick: (m) => m.kickable,
  tempban: (m) => m.bannable,
  ban: (m) => m.bannable,
};

export function abilityGap(member, action) {
  const check = ABILITY[action];
  if (!check || check(member)) return null;
  return `the bot can't ${action} them (their role is above the bot's, or the bot lacks the permission)`;
}
