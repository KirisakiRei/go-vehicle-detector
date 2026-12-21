import { AlertCircle, CheckCircle2, Info, ShieldAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";

export type ToastVariant = "error" | "warning" | "success" | "info";

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  durationMs: number;
  leaving?: boolean;
}

type Listener = (items: ToastItem[]) => void;

const MAX_VISIBLE_TOASTS = 4;
const EXIT_DURATION_MS = 220;

let toastList: ToastItem[] = [];
const listeners = new Set<Listener>();
let seq = 0;

function emit() {
  const snapshot = [...toastList];
  listeners.forEach((fn) => fn(snapshot));
}

function dismissToast(id: string) {
  const existing = toastList.find((t) => t.id === id);
  if (!existing || existing.leaving) return;

  toastList = toastList.map((t) => (t.id === id ? { ...t, leaving: true } : t));
  emit();

  window.setTimeout(() => {
    toastList = toastList.filter((t) => t.id !== id);
    emit();
  }, EXIT_DURATION_MS);
}

function pushToast(
  variant: ToastVariant,
  title: string,
  description?: string,
  durationMs = 4500,
): string {
  const id = `toast-${++seq}-${Date.now()}`;
  const next: ToastItem = { id, variant, title, description, durationMs };
  // Newest at index 0; older toasts stack beneath cleanly.
  toastList = [next, ...toastList].slice(0, MAX_VISIBLE_TOASTS + 2);
  emit();
  return id;
}

export const toast = {
  error: (title: string, description?: string, durationMs = 5000) =>
    pushToast("error", title, description, durationMs),
  warning: (title: string, description?: string, durationMs = 6000) =>
    pushToast("warning", title, description, durationMs),
  success: (title: string, description?: string, durationMs = 3600) =>
    pushToast("success", title, description, durationMs),
  info: (title: string, description?: string, durationMs = 4000) =>
    pushToast("info", title, description, durationMs),
  dismiss: dismissToast,
  clear: () => {
    toastList = [];
    emit();
  },
};

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; iconBg: string; iconColor: string; Icon: typeof AlertCircle }
> = {
  error: {
    border: "border-[var(--crimson)]/30",
    iconBg: "bg-[var(--crimson-soft)]",
    iconColor: "text-[var(--crimson)]",
    Icon: AlertCircle,
  },
  warning: {
    border: "border-[var(--amber)]/35",
    iconBg: "bg-[var(--amber-soft)]",
    iconColor: "text-[var(--amber)]",
    Icon: ShieldAlert,
  },
  success: {
    border: "border-[var(--emerald)]/30",
    iconBg: "bg-[var(--emerald-soft)]",
    iconColor: "text-[var(--emerald)]",
    Icon: CheckCircle2,
  },
  info: {
    border: "border-[var(--gold)]/35",
    iconBg: "bg-[var(--gold-soft)]",
    iconColor: "text-[var(--navy)] dark:text-[var(--gold)]",
    Icon: Info,
  },
};

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>(() => [...toastList]);
  const [expanded, setExpanded] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);

  useEffect(() => {
    listeners.add(setItems);
    return () => {
      listeners.delete(setItems);
    };
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => setPageHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  const visible = items.slice(0, MAX_VISIBLE_TOASTS);
  if (visible.length === 0) return null;

  return (
    <div
      aria-label="Notifications"
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      className="pointer-events-none fixed top-5 left-1/2 z-[100] w-[min(92vw,390px)] -translate-x-1/2"
    >
      <div className="relative">
        {visible.map((item, idx) => (
          <ToastCard
            key={item.id}
            item={item}
            index={idx}
            expanded={expanded}
            paused={expanded || pageHidden}
          />
        ))}
      </div>
    </div>
  );
}

function ToastCard({
  item,
  index,
  expanded,
  paused,
}: {
  item: ToastItem;
  index: number;
  expanded: boolean;
  paused: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  const remainingRef = useRef(item.durationMs);
  const startedAtRef = useRef<number | null>(null);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (paused || item.leaving || item.durationMs <= 0) {
      if (startedAtRef.current !== null) {
        remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
        startedAtRef.current = null;
      }
      return;
    }

    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      dismissToast(item.id);
    }, remainingRef.current);

    return () => {
      window.clearTimeout(timer);
      if (startedAtRef.current !== null) {
        remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
        startedAtRef.current = null;
      }
    };
  }, [paused, item.id, item.leaving, item.durationMs]);

  const { border, iconBg, iconColor, Icon } = VARIANT_STYLES[item.variant];

  // Sonner-style vertical stacking (collapsed vs expanded on hover)
  const offsetY = expanded ? index * 78 : index * 12;
  const scale = expanded ? 1 : Math.max(0.86, 1 - index * 0.045);
  const stackOpacity = expanded ? 1 : Math.max(0.55, 1 - index * 0.16);

  let transform: string;
  let opacity: number;
  if (!mounted) {
    transform = "translateY(-115%) scale(0.96)";
    opacity = 0;
  } else if (item.leaving) {
    transform = `translateY(${offsetY - 26}px) scale(${scale * 0.96})`;
    opacity = 0;
  } else {
    transform = `translateY(${offsetY}px) scale(${scale})`;
    opacity = stackOpacity;
  }

  return (
    <div
      role={item.variant === "error" || item.variant === "warning" ? "alert" : "status"}
      aria-live={item.variant === "error" ? "assertive" : "polite"}
      style={{
        transform,
        opacity,
        zIndex: MAX_VISIBLE_TOASTS - index,
        transition:
          "transform 300ms cubic-bezier(0.23, 1, 0.32, 1), opacity 240ms cubic-bezier(0.32, 0.72, 0, 1)",
      }}
      className={cn(
        "pointer-events-auto absolute top-0 right-0 left-0 flex items-start gap-3 rounded-2xl border bg-[var(--surface-card)] px-4 py-3 shadow-[0_14px_34px_-10px_rgba(15,28,56,0.28)]",
        border,
      )}
    >
      {/* Invisible hover bridge so moving between stacked toasts never collapses the stack */}
      {expanded && index > 0 && (
        <span aria-hidden="true" className="absolute -top-3 right-0 left-0 h-3" />
      )}

      <span
        className={cn(
          "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl",
          iconBg,
          iconColor,
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1 pr-1">
        <div className="text-xs font-bold text-[var(--ink-primary)]">{item.title}</div>
        {item.description && (
          <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
            {item.description}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => dismissToast(item.id)}
        aria-label="Dismiss notification"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
