import { apiGet } from "../lib/api";
import { renderPosterCard, type CatalogCard } from "../ui/cards";

export function renderSearchScreen(): string {
  return `
    <div class="page">
      <h1>جستجو</h1>
      <div class="search-box">
        <input id="tv-search-input" type="text" maxlength="100" placeholder="نام فیلم یا سریال" data-tv-focusable />
        <button type="button" id="tv-search-btn" data-tv-focusable>جستجو</button>
      </div>
      <div id="tv-search-results" class="poster-grid"></div>
    </div>
  `;
}

export function bindSearchScreen(root: ParentNode): void {
  const input = root.querySelector<HTMLInputElement>("#tv-search-input");
  const button = root.querySelector<HTMLButtonElement>("#tv-search-btn");
  const results = root.querySelector<HTMLElement>("#tv-search-results");
  if (!input || !button || !results) return;

  const run = async () => {
    const q = input.value.trim();
    if (!q) {
      results.innerHTML = `<div class="empty">عبارتی وارد کنید</div>`;
      return;
    }
    results.innerHTML = `<div class="muted">در حال جستجو...</div>`;
    const response = await apiGet<{ items?: CatalogCard[]; movies?: CatalogCard[]; series?: CatalogCard[] }>(
      `/search?q=${encodeURIComponent(q)}`,
    );
    if (!response.ok || !response.data) {
      results.innerHTML = `<div class="error">${response.message || "خطا"}</div>`;
      return;
    }
    const movies = response.data.movies || response.data.items || [];
    const series = response.data.series || [];
    results.innerHTML =
      [
        ...movies.map((item) => renderPosterCard(item, "movie")),
        ...series.map((item) => renderPosterCard(item, "series")),
      ].join("") || `<div class="empty">نتیجه‌ای نبود</div>`;
  };

  button.addEventListener("click", () => {
    void run();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void run();
    }
  });
}
