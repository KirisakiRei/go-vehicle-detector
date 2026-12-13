import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  User as UserIcon,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { ApiError } from "../../api/client";

interface LoginPageProps {
  onLogin: (username: string, password: string) => Promise<void>;
}

export function LoginPage({ onLogin }: LoginPageProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") return "light";
    return window.localStorage.getItem("go-detector-theme") === "dark" ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem("go-detector-theme", theme);
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }, [theme]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError({ code: "VALIDATION_ERROR", message: "Enter both your username and password." });
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onLogin(cleanUser, password);
      setPassword("");
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ code: err.code, message: err.message });
      } else {
        setError({
          code: "NETWORK_ERROR",
          message: "Unable to reach the authentication server. Check your network and try again.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const isLockedOrLimited =
    error?.code === "ACCOUNT_LOCKED" || error?.code === "RATE_LIMITED";

  return (
    <div className="relative grid min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] lg:grid-cols-[1.06fr_1fr]">
      {/* Theme Toggle */}
      <button
        type="button"
        onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
        aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
        title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
        className="fixed top-5 right-5 z-30 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] text-[var(--ink-secondary)] shadow-xs transition-[transform,color,border-color] duration-150 ease-[var(--ease-out-expo)] hover:border-[var(--gold)] hover:text-[var(--ink-primary)] active:scale-[0.97]"
      >
        {theme === "light" ? (
          <Moon className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Sun className="h-4 w-4" aria-hidden="true" />
        )}
      </button>

      {/* Left Architectural Control-Room Showcase */}
      <section
        aria-label="Go-Detector platform overview"
        className="relative hidden flex-col justify-between overflow-hidden bg-[var(--navy)] px-12 py-12 text-white lg:flex xl:px-16"
      >
        {/* Subtle architectural measurement grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        {/* Warm hairline gold accent bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 bottom-0 w-px bg-gradient-to-b from-transparent via-[var(--gold)]/45 to-transparent"
        />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--gold)]/35 bg-white/8">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-[var(--gold)]"
            >
              <rect
                x="3"
                y="4"
                width="18"
                height="16"
                rx="3"
                stroke="currentColor"
                strokeWidth="1.75"
              />
              <line
                x1="6"
                y1="14"
                x2="18"
                y2="14"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
              <circle cx="9" cy="9.5" r="1.5" fill="currentColor" />
              <circle cx="15" cy="9.5" r="1.5" fill="#10B981" />
            </svg>
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">Go-Detector</div>
            <div className="text-xs text-slate-300/80">Gate Telemetry &amp; Control Room</div>
          </div>
        </div>

        {/* Center Architectural Schematic & Copy */}
        <div className="relative z-10 my-auto max-w-lg py-10">
          <h1 className="text-3xl leading-[1.18] font-bold tracking-tight text-white xl:text-[2.15rem]">
            Precision gate counting for multi-lane operations.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300/90">
            Monitor up to 32 live CCTV channels, verify vehicle crossings in real time, and
            enforce site- and lane-level access across every operator station.
          </p>

          {/* Clean Control-Room Schematic Graphic */}
          <div className="mt-8 rounded-2xl border border-white/12 bg-white/[0.04] p-5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-300/80">
              <span>DUAL-LANE COUNTING TOPOLOGY</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Live Telemetry Ready
              </span>
            </div>
            <svg
              viewBox="0 0 420 120"
              className="mt-3 h-28 w-full"
              role="img"
              aria-label="Schematic of vehicle entry and exit counting lines"
            >
              {/* Road lane outlines */}
              <rect
                x="12"
                y="14"
                width="396"
                height="92"
                rx="10"
                fill="rgba(11, 19, 36, 0.55)"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1"
              />
              <line
                x1="12"
                y1="60"
                x2="408"
                y2="60"
                stroke="rgba(255,255,255,0.14)"
                strokeDasharray="6 6"
                strokeWidth="1"
              />
              {/* Entry line (subtle) */}
              <line
                x1="158"
                y1="20"
                x2="158"
                y2="100"
                stroke="rgba(255,255,255,0.28)"
                strokeDasharray="4 4"
                strokeWidth="1.5"
              />
              {/* Active counting line (Gold) */}
              <line
                x1="238"
                y1="18"
                x2="238"
                y2="102"
                stroke="#C9A25F"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle cx="238" cy="18" r="3" fill="#C9A25F" />
              <circle cx="238" cy="102" r="3" fill="#C9A25F" />
              {/* Lane labels */}
              <text x="26" y="40" fill="rgba(226,232,240,0.72)" fontSize="10" fontWeight="600">
                R4 · GATE ENTRY
              </text>
              <text x="26" y="86" fill="rgba(226,232,240,0.72)" fontSize="10" fontWeight="600">
                R2 · MOTORCYCLE
              </text>
              <text x="250" y="34" fill="#E9CFA0" fontSize="10" fontWeight="600">
                COUNT LINE
              </text>
              {/* Vehicle markers */}
              <rect
                x="176"
                y="26"
                width="44"
                height="22"
                rx="5"
                fill="rgba(201, 162, 95, 0.18)"
                stroke="#C9A25F"
                strokeWidth="1.25"
              />
              <rect
                x="262"
                y="74"
                width="30"
                height="16"
                rx="4"
                fill="rgba(16, 185, 129, 0.2)"
                stroke="#34D399"
                strokeWidth="1.25"
              />
            </svg>
          </div>
        </div>

        {/* Footer Capabilities */}
        <div className="relative z-10 grid grid-cols-3 gap-4 border-t border-white/10 pt-6 text-xs">
          <div>
            <div className="font-semibold text-white">32-CH CCTV Wall</div>
            <div className="mt-0.5 text-slate-300/75">Adaptive WebRTC grid</div>
          </div>
          <div>
            <div className="font-semibold text-white">Scoped RBAC</div>
            <div className="mt-0.5 text-slate-300/75">Site &amp; gate isolation</div>
          </div>
          <div>
            <div className="font-semibold text-white">Hardened API</div>
            <div className="mt-0.5 text-slate-300/75">Rate-limit &amp; lockout</div>
          </div>
        </div>
      </section>

      {/* Right Sign-In Form Surface */}
      <main className="flex flex-col items-center justify-center px-5 py-10 sm:px-8">
        <div
          className="w-full max-w-[420px]"
          style={{ animation: "surfaceEnter 220ms var(--ease-out-expo) both" }}
        >
          {/* Compact Mobile Brand Header */}
          <div className="mb-7 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--navy)] text-[var(--gold)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-base font-bold text-[var(--ink-primary)]">Go-Detector</div>
              <div className="text-xs text-[var(--ink-secondary)]">
                Gate Telemetry &amp; Control Room
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[var(--border-card)] bg-[var(--surface-card)] p-7 shadow-[var(--shadow-card)] sm:p-8">
            <h2 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
              Sign in to console
            </h2>
            <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
              Use your assigned operator or administrator account.
            </p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5" noValidate>
              <div>
                <label
                  htmlFor="login-username"
                  className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]"
                >
                  Username
                </label>
                <div className="relative">
                  <UserIcon
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    id="login-username"
                    name="username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    autoFocus
                    required
                    disabled={submitting}
                    placeholder="e.g. admin or op_motor"
                    className="ll-input pl-10"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                    disabled={submitting}
                    placeholder="Enter your password"
                    className="ll-input pr-10 pl-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-xs leading-relaxed ${
                    isLockedOrLimited
                      ? "border-[var(--amber)]/35 bg-[var(--amber-soft)] text-[var(--amber)]"
                      : "border-[var(--crimson)]/30 bg-[var(--crimson-soft)] text-[var(--crimson)]"
                  }`}
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-semibold">
                      {isLockedOrLimited ? "Sign-in temporarily restricted" : "Authentication failed"}
                    </div>
                    <div className="mt-0.5 opacity-90">{error.message}</div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !username.trim() || !password}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--navy)] px-4 py-3 text-sm font-semibold text-white transition-[transform,background-color,opacity] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--navy-hover)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Verifying credentials...</span>
                  </>
                ) : (
                  <span>Sign In</span>
                )}
              </button>
            </form>
          </div>

          <p className="mt-5 text-center text-xs text-[var(--ink-muted)]">
            Protected with session token verification and automated brute-force lockout.
          </p>
        </div>
      </main>
    </div>
  );
}
