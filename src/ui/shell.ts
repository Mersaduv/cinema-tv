import { APP_NAME } from "../config";
import type { RouteName } from "../lib/router";
import { navigate } from "../lib/router";
import { icons } from "./icons";

const NAV: Array<{ id: RouteName; label: string; hash: string; icon: string }> = [
  { id: "home", label: "خانه", hash: "#/home", icon: icons.home },
  { id: "movies", label: "فیلم‌ها", hash: "#/movies", icon: icons.movies },
  { id: "series", label: "سریال‌ها", hash: "#/series", icon: icons.series },
  { id: "search", label: "جستجو", hash: "#/search", icon: icons.search },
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
                data-nav="${item.hash}"
              ><span class="nav-icon">${item.icon}</span><span>${item.label}</span></button>
            `,
          ).join("")}
        </nav>
        <button type="button" class="remote-btn" data-tv-focusable data-action="open-remote">
          <span class="nav-icon">${icons.remote}</span>
          <span>ریموت مجازی</span>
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
  root.querySelectorAll<HTMLElement>("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => {
      const hash = el.getAttribute("data-nav");
      if (hash) navigate(hash.replace(/^#\/?/, ""));
    });
  });
}
