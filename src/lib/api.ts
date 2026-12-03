import { API_BASE_URL } from "../config";

export type ApiResult<T> = {
  ok: boolean;
  status: number;
  data?: T;
  message?: string;
};

export async function apiGet<T>(
  path: string,
  init?: RequestInit,
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.headers || {}),
      },
    });

    const json = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      data?: T;
      message?: string;
    };

    if (!response.ok || json.success === false) {
      return {
        ok: false,
        status: response.status,
        message: json.message || `HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: (json.data ?? json) as T,
    };
  } catch (error) {
    const aborted =
      (error instanceof DOMException && error.name === "AbortError") ||
      (error instanceof Error && error.name === "AbortError");
    return {
      ok: false,
      status: 0,
      message: aborted
        ? "aborted"
        : error instanceof Error
          ? error.message
          : "Network error",
    };
  }
}

export async function apiPost<T>(
  path: string,
  body?: unknown,
  init?: RequestInit,
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      ...init,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const json = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      data?: T;
      message?: string;
    };

    if (!response.ok || json.success === false) {
      return {
        ok: false,
        status: response.status,
        message: json.message || `HTTP ${response.status}`,
        data: json.data as T | undefined,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: (json.data ?? json) as T,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      message: error instanceof Error ? error.message : "Network error",
    };
  }
}
