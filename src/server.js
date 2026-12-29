const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./lib/config');
const logger = require('./lib/logger');
const { route } = require('./api/routes');
const { requireCsrf } = require('./api/auth');
const { sendJson, sendError } = require('./lib/http');

const publicRoot = path.resolve(__dirname, '../public');
const pages = new Map([
  ['/','index.html'], ['/app','dashboard.html'], ['/app/','dashboard.html'],
  ['/dashboard.html','dashboard.html'], ['/auth','auth.html'], ['/auth.html','auth.html'],
  ['/privacy.html','privacy.html'], ['/terms.html','terms.html'], ['/setup.html','setup.html'],
]);
const contentTypes = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon', '.zip':'application/zip' };

const server = http.createServer(async (req,res) => {
  const url = new URL(req.url, config.appBaseUrl);
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (req.method !== 'GET' && req.method !== 'HEAD' && url.pathname.startsWith('/api/') && url.pathname !== '/api/billing/webhook') requireCsrf(req);
    const result = await route(req,res,url.pathname);
    if (url.pathname.startsWith('/api/')) return result === null ? sendJson(res,404,{error:'Route not found.'}) : result;
    if (result !== null && result !== undefined) return result;
    if (url.pathname === '/signup' || url.pathname === '/signin') {
      const next = url.searchParams.get('next');
      const suffix = next && next.startsWith('/') && !next.startsWith('//') ? `&next=${encodeURIComponent(next)}` : '';
      res.writeHead(302,{Location:`/auth.html?mode=${url.pathname.slice(1)}${suffix}`, 'Cache-Control':'no-store'}); return res.end();
    }
    if (!['GET','HEAD'].includes(req.method)) return sendJson(res,405,{error:'Method not allowed.'},{Allow:'GET, HEAD'});
    return serveStatic(req,res,url.pathname);
  } catch (error) {
    logger.error('Request failed',{method:req.method,path:url.pathname,error:error.message});
    return sendError(res,error);
  }
});
function serveStatic(req,res,pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return sendJson(res,400,{error:'Invalid path.'}); }
  const relative = pages.get(decoded) || decoded.replace(/^\//,'');
  if (relative.includes('\0') || relative.split('/').includes('..')) return sendJson(res,404,{error:'Not found.'});
  const file = path.resolve(publicRoot,relative);
  if (!file.startsWith(`${publicRoot}${path.sep}`)) return sendJson(res,404,{error:'Not found.'});
  fs.readFile(file,(error,content) => {
    if(error){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Not found');}
    res.writeHead(200,{'Content-Type':contentTypes[path.extname(file)]||'application/octet-stream'});
    if(req.method==='HEAD') return res.end();
    res.end(content);
  });
}
server.listen(config.port,config.host,()=>logger.info('GeoTeleport server ready',{url:config.appBaseUrl,databaseConfigured:config.databaseReady}));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
