const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../lib/config');

fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
const filename = path.join(config.dataDir, 'geoteleport.sqlite');
const db = new DatabaseSync(filename);
fs.chmodSync(filename, 0o600);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
db.exec(fs.readFileSync(path.join(__dirname, 'migrations/20261206100000_geoteleport_core.sql'), 'utf8'));

module.exports = {
  db,
  filename,
  transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  },
};
