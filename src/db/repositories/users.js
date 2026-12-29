const { db } = require('../client');
const { randomUUID, createHash } = require('node:crypto');

function hashToken(token) { return createHash('sha256').update(token).digest('hex'); }
function byEmail(email) { return db.prepare('SELECT id,email,password_hash FROM users WHERE email=? COLLATE NOCASE').get(email); }
function create(email, passwordHash) {
  const id = randomUUID();
  db.prepare('INSERT INTO users (id,email,password_hash) VALUES (?,?,?)').run(id,email,passwordHash);
  return { id, email };
}
function createSession(userId, token, expiresAt) {
  db.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)').run(hashToken(token),userId,expiresAt);
}
function findSession(token) {
  return db.prepare("SELECT u.id,u.email,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')").get(hashToken(token));
}
function deleteSession(token) { db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token)); }
function changePassword(email, passwordHash) { return db.prepare('UPDATE users SET password_hash=? WHERE email=? COLLATE NOCASE').run(passwordHash,email).changes; }
module.exports = { byEmail, create, createSession, findSession, deleteSession, changePassword };
