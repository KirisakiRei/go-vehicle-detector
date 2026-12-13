import type { ApiErrorResponse, ApiSuccessResponse, PaginatedResult, PaginationMeta } from "./types";

const DEFAULT_API_BASE_URL = "http://localhost:8080";
const AUTH_TOKEN_STORAGE_KEY = "go_detector_access_token";

export const AUTH_UNAUTHORIZED_EVENT = "go-detector:unauthorized";

export function getAuthToken(): string {
  try {
    return typeof sessionStorage !== "undefined"
      ? sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || ""
      : "";
  } catch {
    return "";
  }
}

export function setAuthToken(token: string): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Ignore restricted storage contexts.
  }
}

export function clearAuthToken(): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore restricted storage contexts.
  }
}

export function appendAuthTokenToUrl(rawUrl: string): string {
  const token = getAuthToken();
  if (!token) {
    return rawUrl;
  }
  const sep = rawUrl.includes("?") ? "&" : "?";
  return `${rawUrl}${sep}token=${encodeURIComponent(token)}`;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    details: unknown = null,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface RequestOptions {
  signal?: AbortSignal;
  params?: Record<string, string | number | undefined>;
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (configured !== undefined) {
    const trimmed = configured.trim();
    if (trimmed === "" || trimmed === "/") {
      return "";
    }
    return trimmed.replace(/\/+$/, "");
  }
  return DEFAULT_API_BASE_URL;
}

function buildUrl(path: string, params?: Record<string, string | number | undefined>): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const base = getApiBaseUrl();
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : DEFAULT_API_BASE_URL;
  const url = base ? new URL(`${base}${cleanPath}`) : new URL(cleanPath, origin);

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === "") {
        continue;
      }
      url.searchParams.set(key, String(value));
    }
  }
  return base ? url.toString() : `${url.pathname}${url.search}`;
}

async function requestEnvelope<T>(
  method: string,
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<ApiSuccessResponse<T>> {
  const url = buildUrl(path, options?.params);
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: options?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError(0, "NETWORK_ERROR", "Unable to reach backend server", err);
  }

  let parsed: ApiSuccessResponse<T> | ApiErrorResponse | null = null;
  try {
    parsed = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
  } catch {
    parsed = null;
  }

  if (response.status === 401 && token && typeof window !== "undefined") {
    clearAuthToken();
    window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
  }

  if (!response.ok || !parsed || !parsed.success) {
    const errPayload = parsed && !parsed.success ? parsed : null;
    const detailsObj =
      errPayload?.details && typeof errPayload.details === "object"
        ? (errPayload.details as Record<string, unknown>)
        : null;
    const detailsRetry =
      typeof detailsObj?.retry_after_seconds === "number"
        ? detailsObj.retry_after_seconds
        : undefined;
    const headerRetryRaw = response.headers.get("Retry-After");
    const headerRetry = headerRetryRaw ? Number.parseInt(headerRetryRaw, 10) : Number.NaN;
    const retryAfterSeconds =
      detailsRetry ?? (Number.isFinite(headerRetry) && headerRetry > 0 ? headerRetry : undefined);

    throw new ApiError(
      response.status,
      errPayload?.error || "HTTP_ERROR",
      errPayload?.message || `Request failed with status ${response.status}`,
      errPayload?.details ?? null,
      retryAfterSeconds,
    );
  }

  return parsed;
}

const EMPTY_META: PaginationMeta = {
  current_page: 1,
  per_page: 20,
  total_items: 0,
  total_pages: 0,
};

export const apiClient = {
  async get<T>(path: string, options?: RequestOptions): Promise<T> {
    const envelope = await requestEnvelope<T>("GET", path, undefined, options);
    return envelope.data;
  },

  async getPaginated<T>(path: string, options?: RequestOptions): Promise<PaginatedResult<T>> {
    const envelope = await requestEnvelope<T[]>("GET", path, undefined, options);
    return {
      items: envelope.data ?? [],
      meta: envelope.meta ?? EMPTY_META,
    };
  },

  async post<T>(path: string, body: unknown, options?: RequestOptions): Promise<T> {
    const envelope = await requestEnvelope<T>("POST", path, body, options);
    return envelope.data;
  },

  async put<T>(path: string, body: unknown, options?: RequestOptions): Promise<T> {
    const envelope = await requestEnvelope<T>("PUT", path, body, options);
    return envelope.data;
  },

  async patch<T>(path: string, body: unknown, options?: RequestOptions): Promise<T> {
    const envelope = await requestEnvelope<T>("PATCH", path, body, options);
    return envelope.data;
  },

  async delete(path: string, options?: RequestOptions): Promise<void> {
    await requestEnvelope<null>("DELETE", path, undefined, options);
  },
};
