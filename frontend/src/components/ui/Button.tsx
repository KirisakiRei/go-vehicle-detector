import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

type ButtonVariant =
  | "primary"
  | "gold"
  | "secondary"
  | "outline-gold"
  | "sand"
  | "accent"
  | "ghost"
  | "danger";
type ButtonSize = "sm" | "md";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--navy)] text-white hover:bg-[var(--navy-hover)] disabled:opacity-45",
  gold:
    "bg-[var(--gold)] text-[var(--navy)] font-semibold hover:bg-[var(--gold-hover)] disabled:opacity-45",
  accent:
    "bg-[var(--gold)] text-[var(--navy)] font-semibold hover:bg-[var(--gold-hover)] disabled:opacity-45",
  secondary:
    "border border-[var(--border-card)] bg-[var(--surface-sand)] text-[var(--ink-primary)] hover:bg-[var(--surface-sand-hover)] disabled:opacity-45",
  sand:
    "border border-[var(--border-card)] bg-[var(--surface-sand)] text-[var(--ink-primary)] hover:bg-[var(--surface-sand-hover)] disabled:opacity-45",
  "outline-gold":
    "border border-[var(--gold)] bg-[var(--surface-card)] text-[var(--ink-primary)] hover:bg-[var(--gold-soft)] disabled:opacity-45",
  ghost:
    "text-[var(--ink-secondary)] hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)] disabled:opacity-45",
  danger:
    "bg-[var(--crimson)] text-white hover:opacity-90 disabled:opacity-45",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs font-semibold",
  md: "px-4 py-2 text-sm font-semibold",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl transition-[transform,background-color,border-color,color,opacity] duration-150 ease-[var(--ease-out-expo)] active:scale-[0.97] disabled:cursor-not-allowed disabled:active:scale-100",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    />
  );
}
