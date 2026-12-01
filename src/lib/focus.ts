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

const LINE_Y = 56;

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
      zone: el.getAttribute("data-tv-zone") || "rails",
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

function getItems(root: ParentNode): FocusItem[] {
  const now = performance.now();
  // Hot remote path: reuse cache longer; only remeasure the focused node.
  if (cacheRoot === root && cacheItems.length && now - cacheStamp < 140) {
    if (focusedEl) {
      for (let i = 0; i < cacheItems.length; i++) {
        const item = cacheItems[i]!;
        if (item.el === focusedEl) {
          const rect = item.el.getBoundingClientRect();
          item.x = rect.left + rect.width / 2;
          item.y = rect.top + rect.height / 2;
          break;
        }
      }
    }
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

function scrollFocusedIntoView(el: HTMLElement): void {
  const railsViewport = el.closest<HTMLElement>("[data-rails-viewport]");
  // Y-slide rails: vertical position is owned by the slider — only nudge horizontally if needed.
  if (railsViewport?.classList.contains("rails-y-slide")) {
    const track = el.closest<HTMLElement>(".rail-track, .movie-rail-track");
    if (track && !track.classList.contains("rail-track-fit")) {
      const cardRect = el.getBoundingClientRect();
      const trackRect = track.getBoundingClientRect();
      if (cardRect.left < trackRect.left + 4 || cardRect.right > trackRect.right - 4) {
        const delta =
          cardRect.left - trackRect.left - (trackRect.width - cardRect.width) / 2;
        track.scrollLeft += delta;
      }
    }
    return;
  }

  if (railsViewport) {
    const rail = el.closest<HTMLElement>("section.rail");
    if (rail) {
      const railRect = rail.getBoundingClientRect();
      const viewRect = railsViewport.getBoundingClientRect();
      const nextTop = railsViewport.scrollTop + (railRect.top - viewRect.top) - 8;
      railsViewport.scrollTo({ top: Math.max(0, nextTop), behavior: "auto" });
    }
    const track = el.closest<HTMLElement>(".rail-track, .movie-rail-track");
    if (track) {
      const cardRect = el.getBoundingClientRect();
      const trackRect = track.getBoundingClientRect();
      if (cardRect.left < trackRect.left + 4 || cardRect.right > trackRect.right - 4) {
        const delta =
          cardRect.left - trackRect.left - (trackRect.width - cardRect.width) / 2;
        track.scrollLeft += delta;
      }
    }
    return;
  }
  el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
}

function applyFocused(el: HTMLElement, root: ParentNode = document): void {
  if (focusedEl === el && el.classList.contains(FOCUSED_CLASS)) {
    el.focus({ preventScroll: true });
    return;
  }
  // Prefer O(1) clear of previous focus over full-document querySelectorAll.
  if (focusedEl) {
    focusedEl.classList.remove(FOCUSED_CLASS);
    focusedEl.removeAttribute("aria-current");
  } else {
    clearFocusedClass(root);
  }
  focusedEl = el;
  el.classList.add(FOCUSED_CLASS);
  el.setAttribute("aria-current", "true");
  el.focus({ preventScroll: true });
  scrollFocusedIntoView(el);
  el.dispatchEvent(new Event("tv-focus", { bubbles: true }));
}

export function getFocusedElement(): HTMLElement | null {
  return focusedEl;
}

function zoneOf(item: FocusItem): string {
  return item.zone || "rails";
}

function inZone(items: FocusItem[], zone: string): FocusItem[] {
  return items.filter((i) => zoneOf(i) === zone);
}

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

function pickClosestY(peers: FocusItem[], targetY: number): FocusItem | null {
  if (!peers.length) return null;
  let best = peers[0]!;
  let bestDist = Math.abs(best.y - targetY);
  for (let i = 1; i < peers.length; i++) {
    const d = Math.abs(peers[i]!.y - targetY);
    if (d < bestDist) {
      best = peers[i]!;
      bestDist = d;
    }
  }
  return best;
}

function isSingleColumnZone(zone: string): boolean {
  return zone === "sidebar" || zone === "chrome" || zone === "modal";
}

/**
 * Strict vertical step inside one zone only (sidebar never leaks to rails).
 * Rails/grids: Down/Up jump to another row — never the next card in the same rail.
 */
function stepVerticalInZone(
  zoneItems: FocusItem[],
  from: FocusItem,
  direction: "up" | "down",
): FocusItem | null {
  const dir = direction === "down" ? 1 : -1;
  const zone = zoneOf(from);

  // Sidebar / chrome / modal: one column — step by visual Y order.
  if (isSingleColumnZone(zone)) {
    const byY = [...zoneItems].sort((a, b) => a.y - b.y || a.index - b.index);
    const at = byY.findIndex((i) => i.el === from.el);
    if (at >= 0) {
      const next = byY[at + dir];
      if (next) return next;
    }
    return null;
  }

  // Multi-row rails / grids: prefer DOM rail order (stable with Y-slide transforms).
  const rowMeta = new Map<string, { y: number; dom: number }>();
  for (const item of zoneItems) {
    const rail = item.el.closest<HTMLElement>("section.rail");
    const parent = rail?.parentElement;
    const dom =
      rail && parent ? Array.from(parent.children).indexOf(rail) : item.index;
    const prev = rowMeta.get(item.row);
    if (!prev) rowMeta.set(item.row, { y: item.y, dom });
    else {
      prev.y = Math.min(prev.y, item.y);
      prev.dom = Math.min(prev.dom, dom);
    }
  }
  const rowOrder = [...rowMeta.keys()].sort((a, b) => {
    const da = rowMeta.get(a)!;
    const db = rowMeta.get(b)!;
    return da.dom - db.dom || da.y - db.y || a.localeCompare(b);
  });

  const rowAt = rowOrder.indexOf(from.row);
  if (rowAt >= 0) {
    const targetRow = rowOrder[rowAt + dir];
    if (targetRow) {
      const peers = zoneItems
        .filter((i) => i.row === targetRow)
        .sort((a, b) => a.x - b.x || a.index - b.index);
      if (!peers.length) return null;
      return pickClosestX(peers, from.x);
    }
  }

  // Wrapped poster grid: several visual bands share one row id → step by band.
  const sameRow = zoneItems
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

  return null;
}

function spatialInZone(
  zoneItems: FocusItem[],
  from: FocusItem,
  direction: FocusDirection,
): FocusItem | null {
  let best: FocusItem | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of zoneItems) {
    if (candidate.el === from.el) continue;
    const dx = candidate.x - from.x;
    const dy = candidate.y - from.y;
    let valid = false;
    let primary = 0;
    let secondary = 0;

    if (direction === "left" && dx < -8) {
      valid = true;
      primary = Math.abs(dx);
      secondary = Math.abs(dy) * 3;
    } else if (direction === "right" && dx > 8) {
      valid = true;
      primary = Math.abs(dx);
      secondary = Math.abs(dy) * 3;
    } else if (direction === "up" && dy < -LINE_Y) {
      // Require a real vertical jump (skip same-rail horizontal peers).
      valid = true;
      primary = Math.abs(dy);
      secondary = Math.abs(dx) * 2.5;
    } else if (direction === "down" && dy > LINE_Y) {
      valid = true;
      primary = Math.abs(dy);
      secondary = Math.abs(dx) * 2.5;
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

/**
 * Zone rules (RTL: sidebar right, content left):
 * - modal: never leave until closed
 * - sidebar: UP/DOWN stay; LEFT → content; RIGHT stay
 * - content: UP/DOWN/LEFT stay; RIGHT → sidebar (only when no more peers)
 * Vertical moves never cross sidebar ↔ content.
 */
function resolveMove(
  items: FocusItem[],
  from: FocusItem,
  direction: FocusDirection,
): FocusItem | null {
  const zone = zoneOf(from);
  const sameZone = inZone(items, zone);
  const contentZones = items.filter((i) => {
    const z = zoneOf(i);
    return z !== "sidebar" && z !== "modal" && z !== "chrome";
  });
  const sidebar = inZone(items, "sidebar");
  const chrome = inZone(items, "chrome");

  // Modal + fullscreen TV player: trap focus until closed.
  if (zone === "modal" || zone === "player") {
    if (direction === "up" || direction === "down") {
      return (
        stepVerticalInZone(sameZone, from, direction) ||
        spatialInZone(sameZone, from, direction)
      );
    }
    const peers = linePeers(sameZone, from);
    const at = peers.findIndex((p) => p.el === from.el);
    if (at >= 0) {
      const step = direction === "right" ? 1 : -1;
      const along = peers[at + step];
      if (along) return along;
    }
    return spatialInZone(sameZone, from, direction);
  }

  if (zone === "sidebar") {
    if (direction === "up" || direction === "down") {
      return (
        stepVerticalInZone(sameZone, from, direction) ||
        spatialInZone(sameZone, from, direction)
      );
    }
    if (direction === "right") {
      return spatialInZone(sameZone, from, direction);
    }
    // LEFT → content (ignore modal/sidebar/chrome).
    if (contentZones.length) {
      return pickClosestY(contentZones, from.y) || contentZones[0]!;
    }
    return null;
  }

  // Catalog chrome (back + page up/down on physical left)
  if (zone === "chrome") {
    if (direction === "up" || direction === "down") {
      return (
        stepVerticalInZone(sameZone, from, direction) ||
        spatialInZone(sameZone, from, direction)
      );
    }
    if (direction === "left") {
      return spatialInZone(sameZone, from, direction);
    }
    // RIGHT → grid/content
    if (contentZones.length) {
      return pickClosestY(contentZones, from.y) || contentZones[0]!;
    }
    return null;
  }

  // Content / rails / detail
  const pool = sameZone.length ? sameZone : contentZones;

  if (direction === "up" || direction === "down") {
    const within =
      stepVerticalInZone(pool, from, direction) || spatialInZone(pool, from, direction);
    if (within) return within;

    // Detail actions ↔ similar rail (tv.movie.af style)
    if (zone === "detail" && direction === "down") {
      const rails = inZone(items, "rails");
      if (rails.length) return pickClosestX(rails, from.x) || rails[0]!;
    }
    if (zone === "rails" && direction === "up") {
      const detail = inZone(items, "detail");
      if (detail.length) {
        const byY = [...detail].sort((a, b) => b.y - a.y || a.index - b.index);
        return byY[0] || pickClosestY(detail, from.y);
      }
    }
    return null;
  }

  if (direction === "left" || direction === "right") {
    const peers = linePeers(pool, from);
    const at = peers.findIndex((p) => p.el === from.el);
    if (at >= 0) {
      const step = direction === "right" ? 1 : -1;
      const along = peers[at + step];
      if (along) return along;
    }

    // At left edge of grid → catalog chrome (back / pager)
    if (direction === "left" && chrome.length) {
      return pickClosestY(chrome, from.y) || chrome[0]!;
    }

    if (direction === "right" && sidebar.length) {
      return pickClosestY(sidebar, from.y) || sidebar[0]!;
    }

    return spatialInZone(pool, from, direction);
  }

  return null;
}

/**
 * Option + zone navigation with explicit .is-focused class.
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

  const next = resolveMove(items, currentItem, direction);
  if (next) {
    applyFocused(next.el, root);
    return next.el;
  }

  applyFocused(currentItem.el, root);
  return currentItem.el;
}

export function focusFirst(root: ParentNode = document): void {
  invalidateFocusCache();
  const items = getItems(root);
  const preferred =
    items.find((i) => i.el.getAttribute("data-tv-autofocus") === "1")?.el ||
    items.find((i) => i.zone !== "sidebar")?.el ||
    items[0]?.el;
  if (preferred) applyFocused(preferred, root);
}

export function focusElement(el: HTMLElement, root: ParentNode = document): void {
  invalidateFocusCache();
  applyFocused(el, root);
}
