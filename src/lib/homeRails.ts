import { apiGet } from "./api";
import { categoryMoreHref } from "./categoryHref";
import {
  renderEpisodeRail,
  renderPosterCard,
  renderRail,
  type CatalogCard,
  type LatestEpisodeCard,
} from "../ui/cards";

/** Poster cards per rail; 9th slot is «مشاهده بیشتر». */
export const RAIL_ITEM_LIMIT = 8;

export function extractCatalogItems(payload: unknown): CatalogCard[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload as CatalogCard[];
  const root = payload as Record<string, unknown>;
  if (Array.isArray(root.items)) return root.items as CatalogCard[];
  if (Array.isArray(root.movies)) return root.movies as CatalogCard[];
  if (Array.isArray(root.series)) return root.series as CatalogCard[];
  if (Array.isArray(root.data)) return root.data as CatalogCard[];
  return [];
}

export function extractLatestEpisodes(payload: unknown): LatestEpisodeCard[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;
  const items = Array.isArray(root.items)
    ? root.items
    : Array.isArray((root.data as Record<string, unknown> | undefined)?.items)
      ? ((root.data as Record<string, unknown>).items as unknown[])
      : [];
  return items
    .map((row) => {
      const item = (row || {}) as Record<string, unknown>;
      const series = (item.series || {}) as Record<string, unknown>;
      const slug = String(series.slug || "").trim();
      if (!slug) return null;
      return {
        id: Number(item.id) || 0,
        title: item.title == null ? null : String(item.title),
        season_number: Number(item.season_number) || 1,
        episode_number: Number(item.episode_number) || 1,
        still_url: (item.still_url as string | null) || null,
        series: {
          slug,
          title: String(series.title || "سریال"),
        },
      } satisfies LatestEpisodeCard;
    })
    .filter((item): item is LatestEpisodeCard => Boolean(item));
}

export type RailKind = "movie" | "series" | "mixed";

export type RailDef = {
  id: string;
  title: string;
  kind: RailKind;
  /** critical key(s) from /home/critical, or API fetch */
  mode: "critical" | "api";
  /** for critical: pool keys to merge */
  criticalKeys?: string[];
  /** for api */
  apiPath?: string;
  moreHref?: string;
  /** only for movies/series pages */
  page?: "home" | "movies" | "series";
  /** landscape episode cards instead of posters */
  variant?: "poster" | "episode";
};

type Pool = { items?: CatalogCard[] };
export type HomeCriticalPayload = Record<string, Pool | undefined>;

type FilterGenre = {
  id?: number | string;
  name?: string;
  slug?: string;
  tmdb_id?: number | null;
};
/** Matches /filter-options payload (cinema-front FilterOptions). */
type FilterOptions = {
  catalog_genres?: FilterGenre[];
  movie_genres?: FilterGenre[];
  tv_genres?: FilterGenre[];
  /** Legacy/alias — not returned by current backend. */
  genres?: FilterGenre[];
};

/**
 * Home rails — mirrors cinema-front app/page.tsx + HomeDeferredRails order.
 * Featured pools stay in the hero only (not separate rails).
 */
