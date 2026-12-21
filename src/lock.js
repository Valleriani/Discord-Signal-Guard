// Stops a second copy of the bot from running (it would act on everyone twice).
// Holding a local port is the lock: Windows frees it the moment the process dies,
// so a crash never leaves a stale lock behind.
import { createServer } from 'node:net';

const LOCK_PORT = 47321;
export const EXIT_DONT_RESTART = 78; // start-bot.ps1 stops retrying on this code

export function claimSingleInstance() {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => {
      console.error(`Signal Guard is already running (port ${LOCK_PORT} is taken). Stop the other copy first.`);
      process.exit(EXIT_DONT_RESTART);
    });
    server.listen(LOCK_PORT, '127.0.0.1', () => {
      server.unref();
      resolve();
    });
  });
}
