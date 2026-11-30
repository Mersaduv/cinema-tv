import { apiGet } from "../lib/api";
import { renderPosterCard, type CatalogCard } from "../ui/cards";

type ListPayload = {
  items?: CatalogCard[];
  data?: CatalogCard[];
};

export async function renderCatalogScreen(
  kind: "movies" | "series",
): Promise<string> {
  const path = kind === "movies" ? "/movies?per_page=24&sort=created" : "/series?per_page=24&sort=created";
  const title = kind === "movies" ? "فیلم‌ها" : "سریال‌ها";
  const cardKind = kind === "movies" ? "movie" : "series";
  const result = await apiGet<ListPayload | CatalogCard[]>(path);

  if (!result.ok) {
    return `<div class="state-box"><h1>${title}</h1><p class="error">${result.message}</p></div>`;
  }

  const payload = result.data;
  const items = Array.isArray(payload)
    ? payload
    : payload?.items || payload?.data || [];

  return `
    <div class="page">
      <h1>${title}</h1>
      <div class="poster-grid">
        ${items.map((item) => renderPosterCard(item, cardKind)).join("") || `<div class="empty">موردی یافت نشد</div>`}
      </div>
    </div>
  `;
}
