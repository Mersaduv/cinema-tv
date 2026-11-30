export type FocusDirection = "up" | "down" | "left" | "right";

export const FOCUSABLE_SELECTOR = "[data-tv-focusable]";
export const FOCUSED_CLASS = "is-focused";

export function isBackKey(event: KeyboardEvent): boolean {
  return (
    event.key === "Escape" ||
    event.key === "Back" ||
    event.key === "BrowserBack" ||
    event.key === "GoBack" ||
    event.key === "XF86Back" ||
    event.keyCode === 461 ||
    event.keyCode === 10009 ||
    event.keyCode === 8 ||
    event.keyCode === 27 ||
    event.keyCode === 4
  );
}

export function isActivateKey(event: KeyboardEvent): boolean {
  return event.key === "Enter" || event.key === " " || event.keyCode === 13 || event.keyCode === 32;
}

export function directionFromKey(event: KeyboardEvent): FocusDirection | null {
  switch (event.key) {
    case "ArrowUp":
      return "up";
    case "ArrowDown":
      return "down";
    case "ArrowLeft":
      return "left";
    case "ArrowRight":
      return "right";
    default:
      return null;
  }
}

type FocusItem = {
  el: HTMLElement;
  x: number;
  y: number;
  row: string;
  zone: string;
  index: number;
};

let cacheRoot: ParentNode | null = null;
let cacheItems: FocusItem[] = [];
let cacheStamp = 0;
let focusedEl: HTMLElement | null = null;

function isVisibleFast(el: HTMLElement): boolean {
  if (el.hasAttribute("disabled") || el.getAttribute("aria-hidden") === "true") {
    return false;
  }
  const style = el.style;
  if (style.display === "none" || style.visibility === "hidden") return false;
  return el.getClientRects().length > 0;
}

function buildCache(root: ParentNode): FocusItem[] {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  const items: FocusItem[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i]!;
    if (!isVisibleFast(el)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    items.push({
      el,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      row: el.getAttribute("data-tv-row") || `auto-${i}`,
      zone: el.getAttribute("data-tv-zone") || "",
      index: i,
    });
  }
  return items;
}

export function invalidateFocusCache(): void {
  cacheRoot = null;
  cacheItems = [];
  cacheStamp = 0;
}

function refreshGeometry(items: FocusItem[]): void {
  for (const item of items) {
    const rect = item.el.getBoundingClientRect();
    item.x = rect.left + rect.width / 2;
    item.y = rect.top + rect.height / 2;
  }
}

function getItems(root: ParentNode): FocusItem[] {
  const now = performance.now();
  if (cacheRoot === root && cacheItems.length && now - cacheStamp < 48) {
    refreshGeometry(cacheItems);
    return cacheItems;
  }
  cacheRoot = root;
  cacheItems = buildCache(root);
  cacheStamp = now;
  return cacheItems;
}

function clearFocusedClass(root: ParentNode = document): void {
  root.querySelectorAll(`.${FOCUSED_CLASS}`).forEach((node) => {
    node.classList.remove(FOCUSED_CLASS);
  });
}

function applyFocused(el: HTMLElement, root: ParentNode = document): void {
  if (focusedEl === el && el.classList.contains(FOCUSED_CLASS)) {
    el.focus({ preventScroll: true });
    return;
  }
  clearFocusedClass(root);
  focusedEl = el;
  el.classList.add(FOCUSED_CLASS);
  el.setAttribute("aria-current", "true");
  root.querySelectorAll(`${FOCUSABLE_SELECTOR}[aria-current="true"]`).forEach((node) => {
    if (node !== el) node.removeAttribute("aria-current");
  });
  el.focus({ preventScroll: true });
  // Instant scroll into view (vertical page + horizontal rail).
  el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
  el.dispatchEvent(new Event("tv-focus", { bubbles: true }));
}

export function getFocusedElement(): HTMLElement | null {
  return focusedEl;
}

const LINE_Y = 56;

/** Same logical row + same visual line (handles RTL rails + wrapped grids). */
function linePeers(items: FocusItem[], from: FocusItem): FocusItem[] {
  return items
    .filter((i) => i.row === from.row && Math.abs(i.y - from.y) < LINE_Y)
    .sort((a, b) => a.x - b.x || a.index - b.index);
}

function pickClosestX(peers: FocusItem[], targetX: number): FocusItem | null {
  if (!peers.length) return null;
  let best = peers[0]!;
  let bestDist = Math.abs(best.x - targetX);
  for (let i = 1; i < peers.length; i++) {
    const d = Math.abs(peers[i]!.x - targetX);
    if (d < bestDist) {
      best = peers[i]!;
      bestDist = d;
    }
  }
  return best;
}

