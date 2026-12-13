import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient, getApiBaseUrl } from "./client";

describe("apiClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("unwraps backend-system success envelope", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          message: "ok",
          data: { total_in: 42 },
          meta: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await apiClient.get<{ total_in: number }>("/api/v1/dashboard/summary");
    expect(result.total_in).toBe(42);
  });

  it("maps backend-system error envelope to ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          message: "camera not found",
          error: "NOT_FOUND",
          details: null,
        }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(apiClient.get("/api/v1/cameras/missing")).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      code: "NOT_FOUND",
      message: "camera not found",
    } satisfies Partial<ApiError>);
  });

  it("maps fetch rejection to NETWORK_ERROR ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(apiClient.get("/health")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });
  });

  it("supports same-origin relative URLs when VITE_API_BASE_URL is '/'", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "/");
    expect(getApiBaseUrl()).toBe("");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true, message: "ok", data: { ok: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await apiClient.get("/api/v1/sites", { params: { page: 2 } });
    expect(fetchSpy).toHaveBeenCalledWith("/api/v1/sites?page=2", expect.any(Object));
  });
});
