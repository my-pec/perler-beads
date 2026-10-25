import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'zpd-'));
const child=spawn(CHROME,['--headless=new','--disable-gpu','--hide-scrollbars','--remote-debugging-port=9341',`--user-data-dir=${profile}`,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
let ws;for(let i=0;i<60;i++){try{const l=await(await fetch('http://127.0.0.1:9341/json/list')).json();const p=l.find(t=>t.type==='page');if(p){ws=p.webSocketDebuggerUrl;break;}}catch{}await sleep(300);}
const sock=new WebSocket(ws);let id=0;const pend=new Map();
await new Promise((res,rej)=>{sock.addEventListener('open',res);sock.addEventListener('error',rej);});
sock.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const{ok,bad}=pend.get(m.id);pend.delete(m.id);m.error?bad(new Error(JSON.stringify(m.error))):ok(m.result);}});
const send=(m,p={})=>new Promise((ok,bad)=>{const mid=++id;pend.set(mid,{ok,bad});sock.send(JSON.stringify({id:mid,method:m,params:p}));});
const ev=async(x)=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value;
const shot=async(f)=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(f,Buffer.from(s.data,'base64'));};
const click=async(t)=>ev(`(()=>{const b=[...document.querySelectorAll('button,a')].find(x=>x.textContent.trim()==='${t}');if(b){b.click();return true}return false})()`);
await send('Page.enable');await send('Runtime.enable');
await send('Page.navigate',{url:'https://perlerbeads.zippland.com/'});
await sleep(11000);
await click('空白画布创建'); await sleep(1200); await click('1:1'); await sleep(2500);
const before=(await ev('document.body.innerText')).length;
for (const t of ['下载','分享','画布尺寸…']) {
  await click(t); await sleep(2000);
  const txt=await ev('document.body.innerText');
  console.log(`--- ${t}（正文 ${txt.length} 字）---`);
  console.log(JSON.stringify(txt.slice(-900)));
  console.log('弹层按钮:', JSON.stringify(await ev("Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(Boolean).slice(-14)")));
  await shot(`D:/git/my-project/zippland-perler-beads/verify/zpk-dlg-${t.replace('…','')}.png`);
  await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
  await sleep(800);
}
sock.close();child.kill();await sleep(400);
try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
