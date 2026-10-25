import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'zpe-'));
const child=spawn(CHROME,['--headless=new','--disable-gpu','--hide-scrollbars','--remote-debugging-port=9339',`--user-data-dir=${profile}`,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
let ws;for(let i=0;i<60;i++){try{const l=await(await fetch('http://127.0.0.1:9339/json/list')).json();const p=l.find(t=>t.type==='page');if(p){ws=p.webSocketDebuggerUrl;break;}}catch{}await sleep(300);}
const sock=new WebSocket(ws);let id=0;const pend=new Map();
await new Promise((res,rej)=>{sock.addEventListener('open',res);sock.addEventListener('error',rej);});
sock.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const{ok,bad}=pend.get(m.id);pend.delete(m.id);m.error?bad(new Error(JSON.stringify(m.error))):ok(m.result);}});
const send=(m,p={})=>new Promise((ok,bad)=>{const mid=++id;pend.set(mid,{ok,bad});sock.send(JSON.stringify({id:mid,method:m,params:p}));});
const ev=async(x)=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value;
const shot=async(f)=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(f,Buffer.from(s.data,'base64'));};
await send('Page.enable');await send('Runtime.enable');
await send('Page.navigate',{url:'https://perlerbeads.zippland.com/'});
await sleep(12000);
console.log('链接:', JSON.stringify(await ev("Array.from(document.querySelectorAll('a')).map(a=>({t:a.textContent.trim().slice(0,16), href:a.getAttribute('href')}))")));
console.log('空白画布 存在:', await ev("!!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('空白画布'))"));
await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('空白画布'));if(b)b.click();return !!b})()");
await sleep(4000);
console.log('URL:', await ev('location.href'));
console.log('编辑器按钮:', JSON.stringify(await ev("Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim().slice(0,18)).filter(Boolean)")));
console.log('编辑器正文:', JSON.stringify((await ev('document.body.innerText')).slice(0,700)));
await shot('D:/git/my-project/zippland-perler-beads/verify/zpk-3-editor.png');
for (const label of ['工具','色板','图层','下载','更多操作']) {
  await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='${label}');if(b)b.click();return !!b})()`);
  await sleep(1800);
  console.log(`--- ${label} ---`);
  console.log(JSON.stringify((await ev('document.body.innerText')).slice(0,700)));
  const s=await send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(`D:/git/my-project/zippland-perler-beads/verify/zpk-panel-${label}.png`,Buffer.from(s.data,'base64'));
}
sock.close();child.kill();await sleep(400);
try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
