function write(level, message, details = {}) {
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), level, message, ...details })}\n`);
}
module.exports = { info: (message, details) => write('info', message, details), error: (message, details) => write('error', message, details) };