/** Next/prev visual line — prefers named rail rows, then wrapped lines in a grid. */
function stepVertical(items: FocusItem[], from: FocusItem, direction: "up" | "down"): FocusItem | null {
  const dir = direction === "down" ? 1 : -1;
  const rowOrder: string[] = [];
  const rowY = new Map<string, number>();
  for (const item of items) {
    if (!rowY.has(item.row)) {
      rowY.set(item.row, item.y);
      rowOrder.push(item.row);
    } else {
      rowY.set(item.row, Math.min(rowY.get(item.row)!, item.y));
    }
  }
  rowOrder.sort((a, b) => (rowY.get(a) || 0) - (rowY.get(b) || 0));

  const rowAt = rowOrder.indexOf(from.row);
  if (rowAt >= 0) {
    const targetRow = rowOrder[rowAt + dir];
    if (targetRow) {
      const peers = items
        .filter((i) => i.row === targetRow)
        .sort((a, b) => a.x - b.x || a.index - b.index);
      // Prefer first visual line of that rail (top-most).
      const topY = Math.min(...peers.map((p) => p.y));
      const line = peers.filter((p) => Math.abs(p.y - topY) < LINE_Y);
      const hit = pickClosestX(line.length ? line : peers, from.x);
      if (hit) return hit;
    }
  }

  // Wrapped grid: stay in same row id, move to next Y band.
  const sameRow = items
    .filter((i) => i.row === from.row)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const bands: FocusItem[][] = [];
  for (const item of sameRow) {
    const last = bands[bands.length - 1];
    if (last && Math.abs(last[0]!.y - item.y) < LINE_Y) last.push(item);
    else bands.push([item]);
  }
  const bandAt = bands.findIndex((band) => band.some((i) => i.el === from.el));
  if (bandAt >= 0) {
    const targetBand = bands[bandAt + dir];
    if (targetBand) return pickClosestX(targetBand, from.x);
  }

  return spatialFallback(items, from, direction);
}

/**
 * Option-based navigation:
 * - left/right: adjacent option on the same visual line
 * - up/down: next rail / next grid line, keep column
 * Always paints .is-focused (TV browsers often skip :focus-visible).
 */
export function moveFocus(direction: FocusDirection, root: ParentNode = document): HTMLElement | null {
  const items = getItems(root);
  if (!items.length) return null;

  const active =
    (focusedEl && items.some((i) => i.el === focusedEl) && focusedEl) ||
    (document.activeElement instanceof HTMLElement &&
    items.some((i) => i.el === document.activeElement)
      ? (document.activeElement as HTMLElement)
      : null);

  const currentItem = active
    ? items.find((i) => i.el === active) || items[0]!
    : items[0]!;

  if (!active) {
    applyFocused(currentItem.el, root);
    return currentItem.el;
  }

  let next: FocusItem | null = null;

  if (direction === "left" || direction === "right") {
    const peers = linePeers(items, currentItem);
    const at = peers.findIndex((p) => p.el === currentItem.el);
    if (at >= 0) {
      const step = direction === "right" ? 1 : -1;
      next = peers[at + step] || null;
    }
    if (!next) next = spatialFallback(items, currentItem, direction);
  } else {
    next = stepVertical(items, currentItem, direction);
  }

  if (next) {
    applyFocused(next.el, root);
    return next.el;
  }

  applyFocused(currentItem.el, root);
  return currentItem.el;
}

function spatialFallback(
  items: FocusItem[],
  from: FocusItem,
  direction: FocusDirection,
): FocusItem | null {
  let best: FocusItem | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of items) {
    if (candidate.el === from.el) continue;
    const dx = candidate.x - from.x;
    const dy = candidate.y - from.y;
    let valid = false;
    let primary = 0;
    let secondary = 0;

    if (direction === "left" && dx < -12) {
      valid = true;
      primary = Math.abs(dx);
      secondary = Math.abs(dy) * 3;
    } else if (direction === "right" && dx > 12) {
      valid = true;
      primary = Math.abs(dx);
      secondary = Math.abs(dy) * 3;
    } else if (direction === "up" && dy < -12) {
      valid = true;
      primary = Math.abs(dy);
      secondary = Math.abs(dx) * 2;
    } else if (direction === "down" && dy > 12) {
      valid = true;
      primary = Math.abs(dy);
      secondary = Math.abs(dx) * 2;
    }

    if (!valid) continue;
    const score = primary + secondary;
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

export function focusFirst(root: ParentNode = document): void {
  invalidateFocusCache();
  const items = getItems(root);
  const preferred =
    items.find((i) => i.el.getAttribute("data-tv-autofocus") === "1")?.el ||
    items[0]?.el;
  if (preferred) applyFocused(preferred, root);
}

export function focusElement(el: HTMLElement, root: ParentNode = document): void {
  invalidateFocusCache();
  applyFocused(el, root);
}
