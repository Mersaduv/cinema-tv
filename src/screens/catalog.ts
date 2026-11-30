import { apiGet } from "../lib/api";
import { emptyHeroHtml, renderHeroFromMeta } from "../ui/hero";
import { cardMeta, renderPosterCard, type CatalogCard } from "../ui/cards";

type ListPayload = {
  items?: CatalogCard[];
  data?: CatalogCard[];
  movies?: CatalogCard[];
  series?: CatalogCard[];
};

type CategoryDef = {
  title: string;
  kind: "movie" | "series";
  path: string;
};

const CATEGORIES: Record<string, CategoryDef> = {
  "latest-movies": {
    title: "جدیدترین فیلم‌ها",
    kind: "movie",
    path: "/movies?per_page=48&sort=created",
  },
  "latest-series": {
    title: "جدیدترین سریال‌ها",
    kind: "series",
    path: "/series?per_page=48&sort=created",
  },
  "trending-movies": {
    title: "ترند",
    kind: "movie",
    path: "/movies?per_page=48&sort=trending",
  },
  "popular-movies": {
    title: "محبوب",
    kind: "movie",
    path: "/movies?per_page=48&sort=popular",
  },
  "featured-movies": {
    title: "ویژه فیلم",
    kind: "movie",
    path: "/movies?per_page=48&sort=featured",
  },
  "featured-series": {
    title: "ویژه سریال",
    kind: "series",
    path: "/series?per_page=48&sort=featured",
  },
};

export function extractCatalogItems(
  payload: ListPayload | CatalogCard[] | undefined,
): CatalogCard[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.items)) return payload.items;
  if (Array.isArray(payload.movies)) return payload.movies;
  if (Array.isArray(payload.series)) return payload.series;
  if (Array.isArray(payload.data)) return payload.data;
  return [];
}

export async function renderCatalogScreen(
  kind: "movies" | "series",
): Promise<string> {
  const path =
    kind === "movies"
      ? "/movies?per_page=48&sort=created"
      : "/series?per_page=48&sort=created";
  const title = kind === "movies" ? "فیلم" : "سریال";
  const cardKind = kind === "movies" ? "movie" : "series";
  return renderListPage(title, path, cardKind, "catalog");
}

export async function renderCategoryScreen(
  categoryId: string,
  titleOverride?: string,
): Promise<string> {
  const def = CATEGORIES[categoryId];
  if (!def) {
    return `<div class="state-box"><h1>دسته‌بندی</h1><p class="error">دسته «${categoryId}» پیدا نشد.</p>
      <button type="button" class="btn" data-tv-focusable data-tv-zone="sidebar" data-nav="#/home">بازگشت</button></div>`;
  }
  return renderListPage(titleOverride || def.title, def.path, def.kind, categoryId);
}

async function renderListPage(
  title: string,
  path: string,
  cardKind: "movie" | "series",
  rowId: string,
): Promise<string> {
  const result = await apiGet<ListPayload | CatalogCard[]>(path);

  if (!result.ok) {
    return `<div class="state-box"><h1>${title}</h1><p class="error">${result.message}</p></div>`;
  }

  const items = extractCatalogItems(result.data);
  const first = items[0];
  const hero = first
    ? renderHeroFromMeta(cardMeta(first, cardKind))
    : emptyHeroHtml();

  return `
    <div class="page catalog-page">
      <div class="page-hero">
        <div>
          <button type="button" class="linkish" data-tv-focusable data-tv-zone="rails" data-tv-row="${rowId}" data-nav="#/home">← خانه</button>
          <h1>${title}</h1>
        </div>
      </div>
      <div id="tv-hero-host">${hero}</div>
      <div class="poster-grid">
        ${
          items
            .map((item, index) =>
              renderPosterCard(item, cardKind, {
                row: rowId,
                autofocus: index === 0,
              }),
            )
            .join("") || `<div class="empty">موردی یافت نشد</div>`
        }
      </div>
    </div>
  `;
}
