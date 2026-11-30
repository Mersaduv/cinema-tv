import { apiGet } from "../lib/api";

export async function renderDetailScreen(
  kind: "movie" | "series",
  slug: string,
): Promise<string> {
  const path = kind === "movie" ? `/movies/${encodeURIComponent(slug)}` : `/series/${encodeURIComponent(slug)}`;
  const result = await apiGet<Record<string, unknown>>(path);

  if (!result.ok || !result.data) {
    return `<div class="state-box"><h1>جزئیات</h1><p class="error">${result.message}</p></div>`;
  }

  const data = result.data;
  const title = String(data.title || data.name || slug);
  const overview = String(data.synopsis || data.overview || data.description || "");
  const poster = String(data.poster_url || data.poster_path || "");

  return `
    <div class="page detail-page">
      <div class="detail-hero" style="${poster ? `background-image:linear-gradient(90deg,#05070b,transparent),url('${poster}')` : ""}">
        <h1>${title}</h1>
        <p>${overview || "بدون خلاصه"}</p>
        <div class="actions">
          <button type="button" class="btn primary" data-tv-focusable data-action="play-soon">پخش (فاز بعد)</button>
          <button type="button" class="btn" data-tv-focusable data-nav="#/home">بازگشت</button>
        </div>
      </div>
    </div>
  `;
}
