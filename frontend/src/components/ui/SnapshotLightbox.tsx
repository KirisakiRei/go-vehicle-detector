import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect } from "react";
import { useI18n } from "../../lib/i18n";
import { Badge } from "./Badge";

export interface LightboxItem {
  id: string;
  imageUrl: string;
  title: string;
  subtitle?: string;
  badgeLabel?: string;
  badgeTone?: "emerald" | "gold" | "navy" | "neutral";
  meta?: string[];
}

interface SnapshotLightboxProps {
  items: LightboxItem[];
  activeIndex: number | null;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}

/**
 * Accessible vehicle crop snapshot viewer with keyboard navigation (Escape, ArrowLeft, ArrowRight).
 */
export function SnapshotLightbox({
  items,
  activeIndex,
  onClose,
  onNavigate,
}: SnapshotLightboxProps) {
  const { t } = useI18n();
  const isOpen = activeIndex !== null && activeIndex >= 0 && activeIndex < items.length;
  const active = isOpen ? items[activeIndex] : null;

  useEffect(() => {
    if (!isOpen || activeIndex === null) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      } else if (event.key === "ArrowLeft" && activeIndex > 0) {
        onNavigate(activeIndex - 1);
      } else if (event.key === "ArrowRight" && activeIndex < items.length - 1) {
        onNavigate(activeIndex + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, activeIndex, items.length, onClose, onNavigate]);

  if (!isOpen || !active || activeIndex === null) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={active.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1324]/82 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-card)] px-5 py-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h2 className="truncate text-sm font-bold text-[var(--ink-primary)]">{active.title}</h2>
            {active.badgeLabel && (
              <Badge tone={active.badgeTone ?? "emerald"}>{active.badgeLabel}</Badge>
            )}
            {active.subtitle && (
              <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                {active.subtitle}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
              {activeIndex + 1} / {items.length}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close")}
              title={t("common.close")}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="relative flex min-h-[280px] flex-1 items-center justify-center bg-[#0b1324] p-4">
          <img
            src={active.imageUrl}
            alt={active.title}
            className="max-h-[65vh] max-w-full rounded-lg object-contain"
          />
          {activeIndex > 0 && (
            <button
              type="button"
              onClick={() => onNavigate(activeIndex - 1)}
              aria-label={t("common.previous")}
              title={t("common.previous")}
              className="absolute left-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/75 text-white transition-[transform,background-color] duration-150 hover:bg-slate-950 active:scale-95"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          {activeIndex < items.length - 1 && (
            <button
              type="button"
              onClick={() => onNavigate(activeIndex + 1)}
              aria-label={t("common.next")}
              title={t("common.next")}
              className="absolute right-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/75 text-white transition-[transform,background-color] duration-150 hover:bg-slate-950 active:scale-95"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {active.meta && active.meta.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border-card)] bg-[var(--surface-input)] px-5 py-2.5 text-xs text-[var(--ink-secondary)] tabular-nums">
            {active.meta.map((entry, idx) => (
              <span key={idx}>{entry}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
