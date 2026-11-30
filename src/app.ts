import { renderDiagnostic } from "./diagnostic";
import {
  directionFromKey,
  focusFirst,
  isActivateKey,
  isBackKey,
  moveFocus,
} from "./lib/focus";
import { getRoute, navigate, onRouteChange, startRouter, type RouteState } from "./lib/router";
import { renderCatalogScreen } from "./screens/catalog";
import { renderDetailScreen } from "./screens/detail";
import { renderHomeScreen } from "./screens/home";
import { bindSearchScreen, renderSearchScreen } from "./screens/search";
import { renderSettingsScreen } from "./screens/settings";
import { closePairingModal, openPairingModal } from "./ui/pairingModal";
import { bindShellNavigation, renderShell } from "./ui/shell";

export async function mountApp(root: HTMLElement): Promise<void> {
  startRouter();

  const render = async (route: RouteState) => {
    if (route.name === "diag") {
      root.innerHTML = renderDiagnostic();
      return;
    }

    let main = `<div class="muted">در حال بارگذاری...</div>`;
    root.innerHTML = renderShell(route.name === "detail" ? "home" : route.name, main);

    if (route.name === "home") {
      main = await renderHomeScreen();
    } else if (route.name === "movies") {
      main = await renderCatalogScreen("movies");
    } else if (route.name === "series") {
      main = await renderCatalogScreen("series");
    } else if (route.name === "search") {
      main = renderSearchScreen();
    } else if (route.name === "settings") {
      main = renderSettingsScreen();
    } else if (route.name === "detail" && route.slug && route.kind) {
      main = await renderDetailScreen(route.kind, route.slug);
    }

    root.innerHTML = renderShell(route.name === "detail" ? "home" : route.name, main);
    bindShellNavigation(root);
    if (route.name === "search") {
      bindSearchScreen(root);
    }

    root.querySelectorAll<HTMLElement>("[data-nav]").forEach((el) => {
      el.addEventListener("click", () => {
        const hash = el.getAttribute("data-nav");
        if (!hash) return;
        navigate(hash.replace(/^#\/?/, ""));
      });
    });

    root.querySelectorAll<HTMLElement>('[data-action="open-remote"]').forEach((el) => {
      el.addEventListener("click", () => {
        const host = root.querySelector<HTMLElement>("#modal-root");
        if (host) void openPairingModal(host);
      });
    });

    focusFirst(root);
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
      if (getRoute().name !== "home") {
        event.preventDefault();
        navigate("home");
      }
      return;
    }

    const direction = directionFromKey(event);
    if (direction) {
      // RTL: ArrowLeft moves focus visually left (already geometry-based).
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
