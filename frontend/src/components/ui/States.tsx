import { Inbox, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { getFriendlyError } from "../../lib/errorMessage";
import { useI18n } from "../../lib/i18n";
import { Button } from "./Button";
import { toast } from "./Toast";

export function useErrorToast(error: unknown, title: string, fallback?: string): void {
  const { locale } = useI18n();
  const lastErrorRef = useRef<unknown>(null);

  useEffect(() => {
    if (!error) {
      lastErrorRef.current = null;
      return;
    }
    if (lastErrorRef.current === error) {
      return;
    }
    lastErrorRef.current = error;
    toast.error(title, getFriendlyError(error, locale, fallback));
  }, [error, title, fallback, locale]);
}

export function LoadingState({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] px-6 py-14 text-[var(--ink-secondary)] shadow-[var(--shadow-card)]"
    >
      <Loader2 className="h-6 w-6 animate-spin text-[var(--gold)]" aria-hidden="true" />
      <p className="text-sm font-medium">{label ?? t("state.loadingDefault")}</p>
    </div>
  );
}

export function UnavailableState({
  title,
  onRetry,
}: {
  title?: string;
  onRetry?: () => void;
}) {
  const { t, locale } = useI18n();
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] px-6 py-12 text-center shadow-[var(--shadow-card)]">
      <p className="text-sm font-semibold text-[var(--ink-primary)]">
        {title ?? (locale === "id" ? "Data belum dapat dimuat" : "Data could not be loaded")}
      </p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {t("common.retry")}
        </Button>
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
