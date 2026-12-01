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
import {
  bindCatalogScreen,
  renderCatalogScreen,
  renderCategoryScreen,
} from "./screens/catalog";
import { bindDetailScreen, renderDetailScreen } from "./screens/detail";
import { bindHomeScreen, renderHomeScreen } from "./screens/home";
import { bindSearchScreen, renderSearchScreen } from "./screens/search";
import { renderSettingsScreen } from "./screens/settings";
import { bindHeroFocus } from "./ui/hero";
import { closePairingModal, openPairingModal } from "./ui/pairingModal";
import { bindShellNavigation, renderShell } from "./ui/shell";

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
    root.innerHTML = renderShell(shellActive, main);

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
    } else if (route.name === "settings") {
      main = renderSettingsScreen();
    } else if (
      route.name === "detail" &&
      route.slug &&
      (route.kind === "movie" || route.kind === "series")
    ) {
      main = await renderDetailScreen(route.kind, route.slug);
    }

    root.innerHTML = renderShell(shellActive, main);
    invalidateFocusCache();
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
      const modal = document.querySelector(".modal-overlay");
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
        const infoBack = document.querySelector<HTMLElement>(
          '.detail-page[data-detail-view="info"] [data-detail-action="info-back"]',
        );
        if (infoBack) {
          infoBack.click();
          return;
        }
        const kind = getRoute().kind;
        navigate(kind === "series" ? "series" : "movies");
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
