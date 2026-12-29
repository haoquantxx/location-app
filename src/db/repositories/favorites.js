const { db } = require('../client');
const { randomUUID } = require('node:crypto');
async function list(user) {
  return db.prepare('SELECT id,user_id,name,subtitle,latitude,longitude,created_at FROM geoteleport_favorites WHERE user_id=? ORDER BY created_at DESC').all(user.id);
}
async function create(user, data) {
  const id = randomUUID();
  db.prepare('INSERT INTO geoteleport_favorites (id,user_id,name,subtitle,latitude,longitude) VALUES (?,?,?,?,?,?)').run(id,user.id,data.name,data.subtitle||'',data.latitude,data.longitude);
  return db.prepare('SELECT id,user_id,name,subtitle,latitude,longitude,created_at FROM geoteleport_favorites WHERE id=?').get(id);
}
async function remove(user, id) {
  db.prepare('DELETE FROM geoteleport_favorites WHERE id=? AND user_id=?').run(id,user.id);
}
module.exports = { list, create, remove };
