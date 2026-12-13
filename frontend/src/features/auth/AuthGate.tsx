import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import {
  AUTH_UNAUTHORIZED_EVENT,
  ApiError,
  apiClient,
  clearAuthToken,
  getAuthToken,
  setAuthToken,
} from "../../api/client";

interface AuthStatusResponse {
  auth_enabled: boolean;
}

interface LoginResponse {
  username: string;
  access_token: string;
  expires_at?: string;
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [checking, setChecking] = useState(true);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authenticated, setAuthenticated] = useState(() => Boolean(getAuthToken()));
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .get<AuthStatusResponse>("/api/v1/auth/status")
      .then((res) => {
        if (!active) return;
        setAuthEnabled(Boolean(res.auth_enabled));
        if (!res.auth_enabled) {
          setAuthenticated(true);
        }
      })
      .catch(() => {
        // Keep local dev / offline preview unblocked when status endpoint is unreachable.
        if (active) {
          setAuthEnabled(false);
          setAuthenticated(true);
        }
      })
      .finally(() => {
        if (active) {
          setChecking(false);
        }
      });

    const onUnauthorized = () => {
      clearAuthToken();
      setAuthEnabled(true);
      setAuthenticated(false);
    };
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.post<LoginResponse>("/api/v1/auth/login", {
        username: username.trim(),
        password,
      });
      if (res.access_token) {
        setAuthToken(res.access_token);
      }
      setAuthenticated(true);
      setPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Connecting...
      </div>
    );
  }

  if (!authEnabled || authenticated) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-100">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-xl"
      >
        <div>
          <h1 className="text-lg font-semibold text-white">Go-Detector Sign In</h1>
          <p className="mt-1 text-xs text-slate-400">
            Enter administrator credentials to access gate monitoring.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <label className="block space-y-1.5 text-xs text-slate-300">
          <span>Username</span>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
          />
        </label>

        <label className="block space-y-1.5 text-xs text-slate-300">
          <span>Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
          />
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-500 disabled:opacity-60"
        >
          {submitting ? "Signing in..." : "Sign In"}
        </button>
      </form>
    </div>
  );
}
