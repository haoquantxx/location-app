const jobs = require('../db/repositories/jobs');
const { coordinate, text } = require('../lib/validation');
const devices = require('../integrations/apple-devices');

async function enqueue(user, input) {
  const deviceId = text(input.deviceId, 'Device', 80);
  const deviceKind = input.deviceKind;
  if (!['simulator', 'device'].includes(deviceKind)) throw Object.assign(new Error('Choose a supported iOS device.'), { status: 400 });
  const found = (await devices.list()).find(item => item.id === deviceId && item.kind === deviceKind);
  if (!found) throw Object.assign(new Error('That device is not currently available. Refresh the device list and try again.'), { status: 409 });
  const action = input.action === 'clear' ? 'clear_location' : 'set_location';
  const payload = { deviceId, deviceKind, deviceName: found.name };
  if (action === 'set_location') Object.assign(payload, coordinate(input));
  return jobs.enqueue(user, action, payload);
}
async function list(user) { return jobs.list(user); }
module.exports = { enqueue, list };
