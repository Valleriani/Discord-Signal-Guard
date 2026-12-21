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

It takes about 10 minutes. You need a PC or server that stays on (the bot runs
while it's on), and Manage Server on the Discord server. The steps below are
for Windows; for Linux, see [On Linux instead](#on-linux-instead).

### 1. Install Node.js

Download the **LTS** version from https://nodejs.org and install it with the
default options. To check, open a **new** PowerShell window and run:

```powershell
node --version
```

It should print `v20.6.0` or higher.

### 2. Get Signal Guard

Either click **Code → Download ZIP** at the top of this page and extract it
somewhere, such as `Desktop\Signal Guard Bot`, or use git:

```powershell
git clone https://github.com/Valleriani/Discord-Signal-Guard.git "$env:USERPROFILE\Desktop\Signal Guard Bot"
```

### 3. Create the bot in Discord

1. Go to https://discord.com/developers/applications and click **New Application**. Give it a name, such as "Signal Guard".
2. **General Information**: copy the **Application ID** (you need it in step 4). You can set `assets\icon.png` as the App Icon here.
3. **Bot**:
   - Click **Reset Token** and copy the token. Keep it private: anyone with it controls your bot.
   - Under **Privileged Gateway Intents**, turn on **Server Members Intent** and **Message Content Intent**, then **Save Changes**.
   - You can upload `assets\icon.png` as the bot's avatar here.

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

In the Signal Guard folder, copy `.env.example` to a new file named `.env`,
open it in Notepad, and paste your token after the `=`:

```
DISCORD_TOKEN=your-token-here
```

No quotes, no spaces. Never share or upload this file (it is already left out of git).

### 6. Install and start it

Open PowerShell in the folder: in File Explorer, click the address bar, type
`powershell` and press Enter. Then:

```powershell
npm install
```

```powershell
npm start
```

It's working when you see `Logged in as ...` and `/signals registered`.
Press **Ctrl+C** to stop it.

### 7. Try it safely

It starts in dry run with every signal on *Log only*, so it won't touch anyone yet. In your server:

1. `/signals logchannel channel:#mod-log` and `/signals deletedlog channel:#deleted-log` to set where it posts.
2. `/signals list` to see who's flagged right now.
3. `/signals check user:@someone` on a member the Members page shows as flagged, to confirm the bot can see the flag.
4. `/signals action` to choose what happens for each signal, for example `signal:Flagged as spammer action:Ban for a time length:7d`.
5. `/signals sweep` to see what it *would* do.
6. When you're happy with that, `/signals dryrun enabled:False`.

### 8. Keep it running (optional)

Stop the `npm start` window first (Ctrl+C). Then run this once to start it
hidden whenever you log in to Windows, with automatic restarts:

```powershell
powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1
```

### On Linux instead

The bot itself runs the same on Linux. Only the `.ps1` scripts are Windows-only;
on Linux, systemd does their job (start at boot, restart after a crash).

1. Install Node.js 20.6 or newer. Many distros ship an older one, so check
   `node --version`; if it's too old, use https://nodejs.org/en/download (for
   example the NodeSource or nvm instructions there).
2. Do steps 2 to 5 above (`git clone` and `cp .env.example .env`, then edit `.env`).
3. In the folder, run `npm install`, then `npm start` once to check it logs in. Stop it with Ctrl+C.
4. Create `/etc/systemd/system/signal-guard.service`. Change `User` and the two paths to yours, and use the path `which node` prints:

   ```ini
   [Unit]
   Description=Signal Guard Discord bot
   After=network-online.target
   Wants=network-online.target

   [Service]
   User=youruser
   WorkingDirectory=/home/youruser/Discord-Signal-Guard
   ExecStart=/usr/bin/node --env-file=.env src/index.js
   Restart=on-failure
   RestartSec=15
   # 78 = bad token, missing intent or already running: restarting won't help
   RestartPreventExitStatus=78

   [Install]
   WantedBy=multi-user.target
   ```

5. Start it, and have it start at boot:

   ```sh
   sudo systemctl daemon-reload
   sudo systemctl enable --now signal-guard
   ```

6. Watch the log with `journalctl -u signal-guard -f`. Stop it with
   `sudo systemctl stop signal-guard`. Update with `git pull`, `npm install`,
   then `sudo systemctl restart signal-guard`.

### Updating

Stop the bot (`.\stop-bot.ps1`), then either download the ZIP again and copy it
over the old folder (keep your `.env` and `data` folder), or run `git pull`.
Run `npm install` again, then start it.

### If it won't start

| Message | Fix |
|---|---|
| `'npm' is not recognized` | Install Node.js (step 1), then open a **new** PowerShell window. |
| `An invalid token was provided` | Check `.env`: `DISCORD_TOKEN=` followed by the token, nothing else. Reset the token if unsure. |
| `Used disallowed intents` | Turn on both intents in step 3 and save. |
| `already running` | Another copy is running. Run `.\stop-bot.ps1` first. |
| `/signals` doesn't show up | Re-invite with the link in step 4 (it needs the `applications.commands` scope), then restart Discord. |
| `skipped: the bot can't ...` in the log | Move the bot's role higher (step 4). |
| Running scripts is disabled | Use `powershell -ExecutionPolicy Bypass -File .\script.ps1`, as in step 8. |

## Scripts

| Script | What it does |
|---|---|
| `start-bot.ps1` | Runs the bot and restarts it 15 s after any crash. Logs to `logs\bot.log`. |
| `install-autostart.ps1` | Starts it hidden every time you log in to Windows, and right now. Run once. |
| `stop-bot.ps1` | Stops the restart loop and the bot. |
| `uninstall-autostart.ps1` | Stops it and removes start-at-login. |

Watch the log: `Get-Content logs\bot.log -Wait -Tail 30`

Only one copy can run at a time. A second one exits at once and says so.
It won't keep restarting when the problem needs you (bad token, missing intent).
The PC has to be on and logged in. For 24/7 uptime, run it on an always-on machine or host.

## Commands (need Manage Server)

| Command | What it does |
|---|---|
| `/signals list` | Who is flagged right now |
| `/signals sweep` | Apply your actions to everyone flagged right now |
| `/signals check user` | The raw fields the bot sees for one member |
| `/signals action signal action [length]` | Set what happens for a signal. **Action** is one of: *Ignore*, *Log only*, *Timeout*, *Kick*, *Ban for a time*, *Ban forever* (permanent: never lifted). **Length** is only for *Timeout* (max 28d) and *Ban for a time* (max 365d): `30m`, `12h`, `3d`, `2w`, `1d12h` |
| `/signals deletehistory length` | How much of their recent messages a ban deletes (`0` to `7d`) |
| `/signals dryrun enabled` | On: only report what it would do |
| `/signals logchannel [channel]` | Where to post what it did |
| `/signals autoscan minutes` | How often to check the whole list (0 = off) |
| `/signals whitelist user mode` | Never act on this member |
| `/signals deletedlog [channel] [all_deletes]` | Where deleted messages are posted; `all_deletes` off = only what the bot's bans remove |
| `/signals deleted user` | A member's saved deleted messages: the latest 5, plus a .txt with all of them. Works after they're banned. |
| `/signals config` | Show settings |

## How it decides

- It checks on join, on member update, right away when Discord reports DM spam in the server, and in a full member-list scan every N minutes (5 by default).
- Each log line ends with what caught it (`join`, `member update`, `Discord DM-spam alert`, `auto-scan`), so you can see which of these Discord actually sends.
- If someone has both signals, the stronger action wins (ban > ban for a time > kick > timeout > log). If both chose the same timed action, the longer length wins.
- It never acts on bots, the owner, whitelisted members, or anyone with Manage Server.
- The auto-scan handles each member once per signal and action, so it doesn't spam the log. `/signals sweep` always runs again.
- Temp bans are kept in `data/tempbans.json` and lifted within a minute of expiring, including after a restart.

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
- Everything is also saved to `data/deleted/<server id>.jsonl`, so
  `/signals deleted user` works with no channel set too.

Limits: the bot only sees channels it can view, and only messages sent while it
was running (the memory starts empty after a restart). It can't tell who
deleted a message: the member themselves, a moderator, or another bot.

## Big servers

Built for servers with tens of thousands of members (the tests page through a simulated server):

- **Memory stays flat.** The member list is read 1,000 at a time and each page is dropped after it is checked. discord.js's member and user caches are capped at 200, so member-update events never pile up.
- **Scans don't overlap.** One sweep per server at a time; an auto-scan, a DM-spam alert and `/signals sweep` can't stack. A 56k server is 57 requests, roughly a minute.
- **Raids don't flood the log channel.** Log lines are batched every 2 s into as few messages as fit.
- **Crash-safe files.** Settings and temp bans are written to a temp file and swapped in. A damaged file is set aside (`*.broken-<time>`) and the bot keeps running.
- **Rate limits** longer than 5 s are written to the log so you can see them.

## Tests

```
npm test
```
