import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { releaseStreamPool } from "../lib/webrtcStreamPool";
import { LiveStreamPlayer } from "./LiveStreamPlayer";

const createdPeers: FakeRTCPeerConnection[] = [];

class FakeRTCPeerConnection {
  connectionState: RTCPeerConnectionState = "new";
  iceConnectionState: RTCIceConnectionState = "new";
  ontrack: ((event: RTCTrackEvent) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  oniceconnectionstatechange: (() => void) | null = null;

  constructor() {
    createdPeers.push(this);
  }

  addTransceiver = vi.fn();
  createOffer = vi.fn(async () => ({ type: "offer" as const, sdp: "v=0-offer" }));
  setLocalDescription = vi.fn(async () => {});
  setRemoteDescription = vi.fn(async () => {
    this.connectionState = "connected";
    this.iceConnectionState = "connected";
    this.onconnectionstatechange?.();
  });
  close = vi.fn();
}

describe("LiveStreamPlayer", () => {
  const originalPeerConnection = globalThis.RTCPeerConnection;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    createdPeers.length = 0;
    releaseStreamPool();
    vi.useFakeTimers();
    globalThis.RTCPeerConnection = FakeRTCPeerConnection as unknown as typeof RTCPeerConnection;
  });

  afterEach(() => {
    releaseStreamPool();
    vi.useRealTimers();
    globalThis.RTCPeerConnection = originalPeerConnection;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("auto-reconnects after a failed WHEP attempt and recovers to LIVE", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("no stream", { status: 404 }))
      .mockResolvedValueOnce(new Response("v=0-answer", { status: 201 }));
    globalThis.fetch = fetchMock;

    render(<LiveStreamPlayer webrtcUrl="http://localhost:8889/cam-vigi-c440/whep" />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText("RECONNECTING")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("LIVE")).toBeInTheDocument();
  });

  it("recovers automatically after a mid-stream ICE drop without page refresh", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("v=0-answer-1", { status: 201 }))
      .mockResolvedValueOnce(new Response("v=0-answer-2", { status: 201 }));
    globalThis.fetch = fetchMock;

    render(<LiveStreamPlayer webrtcUrl="http://localhost:8889/cam-vigi-c440/whep" />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText("LIVE")).toBeInTheDocument();

    await act(async () => {
      const firstPeer = createdPeers[0];
      expect(firstPeer).toBeDefined();
      firstPeer!.iceConnectionState = "failed";
      firstPeer!.oniceconnectionstatechange?.();
    });
    expect(screen.getByText("RECONNECTING")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("LIVE")).toBeInTheDocument();
  });

  it("reattaches instantaneously as LIVE across route unmounts without renegotiating", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("v=0-answer", { status: 201 }));
    globalThis.fetch = fetchMock;

    const { unmount } = render(
      <LiveStreamPlayer webrtcUrl="http://localhost:8889/cam-vigi-c440/whep" />,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText("LIVE")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Simulate navigating away to another page and coming back.
    unmount();
    render(<LiveStreamPlayer webrtcUrl="http://localhost:8889/cam-vigi-c440/whep" />);

    expect(screen.getByText("LIVE")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
