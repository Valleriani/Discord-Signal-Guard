// The /signals slash command: its definition and one handler per subcommand.
import {
  AttachmentBuilder,
  ChannelType,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { getConfig, updateConfig } from './config.js';
import { SIGNALS, SPAMMER_FLAG, detectSignals, describeSignals } from './signals.js';
import { ACTIONS, ACTION_LABELS, MAX_DELETE_MS, MAX_TEMPBAN_MS, MAX_TIMEOUT_MS, TIMED_ACTIONS } from './actions.js';
import { formatDuration, parseDuration } from './duration.js';
import { fetchFlagged, fetchRawMember } from './members.js';
import { sweepGuild } from './handler.js';
import { formatEntry, readDeletedFor } from './deletedlog.js';

const SIGNAL_CHOICES = Object.entries(SIGNALS).map(([value, s]) => ({ name: s.label, value }));
const ACTION_CHOICES = ACTIONS.map((value) => ({ name: ACTION_LABELS[value], value }));
const MAX_REPLY = 1900;

export const signalsCommand = new SlashCommandBuilder()
  .setName('signals')
  .setDescription('Handle members Discord flags for spam')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((s) => s.setName('list').setDescription('Show members who are flagged right now'))
  .addSubcommand((s) => s.setName('sweep').setDescription('Apply your actions to everyone flagged right now'))
  .addSubcommand((s) =>
    s
      .setName('check')
      .setDescription('Show the raw signal fields the bot sees for one member')
      .addUserOption((o) => o.setName('user').setDescription('Member to check').setRequired(true)),
  )
  .addSubcommand((s) =>
    s
      .setName('action')
      .setDescription('Choose what happens for a signal')
      .addStringOption((o) => o.setName('signal').setDescription('Signal').setRequired(true).addChoices(...SIGNAL_CHOICES))
      .addStringOption((o) => o.setName('action').setDescription('Action').setRequired(true).addChoices(...ACTION_CHOICES))
      .addStringOption((o) =>
        o.setName('length').setDescription('For Timeout / Ban for a time: 30m, 12h, 3d, 2w, 1d12h').setMaxLength(20),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName('deletehistory')
      .setDescription('How much of their recent messages a ban deletes')
      .addStringOption((o) => o.setName('length').setDescription('0, 30m, 6h, 1d … up to 7d').setRequired(true).setMaxLength(20)),
  )
  .addSubcommand((s) =>
    s
      .setName('dryrun')
      .setDescription('When on, the bot only reports what it would do')
      .addBooleanOption((o) => o.setName('enabled').setDescription('Dry run on?').setRequired(true)),
  )
  .addSubcommand((s) =>
    s
      .setName('logchannel')
      .setDescription('Where the bot posts what it did (leave empty to turn off)')
      .addChannelOption((o) => o.setName('channel').setDescription('Log channel').addChannelTypes(ChannelType.GuildText)),
  )
  .addSubcommand((s) =>
    s
      .setName('autoscan')
      .setDescription('How often to check the whole member list (0 = off)')
      .addIntegerOption((o) => o.setName('minutes').setDescription('Minutes').setRequired(true).setMinValue(0).setMaxValue(1440)),
  )
  .addSubcommand((s) =>
    s
      .setName('whitelist')
      .setDescription('Never act on this member')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((o) =>
        o.setName('mode').setDescription('Add or remove').setRequired(true).addChoices({ name: 'Add', value: 'add' }, { name: 'Remove', value: 'remove' }),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName('deletedlog')
      .setDescription('Where deleted messages are posted (leave channel empty to only save them)')
      .addChannelOption((o) => o.setName('channel').setDescription('Deleted-message log channel').addChannelTypes(ChannelType.GuildText))
      .addBooleanOption((o) => o.setName('all_deletes').setDescription('Log every deleted message (on), or only what the bot\'s bans remove (off)')),
  )
  .addSubcommand((s) =>
    s
      .setName('deleted')
      .setDescription('Show a member\'s deleted messages the bot saved')
      .addUserOption((o) => o.setName('user').setDescription('Member (works after they are banned too)').setRequired(true)),
  )
  .addSubcommand((s) => s.setName('config').setDescription('Show the current settings'));

const HANDLERS = {
  list: listFlagged,
  sweep: sweepNow,
  check: checkMember,
  action: setAction,
  deletehistory: setDeleteHistory,
  dryrun: setDryRun,
  logchannel: setLogChannel,
  autoscan: setAutoScan,
  whitelist: editWhitelist,
  deletedlog: setDeletedLog,
  deleted: showDeleted,
  config: showConfig,
};

export async function handleSignalsCommand(interaction) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    return reply(interaction, 'You need Manage Server to use this.');
  }
  const handler = HANDLERS[interaction.options.getSubcommand()];
  return handler(interaction);
}

function reply(interaction, content) {
  const payload = { content: clip(content), allowedMentions: { parse: [] } };
  if (interaction.deferred) return interaction.editReply(payload);
  return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

function clip(text) {
  return text.length <= MAX_REPLY ? text : `${text.slice(0, MAX_REPLY)}\n…(more not shown)`;
}

async function listFlagged(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { flagged, scanned } = await fetchFlagged(interaction.client.rest, interaction.guildId);
  if (flagged.length === 0) return reply(interaction, `Nobody is flagged right now (${scanned} members checked).`);
  const lines = flagged.map(({ raw, signals }) => listLine(raw, signals));
  return reply(interaction, `**${flagged.length} flagged** of ${scanned} members:\n${lines.join('\n')}`);
}

function listLine(raw, signals) {
  const until = raw.unusual_dm_activity_until;
  const expires = until ? ` (DM flag ends <t:${Math.floor(Date.parse(until) / 1000)}:R>)` : '';
  return `• <@${raw.user.id}> ${raw.user.username}: ${describeSignals(signals)}${expires}`;
}

async function sweepNow(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await sweepGuild(interaction.guild, { source: `sweep by ${interaction.user.username}`, force: true });
  if (result.busy) return reply(interaction, 'A scan is already running for this server. Try again in a minute.');
  const mode = getConfig(interaction.guildId).dryRun ? ' (dry run is on: nothing was done)' : '';
  const head = `**${result.count} flagged** of ${result.scanned} members${mode}`;
  const text = result.lines.length ? `${head}:\n${result.lines.join('\n')}` : `${head}. Nothing to do with your current actions.`;
  // A sweep can outlast Discord's 15-minute reply window; every line is in the log anyway.
  return reply(interaction, text).catch(() => console.log(`[${interaction.guild.name}] sweep finished: ${head}`));
}

async function checkMember(interaction) {
  const user = interaction.options.getUser('user', true);
  const raw = await fetchRawMember(interaction.client.rest, interaction.guildId, user.id);
  if (!raw) return reply(interaction, `${user.username} is not in this server.`);
  return reply(interaction, describeRaw(raw));
}

function describeRaw(raw) {
  const dmField = 'unusual_dm_activity_until' in raw ? String(raw.unusual_dm_activity_until) : '(field not sent by Discord)';
  const flags = raw.user.public_flags ?? 0;
  const spammer = (flags & SPAMMER_FLAG) !== 0 ? 'yes' : 'no';
  const signals = describeSignals(detectSignals(raw)) || 'none';
  return [
    `**${raw.user.username}** (${raw.user.id})`,
    `unusual_dm_activity_until: \`${dmField}\``,
    `public_flags: \`${flags}\` (spammer bit: ${spammer})`,
    `signals the bot sees: ${signals}`,
  ].join('\n');
}

const LENGTH_LIMITS = { timeout: MAX_TIMEOUT_MS, tempban: MAX_TEMPBAN_MS };

// Returns an error message, or null if the length is fine for this action.
function lengthProblem(action, text) {
  if (text == null || !TIMED_ACTIONS.has(action)) return null;
  const ms = parseDuration(text);
  if (!ms) return `\`${text}\` isn't a length. Use something like 30m, 12h, 3d, 2w or 1d12h.`;
  if (ms > LENGTH_LIMITS[action]) return `${ACTION_LABELS[action]} can be at most ${formatDuration(LENGTH_LIMITS[action])}.`;
  return null;
}

function setAction(interaction) {
  const signal = interaction.options.getString('signal', true);
  const action = interaction.options.getString('action', true);
  const length = interaction.options.getString('length');
  const problem = lengthProblem(action, length);
  if (problem) return reply(interaction, problem);
  const cfg = updateConfig(interaction.guildId, (c) => ({
    actions: { ...c.actions, [signal]: action },
    ...(length != null && TIMED_ACTIONS.has(action) ? { lengths: { ...c.lengths, [signal]: length } } : {}),
  }));
  return reply(interaction, `${SIGNALS[signal].label} → **${actionText(cfg, signal)}**`);
}

function actionText(cfg, signal) {
  const action = cfg.actions[signal];
  const label = ACTION_LABELS[action];
  if (!TIMED_ACTIONS.has(action)) return label;
  return `${label} (${formatDuration(parseDuration(cfg.lengths[signal]))})`;
}

function setDeleteHistory(interaction) {
  const text = interaction.options.getString('length', true);
  const ms = parseDuration(text);
  if (ms == null) return reply(interaction, `\`${text}\` isn't a length. Use 0, 30m, 6h, 1d …`);
  if (ms > MAX_DELETE_MS) return reply(interaction, 'Discord only allows deleting up to 7d of messages.');
  updateConfig(interaction.guildId, () => ({ deleteMessages: text }));
  return reply(interaction, ms ? `Bans delete their last ${formatDuration(ms)} of messages.` : 'Bans delete no messages.');
}

function setDryRun(interaction) {
  const dryRun = interaction.options.getBoolean('enabled', true);
  updateConfig(interaction.guildId, () => ({ dryRun }));
  return reply(interaction, dryRun ? 'Dry run **on**: the bot only reports.' : 'Dry run **off**: the bot will act.');
}

function setLogChannel(interaction) {
  const channel = interaction.options.getChannel('channel');
  updateConfig(interaction.guildId, () => ({ logChannelId: channel?.id ?? null }));
  return reply(interaction, channel ? `Logging to <#${channel.id}>.` : 'Log channel off (console only).');
}

function setAutoScan(interaction) {
  const minutes = interaction.options.getInteger('minutes', true);
  updateConfig(interaction.guildId, () => ({ autoScanMinutes: minutes }));
  return reply(interaction, minutes ? `Scanning every ${minutes} min.` : 'Auto-scan off (join/update events still work).');
}

function editWhitelist(interaction) {
  const user = interaction.options.getUser('user', true);
  const add = interaction.options.getString('mode', true) === 'add';
  updateConfig(interaction.guildId, (cfg) => {
    const rest = cfg.whitelist.filter((id) => id !== user.id);
    return { whitelist: add ? [...rest, user.id] : rest };
  });
  return reply(interaction, `${user.username} ${add ? 'added to' : 'removed from'} the whitelist.`);
}

function setDeletedLog(interaction) {
  const channel = interaction.options.getChannel('channel');
  const all = interaction.options.getBoolean('all_deletes');
  const cfg = updateConfig(interaction.guildId, () => ({
    deletedLogChannelId: channel?.id ?? null,
    ...(all == null ? {} : { logAllDeletes: all }),
  }));
  return reply(interaction, deletedLogText(cfg));
}

function deletedLogText(cfg) {
  const where = cfg.deletedLogChannelId ? `posted to <#${cfg.deletedLogChannelId}>` : 'saved only (see /signals deleted)';
  const what = cfg.logAllDeletes ? 'every deleted message' : 'only messages removed by the bot\'s bans';
  return `Deleted messages: ${what}, ${where}.`;
}

const PREVIEW_ENTRIES = 5;

async function showDeleted(interaction) {
  const user = interaction.options.getUser('user', true);
  const entries = readDeletedFor(interaction.guildId, user.id);
  if (entries.length === 0) return reply(interaction, `No deleted messages saved for ${user.username}.`);
  const preview = entries.slice(-PREVIEW_ENTRIES).map((e) => formatEntry(e, e.how)).join('\n');
  const file = new AttachmentBuilder(Buffer.from(deletedAsText(interaction.guild, entries), 'utf8'), {
    name: `deleted-${user.username}.txt`,
  });
  const head = `**${entries.length} deleted message(s) saved for ${user.username}.** Latest ${Math.min(PREVIEW_ENTRIES, entries.length)} below, all of them in the file.\n`;
  return interaction.reply({
    content: clip(head + preview),
    files: [file],
    allowedMentions: { parse: [] },
    flags: MessageFlags.Ephemeral,
  });
}

function deletedAsText(guild, entries) {
  return entries.map((e) => deletedEntryText(guild, e)).join('\n\n');
}

function deletedEntryText(guild, e) {
  const channel = guild.channels.cache.get(e.channelId)?.name ?? e.channelId;
  const files = e.attachments.length ? `\n[attachments: ${e.attachments.join(', ')}]` : '';
  const edited = e.editedAt ? ' (edited)' : '';
  return `[${new Date(e.at).toISOString()}] #${channel} · ${e.how}${edited}\n${e.content || '(no text)'}${files}`;
}

function showConfig(interaction) {
  const cfg = getConfig(interaction.guildId);
  const actions = Object.entries(SIGNALS).map(([key, s]) => `• ${s.label}: **${actionText(cfg, key)}**`);
  const people = cfg.whitelist.map((id) => `<@${id}>`).join(' ') || 'nobody';
  return reply(interaction, [
    ...actions,
    `Dry run: **${cfg.dryRun ? 'on' : 'off'}**`,
    `Bans delete their last ${formatDuration(parseDuration(cfg.deleteMessages))} of messages`,
    `Log channel: ${cfg.logChannelId ? `<#${cfg.logChannelId}>` : 'none'}`,
    `Auto-scan: ${cfg.autoScanMinutes ? `every ${cfg.autoScanMinutes} min` : 'off'}`,
    deletedLogText(cfg),
    `Whitelist: ${people}`,
  ].join('\n'));
}
