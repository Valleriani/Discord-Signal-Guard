# Signal Guard

A small Discord bot that watches for the two spam signals Discord shows on the
Members page and does what you choose with each one: ignore, log, timeout, kick,
ban for a time, or ban forever.

| Signal | Where the bot reads it |
|---|---|
| Unusual DM activity | `unusual_dm_activity_until` on the member (active while in the future) |
| Flagged as spammer | bit `1 << 20` of `user.public_flags` |

Neither field is in Discord's official API docs. Run `/signals check` on someone
the Members page shows as flagged to confirm the bot really receives them.

## Install

It takes about 10 minutes. You need a machine that stays on (the bot runs while
it's on) and Manage Server on the Discord server. These steps are for Linux;
for Windows, see [On Windows instead](#on-windows-instead).

### 1. Install Node.js

You need Node.js **20.12 or newer**. Check what you have:

```sh
node --version
```

Many distros ship an older one. On Debian or Ubuntu, this installs the current LTS from NodeSource:

```sh
curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
sudo apt-get install -y nodejs
```

For other distros, see https://nodejs.org/en/download.

### 2. Get Signal Guard

```sh
git clone https://github.com/Valleriani/Discord-Signal-Guard.git ~/Discord-Signal-Guard
cd ~/Discord-Signal-Guard
```

Or click **Code → Download ZIP** at the top of this page and unzip it.

### 3. Create the bot in Discord

1. Go to https://discord.com/developers/applications and click **New Application**. Give it a name, such as "Signal Guard".
2. **General Information**: copy the **Application ID** (you need it in step 4). You can set `assets/icon.png` as the App Icon here.
3. **Bot**:
   - Click **Reset Token** and copy the token. Keep it private: anyone with it controls your bot.
   - Under **Privileged Gateway Intents**, turn on **Server Members Intent** and **Message Content Intent**, then **Save Changes**.
   - You can upload `assets/icon.png` as the bot's avatar here.

### 4. Invite it to your server

Paste this into your browser, with your Application ID in place of `CLIENT_ID`,
then pick your server:

```
https://discord.com/oauth2/authorize?client_id=CLIENT_ID&scope=bot+applications.commands&permissions=1099511630854
```

This gives it View Channels, Send Messages, Kick Members, Ban Members and
Timeout Members. Then go to **Server Settings → Roles** and drag the bot's role
**above** the roles of the members it should act on. Discord won't let a bot
act on anyone with a role higher than its own.

### 5. Add your token

```sh
cp .env.example .env
nano .env
chmod 600 .env
```

Put your token after the `=`, with no quotes or spaces:

```
DISCORD_TOKEN=your-token-here
```

Never share or upload this file (it is already left out of git).

On its first start the bot adds a second line, `DATA_KEY=...`. That key encrypts
everything it saves in `data/`. **Keep a copy of `.env` somewhere safe:** without
the key, the saved settings and deleted messages can't be read.

### 6. Install and try it

```sh
npm install
npm start
```

It's working when you see `Logged in as ...` and `/signals registered`.
Press **Ctrl+C** to stop it, then go on to step 8 to keep it running.

### 7. Try it safely

It starts in dry run with every signal on *Log only*, so it won't touch anyone yet. In your server:

1. `/signals logchannel channel:#mod-log` and `/signals deletedlog channel:#deleted-log` to set where it posts.
2. `/signals list` to see who's flagged right now.
3. `/signals check user:@someone` on a member the Members page shows as flagged, to confirm the bot can see the flag.
4. Choose what happens for **each** signal (see [Each signal on its own](#each-signal-on-its-own)).
5. `/signals sweep` to see what it *would* do.
6. When you're happy with that, `/signals dryrun enabled:False`.

### 8. Keep it running (systemd)

systemd starts the bot at boot and restarts it 15 s after a crash. It doesn't
restart when the problem needs you (bad token, missing intent, or a copy already
running), so it won't loop forever.

Create `/etc/systemd/system/signal-guard.service` (`sudo nano /etc/systemd/system/signal-guard.service`).
Change `User` and the folder to yours, and use the path that `which node` prints:

```ini
[Unit]
Description=Signal Guard Discord bot
After=network-online.target
Wants=network-online.target

[Service]
User=youruser
WorkingDirectory=/home/youruser/Discord-Signal-Guard
ExecStart=/usr/bin/node src/start.js
Restart=on-failure
RestartSec=15
# 78 = bad token, missing intent or already running: restarting won't help
RestartPreventExitStatus=78

[Install]
WantedBy=multi-user.target
```

Then start it, and have it start at boot:

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now signal-guard
```

| To | Run |
|---|---|
| Watch the log | `journalctl -u signal-guard -f` |
| See if it's running | `systemctl status signal-guard` |
| Stop it | `sudo systemctl stop signal-guard` |
| Restart it | `sudo systemctl restart signal-guard` |
| Turn off start-at-boot | `sudo systemctl disable --now signal-guard` |

### Updating

```sh
cd ~/Discord-Signal-Guard
git pull
npm install
sudo systemctl restart signal-guard
```

Your `.env` (token and data key) and `data/` folder (settings, temp bans, deleted messages) are kept.

### If it won't start

Read the log first: `journalctl -u signal-guard -n 50`.

| Message | Fix |
|---|---|
| `No bot token found` | Create `.env` next to `package.json` with `DISCORD_TOKEN=your-token` (step 5). |
| `process.loadEnvFile is not a function` | Node is older than 20.12. Update it (step 1). |
| `An invalid token was provided` | Check `.env`: `DISCORD_TOKEN=` followed by the token, nothing else. Reset the token if unsure. |
| `can't be decrypted with the DATA_KEY` | The `DATA_KEY` line in `.env` isn't the one that saved `data/`. Put back the original `.env`. Nothing was changed. |
| `DATA_KEY ... must be 64 hex characters` | The key line got damaged. Put back the original. |
| `Used disallowed intents` | Turn on both intents in step 3 and save. |
| `already running` | Another copy is running. Stop it (`sudo systemctl stop signal-guard`, or Ctrl+C in the other terminal). |
| `/signals` doesn't show up | Re-invite with the link in step 4 (it needs the `applications.commands` scope), then restart Discord. |
| `skipped: the bot can't ...` in the log | Move the bot's role higher (step 4). |

## On Windows instead

Steps 3, 4 and 7 above are the same on Windows. The rest:

1. **Node.js**: download the **LTS** installer from https://nodejs.org and install it with the default options. Then open a **new** PowerShell window and check that `node --version` prints `v20.12.0` or higher.
2. **Get it**: click **Code → Download ZIP** and extract it, for example to `Desktop\Signal Guard Bot`. Or run:
   ```powershell
   git clone https://github.com/Valleriani/Discord-Signal-Guard.git "$env:USERPROFILE\Desktop\Signal Guard Bot"
   ```
3. **Create the bot and invite it**: steps 3 and 4 above.
4. **Token**: copy `.env.example` to a new file named `.env`, open it in Notepad, and put your token after `DISCORD_TOKEN=`. On its first start the bot adds a `DATA_KEY=` line: keep a copy of `.env` (see step 5 above).
5. **Install and try it**: open PowerShell in the folder (in File Explorer, click the address bar, type `powershell` and press Enter), then run:
   ```powershell
   npm install
   ```
   ```powershell
   npm start
   ```
   Then do step 7 above, and press **Ctrl+C** when done.
6. **Keep it running**: run this once. It starts the bot hidden every time you log in to Windows, restarts it after a crash, and starts it right now:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1
   ```

| Script | What it does |
|---|---|
| `start-bot.ps1` | Runs the bot and restarts it 15 s after any crash, and once a week so the log can rotate. Logs to `logs\bot.log`. |
| `install-autostart.ps1` | Starts it hidden every time you log in to Windows, and right now. Run once. |
| `stop-bot.ps1` | Stops the restart loop and the bot. |
| `uninstall-autostart.ps1` | Stops it and removes start-at-login. |

Watch the log with `Get-Content logs\bot.log -Wait -Tail 30`. The PC has to be on and logged in.

**Updating on Windows:** run `.\stop-bot.ps1`, then `git pull` (or download the ZIP again and copy it over the old folder, keeping `.env` and `data`), run `npm install`, and start it again.

**Windows-only errors:**

| Message | Fix |
|---|---|
| `'npm' is not recognized` | Install Node.js, then open a **new** PowerShell window. |
| Running scripts is disabled | Use `powershell -ExecutionPolicy Bypass -File .\script.ps1`, as in step 6. |

Only one copy of the bot can run at a time on either system. A second one exits at once and says so.

## Commands (need Manage Server)

| Command | What it does |
|---|---|
| `/signals list` | Who is flagged right now |
| `/signals sweep` | Apply your actions to everyone flagged right now |
| `/signals check user` | The raw fields the bot sees for one member |
| `/signals action signal action [length]` | Set what happens for a signal. **Action** is one of: *Ignore*, *Log only*, *Timeout*, *Kick*, *Ban for a time*, *Ban forever* (permanent: never lifted). **Length** is only for *Timeout* (max 28d) and *Ban for a time* (max 30d): `30m`, `12h`, `3d`, `2w`, `1d12h` |
| `/signals deletehistory length` | How much of their recent messages a ban deletes (`0` to `7d`) |
| `/signals dryrun enabled` | On: only report what it would do |
| `/signals logchannel [channel]` | Where to post what it did |
| `/signals autoscan minutes` | How often to check the whole list (0 = off) |
| `/signals whitelist user mode` | Never act on this member |
| `/signals deletedlog [channel] [all_deletes]` | Where deleted messages are posted; `all_deletes` off = only what the bot's bans remove |
| `/signals deleted user` | A member's saved deleted messages: the latest 5, plus a .txt with all of them. Works after they're banned. |
| `/signals config` | Show settings |

### Each signal on its own

Unusual DM activity and Flagged as spammer each have their **own** action and their **own** length. Set them one at a time:

```
/signals action signal:Unusual DM activity action:Timeout length:12h
/signals action signal:Flagged as spammer action:Ban forever
```

Changing one never changes the other. `/signals config` shows both, for example:

```
• Unusual DM activity: Timeout (12h)
• Flagged as spammer: Ban forever
```

If one member has both flags, the stronger of the two actions is used.

## How it decides

- It checks on join, on member update, right away when Discord reports DM spam in the server, and in a full member-list scan every N minutes (5 by default).
- Each log line ends with what caught it (`join`, `member update`, `Discord DM-spam alert`, `auto-scan`), so you can see which of these Discord actually sends.
- If someone has both signals, the stronger action wins (ban > ban for a time > kick > timeout > log). If both chose the same timed action, the longer length wins.
- It never acts on bots, the owner, whitelisted members, or anyone with Manage Server.
- The auto-scan handles each member once per signal and action, so it doesn't spam the log. `/signals sweep` always runs again.
- Temp bans are kept in `data/tempbans.json` (encrypted) and lifted within a minute of expiring, including after a restart.

**Starts safe:** both signals are set to *Log only*, and dry run is on. Nothing is kicked or banned until you change both.

Settings live in `data/config.json`, per server. One copy of the bot watches every server it is in, each with its own settings.

## Deleted-message log

Discord only tells a bot *that* a message was deleted, not what it said. So the
bot keeps a short memory of recent messages (last 24 h, at most 100,000) and,
when one is deleted, posts it to the deleted-log channel:

- **Before a ban deletes someone's messages**, the bot first saves the ones
  inside the ban's delete window and marks them `removed by ban`. You can
  always check what a banned member actually said.
- **Any other deleted message** (spam-and-delete, people cleaning up) is logged
  as `deleted`, unless you set `all_deletes` off.
- Everything is also saved, encrypted, to `data/deleted/<server id>.jsonl` for
  30 days, so `/signals deleted user` works with no channel set too.

Limits: the bot only sees channels it can view, and only messages sent while it
was running (the memory starts empty after a restart). It can't tell who
deleted a message: the member themselves, a moderator, or another bot.

## Your data

What the bot keeps, and for how long:

| What | Where | Kept |
|---|---|---|
| Recent messages, so deletes can be logged | memory only | 24 hours, at most 100,000 |
| Deleted messages | `data/deleted/` | 30 days, then removed |
| Temp bans (server, member, end time) | `data/tempbans.json` | until lifted, 30 days at most |
| Settings per server (actions, channels, whitelist) | `data/config.json` | until you change them |
| Log (members acted on, errors) | `logs\` on Windows, the journal on Linux | 30 days at most on Windows; see below for Linux |

- **Encrypted at rest.** Everything in `data/` is encrypted with AES-256-GCM
  using the `DATA_KEY` in `.env`. Files saved by an older version are
  encrypted the next time the bot starts.
- **30 days.** Deleted messages older than 30 days are removed every hour and
  never shown. Temp bans can't be longer than 30 days.
- **Logs on Windows.** `start-bot.ps1` restarts the bot once a week, which takes
  about 15 seconds, so `logs\bot.log` can rotate. Nothing in `logs\` is older
  than 30 days.
- **Logs on Linux** go to the system journal, which keeps them by its own rules.
  To keep 30 days at most, set `MaxRetentionSec=30day` in
  `/etc/systemd/journald.conf` and run `sudo systemctl restart systemd-journald`.
- **Removing someone's data now.** Stop the bot and delete `data/deleted/`
  (all saved deleted messages), or wait for the 30 days to pass.

## Big servers

Built for servers with tens of thousands of members (the tests page through a simulated server):

- **Memory stays flat.** The member list is read 1,000 at a time and each page is dropped after it is checked. discord.js's member and user caches are capped at 200, so member-update events never pile up.
- **Scans don't overlap.** One sweep per server at a time; an auto-scan, a DM-spam alert and `/signals sweep` can't stack. A 56k server is 57 requests, roughly a minute.
- **Raids don't flood the log channel.** Log lines are batched every 2 s into as few messages as fit.
- **Crash-safe files.** Settings and temp bans are encrypted, written to a temp file and swapped in. A damaged file is set aside (`*.broken-<time>`) and the bot keeps running.
- **Rate limits** longer than 5 s are written to the log so you can see them.

## Tests

```
npm test
```
