import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'zpe2-'));
const child=spawn(CHROME,['--headless=new','--disable-gpu','--hide-scrollbars','--remote-debugging-port=9340',`--user-data-dir=${profile}`,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
let ws;for(let i=0;i<60;i++){try{const l=await(await fetch('http://127.0.0.1:9340/json/list')).json();const p=l.find(t=>t.type==='page');if(p){ws=p.webSocketDebuggerUrl;break;}}catch{}await sleep(300);}
const sock=new WebSocket(ws);let id=0;const pend=new Map();
await new Promise((res,rej)=>{sock.addEventListener('open',res);sock.addEventListener('error',rej);});
sock.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const{ok,bad}=pend.get(m.id);pend.delete(m.id);m.error?bad(new Error(JSON.stringify(m.error))):ok(m.result);}});
const send=(m,p={})=>new Promise((ok,bad)=>{const mid=++id;pend.set(mid,{ok,bad});sock.send(JSON.stringify({id:mid,method:m,params:p}));});
const ev=async(x)=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value;
const shot=async(f)=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(f,Buffer.from(s.data,'base64'));};
const clickText=async(t)=>ev(`(()=>{const b=[...document.querySelectorAll('button,a')].find(x=>x.textContent.trim()==='${t}');if(b){b.click();return true}return false})()`);
await send('Page.enable');await send('Runtime.enable');
await send('Page.navigate',{url:'https://perlerbeads.zippland.com/'});
await sleep(11000);
await clickText('空白画布创建'); await sleep(1500);
await clickText('1:1'); await sleep(1500);
console.log('创建区按钮:', JSON.stringify(await ev("Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(Boolean)")));
console.log('创建区正文:', JSON.stringify((await ev('document.body.innerText')).slice(0,500)));
await shot('D:/git/my-project/zippland-perler-beads/verify/zpk-4-create.png');
// 尝试常见的确认按钮
for (const t of ['创建','创建画布','确定','开始']) { if (await clickText(t)) { console.log('点了', t); break; } }
await sleep(3500);
console.log('URL2:', await ev('location.href'));
console.log('编辑器按钮2:', JSON.stringify(await ev("Array.from(document.querySelectorAll('button')).map(b=>({t:b.textContent.trim().slice(0,20),pressed:b.getAttribute('aria-pressed')})).filter(x=>x.t)")));
console.log('编辑器正文2:', JSON.stringify((await ev('document.body.innerText')).slice(0,600)));
await shot('D:/git/my-project/zippland-perler-beads/verify/zpk-5-editor.png');
await send('Page.navigate',{url:'https://perlerbeads.zippland.com/gallery'});
await sleep(10000);
console.log('画廊正文:', JSON.stringify((await ev('document.body.innerText')).slice(0,700)));
await shot('D:/git/my-project/zippland-perler-beads/verify/zpk-6-gallery.png');
sock.close();child.kill();await sleep(400);
try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
