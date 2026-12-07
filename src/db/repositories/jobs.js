const { db, transaction } = require('../client');
const { randomUUID } = require('node:crypto');
async function list(user, limit = 50) {
  return db.prepare('SELECT id,job_type,json(payload) AS payload,status,attempts,error,created_at,started_at,finished_at FROM geoteleport_jobs WHERE user_id=? ORDER BY created_at DESC LIMIT ?').all(user.id,limit).map(job => ({ ...job, payload: JSON.parse(job.payload) }));
}
async function enqueue(user, jobType, payload) {
  const id = randomUUID();
  db.prepare('INSERT INTO geoteleport_jobs (id,user_id,job_type,payload,status) VALUES (?,?,?,?,?)').run(id,user.id,jobType,JSON.stringify(payload),'queued');
  const job = db.prepare('SELECT id,job_type,json(payload) AS payload,status,created_at FROM geoteleport_jobs WHERE id=?').get(id);
  return { ...job, payload: JSON.parse(job.payload) };
}
async function claim(workerId) {
  return transaction(() => {
    const now = new Date().toISOString();
    db.prepare("UPDATE geoteleport_jobs SET status='failed',error='Worker lease expired after the final attempt.',finished_at=?,worker_id=NULL WHERE status='running' AND attempts>=max_attempts AND julianday(started_at) < julianday('now','-5 minutes')").run(now);
    const claimed = db.prepare("SELECT id FROM geoteleport_jobs WHERE status='queued' OR (status='running' AND attempts<max_attempts AND julianday(started_at) < julianday('now','-2 minutes')) ORDER BY created_at LIMIT 1").get();
    if (!claimed) return null;
    db.prepare("UPDATE geoteleport_jobs SET status='running',attempts=attempts+1,worker_id=?,started_at=?,error=NULL WHERE id=?").run(workerId,now,claimed.id);
    const job = db.prepare('SELECT *,json(payload) AS payload_json FROM geoteleport_jobs WHERE id=?').get(claimed.id);
    return { ...job, payload: JSON.parse(job.payload_json) };
  });
}
async function complete(jobId, workerId) {
  db.prepare("UPDATE geoteleport_jobs SET status='completed',error=NULL,finished_at=?,worker_id=NULL WHERE id=? AND worker_id=? AND status='running'").run(new Date().toISOString(),jobId,workerId);
}
async function fail(jobId, workerId, error) {
  db.prepare("UPDATE geoteleport_jobs SET status=CASE WHEN attempts<max_attempts THEN 'queued' ELSE 'failed' END,error=?,finished_at=CASE WHEN attempts>=max_attempts THEN ? ELSE NULL END,worker_id=NULL WHERE id=? AND worker_id=? AND status='running'").run(String(error?.message||error).slice(0,500),new Date().toISOString(),jobId,workerId);
}
module.exports = { list, enqueue, claim, complete, fail };
