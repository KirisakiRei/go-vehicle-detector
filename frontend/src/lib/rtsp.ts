export interface ParsedRtspSource {
  ip: string;
  port: string;
  username: string;
  password: string;
  path: string;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function buildSourceRtspUrl(
  ip: string,
  username: string,
  password: string,
  path: string,
  port = "554",
): string {
  const cleanIp = ip.trim();
  if (!cleanIp) {
    return "";
  }
  const cleanPort = port.trim() || "554";
  const trimmedPath = path.trim();
  const normalizedPath = trimmedPath
    ? trimmedPath.startsWith("/")
      ? trimmedPath
      : `/${trimmedPath}`
    : "/stream1";
  const user = username.trim();
  if (!user) {
    return `rtsp://${cleanIp}:${cleanPort}${normalizedPath}`;
  }
  const encodedUser = encodeURIComponent(user);
  const encodedPass = encodeURIComponent(password);
  return `rtsp://${encodedUser}:${encodedPass}@${cleanIp}:${cleanPort}${normalizedPath}`;
}

export function parseSourceRtspUrl(rawUrl: string): ParsedRtspSource | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "rtsp:" && parsed.protocol !== "rtsps:") {
      return null;
    }
    const fullPath = `${parsed.pathname || "/stream1"}${parsed.search || ""}`;
    return {
      ip: parsed.hostname,
      port: parsed.port || "554",
      username: safeDecode(parsed.username),
      password: safeDecode(parsed.password),
      path: fullPath === "/" ? "/stream1" : fullPath,
    };
  } catch {
    return null;
  }
}
