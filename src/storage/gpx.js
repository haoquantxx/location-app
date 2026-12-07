function escapeXml(value) { return String(value).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' }[ch])); }
function waypoint({ name, latitude, longitude, timestamp = new Date() }) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) throw new Error('Invalid GPS coordinates.');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="GeoTeleport" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="${latitude.toFixed(6)}" lon="${longitude.toFixed(6)}"><name>${escapeXml(name)}</name><time>${new Date(timestamp).toISOString()}</time></wpt></gpx>`;
}
module.exports = { waypoint };