export const HOME_RAIL_DEFS: RailDef[] = [
  {
    id: "site-fresh",
    title: "جدیدترین آپلود های Cinema",
    kind: "mixed",
    mode: "critical",
    criticalKeys: ["site_fresh_movies", "site_fresh_series"],
    moreHref: categoryMoreHref({
      id: "site-fresh",
      title: "جدیدترین آپلود های Cinema",
      kind: "mixed",
      sort: "created",
    }),
    page: "home",
  },
  {
    id: "trending-mixed",
    title: "جدید و محبوب",
    kind: "mixed",
    mode: "critical",
    criticalKeys: [
      "trending_movies",
      "trending_series",
      "trending_fallback_movies",
      "trending_fallback_series",
    ],
    moreHref: categoryMoreHref({
      id: "trending-mixed",
      title: "جدید و محبوب",
      kind: "mixed",
      sort: "trending",
    }),
    page: "home",
  },
  {
    id: "popular-movies",
    title: "محبوب‌ترین فیلم‌ها",
    kind: "movie",
    mode: "critical",
    criticalKeys: ["popular_movies"],
    moreHref: categoryMoreHref({
      id: "popular-movies",
      title: "محبوب‌ترین فیلم‌ها",
      kind: "movie",
      sort: "popular",
      catalog: "movies",
    }),
    page: "home",
  },
  {
    id: "popular-series",
    title: "محبوب‌ترین سریال‌ها",
    kind: "series",
    mode: "api",
    apiPath: "/series?per_page=8&sort=popular&carousel=1",
    moreHref: categoryMoreHref({
      id: "popular-series",
      title: "محبوب‌ترین سریال‌ها",
      kind: "series",
      sort: "popular",
      catalog: "series",
    }),
    page: "home",
  },
  {
    id: "latest-episodes",
    title: "آخرین قسمت ها در سینما",
    kind: "series",
    mode: "api",
    apiPath: "__latest_episodes__",
    variant: "episode",
    page: "home",
  },
  {
    id: "popular-hybrid",
    title: "محبوب در سینما",
    kind: "movie",
    mode: "api",
    apiPath: "/movies?per_page=8&sort=popular_hybrid&carousel=1",
    moreHref: categoryMoreHref({
      id: "popular-hybrid",
      title: "محبوب در سینما",
      kind: "movie",
      sort: "popular_hybrid",
      catalog: "movies",
    }),
    page: "home",
  },
  {
    id: "top-rated-movies",
    title: "بهترین امتیاز — فیلم",
    kind: "movie",
    mode: "api",
    apiPath: "/movies?per_page=8&sort=top_rated&min_rating=7&carousel=1",
    moreHref: categoryMoreHref({
      id: "top-rated-movies",
      title: "بهترین امتیاز — فیلم",
      kind: "movie",
      sort: "top_rated",
      minRating: 7,
      catalog: "movies",
    }),
    page: "home",
  },
  {
    id: "top-rated-series",
    title: "بهترین امتیاز — سریال",
    kind: "series",
    mode: "api",
    apiPath: "/series?per_page=8&sort=top_rated&min_rating=7&carousel=1",
    moreHref: categoryMoreHref({
      id: "top-rated-series",
      title: "بهترین امتیاز — سریال",
      kind: "series",
      sort: "top_rated",
      minRating: 7,
      catalog: "series",
    }),
    page: "home",
  },
  {
    id: "animation",
    title: "انیمیشن و کارتون",
    kind: "mixed",
    mode: "api",
    apiPath: "__animation_merged__",
    moreHref: categoryMoreHref({
      id: "animation",
      title: "انیمیشن و کارتون",
      kind: "mixed",
      sort: "release_year_desc",
      genreSlugs: "animation,cartoon,anime",
    }),
    page: "home",
  },
];

/** Same order/slugs as cinema-front HOME_GENRE_RAIL_DEFINITIONS. */
export const HOME_GENRE_DEFS: Array<{ slug: string; title: string; kind: RailKind }> = [
  { slug: "short", title: "سریال کوتاه", kind: "series" },
  { slug: "reality", title: "رئالیتی شو", kind: "series" },
  { slug: "action", title: "اکشن", kind: "mixed" },
  { slug: "comedy", title: "کمدی", kind: "mixed" },
  { slug: "horror", title: "ترسناک", kind: "mixed" },
  { slug: "fantasy", title: "فانتزی", kind: "mixed" },
  { slug: "drama", title: "درام", kind: "mixed" },
  { slug: "science-fiction", title: "علمی تخیلی", kind: "mixed" },
  { slug: "sci-fi-fantasy", title: "علمی تخیلی و فانتزی", kind: "series" },
  { slug: "mystery", title: "معمایی", kind: "mixed" },
  { slug: "romance", title: "عاشقانه", kind: "mixed" },
  { slug: "adventure", title: "ماجراجویی", kind: "mixed" },
  { slug: "thriller", title: "هیجان‌انگیز", kind: "mixed" },
  { slug: "history", title: "تاریخی", kind: "mixed" },
  { slug: "war", title: "جنگی", kind: "mixed" },
  { slug: "documentary", title: "مستند", kind: "mixed" },
  { slug: "crime", title: "جنایی", kind: "mixed" },
  { slug: "family", title: "خانوادگی", kind: "mixed" },
  { slug: "anime-animation", title: "انیمه و انیمیشن", kind: "mixed" },
  { slug: "western", title: "وسترن", kind: "mixed" },
  { slug: "music", title: "موزیک", kind: "mixed" },
  { slug: "biography", title: "زندگی‌نامه", kind: "mixed" },
  { slug: "war-politics", title: "جنگ و سیاست", kind: "series" },
  { slug: "animation", title: "انیمیشن", kind: "mixed" },
  { slug: "noir-mystery", title: "رازآلود", kind: "mixed" },
  { slug: "tv-movie", title: "فیلم تلویزیونی", kind: "movie" },
];

