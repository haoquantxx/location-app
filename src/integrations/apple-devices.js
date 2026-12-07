const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const exec = promisify(execFile);

async function xcrun(args, timeout = 20000) {
  try { return (await exec('/usr/bin/xcrun', args, { timeout, maxBuffer: 4 * 1024 * 1024 })).stdout; }
  catch (error) { throw new Error(String(error.stderr || error.message || 'Apple developer tools are unavailable.').trim()); }
}
async function listSimulators() {
  const output = await xcrun(['simctl', 'list', 'devices', 'available', '-j']);
  const root = JSON.parse(output);
  const result = [];
  for (const [runtime, entries] of Object.entries(root.devices || {})) {
    if (!runtime.toLowerCase().includes('ios')) continue;
    for (const device of entries) {
      if (device.isAvailable === false || !device.udid || !device.name) continue;
      result.push({ id: device.udid, name: device.name, kind: 'simulator', state: device.state || 'Unknown', osVersion: runtime.replace(/^.*iOS-/, 'iOS ').replaceAll('-', '.') });
    }
  }
  return result;
}
async function listPhysicalDevices() {
  const file = path.join(os.tmpdir(), `geoteleport-devices-${process.pid}.json`);
  try {
    await xcrun(['devicectl', 'list', 'devices', '--omit-deprecated-fields-in-json', '--timeout=8', `--json-output=${file}`], 12000);
    const root = JSON.parse(await fs.readFile(file, 'utf8'));
    return (root.result?.devices || []).flatMap(entry => {
      const props = entry.properties || {}, hardware = props.hardware || {}, state = props.state || {}, connection = props.connection || {};
      if (hardware.reality !== 'physical') return [];
      const id = hardware.udid || entry.identifier;
      if (!id) return [];
      return [{ id, name: state.name || hardware.marketingName || 'iPhone or iPad', kind: 'device', state: connection.state || 'Paired', osVersion: props.software?.osVersionNumber?.stringValue || 'iOS' }];
    });
  } finally { await fs.rm(file, { force: true }); }
}
async function list() {
  if (process.platform !== 'darwin') throw Object.assign(new Error('Device discovery runs on the Mac paired with your iOS devices.'), { status: 503 });
  const results = await Promise.allSettled([listSimulators(), listPhysicalDevices()]);
  const simulators = results[0].status === 'fulfilled' ? results[0].value : [];
  const physical = results[1].status === 'fulfilled' ? results[1].value : [];
  if (!simulators.length && !physical.length && results.every(result => result.status === 'rejected')) throw new Error('Xcode device tools could not find devices. Install Xcode and try again.');
  return [...physical, ...simulators];
}
async function setLocation(job) {
  const { deviceId, deviceKind, latitude, longitude } = job.payload;
  if (deviceKind === 'simulator') return xcrun(['simctl', 'location', deviceId, 'set', `${latitude},${longitude}`], 60000);
  return xcrun(['devicectl', 'device', 'simulate', 'location', 'coordinate', `--device=${deviceId}`, `--latitude=${latitude}`, `--longitude=${longitude}`, '--timeout=15'], 30000);
}
async function clearLocation(job) {
  const { deviceId, deviceKind } = job.payload;
  const args = deviceKind === 'simulator'
    ? ['simctl', 'location', deviceId, 'clear']
    : ['devicectl', 'device', 'simulate', 'location', 'clear', `--device=${deviceId}`, '--timeout=15'];
  return xcrun(args, 30000);
}
module.exports = { list, setLocation, clearLocation };
