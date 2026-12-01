import { apiGet } from "../lib/api";
import { focusElement, invalidateFocusCache } from "../lib/focus";
import {
  extractCatalogItems,
  fetchGenreRails,
  MOVIES_PAGE_RAILS,
  SERIES_PAGE_RAILS,
  type RailDef,
} from "../lib/homeRails";
import { navigate, type RouteState } from "../lib/router";
import { cardMeta, renderPosterCard, type CatalogCard } from "../ui/cards";
import { emptyHeroHtml, bindHeroFocus, renderHeroFromMeta } from "../ui/hero";
import { icons } from "../ui/icons";
import { bindProgressiveRails } from "../ui/progressiveRails";

type CategoryDef = {
  title: string;
  kind: "movie" | "series" | "mixed";
  path?: string;
  sort?: string;
  catalog?: "movies" | "series";
};

const CATEGORIES: Record<string, CategoryDef> = {
  "latest-movies": {
    title: "جدیدترین فیلم‌ها",
    kind: "movie",
    sort: "created",
    catalog: "movies",
  },
  "latest-series": {
    title: "جدیدترین سریال‌ها",
    kind: "series",
    sort: "episode_arrived",
    catalog: "series",
  },
  "trending-movies": {
    title: "ترند",
    kind: "movie",
    sort: "trending",
    catalog: "movies",
  },
  "trending-series": {
    title: "ترندینگ سریال",
    kind: "series",
    sort: "trending",
    catalog: "series",
  },
  "popular-movies": {
    title: "محبوب",
    kind: "movie",
    sort: "popular",
    catalog: "movies",
  },
  "popular-series": {
    title: "محبوب‌ترین سریال‌ها",
    kind: "series",
    sort: "popular",
    catalog: "series",
  },
  "popular-hybrid": {
    title: "محبوب در سینما",
    kind: "movie",
    sort: "popular_hybrid",
    catalog: "movies",
  },
  "featured-movies": {
    title: "ویژه فیلم",
    kind: "movie",
    sort: "featured",
    catalog: "movies",
  },
  "featured-series": {
    title: "ویژه سریال",
    kind: "series",
    sort: "featured",
    catalog: "series",
  },
  "top-rated-movies": {
    title: "بهترین امتیاز — فیلم",
    kind: "movie",
    sort: "top_rated",
    catalog: "movies",
  },
  "top-rated-series": {
    title: "بهترین امتیاز — سریال",
    kind: "series",
    sort: "top_rated",
    catalog: "series",
  },
  "site-fresh": {
    title: "تازه‌های سینما",
    kind: "mixed",
    sort: "created",
  },
  "trending-mixed": {
    title: "جدید و محبوب",
    kind: "mixed",
    sort: "trending",
  },
  animation: {
    title: "انیمیشن و کارتون",
    kind: "mixed",
    sort: "created",
  },
};

export { extractCatalogItems };

let unbindPageRails: (() => void) | null = null;

