import type { ApiErrorResponse, ApiSuccessResponse, PaginatedResult, PaginationMeta } from "./types";

const DEFAULT_API_BASE_URL = "http://localhost:8080";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface RequestOptions {
  signal?: AbortSignal;
  params?: Record<string, string | number | undefined>;
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return (configured?.trim() || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
}

function buildUrl(path: string, params?: Record<string, string | number | undefined>): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${getApiBaseUrl()}${cleanPath}`);

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === "") {
        continue;
      }
      url.searchParams.set(key, String(value));
    }
  }

  return url.toString();
}

async function requestEnvelope<T>(
  method: string,
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<ApiSuccessResponse<T>> {
  const url = buildUrl(path, options?.params);

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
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

  if (!response.ok || !parsed || !parsed.success) {
    const errPayload = parsed && !parsed.success ? parsed : null;
    throw new ApiError(
      response.status,
      errPayload?.error || "HTTP_ERROR",
      errPayload?.message || `Request failed with status ${response.status}`,
      errPayload?.details ?? null,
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
