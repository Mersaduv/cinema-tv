import {
  fetchMaybeMixed,
  fetchRailItems,
  railSkeleton,
  renderRailFromItems,
  type HomeCriticalPayload,
  type RailDef,
} from "../lib/homeRails";
import { focusFirst, invalidateFocusCache } from "../lib/focus";

const INITIAL_VISIBLE = 2;

/**
 * Progressive rail reveal for TV:
 * - first rails paint immediately
 * - next rail appears when user scrolls / moves focus down near the end
 * Matches tv.movie.af home behaviour more closely than dumping every rail at once.
 */
export function bindProgressiveRails(
  root: ParentNode,
  defs: RailDef[],
  critical?: HomeCriticalPayload,
): () => void {
  const host = root.querySelector<HTMLElement>("#rails-host");
  if (!host || !defs.length) return () => undefined;

  let visible = Math.min(INITIAL_VISIBLE, defs.length);
  let loading = false;
  const cache = new Map<string, string>();
  let destroyed = false;

  const paintVisible = async (forceFocusInvalidate = true) => {
    const parts: string[] = [];
    for (let i = 0; i < visible; i++) {
      const def = defs[i]!;
      if (cache.has(def.id)) {
        parts.push(cache.get(def.id)!);
        continue;
      }
      parts.push(railSkeleton(def.title));
    }
    host.innerHTML = parts.join("") + (visible < defs.length ? `<div id="rails-sentinel" class="rails-sentinel" aria-hidden="true"></div>` : "");

    for (let i = 0; i < visible; i++) {
      if (destroyed) return;
      const def = defs[i]!;
      if (cache.has(def.id)) continue;
      const items =
        def.mode === "api" && def.apiPath?.startsWith("__mixed_genre__:")
          ? await fetchMaybeMixed(def.apiPath)
          : await fetchRailItems(def, critical);
      if (destroyed) return;
      const html = renderRailFromItems(def, items, i === 0);
      if (html) cache.set(def.id, html);
      else cache.set(def.id, "");
    }

    const finalParts: string[] = [];
    for (let i = 0; i < visible; i++) {
      const html = cache.get(defs[i]!.id);
      if (html) finalParts.push(html);
    }
    host.innerHTML =
      finalParts.join("") +
      (visible < defs.length ? `<div id="rails-sentinel" class="rails-sentinel" aria-hidden="true"></div>` : "");

    if (forceFocusInvalidate) {
      invalidateFocusCache();
      // After first rails paint, land focus on autofocus card if nothing focused yet.
      if (!document.querySelector(".is-focused")) {
        focusFirst(document);
      }
    }
    observeSentinel();
  };

  const revealNext = async () => {
    if (loading || visible >= defs.length || destroyed) return;
    loading = true;
    visible += 1;
    await paintVisible(true);
    loading = false;
  };

  let observer: IntersectionObserver | null = null;
  const observeSentinel = () => {
    observer?.disconnect();
    const sentinel = host.querySelector("#rails-sentinel");
    if (!sentinel) return;
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void revealNext();
        }
      },
      { root: null, rootMargin: "120px", threshold: 0.01 },
    );
    observer.observe(sentinel);
  };

  const onTvFocus = (event: Event) => {
    const target = (event.target as HTMLElement | null)?.closest?.("[data-tv-focusable]") as
      | HTMLElement
      | null;
    if (!target) return;
    const rails = Array.from(host.querySelectorAll<HTMLElement>("section.rail"));
    if (rails.length < 1) return;
    const last = rails[rails.length - 1]!;
    if (last.contains(target) && visible < defs.length) {
      void revealNext();
    }
  };

  const onScroll = () => {
    const sentinel = host.querySelector("#rails-sentinel");
    if (!sentinel) return;
    const rect = sentinel.getBoundingClientRect();
    if (rect.top < window.innerHeight + 160) void revealNext();
  };

  root.addEventListener("tv-focus", onTvFocus);
  window.addEventListener("scroll", onScroll, { passive: true });
  const main = document.querySelector("#tv-main");
  main?.addEventListener("scroll", onScroll, { passive: true });
  const railsViewport = host.closest<HTMLElement>("[data-rails-viewport]");
  railsViewport?.addEventListener("scroll", onScroll, { passive: true });

  void paintVisible(false);

  return () => {
    destroyed = true;
    observer?.disconnect();
    root.removeEventListener("tv-focus", onTvFocus);
    window.removeEventListener("scroll", onScroll);
    main?.removeEventListener("scroll", onScroll);
    railsViewport?.removeEventListener("scroll", onScroll);
  };
}
