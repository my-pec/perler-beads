/**
 * 豆库 + 库存预检 实机验证。
 *
 * 覆盖：
 *   ① 色彩卡片里有「豆库（N 颗）」入口，能打开豆库面板
 *   ② 豆库里给某个色号登记库存后，按钮上的总数会变
 *   ③ 进入「拼豆」模式前弹出库存预检：标题 / 不足颜色 / 三个动作
 *   ④ 「不扣减，直接开始」→ 直接进拼豆模式
 *   ⑤ 「确认扣减库存并开始」→ 库存真的被扣掉
 *   ⑥ 回归（审核发现）：编辑态 → 经预检进拼豆后点画布，必须标记摆放而不是画笔上色
 *      （旧闭包 Bug：确认/跳过回调依赖漏了 enterWorkspaceMode，isManualColoringMode 残留）
 *   ⑦ 控制台无异常
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = 9355;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-'));
const child = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1440,1000',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

let ws;
for (let i = 0; i < 60; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (page) {
      ws = page.webSocketDebuggerUrl;
      break;
    }
  } catch {}
  await sleep(300);
}
if (!ws) {
  console.error('连不上 Chrome 调试端口');
  child.kill();
  process.exit(1);
}

const sock = new WebSocket(ws);
const events = [];
let id = 0;
const pend = new Map();
await new Promise((res, rej) => {
  sock.addEventListener('open', res);
  sock.addEventListener('error', rej);
});
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const { ok, bad } = pend.get(m.id);
    pend.delete(m.id);
    m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result);
    return;
  }
  events.push(m);
});
const send = (method, params = {}) =>
  new Promise((ok, bad) => {
    const mid = ++id;
    pend.set(mid, { ok, bad });
    sock.send(JSON.stringify({ id: mid, method, params }));
  });
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (file) => {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(s.data, 'base64'));
};
const clickText = async (text, exact = false) =>
  ev(
    `(()=>{const list=[...document.querySelectorAll('button')];const b=list.find(x=>${exact ? `x.textContent.trim()==='${text}'` : `x.textContent.includes('${text}')`});if(!b)return false;b.scrollIntoView({block:'center'});b.click();return true})()`
  );

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: APP });
for (let i = 0; i < 80; i++) {
  if (await ev("document.documentElement.getAttribute('data-app-hydrated')==='true'&&document.querySelectorAll('button').length>3")) break;
  await sleep(500);
}
await sleep(1500);

// 1. 上传图片
const doc = await send('DOM.getDocument', { depth: -1 });
const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
for (let i = 0; i < 60; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
  await sleep(500);
}
await sleep(1500);

// 2. 打开豆库
const invBtn = await ev(
  `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('豆库'));if(!b)return null;b.scrollIntoView({block:'center'});return b.textContent.trim()})()`
);
console.log('豆库入口按钮：', invBtn);
console.log('点豆库：', await clickText('豆库'));
await sleep(900);
const panelUi = await ev(
  `(()=>{const t=document.body.innerText;const inputs=[...document.querySelectorAll('input[type=number]')];const hasSearch=[...document.querySelectorAll('input')].some(x=>(x.placeholder||'').includes('搜索色号'));return {有标题:t.includes('豆库'),有搜索:hasSearch,行数:inputs.length}})()`
);
console.log('豆库面板：', JSON.stringify(panelUi));
await shot(path.join(OUT_DIR, 'inventory-1-panel.png'));

// 3. 给第一个色号登记 7 颗
const setFirst = await ev(
  `(()=>{const i=[...document.querySelectorAll('input[type=number]')].find(x=>x.placeholder==='0');if(!i)return false;const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(i,'7');i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`
);
await sleep(600);
const afterSet = await ev(
  `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('豆库'));const inv=JSON.parse(localStorage.getItem('perler-inventory')||'{}');return {按钮:b?b.textContent.trim():null,库存:inv}})()`
);
console.log('登记 7 颗后：', JSON.stringify(afterSet));
await shot(path.join(OUT_DIR, 'inventory-2-set.png'));

// 4. 关掉豆库 → 点「拼豆」触发预检
await ev(
  `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='完成');if(b)b.click();return true})()`
);
await sleep(700);
console.log('点「拼豆」：', await clickText('拼豆', true));
await sleep(900);
const checkUi = await ev(
  `(()=>{const t=document.body.innerText;return {标题:t.includes('库存预检')||t.includes('库存充足'),需:t.includes('本作品共需'),不足区:t.includes('库存不足的颜色'),明细:t.includes('种颜色明细'),扣减:t.includes('扣减'),不扣减:t.includes('不扣减，直接开始'),取消:t.includes('取消')}})()`
);
console.log('库存预检弹窗：', JSON.stringify(checkUi));
await shot(path.join(OUT_DIR, 'inventory-3-check.png'));

// 5. 不扣减直接开始
console.log('点「不扣减，直接开始」：', await clickText('不扣减，直接开始'));
await sleep(900);
const inBeads = await ev(
  `(()=>({弹窗还在:document.body.innerText.includes('库存预检'),拼豆面板:document.body.innerText.includes('引导')||document.body.innerText.includes('摆放')}))()`
);
console.log('不扣减后：', JSON.stringify(inBeads));

// 6. 再进一次 → 扣减库存
await clickText('拼豆', true);
await sleep(800);
console.log('再次点「拼豆」：', await ev("document.body.innerText.includes('库存预检')||document.body.innerText.includes('库存充足')"));
// 库存足够时按钮叫「确认扣减库存并开始」，不足时叫「仍然扣减并开始」
console.log(
  '点「扣减…开始」：',
  await ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('扣减')&&x.textContent.includes('开始'));if(!b)return false;b.click();return b.textContent.trim()})()`
  )
);
await sleep(900);
const afterDeduct = await ev(
  `(()=>{const inv=JSON.parse(localStorage.getItem('perler-inventory')||'{}');return {库存:inv,弹窗还在:document.body.innerText.includes('库存预检')}})()`
);
console.log('扣减后库存：', JSON.stringify(afterDeduct));

// 7. 回归（2026-10-25 审核发现）：先进「编辑」态，再经预检进入拼豆——
//    点画布必须标记「已摆放」，不能落进编辑工具分支把图纸涂坏。
//    （旧闭包 Bug：handleInventoryConfirm/Skip 的 useCallback 依赖漏了
//    enterWorkspaceMode，确认后 isManualColoringMode 残留为 true。）
await clickText('编辑', true);
await sleep(900);
const inEdit = await ev(
  "document.body.innerText.includes('橡皮') && document.body.innerText.includes('选区')"
);
console.log('已进入编辑态：', inEdit);
await shot(path.join(OUT_DIR, 'inventory-4-editmode.png'));

// 重新登记一笔库存，保证「拼豆」会弹预检（上一步扣减后可能已归零）
console.log('点「豆库」：', await clickText('豆库'));
await sleep(900);
await ev(
  `(()=>{const i=[...document.querySelectorAll('input[type=number]')].find(x=>x.placeholder==='0');if(!i)return false;const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(i,'7');i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`
);
await sleep(500);
await ev(
  `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='完成');if(b)b.click();return true})()`
);
await sleep(700);

console.log('编辑态下点「拼豆」：', await clickText('拼豆', true));
await sleep(900);
const modalAgain = await ev("document.body.innerText.includes('库存预检')||document.body.innerText.includes('库存充足')");
if (modalAgain) {
  await ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='不扣减，直接开始');if(!b)return false;b.click();return true})()`
  );
  await sleep(900);
}
const inBeadsAfterSkip = await ev(
  `(()=>{return {预检还在:document.body.innerText.includes('库存预检'),拼豆面板:document.body.innerText.includes('拼豆进度'),编辑面板还在:document.body.innerText.includes('笔刷大小')}})()`
);
console.log('跳过后状态：', JSON.stringify(inBeadsAfterSkip));

// 点画布格子：修好后应标记摆放（总进度 0→1）；带着旧闭包则会画笔上色（进度不变）
const progressBefore = await ev(
  `(()=>{const m=document.body.innerText.match(/总进度\\s*(\\d+)\\/(\\d+)/);return m?Number(m[1]):null})()`
);
await ev(
  `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(!cv)return false;cv.scrollIntoView({block:'center'});return true})()`
);
await sleep(500);
let progressAfter = progressBefore;
for (const fy of [0.4, 0.5, 0.6, 0.35, 0.45]) {
  await ev(
    `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(!cv)return false;const r=cv.getBoundingClientRect();const cx=r.left+r.width*0.5, cy=Math.min(Math.max(r.top+r.height*${fy},10),window.innerHeight-10);cv.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:cx,clientY:cy}));return true})()`
  );
  await sleep(600);
  progressAfter = await ev(
    `(()=>{const m=document.body.innerText.match(/总进度\\s*(\\d+)\\/(\\d+)/);return m?Number(m[1]):null})()`
  );
  if (progressAfter !== null && progressBefore !== null && progressAfter > progressBefore) break;
}
console.log('摆放进度：', progressBefore, '→', progressAfter);
await shot(path.join(OUT_DIR, 'inventory-5-beads-after-edit.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const stockValue = Object.values(afterDeduct.库存 || {})[0];
const stockLeft = typeof stockValue === 'number' ? stockValue : 0;
const checks = {
  '豆库入口存在': !!invBtn,
  '豆库面板可开且有颜色行': panelUi.有标题 && panelUi.行数 > 10,
  '登记库存后按钮总数更新': /豆库（\s*[1-9]/.test(afterSet.按钮 || ''),
  '进入拼豆前弹库存预检': checkUi.标题 && checkUi.需 && checkUi.明细 && checkUi.不扣减,
  '不扣减可直接开始': !inBeads.弹窗还在,
  '确认后库存被扣减': stockLeft < 7 && !afterDeduct.弹窗还在,
  '编辑态可进入': inEdit,
  '编辑态经预检进拼豆后无编辑面板': inBeadsAfterSkip.拼豆面板 && !inBeadsAfterSkip.编辑面板还在 && !inBeadsAfterSkip.预检还在,
  '点画布标记摆放（不误触画笔）': progressBefore !== null && progressAfter !== null && progressAfter > progressBefore,
  '控制台无异常': errors.length === 0,
};
console.log('\n结论：');
for (const [k, v] of Object.entries(checks)) console.log('  ' + k + '：', v ? '✔' : '✖');

child.kill();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
