import { Eye, EyeOff, Loader2, Moon, Sun } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { ApiError } from "../../api/client";
import { toast } from "../../components/ui/Toast";
import { getFriendlyError } from "../../lib/errorMessage";
import { LanguageToggle, useI18n, type Locale } from "../../lib/i18n";
import { runThemeTransition } from "../../lib/themeTransition";
import { GateIsometricFigure } from "./GateIsometricFigure";

interface LoginPageProps {
  onLogin: (username: string, password: string) => Promise<void>;
}

const BRAND_CHARS = Array.from("Go-Detector");

function formatCooldown(totalSeconds: number): string {
  const sec = Math.max(0, Math.ceil(totalSeconds));
  if (sec < 60) {
    return `${sec}s`;
  }
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${String(rem).padStart(2, "0")}s`;
}

function formatReadableWait(totalSeconds: number, locale: Locale): string {
  const sec = Math.max(1, Math.ceil(totalSeconds));
  if (sec >= 60) {
    const mins = Math.ceil(sec / 60);
    if (locale === "id") {
      return `${mins} menit`;
    }
    return `${mins} ${mins === 1 ? "minute" : "minutes"}`;
  }
  if (locale === "id") {
    return `${sec} detik`;
  }
  return `${sec} ${sec === 1 ? "second" : "seconds"}`;
}

function resolveCooldownSeconds(err: ApiError): number {
  if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
    return err.retryAfterSeconds;
  }
  const minMatch = err.message.match(/(\d+)\s*min/i);
  if (minMatch) {
    const parsed = Number.parseInt(minMatch[1] ?? "", 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed * 60;
  }
  const secMatch = err.message.match(/(\d+)\s*sec/i);
  if (secMatch) {
    const parsed = Number.parseInt(secMatch[1] ?? "", 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return err.code === "ACCOUNT_LOCKED" ? 15 * 60 : 30;
}

export function LoginPage({ onLogin }: LoginPageProps) {
  const { locale, t } = useI18n();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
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

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleToggleTheme(triggerEl: HTMLButtonElement) {
    runThemeTransition(() => {
      setTheme((prev) => (prev === "light" ? "dark" : "light"));
    }, triggerEl);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cooldownSeconds > 0) return;

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      toast.warning(t("login.missingCreds"), t("login.missingCredsDesc"));
      return;
    }

    setSubmitting(true);
    try {
      await onLogin(cleanUser, password);
      setPassword("");
      toast.clear();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "ACCOUNT_LOCKED" || err.code === "RATE_LIMITED" || err.status === 429) {
          const waitSec = resolveCooldownSeconds(err);
          setCooldownSeconds(waitSec);
          toast.warning(
            t("login.tempRestricted"),
            t("login.waitBeforeRetry", { time: formatReadableWait(waitSec, locale) }),
            6500,
          );
        } else {
          toast.error(t("login.authFailed"), getFriendlyError(err, locale));
        }
      } else {
        toast.error(t("login.connectionFailed"), t("login.connectionFailedDesc"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const isCoolingDown = cooldownSeconds > 0;

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[var(--surface-card)] text-[var(--ink-primary)]">
      {/* Subtle atmospheric glow behind the left visual */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[20%] left-[12%] h-[380px] w-[380px] rounded-full opacity-35 blur-[120px]"
        style={{
          background:
            "radial-gradient(circle, rgba(201,162,95,0.28) 0%, rgba(21,40,80,0.12) 60%, transparent 100%)",
        }}
      />

      {/* Minimal Top Bar: Language Toggle + Theme Toggle */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1060px] items-center justify-end gap-2.5 px-6 pt-7 sm:px-10">
        <LanguageToggle />
        <button
          type="button"
          onClick={(e) => handleToggleTheme(e.currentTarget)}
          aria-label={theme === "light" ? t("shell.darkMode") : t("shell.lightMode")}
          title={theme === "light" ? t("shell.darkMode") : t("shell.lightMode")}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] transition-[transform,color,border-color] duration-150 ease-[var(--ease-out-expo)] hover:border-[var(--gold)] hover:text-[var(--ink-primary)] active:scale-[0.94]"
        >
          {theme === "light" ? (
            <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <Sun className="h-[18px] w-[18px] text-[var(--gold)]" aria-hidden="true" />
          )}
        </button>
      </header>

      {/* Balanced Split Composition */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1060px] flex-1 items-center px-6 py-8 sm:px-10">
        <div
          className="grid w-full items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16"
          style={{ animation: "surfaceEnter 220ms var(--ease-out-expo) both" }}
        >
          {/* Left Column: Brand Mark + Animated Title + Centered Isometric Figure */}
          <div className="flex flex-col items-center lg:items-start">
            <div className="flex items-center gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--navy)] text-[var(--gold)] shadow-sm">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect
                    x="3"
                    y="4"
                    width="18"
                    height="16"
                    rx="3"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  <line
                    x1="6.5"
                    y1="14.5"
                    x2="17.5"
                    y2="14.5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <circle cx="9.5" cy="9.5" r="1.4" fill="currentColor" />
                  <circle cx="14.5" cy="9.5" r="1.4" fill="#10B981" />
                </svg>
              </span>
              <h1
                aria-label="Go-Detector"
                className="flex items-baseline text-[2.05rem] leading-none font-extrabold tracking-tight sm:text-[2.45rem]"
              >
                {BRAND_CHARS.map((ch, idx) => (
                  <span
                    key={`${ch}-${idx}`}
                    aria-hidden="true"
                    className={
                      idx >= 3
                        ? "inline-block text-[var(--gold)]"
                        : "inline-block text-[var(--ink-primary)]"
                    }
                    style={{
                      animation: `charBreath 4.8s cubic-bezier(0.23, 1, 0.32, 1) ${idx * 55}ms infinite`,
                    }}
                  >
                    {ch}
                  </span>
                ))}
              </h1>
            </div>

            <div className="mt-5 hidden w-full max-w-[440px] sm:block">
              <GateIsometricFigure />
            </div>
          </div>

          {/* Right Column: Clean Form */}
          <div className="mx-auto w-full max-w-[368px] lg:mr-0 lg:ml-auto">
            <h2 className="text-[1.6rem] leading-tight font-bold tracking-tight text-[var(--ink-primary)]">
              {t("login.title")}
            </h2>

            <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
              <div>
                <label htmlFor="login-username" className="sr-only">
                  {t("cam.username")}
                </label>
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  autoFocus
                  required
                  disabled={submitting || isCoolingDown}
                  placeholder={t("login.usernamePlaceholder")}
                  className="w-full rounded-xl border border-transparent bg-[var(--surface-canvas)] px-4 py-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-[border-color,background-color] duration-150 focus:border-[var(--gold)] focus:bg-[var(--surface-card)] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="sr-only">
                  {t("login.passwordPlaceholder")}
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                    disabled={submitting || isCoolingDown}
                    placeholder={t("login.passwordPlaceholder")}
                    className="w-full rounded-xl border border-transparent bg-[var(--surface-canvas)] py-3.5 pr-11 pl-4 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-[border-color,background-color] duration-150 focus:border-[var(--gold)] focus:bg-[var(--surface-card)] focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t("login.hidePassword") : t("login.showPassword")}
                    className="absolute top-1/2 right-3 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting || isCoolingDown || !username.trim() || !password}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--navy)] px-4 py-3.5 text-sm font-semibold text-white tabular-nums shadow-[0_14px_26px_-12px_rgba(21,40,80,0.5)] transition-[transform,background-color,opacity] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--navy-hover)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[var(--gold)]" aria-hidden="true" />
                      <span>{t("login.signingIn")}</span>
                    </>
                  ) : isCoolingDown ? (
                    <span>{t("login.tryAgainIn", { time: formatCooldown(cooldownSeconds) })}</span>
                  ) : (
                    <span>{t("login.signIn")}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>

      <div className="h-6" aria-hidden="true" />
    </div>
  );
}
