import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAuthToken, setAuthToken } from "../../../api/client";
import { labApi, resolveBackendMediaUrl } from "./labApi";

describe("labApi auth handling", () => {
  beforeEach(() => {
    clearAuthToken();
  });

  afterEach(() => {
    clearAuthToken();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("appends auth token to backend lab media URLs without leaking to external URLs", () => {
    setAuthToken("jwt.test.token");

    expect(resolveBackendMediaUrl("/api/v1/lab/videos/uploaded/clip.mp4")).toBe(
      "http://localhost:8080/api/v1/lab/videos/uploaded/clip.mp4?token=jwt.test.token",
    );
    expect(resolveBackendMediaUrl("/api/v1/lab/runs/r1/files/annotated.mp4")).toBe(
      "http://localhost:8080/api/v1/lab/runs/r1/files/annotated.mp4?token=jwt.test.token",
    );
    expect(resolveBackendMediaUrl("https://cdn.example.com/public.mp4")).toBe(
      "https://cdn.example.com/public.mp4",
    );
  });

  it("sends Bearer Authorization header during video upload", async () => {
    setAuthToken("jwt.upload.token");

    const headers: Record<string, string> = {};
    let openedUrl = "";
    let openedMethod = "";

    class MockXHR {
      status = 201;
      responseText = JSON.stringify({
        success: true,
        message: "video uploaded",
        data: {
          source: "uploaded",
          name: "sample.mp4",
          size_bytes: 1234,
          modified_at: "2026-12-13T00:00:00Z",
          stream_url: "/api/v1/lab/videos/uploaded/sample.mp4",
        },
      });
      upload: { onprogress: ((ev: ProgressEvent) => void) | null } = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      open(method: string, url: string) {
        openedMethod = method;
        openedUrl = url;
      }

      setRequestHeader(name: string, value: string) {
        headers[name] = value;
      }

      send() {
        this.onload?.();
      }
    }

    vi.stubGlobal("XMLHttpRequest", MockXHR);

    const file = new File(["video-bytes"], "sample.mp4", { type: "video/mp4" });
    const asset = await labApi.uploadVideo(file);

    expect(openedMethod).toBe("POST");
    expect(openedUrl).toBe("http://localhost:8080/api/v1/lab/videos/upload");
    expect(headers.Authorization).toBe("Bearer jwt.upload.token");
    expect(asset.name).toBe("sample.mp4");
  });
});
