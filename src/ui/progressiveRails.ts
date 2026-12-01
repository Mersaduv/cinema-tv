import {
  fetchMaybeMixed,
  fetchRailItems,
  renderRailFromItems,
  type HomeCriticalPayload,
  type RailDef,
} from "../lib/homeRails";
import { focusElement, focusFirst, getFocusedElement, invalidateFocusCache } from "../lib/focus";

/**
 * Immersive Y-slide rails (tv.movie.af style):
 * - hero stays fixed above
 * - one rail fills the viewport under the hero
 * - Down/Up slides the next/previous rail on the Y axis
 * - rails are appended (never full innerHTML wipe) so focus does not jump back
 */
export function bindProgressiveRails(
  root: ParentNode,
  defs: RailDef[],
  critical?: HomeCriticalPayload,
): () => void {
  const host = root.querySelector<HTMLElement>("#rails-host");
  if (!host || !defs.length) return () => undefined;

  const viewport = host.closest<HTMLElement>("[data-rails-viewport]");
  if (viewport) {
    viewport.classList.add("rails-y-slide");
    viewport.scrollTop = 0;
  }
  host.classList.add("rails-slider");

  let destroyed = false;
  let loading = false;
  let activeIndex = 0;
  /** Loaded rail ids in DOM order */
  const mountedIds: string[] = [];
  const htmlCache = new Map<string, string>();
  let nextDefIndex = 0;

  const slideHeight = () => Math.max(200, viewport?.clientHeight || host.clientHeight || 280);

  const applySlideSizes = () => {
    const h = slideHeight();
    if (viewport) viewport.style.setProperty("--rails-slide-h", `${h}px`);
    host.querySelectorAll<HTMLElement>("section.rail").forEach((rail) => {
      rail.classList.add("rails-slide");
      rail.style.minHeight = `${h}px`;
      rail.style.height = `${h}px`;
    });
  };

  const slideTo = (index: number, animate = true) => {
    const rails = host.querySelectorAll<HTMLElement>("section.rail");
    if (!rails.length) return;
    const clamped = Math.max(0, Math.min(index, rails.length - 1));
    activeIndex = clamped;
    applySlideSizes();
    const h = slideHeight();
    if (!animate) host.style.transition = "none";
    host.style.transform = `translate3d(0, ${-clamped * h}px, 0)`;
    if (!animate) {
      // Force reflow then restore transition.
      void host.offsetHeight;
      host.style.transition = "";
    }
    rails.forEach((rail, i) => {
      rail.classList.toggle("is-active-rail", i === clamped);
    });
  };

  const appendRailHtml = (html: string, autofocus = false) => {
    if (!html.trim()) return false;
    const wrap = document.createElement("div");
    wrap.innerHTML = html.trim();
    const section = wrap.firstElementChild as HTMLElement | null;
    if (!section) return false;
    section.classList.add("rails-slide");
    if (!autofocus) {
      section.querySelectorAll("[data-tv-autofocus]").forEach((el) => {
        el.removeAttribute("data-tv-autofocus");
      });
    }
    host.appendChild(section);
    return true;
  };

  const loadNextRail = async (autofocus = false): Promise<boolean> => {
    while (nextDefIndex < defs.length) {
      if (destroyed) return false;
      const def = defs[nextDefIndex]!;
      nextDefIndex += 1;

      let html = htmlCache.get(def.id);
      if (html === undefined) {
        const items =
          def.mode === "api" && def.apiPath?.startsWith("__mixed_genre__:")
            ? await fetchMaybeMixed(def.apiPath)
            : await fetchRailItems(def, critical);
        if (destroyed) return false;
        html = renderRailFromItems(def, items, autofocus && mountedIds.length === 0);
        htmlCache.set(def.id, html || "");
      }

      if (!html) continue;
      const ok = appendRailHtml(html, autofocus && mountedIds.length === 0);
      if (!ok) continue;
      mountedIds.push(def.id);
      applySlideSizes();
      invalidateFocusCache();
      return true;
    }
    return false;
  };

  const ensureAround = async (wantIndex: number) => {
    if (loading || destroyed) return;
    loading = true;
    try {
      // Keep two rails ahead so Down always has a mounted target.
      while (mountedIds.length <= wantIndex + 2 && nextDefIndex < defs.length) {
        const added = await loadNextRail(false);
        if (!added && nextDefIndex >= defs.length) break;
      }
    } finally {
      loading = false;
    }
  };

  const railIndexFromEl = (el: HTMLElement | null): number => {
    if (!el) return -1;
    const rail = el.closest<HTMLElement>("section.rail");
    if (!rail) return -1;
    return Array.from(host.querySelectorAll("section.rail")).indexOf(rail);
  };

  const onTvFocus = (event: Event) => {
    const target = (event.target as HTMLElement | null)?.closest?.(
      "[data-tv-focusable]",
    ) as HTMLElement | null;
    if (!target || !host.contains(target)) return;
    const idx = railIndexFromEl(target);
    if (idx < 0) return;
    if (idx !== activeIndex) slideTo(idx, true);
    void ensureAround(idx);
  };

  const onResize = () => {
    applySlideSizes();
    slideTo(activeIndex, false);
  };

  root.addEventListener("tv-focus", onTvFocus);
  window.addEventListener("resize", onResize);

  void (async () => {
    // Seed a few rails; append-only so focus never jumps back to rail 0.
    await loadNextRail(true);
    if (destroyed) return;
    await loadNextRail(false);
    if (destroyed) return;
    await loadNextRail(false);
    if (destroyed) return;
    applySlideSizes();
    slideTo(0, false);
    invalidateFocusCache();

    const focused = getFocusedElement();
    if (!focused || !host.contains(focused)) {
      const firstCard = host.querySelector<HTMLElement>(
        "section.rail .poster-card[data-tv-focusable]",
      );
      if (firstCard) focusElement(firstCard);
      else focusFirst(document);
    }
  })();

  return () => {
    destroyed = true;
    root.removeEventListener("tv-focus", onTvFocus);
    window.removeEventListener("resize", onResize);
    host.style.transform = "";
    host.classList.remove("rails-slider");
    viewport?.classList.remove("rails-y-slide");
  };
}
