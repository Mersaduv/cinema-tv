import { apiGet } from "./api";
import { categoryMoreHref } from "./categoryHref";
import { renderPosterCard, renderRail, type CatalogCard } from "../ui/cards";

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
};

type Pool = { items?: CatalogCard[] };
export type HomeCriticalPayload = Record<string, Pool | undefined>;

type FilterGenre = { id?: number | string; name?: string; slug?: string };
type FilterOptions = { genres?: FilterGenre[] };

/** Mirrors cinema-front app/page.tsx + HomeDeferredRails order (above-fold first). */
export const HOME_RAIL_DEFS: RailDef[] = [
  {
    id: "site-fresh",
    title: "تازه‌های سینما",
    kind: "mixed",
    mode: "critical",
    criticalKeys: ["site_fresh_movies", "site_fresh_series"],
    moreHref: categoryMoreHref({
      id: "site-fresh",
      title: "تازه‌های سینما",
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
    criticalKeys: ["trending_movies", "trending_series", "trending_fallback_movies", "trending_fallback_series"],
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
    id: "featured-movies",
    title: "محتوای ویژه — فیلم",
    kind: "movie",
    mode: "critical",
    criticalKeys: ["editorial_featured_movies"],
    moreHref: categoryMoreHref({
      id: "featured-movies",
      title: "محتوای ویژه — فیلم",
      kind: "movie",
      sort: "featured",
      catalog: "movies",
    }),
    page: "home",
  },
  {
    id: "featured-series",
    title: "محتوای ویژه — سریال",
    kind: "series",
    mode: "critical",
    criticalKeys: ["editorial_featured_series"],
    moreHref: categoryMoreHref({
      id: "featured-series",
      title: "محتوای ویژه — سریال",
      kind: "series",
      sort: "featured",
      catalog: "series",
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
    apiPath: "/movies?per_page=8&sort=created&carousel=1&genre_slugs=animation",
    moreHref: categoryMoreHref({
      id: "animation",
      title: "انیمیشن و کارتون",
      kind: "mixed",
      sort: "created",
      genreSlugs: "animation",
    }),
    page: "home",
  },
];

/** Genre rails — same slugs/titles as cinema-front HOME_GENRE_RAIL_DEFINITIONS (subset loaded dynamically). */
export const HOME_GENRE_DEFS: Array<{ slug: string; title: string; kind: RailKind }> = [
  { slug: "short", title: "سریال کوتاه", kind: "series" },
  { slug: "reality", title: "رئالیتی شو", kind: "series" },
  { slug: "action", title: "اکشن", kind: "mixed" },
  { slug: "comedy", title: "کمدی", kind: "mixed" },
  { slug: "horror", title: "ترسناک", kind: "mixed" },
  { slug: "fantasy", title: "فانتزی", kind: "mixed" },
  { slug: "drama", title: "درام", kind: "mixed" },
  { slug: "science-fiction", title: "علمی تخیلی", kind: "mixed" },
  { slug: "mystery", title: "معمایی", kind: "mixed" },
  { slug: "romance", title: "عاشقانه", kind: "mixed" },
  { slug: "adventure", title: "ماجراجویی", kind: "mixed" },
  { slug: "thriller", title: "هیجان‌انگیز", kind: "mixed" },
  { slug: "history", title: "تاریخی", kind: "mixed" },
  { slug: "war", title: "جنگی", kind: "mixed" },
  { slug: "documentary", title: "مستند", kind: "mixed" },
  { slug: "crime", title: "جنایی", kind: "mixed" },
  { slug: "family", title: "خانوادگی", kind: "mixed" },
  { slug: "animation", title: "انیمیشن", kind: "mixed" },
];

export const MOVIES_PAGE_RAILS: RailDef[] = [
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
      id: "latest-movies",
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

export const SERIES_PAGE_RAILS: RailDef[] = [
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

export async function fetchRailItems(def: RailDef, critical?: HomeCriticalPayload): Promise<CatalogCard[]> {
  if (def.mode === "critical") {
    return poolItems(critical, def.criticalKeys || []).slice(0, RAIL_ITEM_LIMIT);
  }
  if (!def.apiPath) return [];
  if (def.apiPath.startsWith("__mixed_genre__:")) {
    return fetchMaybeMixed(def.apiPath);
  }
  const result = await apiGet(def.apiPath);
  if (!result.ok) return [];
  return extractCatalogItems(result.data).slice(0, RAIL_ITEM_LIMIT);
}

export async function fetchGenreRails(
  page: "home" | "movies" | "series",
): Promise<RailDef[]> {
  const opts = await apiGet<FilterOptions>("/filter-options");
  const genres = opts.data?.genres || [];
  const bySlug = new Map(
    genres
      .filter((g) => g.slug)
      .map((g) => [String(g.slug).toLowerCase(), g] as const),
  );

  const defs: RailDef[] = [];
  for (const g of HOME_GENRE_DEFS) {
    if (page === "movies" && g.kind === "series") continue;
    if (page === "series" && g.kind === "movie") continue;

    const match = bySlug.get(g.slug.toLowerCase());
    if (!match?.id) continue;
    const id = encodeURIComponent(String(match.id));
    const kind = page === "movies" ? "movie" : page === "series" ? "series" : g.kind;
    const base =
      kind === "series"
        ? `/series?per_page=8&sort=popular&carousel=1&genre_ids=${id}`
        : `/movies?per_page=8&sort=popular&carousel=1&genre_ids=${id}`;

    const railKind = kind === "mixed" ? "mixed" : kind;
    defs.push({
      id: `genre-${g.slug}-${page}`,
      title: g.title,
      kind: railKind,
      mode: "api",
      apiPath:
        kind === "mixed"
          ? `/movies?per_page=8&sort=popular&carousel=1&genre_ids=${id}`
          : base,
      moreHref: categoryMoreHref({
        id: `genre-${match.id}`,
        title: g.title,
        kind: railKind,
        sort: "popular",
        genreIds: match.id,
        catalog: railKind === "series" ? "series" : railKind === "movie" ? "movies" : undefined,
      }),
      page,
    });

    // For mixed home genres, also pull series and merge at fetch time via special path marker
    if (page === "home" && g.kind === "mixed") {
      defs[defs.length - 1]!.apiPath = `__mixed_genre__:${id}`;
    }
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
    const merged = [
      ...extractCatalogItems(movies.ok ? movies.data : undefined),
      ...extractCatalogItems(series.ok ? series.data : undefined),
    ];
    return dedupe(merged).slice(0, RAIL_ITEM_LIMIT);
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