/** Movies page rails — TV rail UX + front «جدیدترین‌ها» first. */
export const MOVIES_PAGE_RAILS: RailDef[] = [
  {
    id: "m-latest",
    title: "جدیدترین‌ها",
    kind: "movie",
    mode: "api",
    apiPath: "/movies?per_page=8&sort=release_year_desc&carousel=1",
    moreHref: categoryMoreHref({
      id: "latest-movies",
      title: "جدیدترین‌ها",
      kind: "movie",
      sort: "release_year_desc",
      catalog: "movies",
    }),
    page: "movies",
  },
  {
    id: "m-featured",
    title: "محتوای ویژه — فیلم",
    kind: "movie",
    mode: "api",
    apiPath: "/movies?per_page=8&sort=featured&carousel=1",
    moreHref: categoryMoreHref({
      id: "featured-movies",
      title: "محتوای ویژه — فیلم",
      kind: "movie",
      sort: "featured",
      catalog: "movies",
    }),
    page: "movies",
  },
  {
    id: "m-fresh",
    title: "تازه‌های سینما — فیلم",
    kind: "movie",
    mode: "api",
    apiPath: "/movies?per_page=8&sort=created&carousel=1",
    moreHref: categoryMoreHref({
      id: "created-movies",
      title: "تازه‌های سینما — فیلم",
      kind: "movie",
      sort: "created",
      catalog: "movies",
    }),
    page: "movies",
  },
  {
    id: "m-trending",
    title: "ترندینگ",
    kind: "movie",
    mode: "api",
    apiPath: "/movies?per_page=8&sort=trending&carousel=1",
    moreHref: categoryMoreHref({
      id: "trending-movies",
      title: "ترندینگ",
      kind: "movie",
      sort: "trending",
      catalog: "movies",
    }),
    page: "movies",
  },
  {
    id: "m-popular",
    title: "محبوب‌ترین فیلم‌ها",
    kind: "movie",
    mode: "api",
    apiPath: "/movies?per_page=8&sort=popular&carousel=1",
    moreHref: categoryMoreHref({
      id: "popular-movies",
      title: "محبوب‌ترین فیلم‌ها",
      kind: "movie",
      sort: "popular",
      catalog: "movies",
    }),
    page: "movies",
  },
  {
    id: "m-top",
    title: "بهترین امتیاز — فیلم",
    kind: "movie",
    mode: "api",
    apiPath: "/movies?per_page=8&sort=top_rated&min_rating=7&carousel=1",
    moreHref: categoryMoreHref({
      id: "top-rated-movies",
      title: "بهترین امتیاز — فیلم",
      kind: "movie",
      sort: "top_rated",
      minRating: 7,
      catalog: "movies",
    }),
    page: "movies",
  },
];

