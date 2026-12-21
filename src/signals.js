// Reads Discord's spam signals from a raw guild member payload.
// Neither field is in Discord's official docs, so `/signals check` exists to
// confirm the bot really receives them.

export const SPAMMER_FLAG = 1 << 20;

export const SIGNALS = {
  unusualDm: {
    label: 'Unusual DM activity',
    detect: (raw) => isFuture(raw.unusual_dm_activity_until),
  },
  spammer: {
    label: 'Flagged as spammer',
    detect: (raw) => ((raw.user?.public_flags ?? 0) & SPAMMER_FLAG) !== 0,
  },
};

function isFuture(timestamp) {
  return Boolean(timestamp) && Date.parse(timestamp) > Date.now();
}

export function detectSignals(raw) {
  return Object.keys(SIGNALS).filter((key) => SIGNALS[key].detect(raw));
}

export function describeSignals(keys) {
  return keys.map((key) => SIGNALS[key].label).join(', ');
}
