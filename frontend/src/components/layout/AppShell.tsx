import {
  Building2,
  Camera,
  ChevronDown,
  FileText,
  FlaskConical,
  KeyRound,
  LayoutGrid,
  LogOut,
  Moon,
  Radio,
  Server,
  ShieldCheck,
  Sun,
  Video,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useRealtimeEvents } from "../../api/useRealtimeEvents";
import { useAuth } from "../../features/auth/AuthGate";
import { PERMISSIONS, type Permission } from "../../features/auth/authTypes";
import { ChangePasswordModal } from "../../features/auth/ChangePasswordModal";
import { cn } from "../../lib/cn";

interface AppShellProps {
  children: ReactNode;
}

interface NavTabItem {
  to: string;
  label: string;
  permission?: Permission;
  end?: boolean;
}

const RAIL_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutGrid, permission: PERMISSIONS.DASHBOARD_VIEW, end: true },
  { to: "/live", label: "Live Monitor", icon: Video, permission: PERMISSIONS.LIVE_MONITOR_VIEW, end: false },
  { to: "/events", label: "Events", icon: FileText, permission: PERMISSIONS.EVENTS_VIEW, end: false },
  { to: "/cameras", label: "Cameras", icon: Camera, permission: PERMISSIONS.CAMERAS_VIEW, end: false },
  { to: "/sites", label: "Sites", icon: Building2, permission: PERMISSIONS.SITES_VIEW, end: false },
  { to: "/system", label: "System", icon: Server, permission: PERMISSIONS.SYSTEM_VIEW, end: false },
  { to: "/users", label: "Access Control", icon: ShieldCheck, permission: PERMISSIONS.USERS_VIEW, end: false },
] as const;

const LAB_RAIL_ITEM = {
  to: "/lab",
  label: "Video Lab",
  icon: FlaskConical,
  permission: PERMISSIONS.VIDEO_LAB_VIEW,
  end: false,
} as const;

const MONITORING_TABS: NavTabItem[] = [
  { to: "/", label: "Dashboard", permission: PERMISSIONS.DASHBOARD_VIEW, end: true },
  { to: "/live", label: "Live Monitor", permission: PERMISSIONS.LIVE_MONITOR_VIEW },
  { to: "/events", label: "Events", permission: PERMISSIONS.EVENTS_VIEW },
];

const INFRASTRUCTURE_TABS: NavTabItem[] = [
  { to: "/cameras", label: "Cameras", permission: PERMISSIONS.CAMERAS_VIEW, end: true },
  { to: "/sites", label: "Sites", permission: PERMISSIONS.SITES_VIEW },
  { to: "/system", label: "System", permission: PERMISSIONS.SYSTEM_VIEW },
  { to: "/users", label: "Access Control", permission: PERMISSIONS.USERS_VIEW },
];

const LAB_TABS: NavTabItem[] = [
  { to: "/lab", label: "Video Lab", permission: PERMISSIONS.VIDEO_LAB_VIEW, end: true },
];

function formatGateShort(code: string): string {
  if (code === "four_wheeler") return "R4+";
  if (code === "motorcycle") return "Motorcycle";
  if (code === "mixed") return "Mixed";
  return code;
}

