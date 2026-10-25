import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'zpk-'));
const child = spawn(CHROME, ['--headless=new','--disable-gpu','--hide-scrollbars','--remote-debugging-port=9338',`--user-data-dir=${profile}`,'--window-size=1440,900','about:blank'], { stdio: 'ignore' });
let ws;
for (let i=0;i<60;i++){ try { const l=await (await fetch('http://127.0.0.1:9338/json/list')).json(); const p=l.find(t=>t.type==='page'); if(p){ws=p.webSocketDebuggerUrl;break;} } catch {} await sleep(300); }
const sock = new WebSocket(ws); let id=0; const pend=new Map();
await new Promise((res,rej)=>{ sock.addEventListener('open',res); sock.addEventListener('error',rej); });
sock.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){const{ok,bad}=pend.get(m.id);pend.delete(m.id);m.error?bad(new Error(JSON.stringify(m.error))):ok(m.result);}});
const send=(method,params={})=>new Promise((ok,bad)=>{const mid=++id;pend.set(mid,{ok,bad});sock.send(JSON.stringify({id:mid,method,params}));});
const ev=async(expr)=>(await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true})).result?.value;
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate',{url:'https://perlerbeads.zippland.com/'});
await sleep(12000);
console.log('TITLE:', await ev('document.title'));
console.log('TEXT:', JSON.stringify((await ev('document.body.innerText')).slice(0,1200)));
console.log('BUTTONS:', JSON.stringify(await ev("Array.from(document.querySelectorAll('button')).map(b=>({t:b.textContent.trim().slice(0,20), pressed:b.getAttribute('aria-pressed'), disabled:b.disabled})).filter(x=>x.t)")));
const shot1 = await send('Page.captureScreenshot',{format:'png'});
fs.writeFileSync('D:/git/my-project/zippland-perler-beads/verify/zpk-1-initial.png', Buffer.from(shot1.data,'base64'));
// 逐个点侧栏按钮，看面板内容
for (const label of ['工具','色板','图层','下载','更多操作']) {
  await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='${label}'); if(b) b.click(); return !!b; })()`);
  await sleep(1500);
  const t = await ev('document.body.innerText');
  console.log(`--- 点击 ${label} 后的正文 ---`);
  console.log(JSON.stringify(t.slice(0,900)));
}
const shot2 = await send('Page.captureScreenshot',{format:'png'});
fs.writeFileSync('D:/git/my-project/zippland-perler-beads/verify/zpk-2-toolbar.png', Buffer.from(shot2.data,'base64'));
sock.close(); child.kill(); await sleep(400);
try { fs.rmSync(profile,{recursive:true,force:true}); } catch {}
