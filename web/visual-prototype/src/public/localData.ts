/**
 * TJ-029.2 P1: 统一清除本机资料。
 *
 * 本表登记可清除的出生档案与用户偏好（初版 Line A 2026-11-16 核查）：
 * 只有出生资料档案含个人身份信息，其余为偏好。AI 限流匿名标识不在本次范围。
 * 此前只有出生资料可单独清除，没有一键清除全部的入口，合盘页甚至
 * 没有任何清除按钮。本模块是唯一的清除入口登记处。
 */

export const LOCAL_DATA_KEYS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "tianji.profile.birth.v1", label: "出生资料档案" },
  { key: "tianji.scenario.target-year.v1", label: "目标年份" },
  { key: "tianji.product.favorite", label: "收藏偏好" },
  { key: "tianji.product.tool-bookmarks.v1", label: "常用工具收藏" },
  { key: "tianji.prototype.music", label: "音乐偏好" },
  { key: "tianji.theme", label: "主题偏好" },
  { key: "tianji.dual-layer-mode", label: "解读模式偏好" },
];

/** 当前实际保存在本机的资料类别（按登记顺序）。 */
export function presentLocalDataLabels(): string[] {
  const labels: string[] = [];
  for (const { key, label } of LOCAL_DATA_KEYS) {
    try {
      if (localStorage.getItem(key) !== null) labels.push(label);
    } catch {
      // 存储不可用时按“无”处理
    }
  }
  return labels;
}

/**
 * 清除全部登记键；返回实际被清除的类别。
 * 只删登记的键，不碰其他站点的存储。best-effort：单个键失败不中断其余。
 */
export function clearAllLocalData(): string[] {
  const cleared: string[] = [];
  for (const { key, label } of LOCAL_DATA_KEYS) {
    try {
      if (localStorage.getItem(key) !== null) {
        localStorage.removeItem(key);
        cleared.push(label);
      }
    } catch {
      // best-effort
    }
  }
  return cleared;
}

/**
 * 跨标签页同步：其他标签页删除任一登记键时触发。
 * storage 事件只在其他文档触发，当前标签页清除时不会自触发。
 * 出生资料键在登记键之内，因此出生资料清除与全部清除都走同一监听。
 */
export function onLocalDataCleared(callback: () => void): () => void {
  const keys = new Set(LOCAL_DATA_KEYS.map((item) => item.key));
  const handler = (event: StorageEvent) => {
    if (event.key && keys.has(event.key) && event.newValue === null) {
      callback();
    }
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}