export function AppShell({ children }: AppShellProps) {
  const realtimeStatus = useRealtimeEvents();
  const location = useLocation();
  const { authEnabled, user, isSuperAdmin, can, logout } = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountOpen]);

  const visibleRailItems = RAIL_ITEMS.filter((item) => can(item.permission));
  const showLabItem = can(LAB_RAIL_ITEM.permission);

  const isLabGroup = location.pathname.startsWith("/lab");
  const isInfrastructureGroup =
    location.pathname.startsWith("/cameras") ||
    location.pathname.startsWith("/sites") ||
    location.pathname.startsWith("/system") ||
    location.pathname.startsWith("/users");
  const isCalibrating =
    location.pathname.startsWith("/cameras/") && location.pathname.endsWith("/calibrate");

  const rawHeaderTabs: NavTabItem[] = isLabGroup
    ? LAB_TABS
    : isInfrastructureGroup
      ? isCalibrating
        ? [...INFRASTRUCTURE_TABS, { to: location.pathname, label: "Calibration" }]
        : INFRASTRUCTURE_TABS
      : MONITORING_TABS;

  const headerTabs = rawHeaderTabs.filter((tab) => !tab.permission || can(tab.permission));
  const LabIcon = LAB_RAIL_ITEM.icon;

  const siteScope = user.allowed_site_ids ?? [];
  const gateScope = user.allowed_gate_types ?? [];
  const hasScopeRestriction = !isSuperAdmin && (siteScope.length > 0 || gateScope.length > 0);
  const scopeLabel = [
    siteScope.length > 0 ? (siteScope.length === 1 ? siteScope[0] : `${siteScope.length} Sites`) : "All Sites",
    gateScope.length > 0 ? gateScope.map(formatGateShort).join(" · ") : "All Gates",
  ].join(" · ");

  const initials = (user.full_name || user.username || "OP")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <div className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
      {/* Slim Fixed Curved Deep Navy Left Navigation Rail (Desktop) */}
      <aside
        aria-label="Primary sidebar navigation"
        className="fixed top-0 left-0 z-40 hidden h-screen w-[68px] select-none lg:flex lg:flex-col lg:justify-center"
      >
        <div className="relative flex h-[min(640px,92vh)] w-[68px] flex-col items-center justify-between py-[82px] text-white">
          <svg
            aria-hidden="true"
            viewBox="0 0 100 600"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full fill-[var(--navy)]"
          >
            <path d="M 0 0 C 0 34, 100 44, 100 96 L 100 504 C 100 556, 0 566, 0 600 Z" />
          </svg>

          <nav className="relative z-10 flex flex-col items-center gap-1.5">
            {visibleRailItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                title={label}
                aria-label={label}
                className={({ isActive }) =>
                  cn(
                    "group flex h-10 w-10 items-center justify-center rounded-2xl transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] active:scale-[0.96]",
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

            {showLabItem && (
              <>
                <div className="my-1 h-px w-6 bg-white/18" aria-hidden="true" />
                <NavLink
                  to={LAB_RAIL_ITEM.to}
                  end={LAB_RAIL_ITEM.end}
                  title={LAB_RAIL_ITEM.label}
                  aria-label={LAB_RAIL_ITEM.label}
                  className={({ isActive }) =>
                    cn(
                      "group flex h-10 w-10 items-center justify-center rounded-2xl transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] active:scale-[0.96]",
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
              </>
            )}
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
              {[...visibleRailItems, ...(showLabItem ? [LAB_RAIL_ITEM] : [])].map(({ to, label, end }) => (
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

            {/* Right Controls: Scope Indicator + Live Monitor + Account Popover */}
            <div className="flex items-center gap-2.5">
              {hasScopeRestriction && (
                <span
                  title={`Active visibility scope: ${scopeLabel}`}
                  className="hidden items-center gap-1.5 rounded-xl border border-[var(--gold)]/35 bg-[var(--gold-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--amber)] sm:inline-flex"
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="max-w-[200px] truncate">{scopeLabel}</span>
                </span>
              )}

              {can(PERMISSIONS.LIVE_MONITOR_VIEW) && (
                <Link
                  to="/live"
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--navy)] px-4 py-2 text-xs font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--navy-hover)] active:scale-[0.97]"
                >
                  <Radio className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                  <span>Live Monitor</span>
                </Link>
              )}

              {/* Account Popover Trigger */}
              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  onClick={() => setAccountOpen((prev) => !prev)}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--gold)] active:scale-[0.97]"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--navy)] text-[10px] font-bold text-[var(--gold)]">
                    {initials}
                  </span>
                  <span className="hidden max-w-[110px] truncate sm:inline">{user.full_name}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                </button>

                {accountOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 origin-top-right rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] p-2 shadow-xl"
                    style={{ animation: "popoverEnter 150ms var(--ease-out-expo) both" }}
                  >
                    <div className="rounded-xl bg-[var(--surface-sand)]/70 px-3 py-2.5">
                      <div className="text-xs font-bold text-[var(--ink-primary)]">{user.full_name}</div>
                      <div className="text-[11px] text-[var(--ink-secondary)]">
                        @{user.username} · {user.role_name}
                      </div>
                      {hasScopeRestriction && (
                        <div className="mt-1.5 text-[11px] font-medium text-[var(--amber)]">
                          Scope: {scopeLabel}
                        </div>
                      )}
                    </div>

                    <div className="mt-1.5 space-y-1">
                      {authEnabled && user.id && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            setChangePwOpen(true);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)]"
                        >
                          <KeyRound className="h-3.5 w-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                          <span>Change Password</span>
                        </button>
                      )}

                      {authEnabled && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            logout();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--crimson)] transition-colors hover:bg-[var(--crimson-soft)]"
                        >
                          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Sign Out</span>
                        </button>
                      )}

                      {!authEnabled && (
                        <div className="px-3 py-1.5 text-[11px] text-[var(--ink-muted)]">
                          Local dev mode (authentication disabled)
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 lg:px-8">{children}</main>
      </div>

      <ChangePasswordModal open={changePwOpen} onClose={() => setChangePwOpen(false)} />
    </div>
  );
}
