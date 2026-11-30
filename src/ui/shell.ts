import { APP_NAME } from "../config";
import type { RouteName } from "../lib/router";
import { navigate } from "../lib/router";

const NAV: Array<{ id: RouteName; label: string; hash: string }> = [
  { id: "home", label: "خانه", hash: "#/home" },
  { id: "movies", label: "فیلم‌ها", hash: "#/movies" },
  { id: "series", label: "سریال‌ها", hash: "#/series" },
  { id: "search", label: "جستجو", hash: "#/search" },
  { id: "settings", label: "تنظیمات", hash: "#/settings" },
];

export function renderShell(active: RouteName, mainHtml: string): string {
  return `
    <div class="tv-app">
      <aside class="tv-sidebar" aria-label="منوی اصلی">
        <div class="brand">${APP_NAME}</div>
        <nav class="tv-nav">
          ${NAV.map(
            (item) => `
              <button
                type="button"
                class="nav-item ${item.id === active ? "active" : ""}"
                data-tv-focusable
                data-nav="${item.hash}"
              >${item.label}</button>
            `,
          ).join("")}
        </nav>
        <button type="button" class="remote-btn" data-tv-focusable data-action="open-remote">
          ریموت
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