function dedupeCards(items: CatalogCard[]): CatalogCard[] {
  const seen = new Set<string>();
  const out: CatalogCard[] = [];
  for (const item of items) {
    const kind = String(item.content_type || item.kind || item.type || "movie");
    const key = `${kind}:${item.slug || item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function parseGenreIdFromCategory(categoryId: string): string | undefined {
  const m = categoryId.match(/^genre-(\d+)(?:-page-\d+)?$/i);
  return m?.[1];
}

function buildQuery(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  q.set("per_page", "48");
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") q.set(key, value);
  }
  return q.toString();
}

async function fetchCategoryItems(route: RouteState): Promise<{
  title: string;
  kind: "movie" | "series" | "mixed";
  items: CatalogCard[];
  error?: string;
}> {
  const categoryId = route.categoryId || "";
  const preset = CATEGORIES[categoryId];
  const genreFromId = parseGenreIdFromCategory(categoryId);
  const genreIds = route.genreIds || genreFromId;
  const genreSlugs = route.genreSlugs || (categoryId === "animation" ? "animation" : undefined);
  const sort = route.sort || preset?.sort || "popular";
  const kind =
    route.kind ||
    preset?.kind ||
    (route.catalog === "series" ? "series" : route.catalog === "movies" ? "movie" : genreIds || genreSlugs ? "mixed" : "movie");
  const catalog =
    route.catalog ||
    preset?.catalog ||
    (kind === "series" ? "series" : kind === "movie" ? "movies" : undefined);
  const title = route.title || preset?.title || "دسته‌بندی";
  const minRating = route.minRating;

  const filter = {
    sort,
    genre_ids: genreIds,
    genre_slugs: genreSlugs,
    min_rating: minRating,
  };

  if (kind === "mixed") {
    const movieQs = buildQuery({ ...filter, sort: sort === "episode_arrived" ? "created" : sort });
    const seriesQs = buildQuery({
      ...filter,
      sort: sort === "created" ? "episode_arrived" : sort,
    });
    const [movies, series] = await Promise.all([
      apiGet(`/movies?${movieQs}`),
      apiGet(`/series?${seriesQs}`),
    ]);
    if (!movies.ok && !series.ok) {
      return { title, kind, items: [], error: movies.message || series.message || "خطا" };
    }
    return {
      title,
      kind,
      items: dedupeCards([
        ...extractCatalogItems(movies.ok ? movies.data : undefined),
        ...extractCatalogItems(series.ok ? series.data : undefined),
      ]),
    };
  }

  const endpoint = catalog === "series" ? "/series" : "/movies";
  const qs = buildQuery(filter);
  const result = await apiGet(`${endpoint}?${qs}`);
  if (!result.ok) {
    return { title, kind, items: [], error: result.message };
  }
  return {
    title,
    kind,
    items: extractCatalogItems(result.data),
  };
}

export async function renderCatalogScreen(
  kind: "movies" | "series",
): Promise<string> {
  const isMovies = kind === "movies";
  const title = isMovies ? "فیلم" : "سریال";
  const previewPath = isMovies
    ? "/movies?per_page=12&sort=featured&carousel=1"
    : "/series?per_page=12&sort=featured&carousel=1";
  const fallbackPath = isMovies
    ? "/movies?per_page=12&sort=created&carousel=1"
    : "/series?per_page=12&sort=episode_arrived&carousel=1";

  const preview = await apiGet(previewPath);
  let items = extractCatalogItems(preview.ok ? preview.data : undefined);
  if (!items.length) {
    const fallback = await apiGet(fallbackPath);
    items = extractCatalogItems(fallback.ok ? fallback.data : undefined);
  }

  const first = items[0];
  const hero = first
    ? renderHeroFromMeta(cardMeta(first, isMovies ? "movie" : "series"))
    : emptyHeroHtml();

  return `
    <div class="page catalog-rails-page home-immersive movie-section" data-catalog-rails="${kind}">
      <div class="catalog-toolbar">
        <h1 class="catalog-title">${escapeHtml(title)}</h1>
        <button
          type="button"
          class="catalog-back-btn"
          data-tv-focusable
          data-tv-zone="chrome"
          data-tv-row="catalog-back"
          data-nav="#/home"
        >${icons.back}<span>بازگشت</span></button>
      </div>

      <div class="catalog-pager" aria-label="صفحه‌بندی عمودی">
        <button type="button" class="catalog-pager-btn" data-tv-focusable data-tv-zone="chrome" data-tv-row="catalog-pager" data-catalog-scroll="up" title="بالا">${icons.chevronUp}</button>
        <button type="button" class="catalog-pager-btn" data-tv-focusable data-tv-zone="chrome" data-tv-row="catalog-pager" data-catalog-scroll="down" title="پایین">${icons.pageDown}</button>
      </div>

      <div id="tv-hero-host" class="home-hero-sticky">${hero}</div>
      <div class="home-rails-viewport" data-rails-viewport>
        <div id="rails-host" class="rails-host"></div>
      </div>
    </div>
  `;
}

/** Grid-only category list from «مشاهده بیشتر» — no hero/preview. */
export async function renderCategoryScreen(route: RouteState): Promise<string> {
  const categoryId = route.categoryId || "";
  if (!categoryId) {
    return `<div class="state-box"><h1>دسته‌بندی</h1><p class="error">دسته پیدا نشد.</p>
      <button type="button" class="btn" data-tv-focusable data-tv-zone="chrome" data-tv-row="catalog-back" data-nav="#/home">بازگشت</button></div>`;
  }

  const result = await fetchCategoryItems(route);
  if (result.error && !result.items.length) {
    return `<div class="state-box"><h1>${escapeHtml(result.title)}</h1><p class="error">${escapeHtml(result.error)}</p>
      <button type="button" class="catalog-back-btn" data-tv-focusable data-tv-zone="chrome" data-tv-row="catalog-back" data-nav="#/home">${icons.back}<span>بازگشت</span></button></div>`;
  }

  const fallbackKind: "movie" | "series" = result.kind === "series" ? "series" : "movie";

  return `
    <div class="page catalog-page movie-section" data-catalog-page="1" data-category-list="1">
      <div class="catalog-toolbar">
        <h1 class="catalog-title">${escapeHtml(result.title)}</h1>
        <button
          type="button"
          class="catalog-back-btn"
          data-tv-focusable
          data-tv-zone="chrome"
          data-tv-row="catalog-back"
          data-nav="#/home"
        >${icons.back}<span>بازگشت</span></button>
      </div>

      <div class="catalog-pager" aria-label="صفحه‌بندی عمودی">
        <button type="button" class="catalog-pager-btn" data-tv-focusable data-tv-zone="chrome" data-tv-row="catalog-pager" data-catalog-scroll="up" title="بالا">${icons.chevronUp}</button>
        <button type="button" class="catalog-pager-btn" data-tv-focusable data-tv-zone="chrome" data-tv-row="catalog-pager" data-catalog-scroll="down" title="پایین">${icons.pageDown}</button>
      </div>

      <div class="poster-grid catalog-poster-grid" id="catalog-grid">
        ${
          result.items
            .map((item, index) => {
              const itemKind =
                result.kind === "mixed"
                  ? String(item.content_type || item.kind || item.type || "").includes("series")
                    ? "series"
                    : "movie"
                  : fallbackKind;
              return renderPosterCard(item, itemKind, {
                row: `${categoryId}-${Math.floor(index / 4)}`,
                autofocus: index === 0,
              });
            })
            .join("") || `<div class="empty">موردی یافت نشد</div>`
        }
      </div>
    </div>
  `;
}

export function bindCatalogScreen(root: HTMLElement): void {
  unbindPageRails?.();
  unbindPageRails = null;

  const railsPage = root.querySelector<HTMLElement>("[data-catalog-rails]");
  if (railsPage) {
    const kind = railsPage.getAttribute("data-catalog-rails") === "series" ? "series" : "movies";
    bindHeroFocus(root);
    bindCatalogChrome(root, railsPage);

    void (async () => {
      const base = kind === "movies" ? MOVIES_PAGE_RAILS : SERIES_PAGE_RAILS;
      const genres = await fetchGenreRails(kind === "movies" ? "movies" : "series");
      const defs: RailDef[] = [...base, ...genres];
      unbindPageRails = bindProgressiveRails(root, defs);
    })();
    return;
  }

  const page = root.querySelector<HTMLElement>("[data-catalog-page]");
  if (!page) return;
  bindCatalogChrome(root, page);
}

function bindCatalogChrome(root: HTMLElement, page: HTMLElement): void {
  const scrollByPage = (dir: "up" | "down") => {
    const scroller =
      page.querySelector<HTMLElement>("[data-rails-viewport]") ||
      root.querySelector<HTMLElement>("#tv-main") ||
      document.documentElement;
    const amount = Math.max(280, Math.floor(window.innerHeight * 0.55));
    scroller.scrollBy({ top: dir === "down" ? amount : -amount, behavior: "auto" });
    invalidateFocusCache();

    const cards = Array.from(
      page.querySelectorAll<HTMLElement>(".poster-card[data-tv-focusable], [data-tv-zone='rails']"),
    );
    if (!cards.length) return;
    const mid = window.innerHeight * 0.55;
    let best = cards[0]!;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const card of cards) {
      const y = card.getBoundingClientRect().top;
      const d = Math.abs(y - mid);
      if (d < bestDist) {
        bestDist = d;
        best = card;
      }
    }
    focusElement(best);
  };

  page.querySelectorAll<HTMLElement>("[data-catalog-scroll]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dir = btn.getAttribute("data-catalog-scroll") === "up" ? "up" : "down";
      scrollByPage(dir);
    });
  });

  page.querySelectorAll<HTMLElement>(".catalog-back-btn[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const hash = btn.getAttribute("data-nav");
      if (hash) navigate(hash.replace(/^#\/?/, ""));
    });
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
