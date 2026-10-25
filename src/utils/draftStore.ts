/**
 * 本地草稿：把图纸存进浏览器的 IndexedDB，刷新页面不丢稿。
 *
 * 为什么存 IndexedDB 而不是 localStorage：
 *  - localStorage 同步写、容量小（5MB 左右），300×300 的图纸存不下；
 *  - IndexedDB 异步写、容量大，适合放整张图纸。
 *
 * 为什么复用云端那套网格格式（src/lib/project.ts 的 GridPayload）：
 *  - 颜色去重成调色板，格子只存整数下标，100×100 约 30KB、300×300 约 270KB；
 *  - 已经有成熟的校验与反序列化（deserializeGrid），不用再写一套。
 *
 * 约定：
 *  - 草稿只存在本机，不上传任何服务器；
 *  - 「没有作品」时不写也不删（避免空状态把旧草稿冲掉）；
 *  - 只有用户明确清空（回到首页）或主动开始新作品时才删除草稿。
 */

import type { GridPayload } from '../lib/project';

const DB_NAME = 'pindou-drafts';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_DOCS = 'documents';
const DRAFT_ID = 'draft';

/** 写入去抖：1 秒内的连续改动只落一次盘 */
const SAVE_DEBOUNCE_MS = 1000;
/** 打不开 IndexedDB（隐私模式等）时，多久判定为不可用 */
const OPEN_TIMEOUT_MS = 3000;

export interface DraftMeta {
  id: string;
  updatedAt: number;
  w: number;
  h: number;
  beadCount: number;
  colorCount: number;
  /** 网格内容指纹：内容没变就不重写草稿（时间戳保持不变） */
  signature?: string;
}

export interface DraftView {
  displayMode: string;
  selectedColorSystem: string;
  isManualColoringMode: boolean;
}

export interface DraftDocument {
  id: string;
  v: 1;
  updatedAt: number;
  grid: GridPayload;
  view: DraftView;
  /** 多图层模型（第三十三轮填充）；先占位，schema 一次到位免迁移 */
  layers: unknown[];
}

/** 用户点了「忽略本次」——存 sessionStorage：跨刷新保留，关标签页失效 */
const DECLINED_KEY = 'pindou:draft-restore-declined';

function hasIndexedDB(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDB()) return Promise.resolve(null);
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try {
      req = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => resolve(null), OPEN_TIMEOUT_MS);
    const done = (db: IDBDatabase | null) => {
      clearTimeout(timer);
      resolve(db);
    };
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_DOCS)) db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
    };
    req.onsuccess = () => done(req.result);
    req.onerror = () => done(null);
    req.onblocked = () => done(null);
  });
}

function tx<T>(
  db: IDBDatabase,
  store: string,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest
): Promise<T | null> {
  return new Promise((resolve) => {
    let request: IDBRequest;
    try {
      request = run(db.transaction(store, mode).objectStore(store));
    } catch {
      resolve(null);
      return;
    }
    request.onsuccess = () => resolve((request.result ?? null) as T | null);
    request.onerror = () => resolve(null);
  });
}

/** 只读草稿摘要（不拉大对象） */
export async function loadDraftMeta(): Promise<DraftMeta | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    return await tx<DraftMeta>(db, STORE_META, 'readonly', (s) => s.get(DRAFT_ID));
  } finally {
    db.close();
  }
}

/** 读取完整草稿 */
export async function loadDraft(): Promise<DraftDocument | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const doc = await tx<DraftDocument>(db, STORE_DOCS, 'readonly', (s) => s.get(DRAFT_ID));
    if (!doc || doc.v !== 1 || !doc.grid) return null;
    return doc;
  } finally {
    db.close();
  }
}

/**
 * 网格内容指纹（只看内容，不看时间）。
 *
 * 为什么要它：页面切后台 / 关闭前会强制 flush 一次草稿，如果不判断内容是否变，
 * 每次 flush 都会把草稿的 updatedAt 顶到新时间——用户点过「忽略本次」后，
 * 抑制标记（记的是旧时间戳）就失效了，刷新又会弹恢复框。
 * 内容一样就不重写，时间戳保持原样，抑制标记才不会白写。
 */
