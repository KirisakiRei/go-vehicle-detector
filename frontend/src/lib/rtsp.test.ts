import { describe, expect, it } from "vitest";
import { buildSourceRtspUrl, parseSourceRtspUrl } from "./rtsp";

describe("rtsp helpers", () => {
  it("builds and round-trips credentials containing special characters", () => {
    const built = buildSourceRtspUrl("192.0.2.10", "admin", "TestPass@123#1", "/stream1");
    expect(built).toBe("rtsp://admin:TestPass%40123%231@192.0.2.10:554/stream1");

    const parsed = parseSourceRtspUrl(built);
    expect(parsed).toEqual({
      ip: "192.0.2.10",
      port: "554",
      username: "admin",
      password: "TestPass@123#1",
      path: "/stream1",
    });
  });

  it("preserves query parameters and custom ports", () => {
    const url = "rtsp://admin:pass@192.168.1.50:8554/cam/realmonitor?channel=1&subtype=0";
    const parsed = parseSourceRtspUrl(url);
    expect(parsed).toEqual({
      ip: "192.168.1.50",
      port: "8554",
      username: "admin",
      password: "pass",
      path: "/cam/realmonitor?channel=1&subtype=0",
    });
    expect(
      buildSourceRtspUrl(
        parsed!.ip,
        parsed!.username,
        parsed!.password,
        parsed!.path,
        parsed!.port,
      ),
    ).toBe(url);
  });

  it("handles empty password and empty ip safely", () => {
    expect(parseSourceRtspUrl("rtsp://admin:@192.0.2.10:554/stream1")).toEqual({
      ip: "192.0.2.10",
      port: "554",
      username: "admin",
      password: "",
      path: "/stream1",
    });
    expect(buildSourceRtspUrl("", "admin", "secret", "/stream1")).toBe("");
    expect(parseSourceRtspUrl("")).toBeNull();
  });
});
