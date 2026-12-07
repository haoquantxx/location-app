const readline = require('node:readline');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const users = require('../db/repositories/users');
const { db } = require('../db/client');

function hidden(prompt) {
  return new Promise((resolve,reject)=>{
    const input=process.stdin;
    if(!input.isTTY){reject(new Error('Run this command in an interactive terminal.'));return;}
    readline.emitKeypressEvents(input);
    input.setRawMode(true);input.resume();process.stdout.write(prompt);
    let value='';
    const cleanup=()=>{input.setRawMode(false);input.off('keypress',onKey);process.stdout.write('\n');};
    const onKey=(char,key)=>{
      if(key.ctrl&&key.name==='c'){cleanup();reject(new Error('Cancelled.'));return;}
      if(key.name==='return'){cleanup();resolve(value);return;}
      if(key.name==='backspace'){value=value.slice(0,-1);process.stdout.write('\b \b');return;}
      if(!key.ctrl&&!key.meta&&char){value+=char;process.stdout.write('•');}
    };
    input.on('keypress',onKey);
  });
}

async function main(){
  const email=String(process.argv[2]||'').trim().toLowerCase();
  if(!/^\S+@\S+\.\S+$/.test(email))throw new Error('Usage: npm run reset-password -- account@example.com');
  const user=users.byEmail(email);if(!user)throw new Error(`No local account found for ${email}.`);
  const first=await hidden('New password (8+ characters): ');
  if(first.length<8||Buffer.byteLength(first,'utf8')>72)throw new Error('Use a password between 8 and 72 UTF-8 bytes.');
  const second=await hidden('Repeat new password: ');
  if(first!==second)throw new Error('Passwords do not match.');
  const salt=crypto.randomBytes(16).toString('hex');
  const hash=`scrypt$${salt}$${(await scrypt(first,salt,64)).toString('hex')}`;
  users.changePassword(email,hash);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
  process.stdout.write(`Password reset for ${email}. Existing sessions have been signed out.\n`);
}
main().catch(error=>{process.stderr.write(`${error.message}\n`);process.exitCode=1;});