function gridSignature(doc: DraftDocument): string {
  const grid = doc.grid;
  let h = 2166136261;
  const cells = grid.cells;
  for (let i = 0; i < cells.length; i++) {
    h ^= cells[i] + 0x9e3779b9;
    h = Math.imul(h, 16777619);
  }
  let hc = 2166136261;
  for (let i = 0; i < grid.colors.length; i++) {
    hc ^= grid.colors[i].charCodeAt(0) + i;
    hc = Math.imul(hc, 16777619);
  }
  const view = `${doc.view?.displayMode || ''}|${doc.view?.selectedColorSystem || ''}|${
    doc.view?.isManualColoringMode ? 1 : 0
  }`;
  return `${grid.w}x${grid.h}:${cells.length}:${grid.colors.length}:${(h >>> 0).toString(36)}${(hc >>> 0).toString(
    36
  )}:${view}`;
}

/**
 * 写入草稿。配额超限先删再重试一次，仍失败就放弃（返回 false）。
 * 失败不影响出图，只是不再自动保存。
 *
 * 内容与已存草稿完全一致时直接跳过写入：updatedAt 保持不变，
 * 「忽略本次」的抑制标记才不会因为一次无意义的 flush 而失效。
 */
export async function saveDraft(doc: DraftDocument): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  try {
    const signature = gridSignature(doc);
    const oldMeta = await tx<DraftMeta>(db, STORE_META, 'readonly', (s) => s.get(DRAFT_ID));
    if (oldMeta && oldMeta.signature === signature) {
      // 内容没变：草稿已经是最新的，别动时间戳
      return true;
    }
    const ok = await tx<IDBValidKey>(db, STORE_DOCS, 'readwrite', (s) => s.put(doc));
    if (ok) {
      const meta: DraftMeta = {
        id: DRAFT_ID,
        updatedAt: doc.updatedAt,
        w: doc.grid.w,
        h: doc.grid.h,
        beadCount: doc.grid.cells.filter((c) => c >= 0).length,
        colorCount: doc.grid.colors.length,
        signature,
      };
      await tx(db, STORE_META, 'readwrite', (s) => s.put(meta));
      return true;
    }
    // 配额不够：清掉旧草稿再写一次
    await tx(db, STORE_DOCS, 'readwrite', (s) => s.delete(DRAFT_ID));
    await tx(db, STORE_META, 'readwrite', (s) => s.delete(DRAFT_ID));
    const retry = await tx<IDBValidKey>(db, STORE_DOCS, 'readwrite', (s) => s.put(doc));
    return !!retry;
  } catch {
    return false;
  } finally {
    db.close();
  }
}

/** 删除草稿（只有用户明确清空或主动开始新作品时才调用） */
export async function clearDraft(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await tx(db, STORE_DOCS, 'readwrite', (s) => s.delete(DRAFT_ID));
    await tx(db, STORE_META, 'readwrite', (s) => s.delete(DRAFT_ID));
  } finally {
    db.close();
  }
}

/* ---------------- 自动保存调度 ---------------- */

type DraftGetter = () => DraftDocument | null;

let pendingGetter: DraftGetter | null = null;
let timer: number | null = null;
let flushBound = false;

function bindFlushHooks() {
  if (flushBound || typeof window === 'undefined') return;
  flushBound = true;
  const flush = () => {
    void flushDraft();
  };
  // 页面被切到后台 / 关闭前强制落盘（unload 里 IndexedDB 写不可靠）
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);
}

/** 请求保存一次（内部去抖 1 秒） */
export function scheduleSave(getDoc: DraftGetter): void {
  if (typeof window === 'undefined') return;
  pendingGetter = getDoc;
  bindFlushHooks();
  if (timer !== null) return;
  timer = window.setTimeout(() => {
    timer = null;
    void flushDraft();
  }, SAVE_DEBOUNCE_MS);
}

/** 立刻把待保存的草稿写盘 */
export async function flushDraft(): Promise<void> {
  const getter = pendingGetter;
  pendingGetter = null;
  if (!getter) return;
  let doc: DraftDocument | null = null;
  try {
    doc = getter();
  } catch {
    return;
  }
  // 没有作品就不写（也不删）——避免空状态冲掉旧草稿
  if (!doc) return;
  const ok = await saveDraft(doc);
  if (!ok) {
    pendingGetter = null;
  }
}

/* ---------------- 恢复提示的会话级抑制 ---------------- */

/** 该份草稿是否已被用户「忽略」（本次浏览会话内） */
export function isRestoreDeclined(updatedAt: number): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(DECLINED_KEY) === String(updatedAt);
  } catch {
    return false;
  }
}

/** 标记「本次不再提示这份草稿」——只写标记，**不删草稿** */
export function markRestoreDeclined(updatedAt: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DECLINED_KEY, String(updatedAt));
  } catch {
    // sessionStorage 不可用时忽略
  }
}
