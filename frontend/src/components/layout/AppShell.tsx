import {
  Building2,
  Camera,
  FileText,
  FlaskConical,
  LayoutGrid,
  Moon,
  Radio,
  Server,
  Sun,
  Video,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useRealtimeEvents } from "../../api/useRealtimeEvents";
import { cn } from "../../lib/cn";

interface AppShellProps {
  children: ReactNode;
}

interface NavTabItem {
  to: string;
  label: string;
  end?: boolean;
}

const RAIL_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutGrid, end: true },
  { to: "/live", label: "Live Monitor", icon: Video, end: false },
  { to: "/events", label: "Events", icon: FileText, end: false },
  { to: "/cameras", label: "Cameras", icon: Camera, end: false },
  { to: "/sites", label: "Sites", icon: Building2, end: false },
  { to: "/system", label: "System", icon: Server, end: false },
] as const;

const LAB_RAIL_ITEM = {
  to: "/lab",
  label: "Video Lab",
  icon: FlaskConical,
  end: false,
} as const;

const MONITORING_TABS: NavTabItem[] = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/live", label: "Live Monitor" },
  { to: "/events", label: "Events" },
];

const INFRASTRUCTURE_TABS: NavTabItem[] = [
  { to: "/cameras", label: "Cameras", end: true },
  { to: "/sites", label: "Sites" },
  { to: "/system", label: "System" },
];

const LAB_TABS: NavTabItem[] = [{ to: "/lab", label: "Video Lab", end: true }];

export function AppShell({ children }: AppShellProps) {
  const realtimeStatus = useRealtimeEvents();
  const location = useLocation();

  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") {
      return "light";
    }
    return window.localStorage.getItem("go-detector-theme") === "dark" ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem("go-detector-theme", theme);
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }, [theme]);

  const isLabGroup = location.pathname.startsWith("/lab");
  const isInfrastructureGroup =
    location.pathname.startsWith("/cameras") ||
    location.pathname.startsWith("/sites") ||
    location.pathname.startsWith("/system");
  const isCalibrating =
    location.pathname.startsWith("/cameras/") && location.pathname.endsWith("/calibrate");

  const headerTabs: NavTabItem[] = isLabGroup
    ? LAB_TABS
    : isInfrastructureGroup
      ? isCalibrating
        ? [...INFRASTRUCTURE_TABS, { to: location.pathname, label: "Calibration" }]
        : INFRASTRUCTURE_TABS
      : MONITORING_TABS;

  const LabIcon = LAB_RAIL_ITEM.icon;

  return (
    <div className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
      {/* Slim Fixed Curved Deep Navy Left Navigation Rail (Desktop) */}
      <aside
        aria-label="Primary sidebar navigation"
        className="fixed top-0 left-0 z-40 hidden h-screen w-[68px] select-none lg:flex lg:flex-col lg:justify-center"
      >
        <div className="relative flex h-[min(600px,88vh)] w-[68px] flex-col items-center justify-between py-[88px] text-white">
          <svg
            aria-hidden="true"
            viewBox="0 0 100 600"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full fill-[var(--navy)]"
          >
            <path d="M 0 0 C 0 34, 100 44, 100 96 L 100 504 C 100 556, 0 566, 0 600 Z" />
          </svg>

          <nav className="relative z-10 flex flex-col items-center gap-2">
            {RAIL_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                title={label}
                aria-label={label}
                className={({ isActive }) =>
                  cn(
                    "group flex h-11 w-11 items-center justify-center rounded-2xl transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] active:scale-[0.96]",
                    isActive
                      ? "bg-white text-[var(--navy)] shadow-xs"
                      : "text-slate-300/85 hover:bg-white/10 hover:text-white",
                  )
                }
              >
                {({ isActive }) => (
                  <Icon
                    className={cn(
                      "h-[18px] w-[18px] shrink-0",
                      isActive ? "text-[var(--gold)]" : "text-slate-300/85 group-hover:text-white",
                    )}
                    aria-hidden="true"
                  />
                )}
              </NavLink>
            ))}

            <div className="my-1 h-px w-6 bg-white/18" aria-hidden="true" />

            <NavLink
              to={LAB_RAIL_ITEM.to}
              end={LAB_RAIL_ITEM.end}
              title={LAB_RAIL_ITEM.label}
              aria-label={LAB_RAIL_ITEM.label}
              className={({ isActive }) =>
                cn(
                  "group flex h-11 w-11 items-center justify-center rounded-2xl transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] active:scale-[0.96]",
                  isActive
                    ? "bg-white text-[var(--navy)] shadow-xs"
                    : "text-slate-300/85 hover:bg-white/10 hover:text-white",
                )
              }
            >
              {({ isActive }) => (
                <LabIcon
                  className={cn(
                    "h-[18px] w-[18px] shrink-0",
                    isActive ? "text-[var(--gold)]" : "text-slate-300/85 group-hover:text-white",
                  )}
                  aria-hidden="true"
                />
              )}
            </NavLink>
          </nav>

          {/* Bottom Theme Toggle */}
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
            title={
              theme === "light"
                ? `Switch to dark mode · ${realtimeStatus === "live" ? "Connected" : "Reconnecting"}`
                : `Switch to light mode · ${realtimeStatus === "live" ? "Connected" : "Reconnecting"}`
            }
            aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            className="relative z-10 flex h-10 w-10 items-center justify-center rounded-2xl text-slate-300/85 transition-colors hover:bg-white/10 hover:text-white"
          >
            {theme === "light" ? (
              <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-h-screen flex-col lg:pl-[76px]">
        {/* Top Contextual Group Header Bar */}
        <header className="sticky top-0 z-20 border-b border-[var(--border-card)] bg-[var(--surface-canvas)]/92 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-8">
            {/* Contextual Group Sub-Tabs (Desktop) */}
            <nav aria-label="Section navigation" className="hidden items-center gap-6 lg:flex">
              {headerTabs.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      "relative shrink-0 py-1.5 text-sm font-semibold transition-colors",
                      isActive
                        ? "text-[var(--ink-primary)] after:absolute after:right-0 after:-bottom-0.5 after:left-0 after:h-[2.5px] after:rounded-full after:bg-[var(--navy)] dark:after:bg-[var(--gold)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                    )
                  }
                >
                  {label}
                </NavLink>
              ))}
            </nav>

            {/* Mobile Horizontal Nav */}
            <nav
              aria-label="Mobile navigation"
              className="flex items-center gap-4 overflow-x-auto lg:hidden"
            >
              {[...RAIL_ITEMS, LAB_RAIL_ITEM].map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      "relative shrink-0 py-1.5 text-sm font-semibold transition-colors",
                      isActive
                        ? "text-[var(--ink-primary)] after:absolute after:right-0 after:-bottom-0.5 after:left-0 after:h-[2.5px] after:rounded-full after:bg-[var(--gold)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                    )
                  }
                >
                  {label}
                </NavLink>
              ))}
            </nav>

            {/* Right Action Buttons */}
            <div className="flex items-center gap-2.5">
              <Link
                to="/live"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--navy)] px-4 py-2 text-xs font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--navy-hover)] active:scale-[0.97]"
              >
                <Radio className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                <span>Live Monitor</span>
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
