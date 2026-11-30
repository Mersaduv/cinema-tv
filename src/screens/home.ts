import { apiGet } from "../lib/api";
import { renderPosterCard, renderRail, type CatalogCard } from "../ui/cards";

type Pool = { items?: CatalogCard[] };

type HomeCritical = {
  editorial_featured_movies?: Pool;
  editorial_featured_series?: Pool;
  site_fresh_movies?: Pool;
  site_fresh_series?: Pool;
  trending_movies?: Pool;
  popular_movies?: Pool;
};

function cards(items: CatalogCard[] | undefined, kind: "movie" | "series"): string {
  return (items || [])
    .slice(0, 12)
    .map((item) => renderPosterCard(item, kind))
    .join("");
}

function categoryHref(id: string, title: string): string {
  return `#/category/${encodeURIComponent(id)}?title=${encodeURIComponent(title)}`;
}

export async function renderHomeScreen(): Promise<string> {
  const result = await apiGet<HomeCritical>("/home/critical");

  if (!result.ok || !result.data) {
    return `
      <div class="state-box">
        <h1>خانه</h1>
        <p class="error">API در دسترس نیست: ${result.message || "unknown"}</p>
        <p class="muted">آدرس فعلی را در تنظیمات بررسی کنید یا با ?api= ست کنید.</p>
      </div>
    `;
  }

  const data = result.data;
  const featuredMovies = cards(data.editorial_featured_movies?.items, "movie");
  const featuredSeries = cards(data.editorial_featured_series?.items, "series");
  const freshMovies = cards(data.site_fresh_movies?.items, "movie");
  const freshSeries = cards(data.site_fresh_series?.items, "series");
  const trending = cards(data.trending_movies?.items, "movie");
  const popular = cards(data.popular_movies?.items, "movie");

  const rails = [
    renderRail(
      "ویژه فیلم",
      featuredMovies,
      categoryHref("featured-movies", "ویژه فیلم"),
    ),
    renderRail(
      "ویژه سریال",
      featuredSeries,
      categoryHref("featured-series", "ویژه سریال"),
    ),
    renderRail(
      "جدیدترین فیلم‌ها",
      freshMovies,
      categoryHref("latest-movies", "جدیدترین فیلم‌ها"),
    ),
    renderRail(
      "جدیدترین سریال‌ها",
      freshSeries,
      categoryHref("latest-series", "جدیدترین سریال‌ها"),
    ),
    renderRail(
      "ترند",
      trending,
      categoryHref("trending-movies", "ترند"),
    ),
    renderRail(
      "محبوب",
      popular,
      categoryHref("popular-movies", "محبوب"),
    ),
  ]
    .filter(Boolean)
    .join("");

  return `
    <div class="page">
      <div class="page-hero">
        <div>
          <p class="eyebrow">Cinema TV</p>
          <h1>خانه</h1>
        </div>
        <button type="button" class="btn primary" data-tv-focusable data-action="open-remote">
          ریموت مجازی
        </button>
      </div>
      ${rails || `<div class="empty">محتوایی برای نمایش نیست.</div>`}
    </div>
  `;
}
