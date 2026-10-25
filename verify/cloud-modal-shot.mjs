/**
 * 用 headless Chrome + CDP 给「我的图纸」弹窗拍一张真实渲染的截图。
 * 只在本地验证用，放在 verify/ 下（该目录已 gitignore）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = 'http://127.0.0.1:3100/';
const API = 'http://127.0.0.1:8787';
const EMAIL = 'cloud_ui_2026@example.com';
const PASSWORD = 'cloud-ui-123456';
const OUT = 'D:/git/my-project/zippland-perler-beads/verify/cloud-modal.png';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login() {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const j = await res.json();
  if (!j.token) throw new Error('登录失败: ' + JSON.stringify(j));
  return j.token;
}

function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qoder-chrome-'));
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--remote-debugging-port=9333',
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
      const r = await fetch('http://127.0.0.1:9333/json/list');
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* 还没起来 */
    }
    await sleep(300);
  }
  throw new Error('Chrome 调试端口没起来');
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve: ok, reject: bad } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? bad(new Error(JSON.stringify(msg.error))) : ok(msg.result);
      }
    });
    ws.addEventListener('open', () =>
      resolve({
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

const token = await login();
const { child, profile } = launch();
try {
  const wsUrl = await waitForDebugger();
  const cdp = await connect(wsUrl);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Page.navigate', { url: APP });
  await sleep(7000);

  await cdp.send('Runtime.evaluate', {
    expression: `localStorage.setItem('perler.auth.token', ${JSON.stringify(token)})`,
  });
  await cdp.send('Page.reload');
  await sleep(9000);

  // 先塞一张图进去，生成网格（云端按钮只在有网格时出现）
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
  await sleep(9000);

  const clicked = await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '我的图纸');
      if (!b) return 'no-button';
      b.scrollIntoView({block:'center'});
      b.click();
      return 'clicked';
    })()`,
    returnByValue: true,
  });
  console.log('click:', clicked.result?.value);
  await sleep(3000);

  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('saved', OUT);

  const state = await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const m = document.querySelector('[class*="fixed inset-0"]');
      return m ? m.innerText.slice(0, 200) : 'no modal';
    })()`,
    returnByValue: true,
  });
  console.log('modal:', state.result?.value);

  cdp.close();
} finally {
  child.kill();
  await sleep(500);
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}
