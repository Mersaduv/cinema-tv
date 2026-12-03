import { apiGet } from "../lib/api";
import { cssUrl, mediaUrl } from "../lib/mediaUrl";

type CollectionItem = {
  id?: number | string;
  name?: string;
  slug?: string;
  poster_url?: string | null;
  backdrop_url?: string | null;
  movies_count?: number;
};

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function extractCollections(payload: unknown): CollectionItem[] {
  if (!payload) return [];
  const root = payload as Record<string, unknown>;
  const nested = (root.data || root) as Record<string, unknown>;
  const list =
    (Array.isArray(nested.collections) && nested.collections) ||
    (Array.isArray(nested.items) && nested.items) ||
    (Array.isArray(root.collections) && root.collections) ||
    [];
  return list as CollectionItem[];
}

export async function renderCollectionsScreen(): Promise<string> {
  const result = await apiGet("/collections?per_page=48");
  if (!result.ok) {
    return `<div class="state-box"><h1>کالکشن‌ها</h1><p class="error">${esc(result.message || "خطا")}</p></div>`;
  }

  const items = extractCollections(result.data);

  return `
    <div class="page collections-page movie-section" data-collections-page="1">
      <div class="catalog-toolbar">
        <h1 class="catalog-title">کالکشن‌ها</h1>
      </div>
      <div class="poster-grid catalog-poster-grid collections-grid">
        ${
          items
            .map((item, index) => {
              const title = String(item.name || "کالکشن");
              const poster = mediaUrl(item.poster_url || item.backdrop_url || "");
              const slug = String(item.slug || item.id || "");
              const count =
                typeof item.movies_count === "number" && item.movies_count > 0
                  ? `${item.movies_count} عنوان`
                  : "";
              return `
                <button
                  type="button"
                  class="poster-card movie-rail-slide"
                  data-tv-focusable
                  data-tv-zone="rails"
                  data-tv-row="collections-${Math.floor(index / 4)}"
                  ${index === 0 ? 'data-tv-autofocus="1"' : ""}
                  data-nav="#/home/category/collection-${encodeURIComponent(slug)}?title=${encodeURIComponent(title)}&kind=movie&catalog=movies"
                  title="${esc(title)}"
                >
                  <div class="poster-thumb" style="${poster ? `background-image:url('${cssUrl(poster)}')` : ""}"></div>
                  <div class="poster-title movie-poster-title">
                    <span class="movie-poster-title-text">${esc(title)}</span>
                    ${count ? `<span class="collection-count">${esc(count)}</span>` : ""}
                  </div>
                </button>
              `;
            })
            .join("") || `<div class="empty">کالکشنی یافت نشد</div>`
        }
      </div>
    </div>
  `;
}
