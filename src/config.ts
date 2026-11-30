const params = new URLSearchParams(window.location.search);

export const API_BASE_URL = (
  params.get("api") ||
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
  "http://127.0.0.1:8005/api"
).replace(/\/$/, "");

export const REMOTE_PUBLIC_BASE = (
  params.get("remoteBase") ||
  (import.meta.env.VITE_REMOTE_PUBLIC_BASE as string | undefined) ||
  "http://127.0.0.1:3000"
).replace(/\/$/, "");

export const APP_NAME = "Cinema TV";