/** Series page rails — TV rail UX + front «جدیدترین‌ها» first. */
export const SERIES_PAGE_RAILS: RailDef[] = [
  {
    id: "s-latest",
    title: "جدیدترین‌ها",
    kind: "series",
    mode: "api",
    apiPath: "/series?per_page=8&sort=release_year_desc&carousel=1",
    moreHref: categoryMoreHref({
      id: "latest-series-year",
      title: "جدیدترین‌ها",
      kind: "series",
      sort: "release_year_desc",
      catalog: "series",
    }),
    page: "series",
  },
  {
    id: "s-featured",
    title: "محتوای ویژه — سریال",
    kind: "series",
    mode: "api",
    apiPath: "/series?per_page=8&sort=featured&carousel=1",
    moreHref: categoryMoreHref({
      id: "featured-series",
      title: "محتوای ویژه — سریال",
      kind: "series",
      sort: "featured",
      catalog: "series",
    }),
    page: "series",
  },
  {
    id: "s-fresh",
    title: "تازه‌های سینما — سریال",
    kind: "series",
    mode: "api",
    apiPath: "/series?per_page=8&sort=episode_arrived&carousel=1",
    moreHref: categoryMoreHref({
      id: "latest-series",
      title: "تازه‌های سینما — سریال",
      kind: "series",
      sort: "episode_arrived",
      catalog: "series",
    }),
    page: "series",
  },
  {
    id: "s-trending",
    title: "ترندینگ سریال",
    kind: "series",
    mode: "api",
    apiPath: "/series?per_page=8&sort=trending&carousel=1",
    moreHref: categoryMoreHref({
      id: "trending-series",
      title: "ترندینگ سریال",
      kind: "series",
      sort: "trending",
      catalog: "series",
    }),
    page: "series",
  },
  {
    id: "s-popular",
    title: "محبوب‌ترین سریال‌ها",
    kind: "series",
    mode: "api",
    apiPath: "/series?per_page=8&sort=popular&carousel=1",
    moreHref: categoryMoreHref({
      id: "popular-series",
      title: "محبوب‌ترین سریال‌ها",
      kind: "series",
      sort: "popular",
      catalog: "series",
    }),
    page: "series",
  },
  {
    id: "s-top",
    title: "بهترین امتیاز — سریال",
    kind: "series",
    mode: "api",
    apiPath: "/series?per_page=8&sort=top_rated&min_rating=7&carousel=1",
    moreHref: categoryMoreHref({
      id: "top-rated-series",
      title: "بهترین امتیاز — سریال",
      kind: "series",
      sort: "top_rated",
      minRating: 7,
      catalog: "series",
    }),
    page: "series",
  },
];

