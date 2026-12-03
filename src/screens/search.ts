import { apiGet } from "../lib/api";
import { focusElement, invalidateFocusCache } from "../lib/focus";
import { extractCatalogItems } from "../lib/homeRails";
import { navigate } from "../lib/router";
import { renderPosterCard, type CatalogCard } from "../ui/cards";
import { icons } from "../ui/icons";

type NamedOpt = { id?: number | string; name?: string; label?: string; slug?: string; value?: string };
type FilterOptionsPayload = {
  catalog_genres?: NamedOpt[];
  movie_genres?: NamedOpt[];
  countries?: NamedOpt[];
  languages?: NamedOpt[];
  release_years?: Array<number | string>;
  age_ratings?: Array<number | string>;
  sort_options?: Array<{ value?: string; label?: string }>;
};

type FilterKey =
  | "countries"
  | "genres"
  | "languages"
  | "age"
  | "sort"
  | "imdb"
  | "years";

type ActiveFilters = {
  countries: string[];
  genres: string[];
  languages: string[];
  age: string[];
  sort: string;
  imdb: string;
  years: string[];
};

const FILTER_CHIPS: Array<{ key: FilterKey; label: string }> = [
  { key: "countries", label: "کشورها" },
  { key: "genres", label: "ژانرها" },
  { key: "languages", label: "زبان‌ها" },
  { key: "age", label: "رده سنی" },
  { key: "sort", label: "مرتب‌سازی" },
  { key: "imdb", label: "امتیاز IMDb" },
  { key: "years", label: "سال‌ها" },
];

const IMDB_OPTIONS = [
  { value: "", label: "همه" },
  { value: "5", label: "۵+" },
  { value: "6", label: "۶+" },
  { value: "7", label: "۷+" },
  { value: "8", label: "۸+" },
  { value: "9", label: "۹+" },
];

/** Persian TV keyboard — row order matches common IR layouts (چ on visual left in RTL). */
const FA_ROWS: string[][] = [
  ["ض", "ص", "ث", "ق", "ف", "غ", "ع", "ه", "خ", "ح", "ج", "چ"],
  ["ش", "س", "ی", "ب", "ل", "ا", "ت", "ن", "م", "ک", "گ"],
  ["ظ", "ط", "ز", "ر", "ذ", "د", "پ", "و", ".", "،", "؟"],
  ["۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹", "۰"],
];

const EN_ROWS: string[][] = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m", ".", ",", "?"],
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
];

const emptyFilters = (): ActiveFilters => ({
  countries: [],
  genres: [],
  languages: [],
  age: [],
  sort: "",
  imdb: "",
  years: [],
});

function toFaDigits(value: string): string {
  return value.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
}

