import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

type BadgeTone = "neutral" | "emerald" | "amber" | "gold" | "rose" | "sky" | "navy";

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-[var(--surface-sand)] text-[var(--ink-secondary)]",
  emerald: "bg-[var(--emerald-soft)] text-[var(--emerald)]",
  amber: "bg-[var(--amber-soft)] text-[var(--amber)]",
  gold: "bg-[var(--reconnecting-soft)] text-[var(--reconnecting)]",
  rose: "bg-[var(--crimson-soft)] text-[var(--crimson)]",
  sky: "bg-[var(--sky-soft)] text-[var(--sky)]",
  navy: "bg-[var(--navy)] text-white",
};

export function Badge({ tone = "neutral", children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
