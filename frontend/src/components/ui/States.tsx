import { AlertTriangle, Inbox, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

export function LoadingState({ label = "Loading data..." }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] px-6 py-14 text-[var(--ink-secondary)] shadow-[var(--shadow-card)]"
    >
      <Loader2 className="h-6 w-6 animate-spin text-[var(--gold)]" aria-hidden="true" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--crimson)]/25 bg-[var(--crimson-soft)] px-4 py-3 text-sm text-[var(--crimson)]"
    >
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="font-medium">{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-[var(--crimson)]/30 bg-[var(--surface-card)] px-3 py-1 text-xs font-semibold text-[var(--crimson)] transition-colors hover:bg-[var(--crimson-soft)]"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-[var(--border-card)] bg-[var(--surface-input)] px-6 py-12 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--navy)] text-[var(--gold)]">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-1 text-sm font-bold text-[var(--ink-primary)]">{title}</p>
      {description && (
        <p className="max-w-md text-xs text-[var(--ink-secondary)]">{description}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
