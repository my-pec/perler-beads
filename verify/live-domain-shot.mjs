/**
 * 线上同源代理的真实渲染验证：直接在 https://pindou-tuyang.pages.dev 上跑一遍
 * 「注册 → 上传图片 → 保存到云端 → 看列表」，并用 CDP 收集控制台/网络错误。
 * 只在本机验证用（verify/ 已 gitignore）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = (process.env.APP_BASE || 'https://pindou-tuyang.pages.dev/').replace(/\/?$/, '/');
const EMAIL = process.env.TEST_EMAIL || 'live_proxy_ui_2026@example.com';
const PASSWORD = 'live-proxy-123456';
const OUT_SAVE = process.env.OUT_SAVE || 'D:/git/my-project/zippland-perler-beads/verify/live-save.png';
const OUT_LIST = process.env.OUT_LIST || 'D:/git/my-project/zippland-perler-beads/verify/live-list.png';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensureUser() {
  const reg = await fetch(`${APP}api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD, displayName: '线上验证' }),
  });
  const body = await reg.json();
  if (body.token) return body.token;
  const login = await fetch(`${APP}api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const lb = await login.json();
  if (!lb.token) throw new Error('拿不到 token: ' + JSON.stringify({ reg: body, login: lb }));
  return lb.token;
}

function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qoder-chrome-live-'));
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--remote-debugging-port=9334',
      `--user-data-dir=${profile}`,
      '--window-size=1100,820',
      'about:blank',
    ],
    { stdio: 'ignore', detached: false }
  );
  return { child, profile };
}

async function waitForDebugger() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:9334/json/list');
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(300);
  }
  throw new Error('Chrome 调试端口没起来');
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    const events = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve: ok, reject: bad } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? bad(new Error(JSON.stringify(msg.error))) : ok(msg.result);
      } else if (msg.method) events.push(msg);
    });
    ws.addEventListener('open', () =>
      resolve({
        events,
        send(method, params = {}) {
          const mid = ++id;
          return new Promise((ok, bad) => {
            pending.set(mid, { resolve: ok, reject: bad });
            ws.send(JSON.stringify({ id: mid, method, params }));
          });
        },
        close: () => ws.close(),
      })
    );
    ws.addEventListener('error', reject);
  });
}

const token = await ensureUser();
const { child, profile } = launch();
try {
  const cdp = await connect(await waitForDebugger());
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

  await cdp.send('Page.navigate', { url: APP });
  await sleep(7000);

  await cdp.send('Runtime.evaluate', {
    expression: `localStorage.setItem('perler.auth.token', ${JSON.stringify(token)})`,
  });
  await cdp.send('Page.reload');
  // 等 React 真正水合（出现按钮）再操作，固定 sleep 在网络慢时会抢跑导致文件选择事件丢失
  for (let i = 0; i < 80; i++) {
    const r = await cdp.send('Runtime.evaluate', {
      expression: `document.querySelectorAll('button').length > 0`,
      returnByValue: true,
    });
    if (r.result?.value) break;
    await sleep(500);
  }
  await sleep(2000);

  // 账号状态：/api/auth/me 走同源代理，成功才说明链路通
  const me = await cdp.send('Runtime.evaluate', {
    expression: `fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + localStorage.getItem('perler.auth.token') } }).then(r => r.text())`,
    awaitPromise: true,
    returnByValue: true,
  });
  console.log('me:', String(me.result?.value).slice(0, 160));

  await cdp.send('DOM.enable');
  const doc = await cdp.send('DOM.getDocument', { depth: -1 });
  const picked = await cdp.send('DOM.querySelector', {
    nodeId: doc.root.nodeId,
    selector: 'input[type=file]',
  });
  await cdp.send('DOM.setFileInputFiles', {
    files: ['D:/git/my-project/zippland-perler-beads/verify/local-check-uploaded.png'],
    nodeId: picked.nodeId,
  });
  await sleep(10000);
  // 兜底：如果 10 秒还没出「保存到云端」，再等最多 20 秒
  for (let i = 0; i < 40; i++) {
    const r = await cdp.send('Runtime.evaluate', {
      expression: `document.body.innerText.includes('保存到云端')`,
      returnByValue: true,
    });
    if (r.result?.value) break;
    await sleep(500);
  }

  const openSave = await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '保存到云端');
      if (!b) return 'no-button';
      b.scrollIntoView({block:'center'});
      b.click();
      return 'clicked';
    })()`,
    returnByValue: true,
  });
  console.log('open save modal:', openSave.result?.value);
  await sleep(2500);

  const doSave = await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '保存');
      if (!b) return 'no-save-button';
      b.click();
      return 'clicked';
    })()`,
    returnByValue: true,
  });
  console.log('save:', doSave.result?.value);
  await sleep(4000);

  const savedShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT_SAVE, Buffer.from(savedShot.data, 'base64'));

  const modalText = await cdp.send('Runtime.evaluate', {
    expression: `(() => { const m = document.querySelector('[class*="fixed inset-0"]'); return m ? m.innerText.slice(0,300) : 'no modal'; })()`,
    returnByValue: true,
  });
  console.log('modal:', JSON.stringify(modalText.result?.value));
  const listShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT_LIST, Buffer.from(listShot.data, 'base64'));

  // 汇总控制台与网络错误
  const errors = cdp.events.filter((e) => {
    if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') return true;
    if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') return true;
    return false;
  }).map((e) =>
    e.method === 'Runtime.consoleAPICalled'
      ? e.params.args.map((a) => a.value ?? a.description ?? '').join(' ')
      : `${e.params.entry.text} ${e.params.entry.url || ''}`
  );
  const failed = cdp.events.filter(
    (e) => e.method === 'Network.loadingFailed' && !e.params.canceled
  ).map((e) => `${e.params.errorText} ${e.params.type}`);
  console.log('console errors:', errors.length ? errors : '(none)');
  console.log('network failures:', failed.length ? failed : '(none)');

  console.log('saved', OUT_SAVE, OUT_LIST);
  cdp.close();
} finally {
  child.kill();
  await sleep(500);
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}
