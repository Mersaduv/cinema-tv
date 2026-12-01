export type RouteName =
  | "home"
  | "movies"
  | "series"
  | "search"
  | "settings"
  | "profile"
  | "collections"
  | "history"
  | "diag"
  | "detail"
  | "category";

export type RouteState = {
  name: RouteName;
  slug?: string;
  kind?: "movie" | "series" | "mixed";
  categoryId?: string;
  title?: string;
  sort?: string;
  genreIds?: string;
  genreSlugs?: string;
  minRating?: string;
  catalog?: "movies" | "series";
};

type RouteListener = (route: RouteState) => void;

const listeners = new Set<RouteListener>();

function categoryFromParts(parts: string[], params: URLSearchParams): RouteState {
  const categoryIdx = parts.indexOf("category");
  const rawId =
    categoryIdx >= 0 && parts[categoryIdx + 1]
      ? parts[categoryIdx + 1]
      : parts[0] === "category"
        ? parts[1]
        : "";
  const categoryId = decodeURIComponent(rawId || "");
  const kindParam = params.get("kind");
  const kind =
    kindParam === "series" || kindParam === "movie" || kindParam === "mixed"
      ? kindParam
      : undefined;
  const catalogParam = params.get("catalog");
  const catalog =
    catalogParam === "series" || catalogParam === "movies" ? catalogParam : undefined;

  return {
    name: "category",
    categoryId,
    title: params.get("title") || undefined,
    sort: params.get("sort") || undefined,
    genreIds: params.get("genre_ids") || undefined,
    genreSlugs: params.get("genre_slugs") || undefined,
    minRating: params.get("min_rating") || undefined,
    kind,
    catalog,
  };
}

function parseHash(): RouteState {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  const parts = path.split("/").filter(Boolean);

  // movie.af-style: fa/home/category/genre-2  OR  home/category/...  OR  category/...
  if (parts.includes("category") || parts[0] === "category") {
    return categoryFromParts(parts, params);
  }

  if (parts[0] === "diag") return { name: "diag" };
  if (parts[0] === "movies") return { name: "movies" };
  if (parts[0] === "series") return { name: "series" };
  if (parts[0] === "search") return { name: "search" };
  if (parts[0] === "settings") return { name: "settings" };
  if (parts[0] === "profile" || parts[0] === "account") return { name: "profile" };
  if (parts[0] === "collections") return { name: "collections" };
  if (parts[0] === "history" || parts[0] === "recent") return { name: "history" };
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
