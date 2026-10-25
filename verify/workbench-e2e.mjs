import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP='http://127.0.0.1:3101/';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const email=`wb_${Date.now()}@example.com`;
const reg=await fetch(APP+'api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'wb-test-123456',displayName:'工作台测试'})});
const rb=await reg.json();
if(!rb.token) throw new Error('注册失败: '+JSON.stringify(rb));
const token=rb.token;
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'wbe-'));
const child=spawn(CHROME,['--headless=new','--disable-gpu','--hide-scrollbars','--remote-debugging-port=9345',`--user-data-dir=${profile}`,'--window-size=1440,1000','about:blank'],{stdio:'ignore'});
let ws;for(let i=0;i<60;i++){try{const l=await(await fetch('http://127.0.0.1:9345/json/list')).json();const p=l.find(t=>t.type==='page');if(p){ws=p.webSocketDebuggerUrl;break;}}catch{}await sleep(300);}
const sock=new WebSocket(ws);const events=[];let id=0;const pend=new Map();
await new Promise((res,rej)=>{sock.addEventListener('open',res);sock.addEventListener('error',rej);});
sock.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const{ok,bad}=pend.get(m.id);pend.delete(m.id);m.error?bad(new Error(JSON.stringify(m.error))):ok(m.result);}else events.push(m);});
const send=(m,p={})=>new Promise((ok,bad)=>{const mid=++id;pend.set(mid,{ok,bad});sock.send(JSON.stringify({id:mid,method:m,params:p}));});
const ev=async(x)=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value;
const shot=async(f)=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(f,Buffer.from(s.data,'base64'));};
const clickText=async(t)=>ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='${t}');if(b){b.click();return true}return false})()`);
const clickIncludes=async(t)=>ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('${t}'));if(b){b.click();return true}return false})()`);
await send('Page.enable');await send('Runtime.enable');await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
await send('Page.navigate',{url:APP});
await sleep(7000);
await ev(`localStorage.setItem('perler.auth.token', ${JSON.stringify(token)})`);
await send('Page.reload');
for(let i=0;i<60;i++){if(await ev("document.documentElement.getAttribute('data-app-hydrated')==='true'&&document.querySelectorAll('button').length>3"))break;await sleep(500);}
await sleep(1500);
const d=await send('DOM.getDocument',{depth:-1});
const inp=await send('DOM.querySelector',{nodeId:d.root.nodeId,selector:'input[type=file]'});
await send('DOM.setFileInputFiles',{files:['D:/git/my-project/zippland-perler-beads/verify/local-check-uploaded.png'],nodeId:inp.nodeId});
for(let i=0;i<60;i++){if(await ev("document.body.innerText.includes('去除杂色')"))break;await sleep(500);}
await sleep(2000);
console.log('1) 出图完成:', await ev("document.body.innerText.includes('去除杂色')"));
console.log('2) 云端入口文案:', await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('保存到云端'));return b?b.textContent.trim():'nf'})()"));
await clickIncludes('保存到云端'); await sleep(2000);
console.log('3) 保存弹窗:', await ev("document.body.innerText.includes('保存到云端') && !!document.querySelector('[class*=fixed]')"));
console.log('   点保存:', await clickText('保存'));
for(let i=0;i<40;i++){if(await ev("document.body.innerText.includes('已保存到云端')"))break;await sleep(500);}
console.log('4) 保存结果:', await ev("document.body.innerText.includes('已保存到云端')"));
console.log('   列表条目:', await ev("document.body.innerText.includes('拼豆图纸')"));
await shot('D:/git/my-project/zippland-perler-beads/verify/wb-8-cloud.png');
await ev("document.querySelector('[class*=fixed] button[aria-label]')?.click()");
await sleep(800);
await clickText('下载拼豆图纸'); await sleep(2000);
console.log('5) 下载设置弹窗:', await ev("document.body.innerText.includes('下载图纸设置') || document.body.innerText.includes('网格线')"));
await shot('D:/git/my-project/zippland-perler-beads/verify/wb-9-download.png');
await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
await sleep(600);
await clickText('预览'); await sleep(1500);
await shot('D:/git/my-project/zippland-perler-beads/verify/wb-10-preview2.png');
console.log('6) 控制台错误:', JSON.stringify(events.filter(e=>e.method==='Runtime.exceptionThrown').map(e=>e.params.exceptionDetails.exception?.description||e.params.exceptionDetails.text).slice(0,3)));
sock.close();child.kill();await sleep(400);
try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
