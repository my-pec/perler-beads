import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'diag2-'));
const child = spawn(CHROME, ['--headless=new','--disable-gpu','--remote-debugging-port=9337',`--user-data-dir=${profile}`,'--window-size=1100,900','about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 50; i++) { try { const l = await (await fetch('http://127.0.0.1:9337/json/list')).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = p.webSocketDebuggerUrl; break; } } catch {} await sleep(300); }
const sock = new WebSocket(ws); const events = []; let id = 0; const pend = new Map();
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { ok, bad } = pend.get(m.id); pend.delete(m.id); m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result); } else events.push(m); });
const send = (method, params = {}) => new Promise((ok, bad) => { const mid = ++id; pend.set(mid, { ok, bad }); sock.send(JSON.stringify({ id: mid, method, params })); });
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.value;

await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Page.navigate', { url: 'https://pindou.showai.online/' });
const t0 = Date.now();
let hydrated = false;
for (let i = 0; i < 80; i++) {
  if (await evalJs("document.querySelectorAll('button').length > 0")) { hydrated = true; console.log('水合完成:', ((Date.now()-t0)/1000).toFixed(1) + 's'); break; }
  await sleep(500);
}
if (!hydrated) console.log('80 次轮询后仍未水合');
await sleep(2000);

await send('DOM.enable');
const doc = await send('DOM.getDocument', { depth: -1 });
const nodes = await send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
console.log('input 数量:', nodes.nodeIds.length);
await send('DOM.setFileInputFiles', { files: ['D:/git/my-project/zippland-perler-beads/verify/local-check-uploaded.png'], nodeId: nodes.nodeIds[0] });

let ok = false;
for (let i = 0; i < 60; i++) {
  if (await evalJs("document.body.innerText.includes('保存到云端')")) { ok = true; console.log('生成完成:', ((Date.now()-t0)/1000).toFixed(1) + 's'); break; }
  await sleep(500);
}
console.log('保存按钮出现:', ok);
console.log('页面按钮:', JSON.stringify(await evalJs("Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(Boolean).slice(0,10)")));
const errs = events.filter(e => e.method === 'Runtime.exceptionThrown').map(e => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);
console.log('未捕获异常:', errs.length ? errs.slice(0,3) : '(none)');
sock.close(); child.kill(); await sleep(400);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
