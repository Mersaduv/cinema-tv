const params = new URLSearchParams(window.location.search);

function inferHosts(): { api: string; remote: string } {
  const { protocol, hostname, port, origin } = window.location;

  // Served under beta gateway /tv → same-origin /api
  if (port === "8010" || /\/tv\/?$/i.test(window.location.pathname)) {
    return {
      api: `${origin}/api`,
      remote: origin,
    };
  }

  // LAN on app server IP — prod API :8005 (beta :8006/:8010 retired)
  if (hostname === "172.27.86.14") {
    return {
      api: `${protocol}//${hostname}:8005/api`,
      remote: "https://cinema.af",
    };
  }

  if (hostname === "cinema.af" || hostname === "www.cinema.af" || hostname === "tv.cinema.af") {
    return {
      api: `${protocol}//${hostname}/api`,
      remote: `${protocol}//${hostname}`,
    };
  }

  return {
    api: "http://127.0.0.1:8005/api",
    remote: "https://cinema.af",
  };
}

const inferred = inferHosts();

export const API_BASE_URL = (
  params.get("api") ||
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
  inferred.api
).replace(/\/$/, "");

export const REMOTE_PUBLIC_BASE = (
  params.get("remoteBase") ||
  (import.meta.env.VITE_REMOTE_PUBLIC_BASE as string | undefined) ||
  inferred.remote
).replace(/\/$/, "");

export const APP_NAME = "Cinema";
