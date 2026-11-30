export type RouteName =
  | "home"
  | "movies"
  | "series"
  | "search"
  | "settings"
  | "diag"
  | "detail"
  | "category";

export type RouteState = {
  name: RouteName;
  slug?: string;
  kind?: "movie" | "series";
  categoryId?: string;
  title?: string;
};

type RouteListener = (route: RouteState) => void;

const listeners = new Set<RouteListener>();

function parseHash(): RouteState {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  const parts = path.split("/").filter(Boolean);

  // Support movie.af-style: fa/home/category/latest-movies
  const categoryIdx = parts.indexOf("category");
  if (categoryIdx >= 0 && parts[categoryIdx + 1]) {
    return {
      name: "category",
      categoryId: decodeURIComponent(parts[categoryIdx + 1]),
      title: params.get("title") || undefined,
    };
  }

  if (parts[0] === "category" && parts[1]) {
    return {
      name: "category",
      categoryId: decodeURIComponent(parts[1]),
      title: params.get("title") || undefined,
    };
  }

  if (parts[0] === "diag") return { name: "diag" };
  if (parts[0] === "movies") return { name: "movies" };
  if (parts[0] === "series") return { name: "series" };
  if (parts[0] === "search") return { name: "search" };
  if (parts[0] === "settings") return { name: "settings" };
  if (parts[0] === "movie" && parts[1]) {
    return { name: "detail", kind: "movie", slug: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === "series-detail" && parts[1]) {
    return { name: "detail", kind: "series", slug: decodeURIComponent(parts[1]) };
  }
  if (params.get("diag") === "1") return { name: "diag" };
  return { name: "home" };
}

export function getRoute(): RouteState {
  return parseHash();
}

export function navigate(to: string): void {
  const next = to.startsWith("#") ? to : `#/${to.replace(/^\//, "")}`;
  if (window.location.hash === next) {
    listeners.forEach((listener) => listener(getRoute()));
    return;
  }
  window.location.hash = next;
}

export function onRouteChange(listener: RouteListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function startRouter(): void {
  if (!window.location.hash) {
    window.location.hash = "#/home";
  }
  window.addEventListener("hashchange", () => {
    listeners.forEach((listener) => listener(getRoute()));
  });
}
