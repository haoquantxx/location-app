const fs = require('node:fs');
const path = require('node:path');

function loadEnv(file = path.resolve(process.cwd(), '.env')) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
loadEnv();
const host = process.env.HOST || '127.0.0.1';
if (!['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(host)) throw new Error('HOST must be loopback or 0.0.0.0.');
const port = Number(process.env.PORT || 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port.');
module.exports = Object.freeze({
  host, port, appBaseUrl: (process.env.APP_BASE_URL || `http://${host}:${port}`).replace(/\/+$/, ''),
  dataDir: path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data')),
  databaseReady: true,
});
