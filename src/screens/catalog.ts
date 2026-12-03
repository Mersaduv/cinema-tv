import { apiGet } from "../lib/api";
import { focusElement } from "../lib/focus";
import {
  extractCatalogItems,
  fetchGenreRails,
  mergeByReleaseYear,
  mergePopularItems,
  MOVIES_PAGE_RAILS,
  SERIES_PAGE_RAILS,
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
    sort: "release_year_desc",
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

function parseCollectionSlug(categoryId: string): string | undefined {
  const m = categoryId.match(/^collection-(.+)$/i);
  return m?.[1] ? decodeURIComponent(m[1]) : undefined;
}

async function fetchCategoryItems(route: RouteState): Promise<{
  title: string;
  kind: "movie" | "series" | "mixed";
  items: CatalogCard[];
  error?: string;
  backHref?: string;
}> {
  const categoryId = route.categoryId || "";
  const collectionSlug = parseCollectionSlug(categoryId);
  if (collectionSlug) {
    const result = await apiGet<{
      collection?: { name?: string; movies?: CatalogCard[] };
    }>(`/collections/${encodeURIComponent(collectionSlug)}`);
    if (!result.ok) {
      return {
        title: route.title || "کالکشن",
        kind: "movie",
        items: [],
        error: result.message || "کالکشن یافت نشد",
        backHref: "#/collections",
      };
    }
    const collection = result.data?.collection;
    const movies = Array.isArray(collection?.movies) ? collection.movies : [];
    return {
      title: route.title || collection?.name || "کالکشن",
      kind: "movie",
      items: movies,
      backHref: "#/collections",
    };
  }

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
    const movieItems = extractCatalogItems(movies.ok ? movies.data : undefined);
    const seriesItems = extractCatalogItems(series.ok ? series.data : undefined);
    // Keep movie/series filters meaningful after merge (same as cinema-front).
    const merged =
      sort === "popular" || sort === "top_rated" || sort === "trending"
        ? mergePopularItems(movieItems, seriesItems, 48)
        : sort === "release_year_desc" || categoryId === "animation"
          ? mergeByReleaseYear(movieItems, seriesItems, 48)
          : dedupeCards([
              ...movieItems.map((item) => ({ ...item, kind: "movie" as const, content_type: "movie" })),
              ...seriesItems.map((item) => ({
                ...item,
                kind: "series" as const,
                content_type: "series",
              })),
            ]);
    return {
      title,
      kind,
      items: merged,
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
  const backHref = result.backHref || "#/home";
  if (result.error && !result.items.length) {
    return `<div class="state-box"><h1>${escapeHtml(result.title)}</h1><p class="error">${escapeHtml(result.error)}</p>
      <button type="button" class="catalog-back-btn" data-tv-focusable data-tv-zone="chrome" data-tv-row="catalog-back" data-nav="${backHref}">${icons.back}<span>بازگشت</span></button></div>`;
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
          data-nav="${backHref}"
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
              // One shared row id → focus engine steps by visual Y bands (real columns),
              // not by a hard-coded 4-column index that skips rows on TV layouts.
              return renderPosterCard(item, itemKind, {
                row: `category-${categoryId}`,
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

    const base = kind === "movies" ? MOVIES_PAGE_RAILS : SERIES_PAGE_RAILS;
    // Core page rails start immediately; genres append when ready.
    const controller = bindProgressiveRails(root, [...base]);
    unbindPageRails = () => controller.destroy();
    void fetchGenreRails(kind === "movies" ? "movies" : "series").then((genres) => {
      controller.appendDefs(genres);
    });
    return;
  }

  const page = root.querySelector<HTMLElement>("[data-catalog-page]");
  if (!page) return;
  bindCatalogChrome(root, page);
}

function bindCatalogChrome(_root: HTMLElement, page: HTMLElement): void {
  const isCategoryList = page.hasAttribute("data-category-list");
  let lastGridCard: HTMLElement | null = null;
  /** Blocks duplicate OK/Enter/Space/virtual-remote clicks that would skip a row. */
  let stepLock = false;

  const gridCards = () =>
    Array.from(page.querySelectorAll<HTMLElement>(".poster-card[data-tv-focusable]")).filter(
      (el) => el.isConnected && !el.hidden,
    );

  /** Visual-row band ≈ half a poster height so one CSS grid row = one step. */
  const rowBandPx = (cards: HTMLElement[]) => {
    let minH = Number.POSITIVE_INFINITY;
    for (const card of cards) {
      const h = card.getBoundingClientRect().height;
      if (h > 0) minH = Math.min(minH, h);
    }
    if (!Number.isFinite(minH)) return 56;
    return Math.max(48, Math.round(minH * 0.4));
  };

  /** Group posters into visual rows (same Y band), physical left→right within each row. */
  const rowsOf = (cards: HTMLElement[]) => {
    const band = rowBandPx(cards);
    const sorted = [...cards].sort((a, b) => {
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      if (Math.abs(ar.top - br.top) > band) return ar.top - br.top;
      return ar.left - br.left;
    });
    const rows: HTMLElement[][] = [];
    for (const card of sorted) {
      const top = card.getBoundingClientRect().top;
      const last = rows[rows.length - 1];
      if (last && Math.abs(last[0]!.getBoundingClientRect().top - top) <= band) {
        last.push(card);
      } else {
        rows.push([card]);
      }
    }
    return rows;
  };

  const rememberCard = (el: HTMLElement | null) => {
    if (el && page.contains(el) && el.matches(".poster-card[data-tv-focusable]")) {
      if (lastGridCard && lastGridCard !== el) {
        lastGridCard.removeAttribute("data-category-anchor");
      }
      lastGridCard = el;
      el.setAttribute("data-category-anchor", "1");
    }
  };

  /**
   * Category pager: move exactly ONE visual grid row from the last/current card.
   * Works for TV remote OK, virtual remote select, and keyboard Enter/Space.
   */
  const stepCategoryRow = (dir: "up" | "down", pagerBtn: HTMLElement) => {
    const cards = gridCards();
    if (!cards.length) return;

    // Prefer last remembered poster when focus is on the pager itself.
    const active = document.activeElement as HTMLElement | null;
    const activeCard =
      active && page.contains(active) && active.matches(".poster-card[data-tv-focusable]")
        ? active
        : null;
    const anchor =
      activeCard ||
      (lastGridCard && lastGridCard.isConnected ? lastGridCard : null) ||
      cards[0]!;

    const rows = rowsOf(cards);
    let rowIndex = rows.findIndex((row) => row.includes(anchor));
    if (rowIndex < 0) rowIndex = 0;
    const colIndex = Math.max(0, rows[rowIndex]!.indexOf(anchor));

    const nextRowIndex = dir === "down" ? rowIndex + 1 : rowIndex - 1;
    if (nextRowIndex < 0 || nextRowIndex >= rows.length) {
      // Edge: keep focus on pager so another OK does nothing harmful.
      rememberCard(anchor);
      focusElement(pagerBtn);
      return;
    }

    const nextRow = rows[nextRowIndex]!;
    const target = nextRow[Math.min(colIndex, nextRow.length - 1)] || nextRow[0]!;
    rememberCard(target);
    // Land focus on the card so the ring follows the exact place we stepped from.
    focusElement(target);
  };

  if (isCategoryList) {
    page.addEventListener(
      "focusin",
      (event) => {
        rememberCard(event.target as HTMLElement | null);
      },
      true,
    );

    page.querySelectorAll<HTMLElement>("[data-catalog-scroll]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        if (stepLock) return;
        stepLock = true;
        const dir = btn.getAttribute("data-catalog-scroll") === "up" ? "up" : "down";
        try {
          stepCategoryRow(dir, btn);
        } finally {
          window.setTimeout(() => {
            stepLock = false;
          }, 200);
        }
      });
    });
  }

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
