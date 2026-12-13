import { Home, LogIn, RefreshCw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { getAuthToken } from "../../api/client";
import { cn } from "../../lib/cn";
import { useI18n } from "../../lib/i18n";
import { Button } from "./Button";

interface StatusPageProps {
  code: "403" | "404" | "500";
  title: string;
  description: string;
  actions?: ReactNode;
  fullScreen?: boolean;
}

export function StatusPage({
  code,
  title,
  description,
  actions,
  fullScreen = false,
}: StatusPageProps) {
  return (
    <section
      aria-labelledby={`status-title-${code}`}
      className={cn(
        "flex w-full items-center justify-center px-6",
        fullScreen
          ? "min-h-screen bg-[var(--surface-canvas)] py-16"
          : "min-h-[calc(100vh-180px)] py-14",
      )}
    >
      <div
        className="w-full max-w-md"
        style={{ animation: "surfaceEnter 220ms var(--ease-out-expo) both" }}
      >
        <p
          aria-hidden="true"
          className="text-[76px] leading-none font-semibold tracking-[-0.04em] text-[var(--ink-primary)] tabular-nums sm:text-[92px]"
        >
          {code}
        </p>

        <div
          aria-hidden="true"
          className={cn(
            "mt-5 h-[2px] w-9 rounded-full",
            code === "500" ? "bg-[var(--crimson)]/75" : "bg-[var(--gold)]",
          )}
        />

        <h1
          id={`status-title-${code}`}
          className="mt-5 text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]"
        >
          {title}
        </h1>

        <p className="mt-2.5 max-w-[42ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
          {description}
        </p>

        {actions && <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div>}
      </div>
    </section>
  );
}

export function NotFoundPage({
  fallbackPath = "/",
  fullScreen = false,
  isAuthenticated = true,
}: {
  fallbackPath?: string;
  fullScreen?: boolean;
  isAuthenticated?: boolean;
}) {
  const { t } = useI18n();
  const target = isAuthenticated ? fallbackPath : "/";

  return (
    <StatusPage
      code="404"
      title={t("error.notFoundTitle")}
      description={t("error.notFoundDesc")}
      fullScreen={fullScreen}
      actions={
        <Link
          to={target}
          replace={!isAuthenticated}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--navy)] px-4 py-2 text-sm font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--navy-hover)] active:scale-[0.97]"
        >
          {isAuthenticated ? (
            <Home className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
          ) : (
            <LogIn className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
          )}
          <span>
            {isAuthenticated ? t("error.backToDashboard") : t("error.backToSignIn")}
          </span>
        </Link>
      }
    />
  );
}

export function ServerErrorPage({ fullScreen = false }: { fullScreen?: boolean }) {
  const { t } = useI18n();
  const hasSession = Boolean(getAuthToken());

  return (
    <StatusPage
      code="500"
      title={t("error.serverTitle")}
      description={t("error.serverDesc")}
      fullScreen={fullScreen}
      actions={
        <>
          <Button variant="primary" onClick={() => window.location.reload()}>
            <RefreshCw className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
            <span>{t("error.reloadPage")}</span>
          </Button>
          <Button variant="secondary" onClick={() => window.location.assign("/")}>
            {hasSession ? (
              <Home className="h-4 w-4" aria-hidden="true" />
            ) : (
              <LogIn className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{hasSession ? t("error.backToDashboard") : t("error.backToSignIn")}</span>
          </Button>
        </>
      }
    />
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep stack trace in browser console for diagnostics without exposing it to users.
    console.error("Unhandled UI error:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return <ServerErrorPage fullScreen />;
    }
    return this.props.children;
  }
}
