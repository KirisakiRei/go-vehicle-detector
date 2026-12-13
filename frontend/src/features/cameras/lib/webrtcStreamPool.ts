export type StreamState = "idle" | "connecting" | "live" | "reconnecting" | "offline";

type StreamListener = (state: StreamState, stream: MediaStream | null) => void;

const INITIAL_RETRY_MS = 2000;
const MAX_RETRY_MS = 15000;
const STALL_GRACE_MS = 4000;
const CONNECT_TIMEOUT_MS = 10000;
const SINGLE_IDLE_KEEPALIVE_MS = 5 * 60 * 1000;
const MULTI_IDLE_KEEPALIVE_MS = 10 * 1000;
const MAX_CONCURRENT_SESSIONS = 16;

interface PooledSession {
  url: string;
  state: StreamState;
  stream: MediaStream | null;
  listeners: Set<StreamListener>;
  attempt: number;
  pc: RTCPeerConnection | null;
  controller: AbortController | null;
  retryTimer: number | null;
  stallTimer: number | null;
  connectTimer: number | null;
  idleTimer: number | null;
  destroyed: boolean;
  onNetworkOrTabResume: () => void;
}

const sessions = new Map<string, PooledSession>();
let beforeUnloadRegistered = false;

function notify(session: PooledSession) {
  for (const listener of session.listeners) {
    listener(session.state, session.stream);
  }
}

function setSessionState(session: PooledSession, nextState: StreamState) {
  if (session.state === nextState) {
    return;
  }
  session.state = nextState;
  notify(session);
}

function clearSessionTimers(session: PooledSession) {
  if (session.retryTimer !== null) {
    window.clearTimeout(session.retryTimer);
    session.retryTimer = null;
  }
  if (session.stallTimer !== null) {
    window.clearTimeout(session.stallTimer);
    session.stallTimer = null;
  }
  if (session.connectTimer !== null) {
    window.clearTimeout(session.connectTimer);
    session.connectTimer = null;
  }
}

function teardownPeer(session: PooledSession) {
  session.controller?.abort();
  session.controller = null;
  if (session.pc) {
    session.pc.ontrack = null;
    session.pc.onconnectionstatechange = null;
    session.pc.oniceconnectionstatechange = null;
    session.pc.close();
    session.pc = null;
  }
  if (session.stream) {
    for (const track of session.stream.getTracks()) {
      track.onended = null;
      track.onmute = null;
      track.onunmute = null;
      track.stop();
    }
    session.stream = null;
  }
}

function destroySession(session: PooledSession) {
  if (session.destroyed) {
    return;
  }
  session.destroyed = true;
  if (session.idleTimer !== null) {
    window.clearTimeout(session.idleTimer);
    session.idleTimer = null;
  }
  clearSessionTimers(session);
  if (typeof window !== "undefined") {
    window.removeEventListener("online", session.onNetworkOrTabResume);
  }
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", session.onNetworkOrTabResume);
  }
  teardownPeer(session);
  session.listeners.clear();
  if (sessions.get(session.url) === session) {
    sessions.delete(session.url);
  }
}

function markLive(session: PooledSession) {
  session.attempt = 0;
  clearSessionTimers(session);
  session.state = "live";
  notify(session);
}

function scheduleReconnect(session: PooledSession, immediate = false) {
  if (session.destroyed) {
    return;
  }
  if (session.retryTimer !== null && !immediate) {
    return;
  }
  clearSessionTimers(session);
  teardownPeer(session);
  setSessionState(session, "reconnecting");
  const delayMs = immediate ? 0 : Math.min(INITIAL_RETRY_MS * 2 ** session.attempt, MAX_RETRY_MS);
  session.attempt = immediate ? 0 : session.attempt + 1;
  session.retryTimer = window.setTimeout(() => {
    session.retryTimer = null;
    void connectSession(session);
  }, delayMs);
}

function startStallGrace(session: PooledSession, pc: RTCPeerConnection) {
  setSessionState(session, "reconnecting");
  if (session.stallTimer !== null) {
    return;
  }
  session.stallTimer = window.setTimeout(() => {
    session.stallTimer = null;
    if (!session.destroyed && session.pc === pc) {
      scheduleReconnect(session);
    }
  }, STALL_GRACE_MS);
}

