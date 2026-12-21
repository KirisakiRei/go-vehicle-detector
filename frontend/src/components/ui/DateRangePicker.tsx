import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { useI18n, type Locale, type MessageKey } from "../../lib/i18n";

interface DateRangePickerProps {
  startDate: string; // YYYY-MM-DD or ""
  endDate: string; // YYYY-MM-DD or ""
  onChange: (startDate: string, endDate: string) => void;
  className?: string;
}

const WEEKDAYS_BY_LOCALE: Record<Locale, readonly string[]> = {
  en: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
  id: ["Sn", "Sl", "Rb", "Km", "Jm", "Sb", "Mg"],
};

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateKey(key: string): Date | null {
  if (!key) return null;
  const parts = key.split("-").map(Number);
  const [y, m, d] = parts;
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function formatShortDate(key: string, includeYear: boolean, locale: Locale): string {
  const date = parseDateKey(key);
  if (!date) return key;
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
    day: "2-digit",
    month: "short",
    ...(includeYear ? { year: "numeric" } : {}),
  }).format(date);
}

function formatRangeSummary(
  start: string,
  end: string,
  locale: Locale,
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
): string {
  if (!start && !end) return t("date.allDates");
  if (start && !end) return t("date.from", { date: formatShortDate(start, true, locale) });
  if (!start && end) return t("date.until", { date: formatShortDate(end, true, locale) });
  if (start === end) return formatShortDate(start, true, locale);

  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${formatShortDate(start, !sameYear, locale)} – ${formatShortDate(end, true, locale)}`;
}

function buildMonthGrid(year: number, monthIndex: number): Array<{ key: string; day: number; inMonth: boolean }> {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Convert Sun=0..Sat=6 to Mon=0..Sun=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex, 1 - startOffset);

  return Array.from({ length: 42 }, (_, idx) => {
    const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + idx);
    return {
      key: toDateKey(cellDate),
      day: cellDate.getDate(),
      inMonth: cellDate.getMonth() === monthIndex,
    };
  });
}

export function DateRangePicker({ startDate, endDate, onChange, className }: DateRangePickerProps) {
  const { locale, t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState<string>("");
  const [hoverDate, setHoverDate] = useState<string>("");

  const todayKey = toDateKey(new Date());

  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const base = parseDateKey(startDate) ?? new Date();
    return { year: base.getFullYear(), month: base.getMonth() };
  });

  // Close popover on click outside or Escape key.
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setDraftStart("");
        setHoverDate("");
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setDraftStart("");
        setHoverDate("");
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const monthCells = useMemo(
    () => buildMonthGrid(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month],
  );

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
        month: "long",
        year: "numeric",
      }).format(new Date(viewMonth.year, viewMonth.month, 1)),
    [viewMonth.year, viewMonth.month, locale],
  );

  // Determine visual highlight range (either active draft hover preview or committed range).
  const [visualStart, visualEnd] = useMemo(() => {
    if (draftStart) {
      const candidate = hoverDate || draftStart;
      return draftStart <= candidate ? [draftStart, candidate] : [candidate, draftStart];
    }
    return [startDate, endDate];
  }, [draftStart, hoverDate, startDate, endDate]);

  function openPopover() {
    if (!open) {
      const anchor = parseDateKey(startDate) ?? new Date();
      setViewMonth({ year: anchor.getFullYear(), month: anchor.getMonth() });
      setDraftStart("");
      setHoverDate("");
    }
    setOpen((prev) => !prev);
  }

  function shiftMonth(delta: number) {
    setViewMonth((prev) => {
      const shifted = new Date(prev.year, prev.month + delta, 1);
      return { year: shifted.getFullYear(), month: shifted.getMonth() };
    });
  }

  function handleDayClick(dayKey: string) {
    if (!draftStart) {
      setDraftStart(dayKey);
      setHoverDate(dayKey);
      return;
    }

    const [nextStart, nextEnd] = draftStart <= dayKey ? [draftStart, dayKey] : [dayKey, draftStart];
    onChange(nextStart, nextEnd);
    setDraftStart("");
    setHoverDate("");
    setOpen(false);
  }

  function applyPreset(daysBack: number | "today" | "month" | "clear") {
    const now = new Date();
    const end = toDateKey(now);

    if (daysBack === "clear") {
      onChange("", "");
    } else if (daysBack === "today") {
      onChange(end, end);
    } else if (daysBack === "month") {
      const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      onChange(toDateKey(firstOfMonth), end);
    } else {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (daysBack - 1));
      onChange(toDateKey(start), end);
    }

    setDraftStart("");
    setHoverDate("");
    setOpen(false);
  }

  const hasRange = Boolean(startDate || endDate);

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <div
        className={cn(
          "inline-flex items-center rounded-xl border bg-[var(--surface-input)] transition-colors",
          open || hasRange
            ? "border-[var(--gold)]"
            : "border-[var(--border-card)] hover:border-[var(--border-strong)]",
        )}
      >
        <button
          type="button"
          onClick={openPopover}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={t("date.selectRange")}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] focus:outline-none"
        >
          <Calendar className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
          <span className="tabular-nums">{formatRangeSummary(startDate, endDate, locale, t)}</span>
        </button>

        {hasRange && (
          <button
            type="button"
            onClick={() => {
              onChange("", "");
              setDraftStart("");
            }}
            aria-label={t("date.clearRange")}
            className="mr-1.5 flex h-5 w-5 items-center justify-center rounded-md text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={locale === "id" ? "Pemilih rentang tanggal" : "Date range picker"}
          className="absolute top-full left-0 z-30 mt-2 flex flex-col overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] shadow-xl sm:flex-row"
        >
          {/* Quick Presets */}
          <div className="flex flex-row flex-wrap gap-1 border-b border-[var(--border-card)] bg-[var(--surface-input)] p-2.5 sm:w-36 sm:flex-col sm:border-r sm:border-b-0">
            <span className="hidden px-2 pb-1 text-[10px] font-bold tracking-wider text-[var(--ink-muted)] uppercase sm:block">
              {t("date.quickRange")}
            </span>
            {[
              { key: "today", label: t("date.today"), action: () => applyPreset("today") },
              { key: "7d", label: t("date.last7Days"), action: () => applyPreset(7) },
              { key: "30d", label: t("date.last30Days"), action: () => applyPreset(30) },
              { key: "month", label: t("date.thisMonth"), action: () => applyPreset("month") },
              { key: "all", label: t("date.allTime"), action: () => applyPreset("clear") },
            ].map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={preset.action}
                className="rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="w-[268px] p-3">
            <div className="mb-2.5 flex items-center justify-between">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label={locale === "id" ? "Bulan sebelumnya" : "Previous month"}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="text-xs font-bold text-[var(--ink-primary)]">{monthLabel}</span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label={locale === "id" ? "Bulan berikutnya" : "Next month"}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-bold text-[var(--ink-muted)]">
              {WEEKDAYS_BY_LOCALE[locale].map((day) => (
                <span key={day} className="py-1">
                  {day}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-0.5 text-center">
              {monthCells.map((cell) => {
                const isStart = Boolean(visualStart && cell.key === visualStart);
                const isEnd = Boolean(visualEnd && cell.key === visualEnd);
                const isEndpoint = isStart || isEnd;
                const isInRange = Boolean(
                  visualStart && visualEnd && cell.key > visualStart && cell.key < visualEnd,
                );
                const isToday = cell.key === todayKey;

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => handleDayClick(cell.key)}
                    onMouseEnter={() => {
                      if (draftStart) setHoverDate(cell.key);
                    }}
                    aria-label={cell.key}
                    aria-pressed={isEndpoint}
                    className={cn(
                      "relative h-8 w-full text-xs font-semibold tabular-nums transition-colors",
                      isEndpoint
                        ? "rounded-lg bg-[var(--navy)] text-white"
                        : isInRange
                          ? "bg-[var(--gold-soft)] text-[var(--ink-primary)]"
                          : cell.inMonth
                            ? "rounded-lg text-[var(--ink-primary)] hover:bg-[var(--surface-sand)]"
                            : "rounded-lg text-[var(--ink-muted)]/55 hover:bg-[var(--surface-sand)]",
                      isToday && !isEndpoint && "ring-1 ring-[var(--gold)] ring-inset",
                    )}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer Hint */}
            <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-card)] pt-2 text-[11px] text-[var(--ink-secondary)]">
              <span className="truncate">
                {draftStart
                  ? t("date.selectEndDate")
                  : formatRangeSummary(startDate, endDate, locale, t)}
              </span>
              {draftStart && (
                <button
                  type="button"
                  onClick={() => {
                    onChange(draftStart, draftStart);
                    setDraftStart("");
                    setOpen(false);
                  }}
                  className="shrink-0 font-semibold text-[var(--gold)] hover:underline"
                >
                  {t("date.singleDay")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
