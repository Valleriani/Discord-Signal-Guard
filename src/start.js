// Entry point. Checks the Node.js version first, using only old syntax so this
// file itself still runs on an old Node: otherwise an old Node fails inside
// discord.js with a confusing "SyntaxError: Unexpected token '??='".
const MIN = [20, 12];
const EXIT_DONT_RESTART = 78; // the restart loop and systemd stop on this

const parts = process.versions.node.split('.').map(Number);
const tooOld = parts[0] < MIN[0] || (parts[0] === MIN[0] && parts[1] < MIN[1]);

if (tooOld) {
  console.error('Signal Guard needs Node.js ' + MIN.join('.') + ' or newer, but this is ' + process.version + '.');
  console.error('Install the LTS version from https://nodejs.org, then start the bot again.');
  console.error('Node in use: ' + process.execPath);
  process.exit(EXIT_DONT_RESTART);
}

// Settings (token and data key) load before the bot's modules read data/.
import('./settings.js')
  .then(function (settings) {
    settings.loadSettings();
    return import('./index.js');
  })
  .catch(function (e) {
    console.error('Could not start:', e);
    process.exit(1);
  });
