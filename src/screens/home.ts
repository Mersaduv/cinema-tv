import { apiGet } from "../lib/api";
import { emptyHeroHtml, renderHeroFromMeta } from "../ui/hero";
import { cardMeta, renderPosterCard, renderRail, type CatalogCard } from "../ui/cards";

type Pool = { items?: CatalogCard[] };

type HomeCritical = {
  editorial_featured_movies?: Pool;
  editorial_featured_series?: Pool;
  site_fresh_movies?: Pool;
  site_fresh_series?: Pool;
  trending_movies?: Pool;
  popular_movies?: Pool;
};

function cards(
  items: CatalogCard[] | undefined,
  kind: "movie" | "series",
  row: string,
): string {
  return (items || [])
    .slice(0, 12)
    .map((item, index) =>
      renderPosterCard(item, kind, { row, autofocus: row === "fresh-movies" && index === 0 }),
    )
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
  const first =
    data.site_fresh_movies?.items?.[0] ||
    data.editorial_featured_movies?.items?.[0] ||
    data.trending_movies?.items?.[0] ||
    data.popular_movies?.items?.[0] ||
    data.site_fresh_series?.items?.[0] ||
    data.editorial_featured_series?.items?.[0];

  const hero = first
    ? renderHeroFromMeta(cardMeta(first, first.content_type === "series" ? "series" : "movie"))
    : emptyHeroHtml();

  const rails = [
    renderRail(
      "محتوای ویژه — فیلم",
      cards(data.editorial_featured_movies?.items, "movie", "featured-movies"),
      categoryHref("featured-movies", "محتوای ویژه — فیلم"),
      "featured-movies",
    ),
    renderRail(
      "محتوای ویژه — سریال",
      cards(data.editorial_featured_series?.items, "series", "featured-series"),
      categoryHref("featured-series", "محتوای ویژه — سریال"),
      "featured-series",
    ),
    renderRail(
      "تازه‌های سینما — فیلم",
      cards(data.site_fresh_movies?.items, "movie", "fresh-movies"),
      categoryHref("latest-movies", "تازه‌های سینما — فیلم"),
      "fresh-movies",
    ),
    renderRail(
      "تازه‌های سینما — سریال",
      cards(data.site_fresh_series?.items, "series", "fresh-series"),
      categoryHref("latest-series", "تازه‌های سینما — سریال"),
      "fresh-series",
    ),
    renderRail(
      "ترندینگ",
      cards(data.trending_movies?.items, "movie", "trending"),
      categoryHref("trending-movies", "ترندینگ"),
      "trending",
    ),
    renderRail(
      "محبوب در سینما",
      cards(data.popular_movies?.items, "movie", "popular"),
      categoryHref("popular-movies", "محبوب در سینما"),
      "popular",
    ),
  ]
    .filter(Boolean)
    .join("");

  return `
    <div class="page home-page movie-section">
      <div id="tv-hero-host">${hero}</div>
      ${rails || `<div class="empty">محتوایی برای نمایش نیست.</div>`}
    </div>
  `;
}
