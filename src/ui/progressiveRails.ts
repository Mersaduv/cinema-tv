import {
  buildRailHtml,
  railSkeleton,
  type HomeCriticalPayload,
  type RailDef,
} from "../lib/homeRails";
import { focusElement, focusFirst, getFocusedElement, invalidateFocusCache } from "../lib/focus";

export type ProgressiveRailsController = {
  destroy: () => void;
  appendDefs: (more: RailDef[]) => void;
};

/**
 * Immersive Y-slide rails with sequential loading (cinema-front pattern):
 * - critical/core rails start immediately
 * - skeleton while fetching
 * - prefetch next API rails in parallel
 * - genre defs can append without wiping mounted rails
 * - Down/Up slides one rail at a time under fixed hero
 */
export function bindProgressiveRails(
  root: ParentNode,
  initialDefs: RailDef[],
  critical?: HomeCriticalPayload,
): ProgressiveRailsController {
  const host = root.querySelector<HTMLElement>("#rails-host");
  if (!host) {
    return { destroy: () => undefined, appendDefs: () => undefined };
  }

  const viewport = host.closest<HTMLElement>("[data-rails-viewport]");
  if (viewport) {
    viewport.classList.add("rails-y-slide");
    viewport.scrollTop = 0;
  }
  host.classList.add("rails-slider");

  let destroyed = false;
  let loading = false;
  let activeIndex = 0;
  const defs: RailDef[] = [...initialDefs];
  const mountedIds: string[] = [];
  const htmlCache = new Map<string, string>();
  const inflight = new Map<string, Promise<string>>();
  let nextDefIndex = 0;
  let pendingEnsure = 0;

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
    const rails = host.querySelectorAll<HTMLElement>("section.rail:not(.rail-skeleton)");
    if (!rails.length) return;
    const clamped = Math.max(0, Math.min(index, rails.length - 1));
    activeIndex = clamped;
    applySlideSizes();
    const h = slideHeight();
    if (!animate) host.style.transition = "none";
    host.style.transform = `translate3d(0, ${-clamped * h}px, 0)`;
    if (!animate) {
      void host.offsetHeight;
      host.style.transition = "";
    }
    rails.forEach((rail, i) => {
      rail.classList.toggle("is-active-rail", i === clamped);
    });
  };

  const removeSkeletons = () => {
    host.querySelectorAll(".rail-skeleton").forEach((el) => el.remove());
  };

  const showSkeleton = (title: string) => {
    removeSkeletons();
    const wrap = document.createElement("div");
    wrap.innerHTML = railSkeleton(title).trim();
    const section = wrap.firstElementChild as HTMLElement | null;
    if (!section) return;
    section.classList.add("rails-slide");
    host.appendChild(section);
    applySlideSizes();
  };

  const appendRailHtml = (html: string, autofocus = false) => {
    if (!html.trim()) return false;
    removeSkeletons();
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

  const prefetchRail = (def: RailDef): Promise<string> => {
    const cached = htmlCache.get(def.id);
    if (cached !== undefined) return Promise.resolve(cached);
    const existing = inflight.get(def.id);
    if (existing) return existing;
    const job = buildRailHtml(def, critical, false)
      .then((html) => {
        htmlCache.set(def.id, html || "");
        inflight.delete(def.id);
        return html || "";
      })
      .catch(() => {
        htmlCache.set(def.id, "");
        inflight.delete(def.id);
        return "";
      });
    inflight.set(def.id, job);
    return job;
  };

  const prefetchAhead = (fromIndex: number) => {
    for (let i = fromIndex; i < Math.min(defs.length, fromIndex + 3); i++) {
      const def = defs[i]!;
      if (htmlCache.has(def.id) || inflight.has(def.id)) continue;
      if (def.mode === "critical") {
        void prefetchRail(def);
        continue;
      }
      void prefetchRail(def);
    }
  };

  const loadNextRail = async (autofocus = false): Promise<boolean> => {
    while (nextDefIndex < defs.length) {
      if (destroyed) return false;
      const def = defs[nextDefIndex]!;
      nextDefIndex += 1;

      let html = htmlCache.get(def.id);
      if (html === undefined) {
        showSkeleton(def.title);
        applySlideSizes();
        prefetchAhead(nextDefIndex);
        html = await prefetchRail(def);
        if (destroyed) return false;
      }

      if (!html) {
        removeSkeletons();
        continue;
      }

      // Rebuild with autofocus only for the very first mounted rail.
      if (autofocus && mountedIds.length === 0) {
        html = await buildRailHtml(def, critical, true);
        htmlCache.set(def.id, html || "");
        if (!html) {
          removeSkeletons();
          continue;
        }
      }

      const ok = appendRailHtml(html, autofocus && mountedIds.length === 0);
      if (!ok) continue;
      mountedIds.push(def.id);
      applySlideSizes();
      invalidateFocusCache();
      prefetchAhead(nextDefIndex);
      return true;
    }
    removeSkeletons();
    return false;
  };

  const ensureAround = async (wantIndex: number) => {
    pendingEnsure = Math.max(pendingEnsure, wantIndex);
    if (loading || destroyed) return;
    loading = true;
    try {
      while (!destroyed && mountedIds.length <= pendingEnsure + 2 && nextDefIndex < defs.length) {
        const added = await loadNextRail(false);
        if (!added && nextDefIndex >= defs.length) break;
      }
    } finally {
      loading = false;
      if (!destroyed && mountedIds.length <= pendingEnsure + 2 && nextDefIndex < defs.length) {
        void ensureAround(pendingEnsure);
      }
    }
  };

  const railIndexFromEl = (el: HTMLElement | null): number => {
    if (!el) return -1;
    const rail = el.closest<HTMLElement>("section.rail:not(.rail-skeleton)");
    if (!rail) return -1;
    return Array.from(host.querySelectorAll("section.rail:not(.rail-skeleton)")).indexOf(rail);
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

  const appendDefs = (more: RailDef[]) => {
    if (destroyed || !more.length) return;
    const seen = new Set(defs.map((d) => d.id));
    for (const def of more) {
      if (seen.has(def.id)) continue;
      defs.push(def);
      seen.add(def.id);
    }
    prefetchAhead(nextDefIndex);
    void ensureAround(activeIndex);
  };

  root.addEventListener("tv-focus", onTvFocus);
  window.addEventListener("resize", onResize);

  // Warm critical rails from payload immediately (no network).
  for (const def of defs) {
    if (def.mode === "critical") void prefetchRail(def);
  }
  prefetchAhead(0);

  void (async () => {
    // Seed first three content rails sequentially for stable focus.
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
        "section.rail:not(.rail-skeleton) .poster-card[data-tv-focusable], section.rail:not(.rail-skeleton) .episode-card[data-tv-focusable]",
      );
      if (firstCard) focusElement(firstCard);
      else focusFirst(document);
    }

    // Keep warming the next rails in background.
    void ensureAround(0);
  })();

  return {
    appendDefs,
    destroy: () => {
      destroyed = true;
      root.removeEventListener("tv-focus", onTvFocus);
      window.removeEventListener("resize", onResize);
      host.style.transform = "";
      host.classList.remove("rails-slider");
      viewport?.classList.remove("rails-y-slide");
    },
  };
}
