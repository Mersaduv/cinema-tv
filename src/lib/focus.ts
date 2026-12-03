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
  if (el.hidden || el.closest("[hidden]")) return false;
  const style = el.style;
  if (style.display === "none" || style.visibility === "hidden") return false;
  return el.getClientRects().length > 0;
}

/**
 * Topmost open modal/sheet/player owns focus exclusively.
 * Background rails/sidebar must not receive remote focus while it is open.
 */
export function getActiveOverlay(): HTMLElement | null {
  const overlays = document.querySelectorAll<HTMLElement>(".modal-overlay");
  for (let i = overlays.length - 1; i >= 0; i--) {
    const overlay = overlays[i]!;
    if (!overlay.isConnected || overlay.hidden) continue;
    if (!isVisibleFast(overlay)) continue;
    return overlay;
  }
  return null;
}

function resolveScope(root: ParentNode): ParentNode {
  // Callers that already pass an overlay keep that scope.
  if (root instanceof HTMLElement && root.classList.contains("modal-overlay")) {
    return root;
  }
  if (root !== document && root !== document.body) {
    const overlay = getActiveOverlay();
    return overlay || root;
  }
  return getActiveOverlay() || root;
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

function refreshGeometry(items: FocusItem[]): void {
  for (const item of items) {
    const rect = item.el.getBoundingClientRect();
    item.x = rect.left + rect.width / 2;
    item.y = rect.top + rect.height / 2;
  }
}

function getItems(root: ParentNode): FocusItem[] {
  const scope = resolveScope(root);
  const now = performance.now();
  // Reuse node list briefly, but ALWAYS refresh geometry — stale coords break detail-back.
  if (cacheRoot === scope && cacheItems.length && now - cacheStamp < 120) {
    // Drop nodes that disappeared / hid since last build.
    cacheItems = cacheItems.filter((item) => item.el.isConnected && isVisibleFast(item.el));
    if (cacheItems.length) {
      refreshGeometry(cacheItems);
      return cacheItems;
    }
  }
  cacheRoot = scope;
  cacheItems = buildCache(scope);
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

  // Detail panels (اطلاعات بیشتر / فصل‌ها / مشابه): keep focused cards fully visible.
  const tvMain = el.closest<HTMLElement>(".tv-main");
  if (tvMain && el.closest(".detail-info-view, .detail-seasons-view, .detail-page")) {
    const similarRail = el.closest<HTMLElement>(".detail-similar");
    const similarCard = el.closest<HTMLElement>(
      ".detail-similar .poster-card, .detail-similar .movie-rail-slide",
    );
    // Prefer bringing the whole similar section into view (title + full posters).
    const target = similarRail || similarCard || el;
    const elRect = target.getBoundingClientRect();
    const mainRect = tvMain.getBoundingClientRect();
    const padTop = similarRail || similarCard ? 16 : 24;
    const padBottom = similarRail || similarCard ? 72 : 24;
    if (elRect.bottom > mainRect.bottom - padBottom) {
      tvMain.scrollTop += elRect.bottom - mainRect.bottom + padBottom;
    }
    const after = target.getBoundingClientRect();
    if (after.top < mainRect.top + padTop) {
      tvMain.scrollTop += after.top - mainRect.top - padTop;
    }
    // Second pass: ensure the focused poster itself isn't clipped after section scroll.
    if (similarCard && similarCard !== target) {
      const cardRect = similarCard.getBoundingClientRect();
      if (cardRect.bottom > mainRect.bottom - 48) {
        tvMain.scrollTop += cardRect.bottom - mainRect.bottom + 48;
      }
      if (cardRect.top < mainRect.top + 12) {
        tvMain.scrollTop += cardRect.top - mainRect.top - 12;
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

/** Top-most detail action (پخش) — preferred landing from back button Down. */
function pickTopDetailAction(detail: FocusItem[]): FocusItem | null {
  if (!detail.length) return null;
  const preferred = detail.find(
    (i) =>
      i.el.getAttribute("data-detail-action") === "play" ||
      i.el.getAttribute("data-tv-autofocus") === "1",
  );
  if (preferred) return preferred;
  const byY = [...detail].sort((a, b) => a.y - b.y || a.index - b.index);
  return byY[0] || null;
}

/** Bottom-most detail control before rails (last action or chevron). */
function pickBottomDetailAction(detail: FocusItem[]): FocusItem | null {
  if (!detail.length) return null;
  const byY = [...detail].sort((a, b) => b.y - a.y || a.index - b.index);
  return byY[0] || null;
}

function isSingleColumnZone(zone: string): boolean {
  return (
    zone === "sidebar" ||
    zone === "chrome" ||
    zone === "modal" ||
    zone === "detail-back"
  );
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

  // Sidebar / chrome / modal / detail-back: step by visual Y order.
  if (isSingleColumnZone(zone)) {
    const byY = [...zoneItems].sort((a, b) => a.y - b.y || a.index - b.index);
    const at = byY.findIndex((i) => i.el === from.el);
    if (at >= 0) {
      const next = byY[at + dir];
      if (next) return next;
    }
    return null;
  }

  // Detail action stack: prefer DOM / row order with stable Y bands.
  if (zone === "detail") {
    const byY = [...zoneItems].sort((a, b) => a.y - b.y || a.index - b.index);
    // Collapse near-duplicate Y into bands, then step band-by-band.
    const bands: FocusItem[][] = [];
    for (const item of byY) {
      const last = bands[bands.length - 1];
      if (last && Math.abs(last[0]!.y - item.y) < LINE_Y) last.push(item);
      else bands.push([item]);
    }
    const bandAt = bands.findIndex((band) => band.some((i) => i.el === from.el));
    if (bandAt >= 0) {
      const target = bands[bandAt + dir];
      if (target) return pickClosestX(target, from.x) || target[0]!;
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
 * - modal / player: never leave until closed
 * - detail-back: Up stays; Down → detail actions (پخش)
 * - detail: Up past top → detail-back; Down past bottom → similar rails
 * - sidebar: UP/DOWN stay; LEFT → content; RIGHT stay
 * - content: RIGHT → sidebar only when no more peers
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
    return (
      z !== "sidebar" &&
      z !== "modal" &&
      z !== "chrome" &&
      z !== "detail-back" &&
      z !== "player" &&
      z !== "search-kb" &&
      z !== "search-filters" &&
      z !== "search-filter-opts" &&
      z !== "search-results"
    );
  });
  const sidebar = inZone(items, "sidebar");
  const chrome = inZone(items, "chrome");
  const detailBack = inZone(items, "detail-back");
  const detail = inZone(items, "detail");
  const rails = inZone(items, "rails");
  const searchKb = inZone(items, "search-kb");
  const searchFilters = inZone(items, "search-filters");
  const searchFilterOpts = inZone(items, "search-filter-opts");
  const searchResults = inZone(items, "search-results");
  const searchMain = [...searchFilters, ...searchFilterOpts, ...searchResults];

  // Modal + fullscreen TV player: trap focus until closed.
  if (zone === "modal" || zone === "player") {
    const row = from.row || from.el.getAttribute("data-tv-row") || "";
    const settingsRows = sameZone.filter((i) => {
      const r = i.row || i.el.getAttribute("data-tv-row") || "";
      return r === "player-settings" || r === "player-settings-sub" || r === "player-settings-head";
    });
    const inSettings = row.startsWith("player-settings");
    const controls = sameZone.filter(
      (i) => (i.row || i.el.getAttribute("data-tv-row") || "") === "player-controls",
    );
    const seek = sameZone.filter(
      (i) => (i.row || i.el.getAttribute("data-tv-row") || "") === "player-seek",
    );
    const top = sameZone.filter(
      (i) => (i.row || i.el.getAttribute("data-tv-row") || "") === "player-top",
    );
    const center = sameZone.filter(
      (i) => (i.row || i.el.getAttribute("data-tv-row") || "") === "player-center",
    );
    const next = sameZone.filter(
      (i) => (i.row || i.el.getAttribute("data-tv-row") || "") === "player-next",
    );

    // Settings panel: vertical list only; Left opens/backs via PlayerScreen key handlers.
    if (inSettings && settingsRows.length) {
      const ordered = [...settingsRows].sort((a, b) => a.y - b.y || a.index - b.index);
      const at = ordered.findIndex((i) => i.el === from.el);
      if (direction === "up") {
        if (at > 0) return ordered[at - 1]!;
        return ordered[0] || null;
      }
      if (direction === "down") {
        if (at >= 0 && at < ordered.length - 1) return ordered[at + 1]!;
        // Leave settings downward onto the gear / control row.
        const gear =
          controls.find((c) => c.el.hasAttribute("data-player-settings-btn")) ||
          pickClosestX(controls, from.x);
        return gear || null;
      }
      if (direction === "left" || direction === "right") {
        // Keep focus inside the settings column (no accidental jump to fullscreen).
        return null;
      }
    }

    if (direction === "up" || direction === "down") {
      if (row === "player-controls" && direction === "up") {
        if (settingsRows.length) {
          return (
            pickClosestY(settingsRows, from.y) || settingsRows[settingsRows.length - 1]!
          );
        }
        if (seek.length) return seek[0]!;
        if (center.length) return center[0]!;
        if (top.length) return top[0]!;
      }
      if (row === "player-seek" && direction === "up") {
        if (center.length) return center[0]!;
        if (top.length) return top[0]!;
      }
      if (row === "player-seek" && direction === "down") {
        return pickClosestX(controls, from.x) || controls[0] || null;
      }
      if (row === "player-top" && direction === "down") {
        if (center.length) return center[0]!;
        if (seek.length) return seek[0]!;
        return pickClosestX(controls, from.x) || controls[0] || null;
      }
      if (row === "player-center" && direction === "down") {
        if (seek.length) return seek[0]!;
        return pickClosestX(controls, from.x) || controls[0] || null;
      }
      if (row === "player-center" && direction === "up") {
        return top[0] || null;
      }
      if (row === "player-next") {
        const within = stepVerticalInZone(next, from, direction);
        if (within) return within;
        if (direction === "down") return pickClosestX(controls, from.x) || controls[0] || null;
        if (direction === "up") return seek[0] || top[0] || null;
      }
      return (
        stepVerticalInZone(sameZone, from, direction) ||
        spatialInZone(sameZone, from, direction)
      );
    }

    // Horizontal: stay on the same visual control row (physical left/right).
    const pool =
      row === "player-controls"
        ? controls
        : row === "player-next"
          ? next
          : linePeers(sameZone, from);
    const visual = [...pool].sort((a, b) => a.x - b.x || a.index - b.index);
    const at = visual.findIndex((p) => p.el === from.el);
    if (at >= 0) {
      const step = direction === "right" ? 1 : -1;
      const along = visual[at + step];
      if (along) return along;
    }
    return null;
  }

  // Detail back button (top-left): stays put; Down lands on first detail control.
  if (zone === "detail-back") {
    if (direction === "down") {
      return pickTopDetailAction(detail) || pickClosestY(detail, from.y);
    }
    // Up / Left / Right: stay on back so it never "walks" across the stage.
    return null;
  }

  // Detail actions / cast / info meta
  if (zone === "detail") {
    if (direction === "up" || direction === "down") {
      const within =
        stepVerticalInZone(sameZone, from, direction) ||
        spatialInZone(sameZone, from, direction);
      if (within) return within;

      if (direction === "up" && detailBack.length) {
        return detailBack[0]!;
      }
      if (direction === "down" && rails.length) {
        return pickClosestX(rails, from.x) || rails[0]!;
      }
      return null;
    }

    // Horizontal inside detail (e.g. cast / meta row).
    const peers = linePeers(sameZone, from);
    const at = peers.findIndex((p) => p.el === from.el);
    if (at >= 0) {
      const step = direction === "right" ? 1 : -1;
      const along = peers[at + step];
      if (along) return along;
    }
    const spatial = spatialInZone(sameZone, from, direction);
    if (spatial) return spatial;

    // Only jump to back from the first column of a row (physical left edge).
    if (direction === "left" && detailBack.length) {
      const rowPeers = sameZone
        .filter((i) => i.row === from.row)
        .sort((a, b) => a.x - b.x);
      if (rowPeers[0]?.el === from.el) return detailBack[0]!;
    }
    if (direction === "right" && sidebar.length) {
      return pickClosestY(sidebar, from.y) || sidebar[0]!;
    }
    return null;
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
    // LEFT → content (prefer detail if open, else rails/content).
    if (detail.length || detailBack.length) {
      return (
        pickClosestY(detail, from.y) ||
        pickTopDetailAction(detail) ||
        detailBack[0] ||
        null
      );
    }
    if (contentZones.length) {
      return pickClosestY(contentZones, from.y) || contentZones[0]!;
    }
    return null;
  }

  // Catalog chrome (back + category page up/down on physical left)
  if (zone === "chrome") {
    const pagerRow = from.el.getAttribute("data-tv-row") || from.row || "";
    const onCategoryPager = pagerRow === "catalog-pager";
    const pagerPeers = sameZone.filter(
      (i) => (i.el.getAttribute("data-tv-row") || i.row) === "catalog-pager",
    );

    if (direction === "up" || direction === "down") {
      // Pager buttons: strict vertical step between the two circles only.
      if (onCategoryPager && pagerPeers.length) {
        const byY = [...pagerPeers].sort((a, b) => a.y - b.y || a.index - b.index);
        const at = byY.findIndex((i) => i.el === from.el);
        if (at >= 0) {
          const next = byY[at + (direction === "down" ? 1 : -1)];
          if (next) return next;
        }
        return null;
      }
      return (
        stepVerticalInZone(sameZone, from, direction) ||
        spatialInZone(sameZone, from, direction)
      );
    }
    if (direction === "left") {
      return spatialInZone(sameZone, from, direction);
    }
    // Right from pager / back → land on the poster grid (rails), not search.
    if (rails.length) {
      // Prefer the card the category pager last stepped from / focused.
      const anchored = rails.find((i) => i.el.hasAttribute("data-category-anchor"));
      if (anchored) return anchored;
      const focusedRail = rails.find((i) => i.el.classList.contains("is-focused"));
      if (focusedRail) return focusedRail;
      return pickClosestY(rails, from.y) || rails[0]!;
    }
    if (searchMain.length) {
      return pickClosestY(searchMain, from.y) || searchMain[0]!;
    }
    if (searchKb.length) {
      return pickClosestY(searchKb, from.y) || searchKb[0]!;
    }
    if (contentZones.length) {
      return pickClosestY(contentZones, from.y) || contentZones[0]!;
    }
    return null;
  }

  // Search virtual keyboard (physical RIGHT panel) — LEFT exits to filters/results
  if (zone === "search-kb") {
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
    // At horizontal edge of the current key row: leave the keyboard pane.
    // Do NOT spatial-hunt inside the keyboard (that trapped focus forever).
    if (direction === "left" && searchMain.length) {
      return pickClosestY(searchMain, from.y) || searchMain[0]!;
    }
    return null;
  }

  // Filter option grid — physical L/R (RTL grid mirrors DOM index) + exit to keyboard.
  if (zone === "search-filter-opts") {
    const ordered = [...sameZone].sort(
      (a, b) =>
        Number(a.el.getAttribute("data-tv-index") || a.index) -
        Number(b.el.getAttribute("data-tv-index") || b.index),
    );
    const at = ordered.findIndex((i) => i.el === from.el);
    if (at < 0) return null;
    const cols = Math.max(
      1,
      Number(
        from.el
          .closest("[data-filter-opt-cols]")
          ?.getAttribute("data-filter-opt-cols") || 4,
      ),
    );
    const row = Math.floor(at / cols);
    // Sort by on-screen X so ArrowLeft/Right follow the remote, not RTL index order.
    const rowItems = ordered
      .filter((_, i) => Math.floor(i / cols) === row)
      .sort((a, b) => a.x - b.x || a.index - b.index);
    const rowAt = rowItems.findIndex((i) => i.el === from.el);

    if (direction === "left") {
      if (rowAt > 0) return rowItems[rowAt - 1]!;
      return null;
    }
    if (direction === "right") {
      if (rowAt >= 0 && rowAt < rowItems.length - 1) return rowItems[rowAt + 1]!;
      // Physical right edge of any options row → jump to the keyboard pane.
      if (searchKb.length) return pickClosestY(searchKb, from.y) || searchKb[0]!;
      return null;
    }
    if (direction === "up") {
      const prev = ordered[at - cols];
      if (prev) return prev;
      if (searchFilters.length) {
        return pickClosestX(searchFilters, from.x) || searchFilters[0]!;
      }
      return null;
    }
    if (direction === "down") {
      const next = ordered[at + cols];
      if (next) return next;
      // Incomplete last row: land on the nearest remaining item in that column band.
      const lastRowStart = Math.floor((ordered.length - 1) / cols) * cols;
      if (at < lastRowStart) {
        const col = at % cols;
        const fallback = ordered[lastRowStart + col] || ordered[ordered.length - 1];
        if (fallback && fallback.el !== from.el) return fallback;
      }
      if (searchResults.length) {
        return pickClosestX(searchResults, from.x) || searchResults[0]!;
      }
      return null;
    }
    return null;
  }

  // Search filters / results (physical LEFT panel) — RIGHT exits to keyboard
  if (zone === "search-filters" || zone === "search-results") {
    if (direction === "up" || direction === "down") {
      const within = stepVerticalInZone(sameZone, from, direction);
      if (within) return within;
      if (direction === "down" && zone === "search-filters") {
        if (searchFilterOpts.length) {
          const byIndex = [...searchFilterOpts].sort(
            (a, b) =>
              Number(a.el.getAttribute("data-tv-index") || a.index) -
              Number(b.el.getAttribute("data-tv-index") || b.index),
          );
          const firstRowY = byIndex[0]!.y;
          const firstRow = byIndex.filter((i) => Math.abs(i.y - firstRowY) < LINE_Y);
          return pickClosestX(firstRow, from.x) || byIndex[0]!;
        }
        if (searchResults.length) {
          return pickClosestY(searchResults, from.y) || searchResults[0]!;
        }
      }
      if (direction === "up" && zone === "search-results") {
        if (searchFilterOpts.length) {
          const byIndex = [...searchFilterOpts].sort(
            (a, b) =>
              Number(a.el.getAttribute("data-tv-index") || a.index) -
              Number(b.el.getAttribute("data-tv-index") || b.index),
          );
          const last = byIndex[byIndex.length - 1]!;
          const lastRow = byIndex.filter((i) => Math.abs(i.y - last.y) < LINE_Y);
          return pickClosestX(lastRow, from.x) || last;
        }
        if (searchFilters.length) {
          return pickClosestY(searchFilters, from.y) || searchFilters[0]!;
        }
      }
      return null;
    }
    const peers = linePeers(sameZone, from);
    const at = peers.findIndex((p) => p.el === from.el);
    if (at >= 0) {
      const step = direction === "right" ? 1 : -1;
      const along = peers[at + step];
      if (along) return along;
    }
    if (direction === "right" && searchKb.length) {
      return pickClosestY(searchKb, from.y) || searchKb[0]!;
    }
    return null;
  }

  // Rails / grids / generic content
  const pool = sameZone.length ? sameZone : contentZones;

  if (direction === "up" || direction === "down") {
    const within =
      stepVerticalInZone(pool, from, direction) || spatialInZone(pool, from, direction);
    if (within) return within;

    // Similar rail Up → bottom detail control
    if (zone === "rails" && direction === "up") {
      if (detail.length) {
        return pickBottomDetailAction(detail) || pickClosestY(detail, from.y);
      }
      if (detailBack.length) return detailBack[0]!;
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
  const scope = resolveScope(root);
  // Do not wipe cache every key — geometry refresh inside getItems is enough for speed.
  const items = getItems(scope);
  if (!items.length) return null;

  // If an overlay owns focus, never keep a stale background focusedEl.
  const activeInScope =
    focusedEl && items.some((i) => i.el === focusedEl) ? focusedEl : null;

  const active =
    activeInScope ||
    (document.activeElement instanceof HTMLElement &&
    items.some((i) => i.el === document.activeElement)
      ? (document.activeElement as HTMLElement)
      : null);

  const currentItem = active
    ? items.find((i) => i.el === active) || items[0]!
    : items.find((i) => i.el.getAttribute("data-tv-autofocus") === "1") ||
      items[0]!;

  if (!active) {
    applyFocused(currentItem.el, scope);
    return currentItem.el;
  }

  const next = resolveMove(items, currentItem, direction);
  if (next) {
    applyFocused(next.el, scope);
    return next.el;
  }

  applyFocused(currentItem.el, scope);
  return currentItem.el;
}

export function focusFirst(root: ParentNode = document): void {
  invalidateFocusCache();
  const scope = resolveScope(root);
  const items = getItems(scope);
  const preferred =
    items.find((i) => i.el.getAttribute("data-tv-autofocus") === "1")?.el ||
    items.find((i) => i.zone === "modal")?.el ||
    items.find((i) => i.zone === "detail")?.el ||
    items.find((i) => i.zone !== "sidebar")?.el ||
    items[0]?.el;
  if (preferred) applyFocused(preferred, scope);
}

export function focusElement(el: HTMLElement, root: ParentNode = document): void {
  invalidateFocusCache();
  applyFocused(el, root);
}
