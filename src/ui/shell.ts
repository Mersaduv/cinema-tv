import { APP_NAME } from "../config";
import type { RouteName } from "../lib/router";
import { navigate } from "../lib/router";
import { icons } from "./icons";

/** Order mirrors tv.movie.af sidebar (حساب first, ریموت at bottom). */
const NAV: Array<{ id: RouteName; label: string; hash: string; icon: string }> = [
  { id: "profile", label: "حساب", hash: "#/profile", icon: icons.account },
  { id: "search", label: "جستجو", hash: "#/search", icon: icons.search },
  { id: "home", label: "خانه", hash: "#/home", icon: icons.home },
  { id: "movies", label: "فیلم‌ها", hash: "#/movies", icon: icons.movies },
  { id: "series", label: "سریال‌ها", hash: "#/series", icon: icons.series },
  { id: "collections", label: "کالکشن‌ها", hash: "#/collections", icon: icons.collections },
  { id: "history", label: "پخش شده", hash: "#/history", icon: icons.history },
  { id: "settings", label: "تنظیمات", hash: "#/settings", icon: icons.settings },
];

export function renderShell(active: RouteName, mainHtml: string): string {
  return `
    <div class="tv-app">
      <aside class="tv-sidebar" aria-label="منوی اصلی">
        <div class="brand">
          <img class="brand-logo" src="./cinema_logo.png" alt="${APP_NAME}" />
          <span class="brand-text">${APP_NAME}</span>
        </div>
        <nav class="tv-nav">
          ${NAV.map(
            (item) => `
              <button
                type="button"
                class="nav-item ${item.id === active ? "active" : ""}"
                data-tv-focusable
                data-tv-zone="sidebar"
                data-tv-row="sidebar"
                data-nav="${item.hash}"
                title="${item.label}"
              ><span class="nav-icon">${item.icon}</span><span class="nav-label">${item.label}</span></button>
            `,
          ).join("")}
        </nav>
        <button type="button" class="remote-btn" data-tv-focusable data-tv-zone="sidebar" data-tv-row="sidebar" data-action="open-remote" title="ریموت">
          <span class="nav-icon">${icons.remote}</span>
          <span class="nav-label">ریموت</span>
        </button>
      </aside>
      <main class="tv-main" id="tv-main">
        ${mainHtml}
      </main>
      <div id="modal-root"></div>
    </div>
  `;
}

export function bindShellNavigation(root: ParentNode): void {
  // Event delegation so «مشاهده بیشتر» / cards added by progressive rails still navigate.
  const el = root instanceof Element ? root : document.body;
  el.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement | null)?.closest?.("[data-nav]") as
      | HTMLElement
      | null;
    if (!target || (root instanceof Element && !root.contains(target))) return;
    const hash = target.getAttribute("data-nav");
    if (!hash) return;
    event.preventDefault();
    navigate(hash.replace(/^#\/?/, ""));
  });
}
