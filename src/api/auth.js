const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const users = require('../db/repositories/users');
const { defaultStore: supabase } = require('../db/supabase-store');
const config = require('../lib/config');
const { readBody, parseCookies, safeEqual, setCookie, sendJson } = require('../lib/http');

const ACCESS = 'gt_access';
const CSRF = 'gt_csrf';
const authBuckets = new Map();
const authLimits = { signup: 5, signin: 10, forgot: 5 };
function secure(req) { return Boolean(req.socket.encrypted || config.appBaseUrl.startsWith('https://')); }
function csrfCookie(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const csrf = cookies[CSRF] || crypto.randomBytes(24).toString('base64url');
  res.setHeader('Set-Cookie', setCookie(CSRF,csrf,{httpOnly:false,secure:secure(req),maxAge:60*60*24*14}));
  return csrf;
}
function setSession(req,res,user) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now()+30*24*60*60*1000).toISOString();
  users.createSession(user.id,token,expiresAt);
  res.setHeader('Set-Cookie',[setCookie(ACCESS,token,{secure:secure(req),maxAge:30*24*60*60}),setCookie(CSRF,parseCookies(req.headers.cookie)[CSRF]||crypto.randomBytes(24).toString('base64url'),{httpOnly:false,secure:secure(req),maxAge:60*60*24*14})]);
}
function clearCookies(res) {
  res.setHeader('Set-Cookie',[setCookie(ACCESS,'',{maxAge:0}),setCookie(CSRF,'',{httpOnly:false,maxAge:0})]);
}
function requireCsrf(req) {
  const origin=req.headers.origin;
  if(origin){try{if(new URL(origin).origin!==new URL(config.appBaseUrl).origin)throw new Error();}catch{throw Object.assign(new Error('Request origin was not accepted.'),{status:403});}}
  const cookies=parseCookies(req.headers.cookie);
  if(!cookies[CSRF]||!safeEqual(cookies[CSRF],req.headers['x-csrf-token']||''))throw Object.assign(new Error('Refresh the page and try again.'),{status:403});
}
async function passwordHash(password,salt=crypto.randomBytes(16).toString('hex')) {
  const derived=await scrypt(password,salt,64);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}
async function passwordMatches(password,stored) {
  const [kind,salt,key]=String(stored).split('$');
  if(kind!=='scrypt'||!salt||!key)return false;
  const actual=await scrypt(password,salt,64);
  const expected=Buffer.from(key,'hex');
  return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);
}
async function currentUser(req,res) {
  const csrf=csrfCookie(req,res);
  const token=parseCookies(req.headers.cookie)[ACCESS];
  if(!token)return null;
  if(supabase.configured()&&token.split('.').length===3){
    const remote=await supabase.authGetUser(token);
    if(remote.ok&&remote.data?.id)return {id:remote.data.id,email:remote.data.email,accessToken:token};
  }
  const user=users.findSession(token);
  if(!user){res.setHeader('Set-Cookie',[setCookie(ACCESS,'',{maxAge:0}),setCookie(CSRF,csrf,{httpOnly:false,secure:secure(req),maxAge:60*60*24*14})]);return null;}
  return {id:user.id,email:user.email,accessToken:token};
}
async function requireUser(req,res) {
  const user=await currentUser(req,res);
  if(!user)throw Object.assign(new Error('Sign in to continue.'),{status:401});
  return user;
}
async function route(req,res,pathname) {
  if(req.method==='GET'&&pathname==='/api/auth/session'){
    const user=await currentUser(req,res);
    return sendJson(res,200,{user:user?{id:user.id,email:user.email}:null,csrfToken:csrfCookie(req,res),configured:true});
  }
  if(req.method==='POST'&&pathname.startsWith('/api/auth/'))requireCsrf(req);
  const action=pathname.split('/').at(-1);
  if(req.method==='POST'&&authLimits[action]){
    const key=`${action}:${req.socket.remoteAddress||'local'}`,now=Date.now(),windowMs=15*60*1000;
    let bucket=authBuckets.get(key);
    if(!bucket||now-bucket.start>=windowMs){bucket={start:now,count:0};authBuckets.set(key,bucket);}
    bucket.count++;
    if(bucket.count>authLimits[action])return sendJson(res,429,{error:'Too many attempts. Try again later.'},{'Retry-After':String(Math.max(1,Math.ceil((bucket.start+windowMs-now)/1000)))});
  }
  if(req.method==='POST'&&pathname==='/api/auth/signup'){
    const body=await readBody(req),email=String(body.email||'').trim().toLowerCase(),password=String(body.password||'');
    if(!/^\S+@\S+\.\S+$/.test(email))throw Object.assign(new Error('Enter a valid email address.'),{status:400});
    if(password.length<8||Buffer.byteLength(password,'utf8')>72)throw Object.assign(new Error('Use a password between 8 and 72 UTF-8 bytes.'),{status:400});
    if(supabase.configured()){
      const remote=await supabase.authSignup(email,password);
      if(!remote.ok)throw Object.assign(new Error(remote.data?.msg||remote.data?.error_description||'Sign up failed.'),{status:remote.status||400});
      const user={id:remote.data.user?.id||remote.data.id,email:remote.data.user?.email||email};
      if(remote.data.access_token)res.setHeader('Set-Cookie',[setCookie(ACCESS,remote.data.access_token,{secure:secure(req),maxAge:60*60*24*7}),setCookie(CSRF,csrfCookie(req,res),{httpOnly:false,secure:secure(req),maxAge:60*60*24*14})]);
      return sendJson(res,201,{user,needsConfirmation:!remote.data.access_token});
    }
    let user;
    try{user=users.create(email,await passwordHash(password));}
    catch(error){if(String(error.message).includes('UNIQUE'))throw Object.assign(new Error('An account already exists for that email. Sign in instead.'),{status:409});throw error;}
    setSession(req,res,user);
    return sendJson(res,201,{user});
  }
  if(req.method==='POST'&&pathname==='/api/auth/signin'){
    const body=await readBody(req),email=String(body.email||'').trim().toLowerCase(),password=String(body.password||'');
    if(supabase.configured()){
      const remote=await supabase.authSignin(email,password);
      if(!remote.ok||!remote.data?.access_token)throw Object.assign(new Error('Email or password is incorrect.'),{status:401});
      const user={id:remote.data.user?.id,email:remote.data.user?.email||email};
      res.setHeader('Set-Cookie',[setCookie(ACCESS,remote.data.access_token,{secure:secure(req),maxAge:60*60*24*7}),setCookie(CSRF,csrfCookie(req,res),{httpOnly:false,secure:secure(req),maxAge:60*60*24*14})]);
      return sendJson(res,200,{user});
    }
    const record=users.byEmail(email);
    if(!record||!await passwordMatches(password,record.password_hash))throw Object.assign(new Error('Email or password is incorrect.'),{status:401});
    const user={id:record.id,email:record.email};setSession(req,res,user);return sendJson(res,200,{user});
  }
  if(req.method==='POST'&&pathname==='/api/auth/signout'){
    const token=parseCookies(req.headers.cookie)[ACCESS];if(token)users.deleteSession(token);clearCookies(res);return sendJson(res,200,{ok:true});
  }
  if(req.method==='POST'&&pathname==='/api/auth/forgot')return sendJson(res,501,{error:'This local account has no email recovery service. On this Mac, run npm run reset-password -- your@email.com.'});
  return null;
}
module.exports={route,currentUser,requireUser,requireCsrf};
