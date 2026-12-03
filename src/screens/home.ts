import { apiGet } from "../lib/api";
import {
  fetchGenreRails,
  HOME_RAIL_DEFS,
  poolItems,
  type HomeCriticalPayload,
} from "../lib/homeRails";
import { cardMeta } from "../ui/cards";
import { emptyHeroHtml, renderHeroFromMeta } from "../ui/hero";
import { bindProgressiveRails, type ProgressiveRailsController } from "../ui/progressiveRails";

let railsController: ProgressiveRailsController | null = null;
let lastCritical: HomeCriticalPayload | null = null;

export async function renderHomeScreen(): Promise<string> {
  const result = await apiGet<HomeCriticalPayload>("/home/critical");

  if (!result.ok || !result.data) {
    lastCritical = null;
    return `
      <div class="state-box">
        <h1>خانه</h1>
        <p class="error">API در دسترس نیست: ${result.message || "unknown"}</p>
        <p class="muted">آدرس فعلی را در تنظیمات بررسی کنید یا با ?api= ست کنید.</p>
      </div>
    `;
  }

  const data = result.data;
  lastCritical = data;

  const heroPool = poolItems(data, [
    "editorial_featured_movies",
    "hero_fresh_movies",
    "site_fresh_movies",
    "trending_movies",
    "popular_movies",
    "editorial_featured_series",
    "hero_fresh_series",
    "site_fresh_series",
  ]);
  const first = heroPool[0];
  const hero = first
    ? renderHeroFromMeta(
        cardMeta(
          first,
          String(first.content_type || first.kind || "").includes("series") ? "series" : "movie",
        ),
      )
    : emptyHeroHtml();

  return `
    <div class="page home-page home-immersive movie-section" data-home-page="1">
      <div id="tv-hero-host" class="home-hero-sticky">${hero}</div>
      <div class="home-rails-viewport" data-rails-viewport>
        <div id="rails-host" class="rails-host"></div>
      </div>
    </div>
  `;
}

export function bindHomeScreen(root: HTMLElement): void {
  railsController?.destroy();
  railsController = null;

  const page = root.querySelector<HTMLElement>("[data-home-page]");
  if (!page) return;

  const critical = lastCritical || {};

  // Start core rails immediately (critical + deferred defs) — don't wait for genres.
  railsController = bindProgressiveRails(root, [...HOME_RAIL_DEFS], critical);

  // Append genre rails when filter-options resolves (cinema-front LazyRail pattern).
  void fetchGenreRails("home").then((genres) => {
    railsController?.appendDefs(genres);
  });
}
