import { renderDiagnostic } from "./diagnostic";
import {
  directionFromKey,
  focusFirst,
  invalidateFocusCache,
  isActivateKey,
  isBackKey,
  moveFocus,
} from "./lib/focus";
import { getRoute, navigate, onRouteChange, startRouter, type RouteState } from "./lib/router";
import { closePlayerScreen } from "./player";
import {
  bindCatalogScreen,
  renderCatalogScreen,
  renderCategoryScreen,
} from "./screens/catalog";
import { renderCollectionsScreen } from "./screens/collections";
import { bindDetailScreen, renderDetailScreen } from "./screens/detail";
import { renderHistoryScreen } from "./screens/history";
import { bindHomeScreen, renderHomeScreen } from "./screens/home";
import { renderProfileScreen } from "./screens/profile";
import { bindSearchScreen, renderSearchScreen } from "./screens/search";
import { renderSettingsScreen } from "./screens/settings";
import { bindHeroFocus } from "./ui/hero";
import { closePairingModal, openPairingModal } from "./ui/pairingModal";
import {
  applyRemoteButtonState,
  bindShellNavigation,
  renderShell,
  setRemoteButtonConnected,
} from "./ui/shell";

let autoPairingOpened = false;

function bindRemoteButtons(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('[data-action="open-remote"]').forEach((el) => {
    el.addEventListener("click", () => {
      const host = root.querySelector<HTMLElement>("#modal-root");
      if (host) void openPairingModal(host);
    });
  });
}

export async function mountApp(root: HTMLElement): Promise<void> {
  startRouter();
  bindShellNavigation(root);
  // Restore green remote affordance if a paired session is already in storage.
  try {
    const raw = sessionStorage.getItem("cinema-tv-remote-session-v1");
    if (raw) {
      const parsed = JSON.parse(raw) as { status?: string };
      if (parsed?.status === "paired") setRemoteButtonConnected(true);
    }
  } catch {
    // ignore
  }

  const render = async (route: RouteState) => {
    if (route.name === "diag") {
      root.innerHTML = renderDiagnostic();
      return;
    }

    let main = `<div class="muted">در حال بارگذاری...</div>`;
    const shellActive =
      route.name === "detail"
        ? route.kind === "series"
          ? "series"
          : "movies"
        : route.name === "category"
          ? "home"
          : route.name;
    const searchMode = route.name === "search";
    root.innerHTML = renderShell(shellActive, main, { hideSidebar: searchMode });

    if (route.name === "home") {
      main = await renderHomeScreen();
    } else if (route.name === "movies") {
      main = await renderCatalogScreen("movies");
    } else if (route.name === "series") {
      main = await renderCatalogScreen("series");
    } else if (route.name === "category" && route.categoryId) {
      main = await renderCategoryScreen(route);
    } else if (route.name === "search") {
      main = renderSearchScreen();
    } else if (route.name === "profile") {
      main = await renderProfileScreen();
    } else if (route.name === "collections") {
      main = await renderCollectionsScreen();
    } else if (route.name === "history") {
      main = renderHistoryScreen();
    } else if (route.name === "settings") {
      main = renderSettingsScreen();
    } else if (
      route.name === "detail" &&
      route.slug &&
      (route.kind === "movie" || route.kind === "series")
    ) {
      main = await renderDetailScreen(route.kind, route.slug);
    }

    root.innerHTML = renderShell(shellActive, main, { hideSidebar: searchMode });
    invalidateFocusCache();
    applyRemoteButtonState(root);
    bindRemoteButtons(root);
    if (route.name === "home") {
      bindHeroFocus(root);
      bindHomeScreen(root);
    }
    if (route.name === "search") {
      bindSearchScreen(root);
    }
    if (route.name === "detail") {
      bindDetailScreen(root);
    }
    if (route.name === "movies" || route.name === "series" || route.name === "category") {
      bindCatalogScreen(root);
    }

    focusFirst(root);

    // Show pairing modal immediately on first entry (no delay).
    if (!autoPairingOpened) {
      autoPairingOpened = true;
      const host = root.querySelector<HTMLElement>("#modal-root");
      if (host) void openPairingModal(host);
    }
  };

  onRouteChange((route) => {
    void render(route);
  });

  window.addEventListener("keydown", (event) => {
    if (isBackKey(event)) {
      if (document.querySelector("[data-tv-player]")) {
        event.preventDefault();
        closePlayerScreen();
        return;
      }
      const modal = document.querySelector(".modal-overlay[data-pairing-modal]");
      if (modal) {
        event.preventDefault();
        closePairingModal();
        return;
      }
      const sheet = document.querySelector(".detail-overlay");
      if (sheet) {
        event.preventDefault();
        (sheet.querySelector('[data-action="close-detail-sheet"]') as HTMLElement | null)?.click();
        return;
      }
      if (getRoute().name === "detail") {
        event.preventDefault();
        const panelBack = document.querySelector<HTMLElement>(
          '.detail-page[data-detail-view="info"] [data-detail-action="info-back"], .detail-page[data-detail-view="seasons"] [data-detail-action="seasons-back"]',
        );
        if (panelBack) {
          panelBack.click();
          return;
        }
        const kind = getRoute().kind;
        navigate(kind === "series" ? "series" : "movies");
        return;
      }
      if (getRoute().name === "search") {
        event.preventDefault();
        navigate("home");
        return;
      }
      if (getRoute().name !== "home") {
        event.preventDefault();
        navigate("home");
      }
      return;
    }

    const direction = directionFromKey(event);
    if (direction) {
      event.preventDefault();
      moveFocus(direction);
      return;
    }

    if (isActivateKey(event)) {
      const active = document.activeElement as HTMLElement | null;
      if (active && active.matches("button, [data-tv-focusable]")) {
        event.preventDefault();
        active.click();
      }
    }
  });

  await render(getRoute());
}