function dedupe(items: CatalogCard[]): CatalogCard[] {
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

function withCatalogKind(items: CatalogCard[], kind: "movie" | "series"): CatalogCard[] {
  return items.map((item) => ({
    ...item,
    kind,
    content_type: kind,
  }));
}

function ratingScore(item: CatalogCard): number {
  const raw = item.rating ?? item.filter_rating ?? item.details?.rating ?? 0;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : 0;
}

/** cinema-front mergePopularItems — interleave movies+series by rating. */
export function mergePopularItems(
  movies: CatalogCard[],
  series: CatalogCard[],
  limit = RAIL_ITEM_LIMIT,
): CatalogCard[] {
  return dedupe([
    ...withCatalogKind(movies, "movie"),
    ...withCatalogKind(series, "series"),
  ])
    .sort((left, right) => {
      const diff = ratingScore(right) - ratingScore(left);
      if (diff !== 0) return diff;
      return Number(right.id || 0) - Number(left.id || 0);
    })
    .slice(0, limit);
}

function releaseYearScore(item: CatalogCard): number {
  const n = Number(item.release_year || 0);
  return Number.isFinite(n) ? n : 0;
}

export function mergeByReleaseYear(
  movies: CatalogCard[],
  series: CatalogCard[],
  limit = RAIL_ITEM_LIMIT,
): CatalogCard[] {
  return dedupe([
    ...withCatalogKind(movies, "movie"),
    ...withCatalogKind(series, "series"),
  ])
    .sort((left, right) => {
      const diff = releaseYearScore(right) - releaseYearScore(left);
      if (diff !== 0) return diff;
      return Number(right.id || 0) - Number(left.id || 0);
    })
    .slice(0, limit);
}

/** Same pool resolution as cinema-front findGenreBySlug / genrePool. */
function genrePool(filterOptions: FilterOptions | null | undefined): FilterGenre[] {
  if (!filterOptions) return [];
  const seen = new Set<string>();
  const pool: FilterGenre[] = [];
  for (const genre of [
    ...(filterOptions.catalog_genres ?? []),
    ...(filterOptions.movie_genres ?? []),
    ...(filterOptions.tv_genres ?? []),
    ...(filterOptions.genres ?? []),
  ]) {
    const id = genre?.id;
    if (id == null || id === "") continue;
    const key = String(id);
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push(genre);
  }
  return pool;
}

function findGenreBySlug(
  filterOptions: FilterOptions | null | undefined,
  slug: string,
): FilterGenre | null {
  const needle = slug.toLowerCase();
  return (
    genrePool(filterOptions).find((genre) => String(genre.slug || "").toLowerCase() === needle) ||
    null
  );
}

export function poolItems(data: HomeCriticalPayload | undefined, keys: string[]): CatalogCard[] {
  if (!data) return [];
  const items: CatalogCard[] = [];
  for (const key of keys) {
    const pool = data[key];
    if (pool?.items?.length) items.push(...pool.items);
  }
  return dedupe(items);
}

export function cardsHtml(
  items: CatalogCard[],
  kind: RailKind,
  row: string,
  autofocusFirst = false,
): string {
  const fallback: "movie" | "series" = kind === "series" ? "series" : "movie";
  return items
    .slice(0, RAIL_ITEM_LIMIT)
    .map((item, index) => {
      const itemKind =
        kind === "mixed"
          ? String(item.content_type || item.kind || item.type || "").includes("series")
            ? "series"
            : "movie"
          : fallback;
      return renderPosterCard(item, itemKind, {
        row,
        autofocus: autofocusFirst && index === 0,
      });
    })
    .join("");
}

export function renderRailFromItems(
  def: RailDef,
  items: CatalogCard[],
  autofocusFirst = false,
): string {
  return renderRail(
    def.title,
    cardsHtml(items, def.kind, def.id, autofocusFirst),
    def.moreHref,
    def.id,
  );
}

export async function fetchRailItems(
  def: RailDef,
  critical?: HomeCriticalPayload,
): Promise<CatalogCard[]> {
  if (def.mode === "critical") {
    return poolItems(critical, def.criticalKeys || []).slice(0, RAIL_ITEM_LIMIT);
  }
  if (!def.apiPath) return [];
  if (def.apiPath.startsWith("__mixed_genre__:")) {
    return fetchMaybeMixed(def.apiPath);
  }
  if (def.apiPath === "__animation_merged__") {
    return fetchAnimationMerged();
  }
  if (def.apiPath === "__latest_episodes__") {
    return [];
  }
  const result = await apiGet(def.apiPath);
  if (!result.ok) return [];
  return extractCatalogItems(result.data).slice(0, RAIL_ITEM_LIMIT);
}

export async function fetchLatestEpisodeItems(): Promise<LatestEpisodeCard[]> {
  const result = await apiGet("/home/latest-episodes?limit=12");
  if (!result.ok) return [];
  return extractLatestEpisodes(result.data).slice(0, 12);
}

export async function buildRailHtml(
  def: RailDef,
  critical?: HomeCriticalPayload,
  autofocusFirst = false,
): Promise<string> {
  if (def.variant === "episode" || def.apiPath === "__latest_episodes__") {
    const episodes = await fetchLatestEpisodeItems();
    return renderEpisodeRail(def.title, episodes, def.id, autofocusFirst);
  }
  const items = await fetchRailItems(def, critical);
  return renderRailFromItems(def, items, autofocusFirst);
}

async function fetchAnimationMerged(): Promise<CatalogCard[]> {
  // Prefer resolved genre ids (cinema-front animation subtypes); fall back to slugs.
  const opts = await apiGet<FilterOptions>("/filter-options");
  const pool = genrePool(opts.ok ? opts.data : null);
  const resolvedIds = ["animation", "cartoon", "anime"]
    .map((slug) => {
      const hit = pool.find((g) => String(g.slug || "").toLowerCase() === slug);
      return hit?.id;
    })
    .filter((id): id is string | number => id != null && id !== "")
    .map((id) => String(id));
  // Backend accepts up to ~3 genre filters for carousel rails.
  const genreQuery =
    resolvedIds.length > 0
      ? `genre_ids=${resolvedIds.slice(0, 3).map(encodeURIComponent).join(",")}`
      : "genre_slugs=animation,cartoon,anime";
  const qs = `per_page=8&sort=release_year_desc&carousel=1&${genreQuery}`;
  const [movies, series] = await Promise.all([
    apiGet(`/movies?${qs}`),
    apiGet(`/series?${qs}`),
  ]);
  return mergeByReleaseYear(
    extractCatalogItems(movies.ok ? movies.data : undefined),
    extractCatalogItems(series.ok ? series.data : undefined),
  );
}

/**
 * Build genre rails in the same order as cinema-front HOME_GENRE_RAIL_DEFINITIONS.
 * - home: movies / series / mixed (merged) per definition
 * - movies: only movie+mixed defs, forced to /movies + genre_ids
 * - series: only series+mixed defs, forced to /series + genre_ids
 */
export async function fetchGenreRails(
  page: "home" | "movies" | "series",
): Promise<RailDef[]> {
  const opts = await apiGet<FilterOptions>("/filter-options");
  if (!opts.ok || !opts.data) return [];

  const defs: RailDef[] = [];
  for (const g of HOME_GENRE_DEFS) {
    if (page === "movies" && g.kind === "series") continue;
    if (page === "series" && g.kind === "movie") continue;

    const match = findGenreBySlug(opts.data, g.slug);
    if (!match?.id) continue;

    const genreId = String(match.id);
    const idEnc = encodeURIComponent(genreId);

    // Page scope overrides merged kind (movies page never hits /series).
    const railKind: RailKind =
      page === "movies" ? "movie" : page === "series" ? "series" : g.kind;

    const apiPath =
      railKind === "mixed"
        ? `__mixed_genre__:${idEnc}`
        : railKind === "series"
          ? `/series?per_page=8&sort=popular&carousel=1&genre_ids=${idEnc}`
          : `/movies?per_page=8&sort=popular&carousel=1&genre_ids=${idEnc}`;

    defs.push({
      id: `genre-${g.slug}-${page}`,
      title: g.title,
      kind: railKind,
      mode: "api",
      apiPath,
      moreHref: categoryMoreHref({
        id: `genre-${genreId}`,
        title: g.title,
        kind: railKind,
        sort: "popular",
        genreIds: genreId,
        catalog:
          railKind === "series" ? "series" : railKind === "movie" ? "movies" : undefined,
      }),
      page,
    });
  }
  return defs;
}

export async function fetchMaybeMixed(path: string): Promise<CatalogCard[]> {
  if (path.startsWith("__mixed_genre__:")) {
    const id = path.slice("__mixed_genre__:".length);
    const [movies, series] = await Promise.all([
      apiGet(`/movies?per_page=8&sort=popular&carousel=1&genre_ids=${id}`),
      apiGet(`/series?per_page=8&sort=popular&carousel=1&genre_ids=${id}`),
    ]);
    return mergePopularItems(
      extractCatalogItems(movies.ok ? movies.data : undefined),
      extractCatalogItems(series.ok ? series.data : undefined),
    );
  }
  const result = await apiGet(path);
  if (!result.ok) return [];
  return extractCatalogItems(result.data).slice(0, RAIL_ITEM_LIMIT);
}

export function railSlotHtml(def: RailDef, index: number): string {
  return `<div class="rail-slot" data-rail-slot="${escapeAttr(def.id)}" data-rail-index="${index}" hidden></div>`;
}

export function railSkeleton(title: string): string {
  return `<section class="rail rail-skeleton" aria-hidden="true"><div class="rail-head"><h2 class="rail-title">${escapeHtml(title)}</h2></div><div class="rail-track movie-rail-track"><div class="poster-card skeleton-card"></div><div class="poster-card skeleton-card"></div><div class="poster-card skeleton-card"></div><div class="poster-card skeleton-card"></div></div></section>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, "&#39;");
}
