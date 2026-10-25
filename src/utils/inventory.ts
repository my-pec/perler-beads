/**
 * 豆库（库存）：每个色号还剩多少颗豆子。
 *
 * 为什么需要（对齐参考站 2.0 的信息架构）：
 *   参考站在进入「专心拼豆」（施工）之前会先做一次库存预检：
 *   本作品需要多少颗、涉及几种颜色、哪些颜色不够、缺多少；
 *   用户可以选择「扣减库存并开始」「不扣减直接开始」或取消。
 *   色板设置里还有一个「豆库」页签可以登记每个色号的库存。
 *
 * 数据只存在浏览器 localStorage（照片与库存都不出本机）。
 */

export type Inventory = Record<string, number>;

export const INVENTORY_STORAGE_KEY = 'perler-inventory';

/** 读取库存；脏数据一律丢掉 */
export function loadInventory(): Inventory {
  try {
    const raw = localStorage.getItem(INVENTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Inventory = {};
    for (const [hex, count] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^#[0-9a-f]{6}$/i.test(hex)) continue;
      const n = Math.floor(Number(count));
      if (!Number.isFinite(n) || n <= 0) continue;
      out[hex.toUpperCase()] = n;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveInventory(inventory: Inventory): void {
  try {
    const clean: Inventory = {};
    for (const [hex, count] of Object.entries(inventory)) {
      const n = Math.floor(Number(count) || 0);
      if (n > 0) clean[hex.toUpperCase()] = n;
    }
    localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* 隐私模式等场景下写不进去就算了，不影响出图 */
  }
}

export interface InventoryCheckItem {
  hex: string;
  /** 展示用的色号（如 C09 / A1） */
  displayKey: string;
  /** 本作品需要多少颗 */
  required: number;
  /** 库存还剩多少颗 */
  stock: number;
  /** 还缺多少颗 */
  deficit: number;
}

export interface InventoryCheckResult {
  sufficient: boolean;
  items: InventoryCheckItem[];
  totalRequired: number;
  totalDeficit: number;
  /** 库存里一个颜色都没有（用户压根没用豆库）→ 不必打扰 */
  tracked: boolean;
}

/**
 * 库存预检：把「本作品用量」和「豆库库存」对一遍。
 * @param required  hex → 需要多少颗
 */
export function checkInventory(
  required: Record<string, number>,
  inventory: Inventory,
  displayKeyOf?: (hex: string) => string
): InventoryCheckResult {
  const items: InventoryCheckItem[] = [];
  let totalRequired = 0;
  let totalDeficit = 0;

  for (const [hexRaw, needRaw] of Object.entries(required)) {
    const hex = hexRaw.toUpperCase();
    const need = Math.max(0, Math.floor(Number(needRaw) || 0));
    if (need <= 0) continue;
    const stock = Math.max(0, Math.floor(Number(inventory[hex]) || 0));
    const deficit = Math.max(0, need - stock);
    totalRequired += need;
    totalDeficit += deficit;
    items.push({
      hex,
      displayKey: displayKeyOf?.(hex) ?? hex,
      required: need,
      stock,
      deficit,
    });
  }

  items.sort((a, b) => b.deficit - a.deficit || b.required - a.required);

  return {
    sufficient: totalDeficit === 0,
    items,
    totalRequired,
    totalDeficit,
    tracked: Object.keys(inventory).length > 0,
  };
}

/** 扣减库存（不会扣成负数） */
export function deductInventory(inventory: Inventory, required: Record<string, number>): Inventory {
  const next: Inventory = { ...inventory };
  for (const [hexRaw, needRaw] of Object.entries(required)) {
    const hex = hexRaw.toUpperCase();
    const need = Math.max(0, Math.floor(Number(needRaw) || 0));
    if (need <= 0) continue;
    next[hex] = Math.max(0, Math.floor(Number(next[hex]) || 0) - need);
  }
  return next;
}

/** 库存总颗数 */
export function inventoryTotal(inventory: Inventory): number {
  return Object.values(inventory).reduce((sum, n) => sum + (Math.max(0, Number(n) || 0)), 0);
}
