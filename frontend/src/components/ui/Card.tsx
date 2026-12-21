import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] shadow-[var(--shadow-card)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
