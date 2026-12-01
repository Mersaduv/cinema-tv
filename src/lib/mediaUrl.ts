import { API_BASE_URL } from "../config";

/**
 * Resolve managed media paths for cinema-tv.
 * API often returns `/images/...` which must hit the API/gateway host,
 * not the Vite/serve origin (:5174).
 */
export function mediaOrigin(): string {
  const params = new URLSearchParams(window.location.search);
  const override = (params.get("img") || "").replace(/\/$/, "");
  if (override) return override;

  const { protocol, hostname, port, origin } = window.location;
  if (port === "8010" || /\/tv\/?$/i.test(window.location.pathname)) {
    return origin;
  }
  if (hostname === "172.27.86.14") {
    // Beta: images proxied via gateway; fall back to API host.
    return `${protocol}//${hostname}:8010`;
  }
  if (hostname === "cinema.af" || hostname === "www.cinema.af" || hostname === "tv.cinema.af") {
    return `${protocol}//${hostname}`;
  }

  // Strip trailing /api from API base → origin for /images
  return API_BASE_URL.replace(/\/api\/?$/, "") || "http://127.0.0.1:8005";
}

export function mediaUrl(input: unknown): string {
  if (input === undefined || input === null) return "";
  if (typeof input === "object") {
    const obj = input as Record<string, unknown>;
    return mediaUrl(obj.original ?? obj.src ?? obj.url ?? "");
  }

  const raw = String(input).trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw) || raw.startsWith("data:") || raw.startsWith("blob:")) {
    return raw;
  }
  if (raw.startsWith("//")) {
    return `${window.location.protocol}${raw}`;
  }

  const path = raw.startsWith("/") ? raw : `/${raw}`;
  return `${mediaOrigin()}${path}`;
}

/** Safe for CSS url('...') — do NOT HTML-entity-encode (&amp; breaks CSS). */
export function cssUrl(input: unknown): string {
  const url = mediaUrl(input);
  if (!url) return "";
  return url.replace(/\\/g, "/").replace(/'/g, "%27").replace(/"/g, "%22").replace(/[\n\r]/g, "");
}
