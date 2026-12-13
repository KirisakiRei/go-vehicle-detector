import { flushSync } from "react-dom";

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { ready: Promise<void> };
};

/**
 * Transitions between light and dark themes with a circular clip-path wave
 * originating from the clicked toggle trigger. Falls back cleanly when
 * View Transitions API is unavailable or prefers-reduced-motion is enabled.
 */
export function runThemeTransition(
  applyNextTheme: () => void,
  originEl?: HTMLElement | null,
): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    applyNextTheme();
    return;
  }

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const doc = document as ViewTransitionDocument;

  if (reducedMotion || typeof doc.startViewTransition !== "function") {
    applyNextTheme();
    return;
  }

  const rect = originEl?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 36;
  const y = rect ? rect.top + rect.height / 2 : 36;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );

  const transition = doc.startViewTransition(() => {
    flushSync(() => {
      applyNextTheme();
    });
  });

  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 460,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => {
      // Theme is already applied even if animation is interrupted.
    });
}
