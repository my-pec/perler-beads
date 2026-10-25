import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP='http://127.0.0.1:3101/';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'wbs-'));
const child=spawn(CHROME,['--headless=new','--disable-gpu','--hide-scrollbars','--remote-debugging-port=9342',`--user-data-dir=${profile}`,'--window-size=1440,1000','about:blank'],{stdio:'ignore'});
let ws;for(let i=0;i<60;i++){try{const l=await(await fetch('http://127.0.0.1:9342/json/list')).json();const p=l.find(t=>t.type==='page');if(p){ws=p.webSocketDebuggerUrl;break;}}catch{}await sleep(300);}
const sock=new WebSocket(ws);const events=[];let id=0;const pend=new Map();
await new Promise((res,rej)=>{sock.addEventListener('open',res);sock.addEventListener('error',rej);});
sock.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const{ok,bad}=pend.get(m.id);pend.delete(m.id);m.error?bad(new Error(JSON.stringify(m.error))):ok(m.result);}else events.push(m);});
const send=(m,p={})=>new Promise((ok,bad)=>{const mid=++id;pend.set(mid,{ok,bad});sock.send(JSON.stringify({id:mid,method:m,params:p}));});
const ev=async(x)=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value;
const shot=async(f)=>{const s=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(f,Buffer.from(s.data,'base64'));};
const click=async(t)=>ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='${t}');if(b){b.click();return true}return false})()`);
await send('Page.enable');await send('Runtime.enable');await send('DOM.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
await send('Page.navigate',{url:APP});
for(let i=0;i<80;i++){if(await ev("document.documentElement.getAttribute('data-app-hydrated')==='true'&&document.querySelectorAll('button').length>3"))break;await sleep(500);}
await sleep(2000);
console.log('首页按钮:', JSON.stringify(await ev("Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(Boolean).slice(0,14)")));
console.log('首页正文:', JSON.stringify((await ev('document.body.innerText')).slice(0,300)));
await shot('D:/git/my-project/zippland-perler-beads/verify/wb-1-home.png');
const doc=await send('DOM.getDocument',{depth:-1});
const picked=await send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'input[type=file]'});
await send('DOM.setFileInputFiles',{files:['D:/git/my-project/zippland-perler-beads/verify/local-check-uploaded.png'],nodeId:picked.nodeId});
for(let i=0;i<60;i++){if(await ev("document.body.innerText.includes('去除杂色')"))break;await sleep(500);}
await sleep(2500);
console.log('工作台按钮:', JSON.stringify(await ev("Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(Boolean).slice(0,18)")));
await shot('D:/git/my-project/zippland-perler-beads/verify/wb-2-workbench.png');
for (const [label,file] of [['预览','wb-3-preview.png'],['拼豆','wb-4-beads.png'],['编辑','wb-5-edit.png']]) {
  console.log('点击', label, await click(label));
  await sleep(2500);
  await shot('D:/git/my-project/zippland-perler-beads/verify/'+file);
}
console.log('控制台错误:', JSON.stringify(events.filter(e=>e.method==='Runtime.exceptionThrown').map(e=>e.params.exceptionDetails.exception?.description||e.params.exceptionDetails.text).slice(0,3)));
// 手机视图
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
await send('Page.navigate',{url:APP});
await sleep(7000);
await shot('D:/git/my-project/zippland-perler-beads/verify/wb-6-mobile-home.png');
await send('DOM.enable');
const d2=await send('DOM.getDocument',{depth:-1});
const inp2=await send('DOM.querySelector',{nodeId:d2.root.nodeId,selector:'input[type=file]'});
await send('DOM.setFileInputFiles',{files:['D:/git/my-project/zippland-perler-beads/verify/local-check-uploaded.png'],nodeId:inp2.nodeId});
await sleep(9000);
await shot('D:/git/my-project/zippland-perler-beads/verify/wb-7-mobile-workbench.png');
sock.close();child.kill();await sleep(400);
try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