async function connectSession(session: PooledSession) {
  if (session.destroyed) {
    return;
  }
  if (typeof RTCPeerConnection === "undefined") {
    setSessionState(session, "offline");
    return;
  }

  clearSessionTimers(session);
  teardownPeer(session);
  setSessionState(session, session.attempt === 0 ? "connecting" : "reconnecting");

  const controller = new AbortController();
  const pc = new RTCPeerConnection();
  session.controller = controller;
  session.pc = pc;

  session.connectTimer = window.setTimeout(() => {
    session.connectTimer = null;
    if (!session.destroyed && session.pc === pc && pc.connectionState !== "connected") {
      scheduleReconnect(session);
    }
  }, CONNECT_TIMEOUT_MS);

  pc.addTransceiver("video", { direction: "recvonly" });
  pc.ontrack = (event) => {
    if (session.destroyed || session.pc !== pc) {
      return;
    }
    const [stream] = event.streams;
    if (stream) {
      session.stream = stream;
    }
    markLive(session);
    event.track.onmute = () => {
      if (!session.destroyed && session.pc === pc) {
        startStallGrace(session, pc);
      }
    };
    event.track.onunmute = () => {
      if (!session.destroyed && session.pc === pc) {
        markLive(session);
      }
    };
    event.track.onended = () => {
      if (!session.destroyed && session.pc === pc) {
        scheduleReconnect(session);
      }
    };
  };

  const handleStateChange = (peerState: string) => {
    if (session.destroyed || session.pc !== pc) {
      return;
    }
    switch (peerState) {
      case "connected":
      case "completed":
        markLive(session);
        break;
      case "disconnected":
        startStallGrace(session, pc);
        break;
      case "failed":
      case "closed":
        scheduleReconnect(session);
        break;
    }
  };

  pc.onconnectionstatechange = () => handleStateChange(pc.connectionState);
  pc.oniceconnectionstatechange = () => handleStateChange(pc.iceConnectionState);

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const response = await fetch(session.url, {
      method: "POST",
      headers: { "Content-Type": "application/sdp" },
      body: offer.sdp,
      signal: controller.signal,
    });
    if (!response.ok) {
      if (!session.destroyed && session.pc === pc) {
        scheduleReconnect(session);
      }
      return;
    }
    const answerSdp = await response.text();
    if (!session.destroyed && session.pc === pc) {
      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
    }
  } catch {
    if (!session.destroyed && session.pc === pc) {
      scheduleReconnect(session);
    }
  }
}

function createSession(url: string): PooledSession {
  const session: PooledSession = {
    url,
    state: "connecting",
    stream: null,
    listeners: new Set(),
    attempt: 0,
    pc: null,
    controller: null,
    retryTimer: null,
    stallTimer: null,
    connectTimer: null,
    idleTimer: null,
    destroyed: false,
    onNetworkOrTabResume: () => {
      if (session.destroyed || document.visibilityState === "hidden") {
        return;
      }
      if (session.retryTimer !== null || session.pc?.connectionState !== "connected") {
        scheduleReconnect(session, true);
      }
    },
  };

  if (typeof window !== "undefined") {
    window.addEventListener("online", session.onNetworkOrTabResume);
    if (!beforeUnloadRegistered) {
      beforeUnloadRegistered = true;
      window.addEventListener("beforeunload", () => releaseStreamPool());
    }
  }
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", session.onNetworkOrTabResume);
  }

  return session;
}

export function peekStreamState(webrtcUrl: string): StreamState {
  const trimmed = webrtcUrl.trim();
  if (!trimmed) {
    return "idle";
  }
  const existing = sessions.get(trimmed);
  if (existing && !existing.destroyed) {
    return existing.state;
  }
  return "connecting";
}

function evictIfNeeded() {
  if (sessions.size < MAX_CONCURRENT_SESSIONS) {
    return;
  }
  // Prefer evicting idle sessions first so active grid tiles stay live.
  for (const candidate of sessions.values()) {
    if (candidate.listeners.size === 0) {
      destroySession(candidate);
      if (sessions.size < MAX_CONCURRENT_SESSIONS) {
        return;
      }
    }
  }
  const oldest = sessions.values().next().value;
  if (oldest) {
    destroySession(oldest);
  }
}

/**
 * Multi-stream WebRTC WHEP pool (up to 16 concurrent channels for CCTV matrix wall)
 * that keeps streams warm across quick route/focus transitions and cleans up idle peers.
 */
export function acquireStreamSession(webrtcUrl: string, listener: StreamListener): () => void {
  const trimmed = webrtcUrl.trim();
  if (!trimmed) {
    listener("idle", null);
    return () => {};
  }

  let session = sessions.get(trimmed);
  if (!session || session.destroyed) {
    evictIfNeeded();
    session = createSession(trimmed);
    sessions.set(trimmed, session);
    session.listeners.add(listener);
    listener(session.state, session.stream);
    void connectSession(session);
  } else {
    if (session.idleTimer !== null) {
      window.clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }
    session.listeners.add(listener);
    listener(session.state, session.stream);
  }

  const activeRef = session;
  return () => {
    if (activeRef.destroyed) {
      return;
    }
    activeRef.listeners.delete(listener);
    if (activeRef.listeners.size === 0 && activeRef.idleTimer === null) {
      const keepaliveMs =
        sessions.size > 1 ? MULTI_IDLE_KEEPALIVE_MS : SINGLE_IDLE_KEEPALIVE_MS;
      activeRef.idleTimer = window.setTimeout(() => {
        activeRef.idleTimer = null;
        if (activeRef.listeners.size === 0) {
          destroySession(activeRef);
        }
      }, keepaliveMs);
    }
  };
}

export function releaseStreamPool() {
  for (const session of Array.from(sessions.values())) {
    destroySession(session);
  }
}
