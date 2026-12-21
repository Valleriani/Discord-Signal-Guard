// Lists members over the REST API in raw form, so unofficial fields survive.
// Pages are handled one at a time and dropped, so a 56k-member server never
// sits in memory all at once.
import { Routes } from 'discord.js';
import { detectSignals } from './signals.js';

const PAGE = 1000;

// Calls onPage(members) for each page of up to 1000. Returns how many were read.
export async function forEachMemberPage(rest, guildId, onPage) {
  let after = '0';
  let total = 0;
  for (;;) {
    const query = new URLSearchParams({ limit: String(PAGE), after });
    const page = await rest.get(Routes.guildMembers(guildId), { query });
    total += page.length;
    await onPage(page);
    if (page.length < PAGE) return total;
    after = page.at(-1).user.id;
  }
}

export function flaggedIn(page) {
  return page
    .map((raw) => ({ raw, signals: detectSignals(raw) }))
    .filter((entry) => entry.signals.length > 0);
}

export async function fetchFlagged(rest, guildId) {
  const flagged = [];
  const scanned = await forEachMemberPage(rest, guildId, (page) => {
    flagged.push(...flaggedIn(page));
  });
  return { flagged, scanned };
}

export function fetchRawMember(rest, guildId, userId) {
  return rest.get(Routes.guildMember(guildId, userId)).catch(() => null);
}
