import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bsz-'));
const child = spawn(CHROME, ['--headless=new','--disable-gpu','--remote-debugging-port=9335',`--user-data-dir=${profile}`,'--window-size=900,700','about:blank'], { stdio: 'ignore' });
let ws;
for (let i=0;i<50;i++){ try { const l=await (await fetch('http://127.0.0.1:9335/json/list')).json(); const p=l.find(t=>t.type==='page'); if(p){ws=p.webSocketDebuggerUrl;break;} } catch{} await sleep(300); }
const sock = new WebSocket(ws);
const events=[]; let id=0; const pend=new Map();
await new Promise((res,rej)=>{ sock.addEventListener('open',res); sock.addEventListener('error',rej); });
sock.addEventListener('message',(e)=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){const{ok,bad}=pend.get(m.id);pend.delete(m.id);m.error?bad(new Error(JSON.stringify(m.error))):ok(m.result);} else events.push(m);});
const send=(method,params={})=>new Promise((ok,bad)=>{const mid=++id;pend.set(mid,{ok,bad});sock.send(JSON.stringify({id:mid,method,params}));});
await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
await send('Page.navigate',{url:'https://pindou.showai.online/'});
await sleep(9000);
const r = await send('Runtime.evaluate',{expression:`JSON.stringify({
  resources: performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.includes('busuanzi')),
  hasContainer: !!document.querySelector('[id^=busuanzi_container]'),
  hasValue: !!document.querySelector('[id^=busuanzi_value]'),
  cookies: document.cookie
})`,returnByValue:true});
console.log('页面状态:', r.result.value);
const reqs = events.filter(e=>e.method==='Network.requestWillBeSent' && e.params.request.url.includes('busuanzi')).map(e=>e.params.request.url);
console.log('网络请求:', reqs.length? reqs : '(none)');
console.log('请求头:', JSON.stringify(events.filter(e=>e.method==='Network.requestWillBeSent' && e.params.request.url.includes('/busuanzi?')).map(e=>({url:e.params.request.url, referer:e.params.request.headers.Referer, ua:(e.params.request.headers['User-Agent']||'').slice(0,30)})), null, 1));
 const failed = events.filter(e=>e.method==='Network.loadingFailed' && e.params.type==='Script').map(e=>e.params.errorText);
console.log('响应状态:', JSON.stringify(events.filter(e=>e.method==='Network.responseReceived' && e.params.response.url.includes('busuanzi')).map(e=>e.params.response.status)));
 console.log('脚本加载失败:', failed.length? failed : '(none)');
sock.close(); child.kill(); await sleep(400);
try { fs.rmSync(profile,{recursive:true,force:true}); } catch {}
