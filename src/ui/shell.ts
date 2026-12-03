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
];

/** Survives shell re-renders on route change. */
let remotePairedUi = false;

export function setRemoteButtonConnected(on: boolean): void {
  remotePairedUi = !!on;
  applyRemoteButtonState();
}

export function applyRemoteButtonState(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>(".remote-btn[data-action='open-remote']").forEach((btn) => {
    btn.classList.toggle("is-connected", remotePairedUi);
    btn.title = remotePairedUi ? "ریموت متصل" : "ریموت";
  });
}

export function renderShell(
  active: RouteName,
  mainHtml: string,
  options?: { hideSidebar?: boolean },
): string {
  const hideSidebar = Boolean(options?.hideSidebar);
  return `
    <div class="tv-app${hideSidebar ? " is-search-mode" : ""}">
      <aside class="tv-sidebar" aria-label="منوی اصلی"${hideSidebar ? " hidden" : ""}>
        <div class="brand">
          <img class="brand-logo" src="./cinema_logo.png" alt="Cinema" />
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
        <button
          type="button"
          class="remote-btn${remotePairedUi ? " is-connected" : ""}"
          data-tv-focusable
          data-tv-zone="sidebar"
          data-tv-row="sidebar"
          data-action="open-remote"
          title="${remotePairedUi ? "ریموت متصل" : "ریموت"}"
        >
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