function fromFaDigits(value: string): string {
  return value.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

function optLabel(opt: NamedOpt): string {
  return String(opt.label || opt.name || opt.value || opt.slug || opt.id || "").trim();
}

function optValue(opt: NamedOpt): string {
  return String(opt.value ?? opt.id ?? opt.slug ?? opt.name ?? "").trim();
}

function renderKeyboard(lang: "fa" | "en"): string {
  const rows = lang === "fa" ? FA_ROWS : EN_ROWS;
  const langLabel = lang === "fa" ? "FA" : "EN";
  return `
    <div class="tv-search-keyboard" data-kb-lang="${lang}" role="group" aria-label="صفحه کلید">
      ${rows
        .map(
          (row, ri) => `
        <div class="tv-search-kb-row" style="--kb-cols:${row.length}" data-tv-row="search-kb-${ri}">
          ${row
            .map((ch) => {
              const autofocus = lang === "fa" && ri === 0 && ch === "چ" ? ' data-tv-autofocus="1"' : "";
              return `<button type="button" class="tv-search-key" data-tv-focusable data-tv-zone="search-kb" data-tv-row="search-kb-${ri}" data-kb-char="${escapeAttr(ch)}"${autofocus}>${ch}</button>`;
            })
            .join("")}
        </div>`,
        )
        .join("")}
      <div class="tv-search-kb-row tv-search-kb-actions" style="--kb-cols:4" data-tv-row="search-kb-actions">
        <button type="button" class="tv-search-key is-action" data-tv-focusable data-tv-zone="search-kb" data-tv-row="search-kb-actions" data-kb-action="lang">${langLabel}</button>
        <button type="button" class="tv-search-key is-space" data-tv-focusable data-tv-zone="search-kb" data-tv-row="search-kb-actions" data-kb-action="space">فاصله</button>
        <button type="button" class="tv-search-key is-action" data-tv-focusable data-tv-zone="search-kb" data-tv-row="search-kb-actions" data-kb-action="clear">پاک</button>
        <button type="button" class="tv-search-key is-action is-icon" data-tv-focusable data-tv-zone="search-kb" data-tv-row="search-kb-actions" data-kb-action="backspace" aria-label="حذف حرف" title="حذف حرف">${icons.backspace}</button>
      </div>
    </div>
  `;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function renderSearchScreen(): string {
  return `
    <div class="tv-search-page" data-tv-search-page>
      <div class="tv-search-layout">
        <section class="tv-search-main" aria-label="نتایج و فیلترها">
          <div class="tv-search-filters-head">
            <h2 class="tv-search-section-title">فیلترها</h2>
            <div class="tv-search-filters-actions">
              <button
                type="button"
                class="tv-search-clear-filters"
                data-tv-focusable
                data-tv-zone="search-filters"
                data-tv-row="search-filters-actions"
                data-search-action="clear-filters"
              >پاک کردن</button>
              <button
                type="button"
                class="tv-search-back"
                data-tv-focusable
                data-tv-zone="search-filters"
                data-tv-row="search-filters-actions"
                data-search-action="back"
              ><span>بازگشت</span>${icons.back}</button>
            </div>
          </div>
          <div class="tv-search-filter-chips" id="tv-search-filter-chips" role="toolbar" aria-label="فیلترها">
            ${FILTER_CHIPS.map(
              (chip) => `
              <button
                type="button"
                class="tv-search-chip"
                data-tv-focusable
                data-tv-zone="search-filters"
                data-tv-row="search-filters"
                data-filter-key="${chip.key}"
              >${chip.label}</button>`,
            ).join("")}
          </div>
          <div class="tv-search-filter-panel" id="tv-search-filter-panel" hidden></div>
          <div class="tv-search-results" id="tv-search-results">
            <div class="tv-search-empty">
              <div class="tv-search-empty-icon" aria-hidden="true">${icons.search}</div>
              <p>برای جستجو تایپ کنید</p>
            </div>
          </div>
        </section>

        <aside class="tv-search-side" aria-label="جستجو">
          <h1 class="tv-search-side-title">جستجو</h1>
          <div class="tv-search-input-wrap">
            <span class="tv-search-input-icon" aria-hidden="true">${icons.search}</span>
            <input
              id="tv-search-input"
              class="tv-search-input"
              type="text"
              maxlength="100"
              placeholder="جستجو فیلم و سریال..."
              autocomplete="off"
              spellcheck="false"
              data-tv-focusable
              data-tv-zone="search-kb"
              data-tv-row="search-input"
              data-tv-search
            />
          </div>
          <div id="tv-search-keyboard-host">${renderKeyboard("fa")}</div>
        </aside>
      </div>
    </div>
  `;
}

function hasActiveFilters(filters: ActiveFilters): boolean {
  return (
    filters.countries.length > 0 ||
    filters.genres.length > 0 ||
    filters.languages.length > 0 ||
    filters.age.length > 0 ||
    Boolean(filters.sort) ||
    Boolean(filters.imdb) ||
    filters.years.length > 0
  );
}

function matchesFilters(item: CatalogCard, filters: ActiveFilters): boolean {
  if (filters.years.length) {
    const year = String(item.release_year ?? "");
    if (!year || !filters.years.includes(year)) return false;
  }
  if (filters.imdb) {
    const rating = Number(item.rating ?? item.filter_rating ?? item.details?.rating ?? 0);
    if (!Number.isFinite(rating) || rating < Number(filters.imdb)) return false;
  }
  if (filters.age.length) {
    const age = String(item.age_rating ?? "").replace(/[^\d]/g, "");
    if (!age || !filters.age.some((a) => age === String(a).replace(/[^\d]/g, ""))) return false;
  }
  if (filters.genres.length) {
    const names = Array.isArray(item.genres)
      ? item.genres.map((g) => (typeof g === "string" ? g : g?.name || "")).filter(Boolean)
      : String(item.details?.genres || "")
          .split(/[-،,]/)
          .map((s) => s.trim())
          .filter(Boolean);
    if (!filters.genres.some((g) => names.some((n) => n.includes(g) || g.includes(n)))) {
      return false;
    }
  }
  if (filters.languages.length) {
    const audio = String(item.audio_languages || "");
    if (!filters.languages.some((l) => audio.includes(l))) return false;
  }
  return true;
}

export function bindSearchScreen(root: ParentNode): void {
  const page = root.querySelector<HTMLElement>("[data-tv-search-page]");
  const input = root.querySelector<HTMLInputElement>("#tv-search-input");
  const results = root.querySelector<HTMLElement>("#tv-search-results");
  const kbHost = root.querySelector<HTMLElement>("#tv-search-keyboard-host");
  const panel = root.querySelector<HTMLElement>("#tv-search-filter-panel");
  const chips = root.querySelector<HTMLElement>("#tv-search-filter-chips");
  if (!page || !input || !results || !kbHost || !panel || !chips) return;

  let lang: "fa" | "en" = "fa";
  let filters = emptyFilters();
  let openFilter: FilterKey | null = null;
  let filterOptions: FilterOptionsPayload | null = null;
  const PAGE_SIZE = 12;
  const FILTER_OPT_COLS = 4;
  let debounceTimer: number | null = null;
  let requestSeq = 0;
  let abortCtrl: AbortController | null = null;
  let loadingMore = false;
  let moviePage = 1;
  let seriesPage = 1;
  let movieLastPage = 1;
  let seriesLastPage = 1;
  let seenIds = new Set<string>();

  const syncChipActive = () => {
    chips.querySelectorAll<HTMLElement>("[data-filter-key]").forEach((btn) => {
      const key = btn.getAttribute("data-filter-key") as FilterKey | null;
      if (!key) return;
      const active =
        key === "sort"
          ? Boolean(filters.sort)
          : key === "imdb"
            ? Boolean(filters.imdb)
            : (filters[key] as string[]).length > 0;
      btn.classList.toggle("is-active", active || openFilter === key);
    });
  };

  const renderEmpty = (message = "برای جستجو تایپ کنید") => {
    results.innerHTML = `
      <div class="tv-search-empty">
        <div class="tv-search-empty-icon" aria-hidden="true">${icons.search}</div>
        <p>${message}</p>
      </div>`;
  };

  const cardKey = (item: CatalogCard, kind: "movie" | "series") =>
    `${kind}:${item.id ?? item.slug ?? item.title ?? item.name ?? Math.random()}`;

  const cardHtml = (
    item: CatalogCard,
    kind: "movie" | "series",
    index: number,
    autofocus: boolean,
  ) => {
    const row = `search-results-${Math.floor(index / 4)}`;
    return renderPosterCard(item, kind, {
      row,
      autofocus,
    }).replace('data-tv-zone="rails"', 'data-tv-zone="search-results"');
  };

  const ensureGrid = (): HTMLElement => {
    let grid = results.querySelector<HTMLElement>(".tv-search-grid");
    if (!grid) {
      results.innerHTML = `<div class="tv-search-grid poster-grid"></div><div class="tv-search-load-more" hidden>در حال بارگذاری...</div>`;
      grid = results.querySelector<HTMLElement>(".tv-search-grid")!;
    }
    return grid;
  };

  const extractPagination = (payload: unknown): { current: number; last: number } => {
    if (!payload || typeof payload !== "object") return { current: 1, last: 1 };
    const root = payload as Record<string, unknown>;
    const meta = (root.pagination || root.meta || {}) as Record<string, unknown>;
    const current = Number(meta.current_page ?? 1) || 1;
    const last = Number(meta.last_page ?? 1) || 1;
    return { current, last: Math.max(1, last) };
  };

  const buildCatalogParams = (q: string, page: number): string => {
    const params = new URLSearchParams();
    params.set("per_page", String(PAGE_SIZE));
    params.set("page", String(page));
    if (q) params.set("search", q);
    if (filters.sort) params.set("sort", filters.sort);
    else if (q) params.set("sort", "popular");
    if (filters.imdb) params.set("min_rating", filters.imdb);
    if (filters.years[0]) {
      params.set("year_from", filters.years[0]);
      params.set("year_to", filters.years[0]);
    }
    if (filters.genres[0]) params.set("genre_names", filters.genres[0]);
    if (filters.countries[0]) params.set("countries", filters.countries[0]);
    if (filters.languages[0]) params.set("languages", filters.languages[0]);
    if (filters.age[0]) params.set("age_rating", filters.age[0]);
    return params.toString();
  };

  const hasMorePages = () => moviePage < movieLastPage || seriesPage < seriesLastPage;

  const appendItems = (
    items: Array<{ item: CatalogCard; kind: "movie" | "series" }>,
    reset: boolean,
  ) => {
    if (reset) {
      seenIds = new Set();
      results.innerHTML = "";
    }
    const unique = items.filter(({ item, kind }) => {
      const key = cardKey(item, kind);
      if (seenIds.has(key)) return false;
      seenIds.add(key);
      return true;
    });
    if (!unique.length && reset) {
      renderEmpty("نتیجه‌ای یافت نشد");
      return;
    }
    if (!unique.length) return;

    const grid = ensureGrid();
    const startIndex = grid.querySelectorAll(".poster-card").length;
    const html = unique
      .map(({ item, kind }, i) => cardHtml(item, kind, startIndex + i, reset && i === 0))
      .join("");
    grid.insertAdjacentHTML("beforeend", html);
    invalidateFocusCache();
  };

  const fetchPage = async (page: number, signal: AbortSignal) => {
    const q = input.value.trim();
    const qs = buildCatalogParams(q, page);
    const [moviesRes, seriesRes] = await Promise.all([
      apiGet(`/movies?${qs}`, { signal }),
      apiGet(`/series?${qs}`, { signal }),
    ]);
    return { moviesRes, seriesRes };
  };

  const collectFromResponses = (
    moviesRes: Awaited<ReturnType<typeof apiGet>>,
    seriesRes: Awaited<ReturnType<typeof apiGet>>,
  ) => {
    let collected: Array<{ item: CatalogCard; kind: "movie" | "series" }> = [
      ...extractCatalogItems(moviesRes.ok ? moviesRes.data : undefined).map((item) => ({
        item,
        kind: "movie" as const,
      })),
      ...extractCatalogItems(seriesRes.ok ? seriesRes.data : undefined).map((item) => ({
        item,
        kind: "series" as const,
      })),
    ];
    collected = collected.filter(({ item }) => matchesFilters(item, filters));
    if (filters.sort === "title_asc") {
      collected.sort((a, b) =>
        String(a.item.title || a.item.name || "").localeCompare(
          String(b.item.title || b.item.name || ""),
          "fa",
        ),
      );
    } else if (filters.sort === "title_desc") {
      collected.sort((a, b) =>
        String(b.item.title || b.item.name || "").localeCompare(
          String(a.item.title || a.item.name || ""),
          "fa",
        ),
      );
    } else if (filters.sort === "top_rated" || filters.imdb) {
      collected.sort(
        (a, b) =>
          Number(b.item.rating ?? b.item.filter_rating ?? 0) -
          Number(a.item.rating ?? a.item.filter_rating ?? 0),
      );
    }
    return collected;
  };

  const runSearch = async () => {
    const q = input.value.trim();
    const seq = ++requestSeq;

    if (!q && !hasActiveFilters(filters)) {
      abortCtrl?.abort();
      abortCtrl = null;
      moviePage = 1;
      seriesPage = 1;
      movieLastPage = 1;
      seriesLastPage = 1;
      renderEmpty();
      return;
    }

    abortCtrl?.abort();
    abortCtrl = new AbortController();
    const signal = abortCtrl.signal;
    loadingMore = false;
    moviePage = 1;
    seriesPage = 1;

    results.innerHTML = `<div class="tv-search-empty"><p class="muted">در حال جستجو...</p></div>`;

    const { moviesRes, seriesRes } = await fetchPage(1, signal);
    if (seq !== requestSeq || signal.aborted) return;

    if (!moviesRes.ok && !seriesRes.ok) {
      const msg = moviesRes.message || seriesRes.message || "خطا در جستجو";
      if (msg.toLowerCase().includes("abort")) return;
      results.innerHTML = `<div class="tv-search-empty error">${msg}</div>`;
      return;
    }

    const moviePag = extractPagination(moviesRes.ok ? moviesRes.data : undefined);
    const seriesPag = extractPagination(seriesRes.ok ? seriesRes.data : undefined);
    movieLastPage = moviePag.last;
    seriesLastPage = seriesPag.last;
    moviePage = 1;
    seriesPage = 1;

    appendItems(collectFromResponses(moviesRes, seriesRes), true);
  };

  const loadMore = async () => {
    if (loadingMore || !hasMorePages()) return;
    const q = input.value.trim();
    if (!q && !hasActiveFilters(filters)) return;

    loadingMore = true;
    const hint = results.querySelector<HTMLElement>(".tv-search-load-more");
    if (hint) hint.hidden = false;

    const nextMovie = Math.min(moviePage + 1, movieLastPage);
    const nextSeries = Math.min(seriesPage + 1, seriesLastPage);
    const nextPage = Math.max(
      moviePage < movieLastPage ? nextMovie : 0,
      seriesPage < seriesLastPage ? nextSeries : 0,
    );
    if (nextPage <= 0) {
      loadingMore = false;
      if (hint) hint.hidden = true;
      return;
    }

    const seq = requestSeq;
    abortCtrl?.abort();
    abortCtrl = new AbortController();
    const signal = abortCtrl.signal;

    try {
      const { moviesRes, seriesRes } = await fetchPage(nextPage, signal);
      if (seq !== requestSeq || signal.aborted) return;
      if (moviesRes.ok) {
        moviePage = nextPage;
        movieLastPage = extractPagination(moviesRes.data).last;
      }
      if (seriesRes.ok) {
        seriesPage = nextPage;
        seriesLastPage = extractPagination(seriesRes.data).last;
      }
      appendItems(collectFromResponses(moviesRes, seriesRes), false);
    } finally {
      loadingMore = false;
      const loadHint = results.querySelector<HTMLElement>(".tv-search-load-more");
      if (loadHint) loadHint.hidden = true;
    }
  };

  const maybeLoadMoreFromScroll = () => {
    const remaining = results.scrollHeight - results.scrollTop - results.clientHeight;
    if (remaining < 280) void loadMore();
  };

  const maybeLoadMoreFromFocus = () => {
    const cards = results.querySelectorAll(".poster-card");
    if (!cards.length) return;
    const active = document.activeElement as HTMLElement | null;
    if (!active || !results.contains(active)) return;
    const index = Array.from(cards).indexOf(active);
    if (index >= 0 && index >= cards.length - 4) void loadMore();
  };

  const scheduleSearch = () => {
    if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      void runSearch();
    }, 320);
  };

  const setQuery = (next: string, run = true) => {
    input.value = next.slice(0, 100);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    if (run) scheduleSearch();
  };

  const appendChar = (ch: string) => {
    const mapped = lang === "fa" ? ch : fromFaDigits(ch);
    setQuery(input.value + mapped);
  };

  const ensureFilterOptions = async () => {
    if (filterOptions) return filterOptions;
    const res = await apiGet<FilterOptionsPayload>("/filter-options");
    filterOptions = res.ok && res.data ? res.data : {};
    return filterOptions;
  };

  const optionsFor = async (key: FilterKey): Promise<Array<{ value: string; label: string }>> => {
    const opts = await ensureFilterOptions();
    if (key === "imdb") return IMDB_OPTIONS;
    if (key === "sort") {
      return (opts.sort_options || []).map((o) => ({
        value: String(o.value || ""),
        label: String(o.label || o.value || ""),
      }));
    }
    if (key === "years") {
      return (opts.release_years || []).slice(0, 40).map((y) => ({
        value: String(y),
        label: toFaDigits(String(y)),
      }));
    }
    if (key === "age") {
      return (opts.age_ratings || []).map((a) => ({
        value: String(a),
        label: `+${toFaDigits(String(a))}`,
      }));
    }
    if (key === "genres") {
      const list = opts.catalog_genres || opts.movie_genres || [];
      return list.map((g) => ({ value: optLabel(g), label: optLabel(g) })).filter((g) => g.value);
    }
    if (key === "countries") {
      return (opts.countries || [])
        .map((c) => ({ value: optLabel(c), label: optLabel(c) }))
        .filter((c) => c.value)
        .slice(0, 80);
    }
    if (key === "languages") {
      return (opts.languages || [])
        .map((l) => ({ value: optLabel(l) || optValue(l), label: optLabel(l) || optValue(l) }))
        .filter((l) => l.value)
        .slice(0, 80);
    }
    return [];
  };

  const isSelected = (key: FilterKey, value: string): boolean => {
    if (key === "sort") return filters.sort === value;
    if (key === "imdb") return filters.imdb === value;
    return (filters[key] as string[]).includes(value);
  };

  const toggleOption = (key: FilterKey, value: string) => {
    if (key === "sort") {
      filters.sort = filters.sort === value ? "" : value;
    } else if (key === "imdb") {
      filters.imdb = filters.imdb === value ? "" : value;
    } else {
      const list = filters[key] as string[];
      const idx = list.indexOf(value);
      if (idx >= 0) list.splice(idx, 1);
      else {
        // Single-select for years/age keeps remote UX simpler on TV.
        if (key === "years" || key === "age") list.length = 0;
        list.push(value);
      }
    }
    syncChipActive();
    void runSearch();
    void openFilterPanel(key);
  };

  const openFilterPanel = async (key: FilterKey) => {
    openFilter = key;
    syncChipActive();
    panel.hidden = false;
    panel.innerHTML = `<div class="tv-search-filter-panel-inner muted">بارگذاری...</div>`;
    const options = await optionsFor(key);
    const title = FILTER_CHIPS.find((c) => c.key === key)?.label || "";
    panel.innerHTML = `
      <div class="tv-search-filter-panel-inner">
        <div class="tv-search-filter-panel-title">${title}</div>
        <div
          class="tv-search-filter-options"
          style="--filter-opt-cols:${FILTER_OPT_COLS}"
          data-filter-opt-cols="${FILTER_OPT_COLS}"
        >
          ${
            options
              .map((opt, index) => {
                const row = Math.floor(index / FILTER_OPT_COLS);
                const col = index % FILTER_OPT_COLS;
                return `
            <button
              type="button"
              class="tv-search-filter-opt${isSelected(key, opt.value) ? " is-selected" : ""}"
              data-tv-focusable
              data-tv-zone="search-filter-opts"
              data-tv-row="filter-opt-${row}"
              data-tv-col="${col}"
              data-tv-index="${index}"
              data-filter-opt="${escapeAttr(opt.value)}"
              data-filter-for="${key}"
            >${escapeAttr(opt.label)}</button>`;
              })
              .join("") || `<div class="muted">موردی نیست</div>`
          }
        </div>
      </div>`;
    invalidateFocusCache();
    const first = panel.querySelector<HTMLElement>("[data-tv-focusable]");
    if (first) focusElement(first);
  };

  const closeFilterPanel = () => {
    openFilter = null;
    panel.hidden = true;
    panel.innerHTML = "";
    syncChipActive();
    invalidateFocusCache();
  };

  page.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement | null)?.closest?.(
      "[data-search-action], [data-kb-char], [data-kb-action], [data-filter-key], [data-filter-opt]",
    ) as HTMLElement | null;
    if (!target) return;

    const searchAction = target.getAttribute("data-search-action");
    if (searchAction === "back") {
      navigate("home");
      return;
    }
    if (searchAction === "clear-filters") {
      filters = emptyFilters();
      closeFilterPanel();
      syncChipActive();
      void runSearch();
      return;
    }

    const kbChar = target.getAttribute("data-kb-char");
    if (kbChar != null) {
      appendChar(kbChar);
      return;
    }

    const kbAction = target.getAttribute("data-kb-action");
    if (kbAction === "space") {
      setQuery(`${input.value} `);
      return;
    }
    if (kbAction === "clear") {
      setQuery("");
      renderEmpty();
      return;
    }
    if (kbAction === "backspace") {
      setQuery(input.value.slice(0, -1));
      return;
    }
    if (kbAction === "lang") {
      lang = lang === "fa" ? "en" : "fa";
      kbHost.innerHTML = renderKeyboard(lang);
      invalidateFocusCache();
      const focusTarget =
        kbHost.querySelector<HTMLElement>("[data-tv-autofocus]") ||
        kbHost.querySelector<HTMLElement>("[data-tv-focusable]");
      if (focusTarget) focusElement(focusTarget);
      return;
    }

    const filterKey = target.getAttribute("data-filter-key") as FilterKey | null;
    if (filterKey) {
      if (openFilter === filterKey) closeFilterPanel();
      else void openFilterPanel(filterKey);
      return;
    }

    const filterOpt = target.getAttribute("data-filter-opt");
    const filterFor = target.getAttribute("data-filter-for") as FilterKey | null;
    if (filterOpt != null && filterFor) {
      toggleOption(filterFor, filterOpt);
    }
  });

  input.addEventListener("input", () => scheduleSearch());
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void runSearch();
    }
  });

  results.addEventListener("scroll", () => maybeLoadMoreFromScroll(), { passive: true });
  page.addEventListener(
    "focusin",
    () => {
      window.setTimeout(() => maybeLoadMoreFromFocus(), 0);
    },
    true,
  );

  // Remote phone text / search sync
  const onRemoteQuery = (event: Event) => {
    const detail = (event as CustomEvent<{ value?: string }>).detail;
    const value = String(detail?.value ?? "");
    setQuery(value, true);
    void runSearch();
  };
  window.addEventListener("cinema-tv-search-query", onRemoteQuery);

  syncChipActive();
  void ensureFilterOptions();

  // Prefer keyboard focus for remote D-pad on entry.
  window.setTimeout(() => {
    const auto =
      page.querySelector<HTMLElement>("[data-tv-autofocus]") ||
      kbHost.querySelector<HTMLElement>("[data-tv-focusable]");
    if (auto) focusElement(auto);
  }, 0);
}
