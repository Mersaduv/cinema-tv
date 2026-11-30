export type FocusDirection = "up" | "down" | "left" | "right";

export const FOCUSABLE_SELECTOR = "[data-tv-focusable]";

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

function isVisible(el: HTMLElement): boolean {
  if (el.getAttribute("aria-hidden") === "true" || el.hasAttribute("disabled")) {
    return false;
  }
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function listFocusables(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
}

function center(el: HTMLElement): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/**
 * Spatial focus move for RTL TV shells.
 * Visual left/right follow on-screen geometry (not DOM order).
 */
export function moveFocus(direction: FocusDirection, root: ParentNode = document): HTMLElement | null {
  const items = listFocusables(root);
  if (!items.length) return null;

  const active = document.activeElement as HTMLElement | null;
  const current = active && items.includes(active) ? active : items[0];
  if (!current) return null;

  if (!items.includes(document.activeElement as HTMLElement)) {
    current.focus();
    return current;
  }

  const from = center(current);
  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of items) {
    if (candidate === current) continue;
    const to = center(candidate);
    const dx = to.x - from.x;
    const dy = to.y - from.y;

    let primary = 0;
    let secondary = 0;
    let valid = false;

    if (direction === "left" && dx < -8) {
      valid = true;
      primary = Math.abs(dx);
      secondary = Math.abs(dy) * 2;
    } else if (direction === "right" && dx > 8) {
      valid = true;
      primary = Math.abs(dx);
      secondary = Math.abs(dy) * 2;
    } else if (direction === "up" && dy < -8) {
      valid = true;
      primary = Math.abs(dy);
      secondary = Math.abs(dx) * 2;
    } else if (direction === "down" && dy > 8) {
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

  if (best) {
    best.focus();
    best.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  return best;
}

export function focusFirst(root: ParentNode = document): void {
  const first = listFocusables(root)[0];
  first?.focus();
}
