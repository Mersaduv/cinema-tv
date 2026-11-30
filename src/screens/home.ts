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

export async function renderHomeScreen(): Promise<string> {
  const result = await apiGet<HomeCritical>("/home/critical");

  if (!result.ok || !result.data) {
    return `
      <div class="state-box">
        <h1>خانه</h1>
        <p class="error">API در دسترس نیست: ${result.message || "unknown"}</p>
        <p class="muted">آدرس API را با ?api= بررسی کنید.</p>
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

  return `
    <div class="page">
      <h1>خانه</h1>
      ${renderRail("ویژه فیلم", featuredMovies)}
      ${renderRail("ویژه سریال", featuredSeries)}
      ${renderRail("تازه‌های سایت", `${freshMovies}${freshSeries}`)}
      ${renderRail("ترند", trending)}
      ${renderRail("محبوب", popular)}
    </div>
  `;
}
