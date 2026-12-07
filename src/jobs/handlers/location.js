const devices = require('../../integrations/apple-devices');

async function handle(job) {
  const id = job.payload?.deviceId;
  const kind = job.payload?.deviceKind;
  if (!id || !['simulator', 'device'].includes(kind)) throw new Error('The saved job has an invalid device target.');
  const available = await devices.list();
  if (!available.some(device => device.id === id && device.kind === kind)) throw new Error(`${job.payload.deviceName || 'The selected device'} is no longer connected.`);
  if (job.job_type === 'set_location') return devices.setLocation(job);
  if (job.job_type === 'clear_location') return devices.clearLocation(job);
  throw new Error(`Unsupported GeoTeleport job type: ${job.job_type}`);
}
module.exports = { handle };
