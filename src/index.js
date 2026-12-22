// Signal Guard: acts on members Discord flags for unusual DMs or as spammers.
import { Client, Events, GatewayIntentBits, MessageFlags, Options } from 'discord.js';
import { signalsCommand, handleSignalsCommand } from './commands.js';
import { handleMember } from './handler.js';
import { onGuildPacket } from './alerts.js';
import { startAutoScan } from './autoscan.js';
import { startTempBanExpiry } from './tempbans.js';
import { EXIT_DONT_RESTART, claimSingleInstance } from './lock.js';
import { forgetOld, remember, updateEdited } from './messagecache.js';
import { onBulkDelete, onMessageDelete, pruneDeletedLog } from './deletedlog.js';

addTimestampsToLogs();
guardProcess();
await claimSingleInstance();

// The bot reads members over REST when it needs them, so it doesn't keep them.
// Without these limits, member-update events in a 56k server would slowly fill
// memory with every member and user. Its own member is always kept (needed for
// role checks).
const isSelf = (thing) => thing.id === thing.client.user.id;
const makeCache = Options.cacheWithLimits({
  ...Options.DefaultMakeCacheSettings,
  GuildMemberManager: { maxSize: 200, keepOverLimit: isSelf },
  UserManager: { maxSize: 200, keepOverLimit: isSelf },
  MessageManager: 0,
  PresenceManager: 0,
  ReactionManager: 0,
  VoiceStateManager: 0,
  ThreadMemberManager: 0,
  GuildBanManager: 0,
  GuildInviteManager: 0,
  GuildEmojiManager: 0,
  GuildStickerManager: 0,
});

// GuildMessages + MessageContent feed the deleted-message log.
// Message Content is a privileged intent: turn it on in the Developer Portal.
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  makeCache,
});

client.rest.on('rateLimited', (info) => {
  if (info.timeToReset >= 5000) console.warn(`Rate limited on ${info.route} for ${Math.ceil(info.timeToReset / 1000)}s`);
});

// Raw gateway events, so unofficial member fields arrive intact.
const RAW_HANDLERS = {
  GUILD_MEMBER_ADD: (d) => onMemberPacket(d, 'join'),
  GUILD_MEMBER_UPDATE: (d) => onMemberPacket(d, 'member update'),
  GUILD_UPDATE: (d) => onGuildPacket(client, d),
  MESSAGE_CREATE: remember,
  MESSAGE_UPDATE: updateEdited,
  MESSAGE_DELETE: (d) => onMessageDelete(client, d),
  MESSAGE_DELETE_BULK: (d) => onBulkDelete(client, d),
};

client.once(Events.ClientReady, async (ready) => {
  console.log(`Logged in as ${ready.user.tag} in ${ready.guilds.cache.size} server(s)`);
  for (const guild of ready.guilds.cache.values()) await registerCommands(guild);
  startTempBanExpiry(client);
  startAutoScan(client);
  setInterval(forgetOld, 60_000);
  pruneDeletedLog();
  setInterval(pruneDeletedLog, 60 * 60_000);
  planRestart();
});

// start-bot.ps1 sets SG_RESTART_DAYS so the bot restarts now and then and its
// log can rotate (the log can't be moved while the bot is writing to it).
// Without the variable (npm start, systemd) the bot never restarts itself.
function planRestart() {
  const days = Number(process.env.SG_RESTART_DAYS);
  if (!(days > 0)) return;
  setTimeout(() => {
    console.log(`Planned restart after ${days} days, so old log lines can be cleared.`);
    client.destroy().finally(() => process.exit(0));
  }, days * 24 * 60 * 60_000).unref();
}

client.on(Events.GuildCreate, registerCommands);
client.on(Events.Error, (e) => console.error('Discord client error:', e));
client.on(Events.Warn, (w) => console.warn('Discord warning:', w));
client.on(Events.ShardDisconnect, () => console.warn('Disconnected from Discord, reconnecting…'));
client.on(Events.ShardResume, () => console.log('Reconnected to Discord'));

client.on('raw', (packet) => {
  const handler = RAW_HANDLERS[packet.t];
  if (!handler) return;
  Promise.resolve()
    .then(() => handler(packet.d))
    .catch((e) => console.error(`${packet.t} failed:`, e));
});

client.on(Events.InteractionCreate, (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'signals') return;
  handleSignalsCommand(interaction).catch((e) => replyError(interaction, e));
});

async function onMemberPacket(raw, source) {
  const guild = client.guilds.cache.get(raw.guild_id);
  if (!guild || !raw.user) return;
  await handleMember(guild, raw, { source });
}

// Guild commands show up at once, unlike global ones.
async function registerCommands(guild) {
  await guild.commands
    .set([signalsCommand.toJSON()])
    .then(() => console.log(`[${guild.name}] /signals registered`))
    .catch((e) => console.error(`[${guild.name}] could not register commands: ${e.message}`));
}

function replyError(interaction, error) {
  console.error('/signals failed:', error);
  const content = `Something went wrong: ${error.message}`;
  const send = interaction.deferred || interaction.replied ? interaction.editReply({ content }) : interaction.reply({ content, flags: MessageFlags.Ephemeral });
  send.catch(() => {});
}

// A stray rejected promise is logged, not fatal. A real crash exits so
// start-bot.ps1 starts a clean copy.
function guardProcess() {
  process.on('unhandledRejection', (e) => console.error('Unhandled promise rejection:', e));
  process.on('uncaughtException', (e) => {
    console.error('Crashed:', e);
    process.exit(1);
  });
}

function addTimestampsToLogs() {
  for (const level of ['log', 'warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => original(new Date().toISOString(), ...args);
  }
}

// A bad token or missing intent won't fix itself by restarting; a network
// problem (say, at boot before Wi-Fi is up) will, so that exits normally.
const SETTINGS_PROBLEM = /token|intent/i;

client.login(process.env.DISCORD_TOKEN).catch((e) => {
  console.error(`Login failed: ${e.message}`);
  if (!SETTINGS_PROBLEM.test(`${e.code} ${e.message}`)) process.exit(1);
  console.error('Check DISCORD_TOKEN in .env and that Server Members Intent is on in the Developer Portal.');
  process.exit(EXIT_DONT_RESTART);
});
