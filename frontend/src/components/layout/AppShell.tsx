import {
  Camera,
  Clock,
  FileText,
  FlaskConical,
  KeyRound,
  LayoutGrid,
  LogOut,
  MapPin,
  Moon,
  Server,
  ShieldCheck,
  Sun,
  User as UserIcon,
  Video,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { useRealtimeEvents } from "../../api/useRealtimeEvents";
import { useAuth } from "../../features/auth/AuthGate";
import { PERMISSIONS } from "../../features/auth/authTypes";
import { ChangePasswordModal } from "../../features/auth/ChangePasswordModal";
import { useCameras } from "../../features/cameras/hooks/useCameras";
import { cn } from "../../lib/cn";
import { LanguageToggle, useI18n, type Locale } from "../../lib/i18n";
import { runThemeTransition } from "../../lib/themeTransition";

interface AppShellProps {
  children: ReactNode;
}

const RAIL_ITEMS = [
  { to: "/", labelKey: "nav.dashboard" as const, icon: LayoutGrid, permission: PERMISSIONS.DASHBOARD_VIEW, end: true },
  { to: "/live", labelKey: "nav.liveMonitor" as const, icon: Video, permission: PERMISSIONS.LIVE_MONITOR_VIEW, end: false },
  { to: "/events", labelKey: "nav.events" as const, icon: FileText, permission: PERMISSIONS.EVENTS_VIEW, end: false },
  { to: "/cameras", labelKey: "nav.cameras" as const, icon: Camera, permission: PERMISSIONS.CAMERAS_VIEW, end: false },
  { to: "/sites", labelKey: "nav.locations" as const, icon: MapPin, permission: PERMISSIONS.SITES_VIEW, end: false },
  { to: "/system", labelKey: "nav.system" as const, icon: Server, permission: PERMISSIONS.SYSTEM_VIEW, end: false },
  { to: "/users", labelKey: "nav.accessControl" as const, icon: ShieldCheck, permission: PERMISSIONS.USERS_VIEW, end: false },
] as const;

const LAB_RAIL_ITEM = {
  to: "/lab",
  labelKey: "nav.videoLab" as const,
  icon: FlaskConical,
  permission: PERMISSIONS.VIDEO_LAB_VIEW,
  end: false,
} as const;

function HeaderClock({ locale }: { locale: Locale }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1_000);
    return () => window.clearInterval(id);
  }, []);

  const tag = locale === "id" ? "id-ID" : "en-GB";
  const datePart = new Intl.DateTimeFormat(tag, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(now);
  const timePart = new Intl.DateTimeFormat(tag, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now);

  return (
    <div className="inline-flex items-center gap-2 text-[13px] tabular-nums">
      <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
      <span className="font-medium text-[var(--ink-secondary)]">{datePart}</span>
      <span aria-hidden="true" className="text-[var(--ink-muted)]">·</span>
      <span className="font-semibold tracking-tight text-[var(--ink-primary)]">{timePart}</span>
    </div>
  );
}

function RailTooltip({
  label,
  hint,
  instant,
}: {
  label: string;
  hint?: string;
  instant: boolean;
}) {
  return (
    <span
      role="tooltip"
      className={cn(
        "pointer-events-none absolute top-1/2 left-[calc(100%+14px)] z-50 flex origin-left -translate-y-1/2 items-center gap-2 rounded-xl border border-[var(--gold)]/30 bg-[var(--navy)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-[0_10px_24px_-6px_rgba(11,19,36,0.38)]",
        "opacity-0 -translate-x-1 scale-[0.96] transition-[transform,opacity] ease-[var(--ease-out-expo)]",
        "group-hover:translate-x-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:scale-100 group-focus-visible:opacity-100",
        instant ? "duration-75 delay-0" : "duration-150 delay-100",
      )}
    >
      <span
        aria-hidden="true"
        className="absolute top-1/2 -left-1 h-2 w-2 -translate-y-1/2 rotate-45 border-b border-l border-[var(--gold)]/30 bg-[var(--navy)]"
      />
      <span>{label}</span>
      {hint && <span className="text-[10px] font-medium text-[var(--gold)]">{hint}</span>}
    </span>
  );
}

export function AppShell({ children }: AppShellProps) {
  const { t, locale } = useI18n();
  const realtimeStatus = useRealtimeEvents();
  const { authEnabled, user, isSuperAdmin, can, logout } = useAuth();
  const canReadCameras =
    can(PERMISSIONS.CAMERAS_VIEW) ||
    can(PERMISSIONS.DASHBOARD_VIEW) ||
    can(PERMISSIONS.LIVE_MONITOR_VIEW) ||
    can(PERMISSIONS.EVENTS_VIEW);
  const camerasQuery = useCameras({ per_page: 100 }, { enabled: canReadCameras });
  const [accountOpen, setAccountOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [instantRailTooltips, setInstantRailTooltips] = useState(false);
  const railHoverTimerRef = useRef<number | null>(null);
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

  useEffect(() => {
    return () => {
      if (railHoverTimerRef.current !== null) {
        window.clearTimeout(railHoverTimerRef.current);
      }
    };
  }, []);

  function handleRailMouseEnter() {
    if (railHoverTimerRef.current !== null) {
      window.clearTimeout(railHoverTimerRef.current);
    }
    railHoverTimerRef.current = window.setTimeout(() => {
      setInstantRailTooltips(true);
    }, 120);
  }

  function handleRailMouseLeave() {
    if (railHoverTimerRef.current !== null) {
      window.clearTimeout(railHoverTimerRef.current);
      railHoverTimerRef.current = null;
    }
    setInstantRailTooltips(false);
  }

  const visibleRailItems = RAIL_ITEMS.filter((item) => can(item.permission));
  const showLabItem = can(LAB_RAIL_ITEM.permission);

  const LabIcon = LAB_RAIL_ITEM.icon;

  const cameras = camerasQuery.data?.items ?? [];
  const totalCameras = cameras.length;
  const onlineCameras = cameras.filter((cam) => cam.status === "online").length;
  const cameraStatusTarget = can(PERMISSIONS.LIVE_MONITOR_VIEW)
    ? "/live"
    : can(PERMISSIONS.CAMERAS_VIEW)
      ? "/cameras"
      : null;

  const siteScope = user.allowed_site_ids ?? [];
  const gateScope = user.allowed_gate_types ?? [];
  const hasScopeRestriction = !isSuperAdmin && (siteScope.length > 0 || gateScope.length > 0);
  const formatGateShort = (code: string) => {
    if (code === "four_wheeler") return t("common.fourWheeler");
    if (code === "motorcycle") return t("common.motorcycle");
    if (code === "mixed") return t("common.mixed");
    return code;
  };
  const scopeLabel = [
    siteScope.length > 0
      ? siteScope.length === 1
        ? siteScope[0]
        : t("shell.locationsCount", { count: siteScope.length })
      : t("shell.allLocations"),
    gateScope.length > 0 ? gateScope.map(formatGateShort).join(" · ") : t("shell.allGates"),
  ].join(" · ");

  function handleToggleTheme(triggerEl: HTMLButtonElement) {
    runThemeTransition(() => {
      setTheme((prev) => (prev === "light" ? "dark" : "light"));
    }, triggerEl);
  }

  return (
    <div className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
      {/* Slim Fixed Curved Deep Navy Left Navigation Rail (Desktop) */}
      <aside
        aria-label="Primary sidebar navigation"
        onMouseEnter={handleRailMouseEnter}
        onMouseLeave={handleRailMouseLeave}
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
            {visibleRailItems.map(({ to, labelKey, icon: Icon, end }) => {
              const label = t(labelKey);
              return (
              <NavLink
                key={to}
                to={to}
                end={end}
                aria-label={label}
                className={({ isActive }) =>
                  cn(
                    "group relative flex h-10 w-10 items-center justify-center rounded-2xl transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] active:scale-[0.96]",
                    isActive
                      ? "bg-white text-[var(--navy)] shadow-xs"
                      : "text-slate-300/85 hover:bg-white/10 hover:text-white",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        "h-[18px] w-[18px] shrink-0",
                        isActive ? "text-[var(--gold)]" : "text-slate-300/85 group-hover:text-white",
                      )}
                      aria-hidden="true"
                    />
                    <RailTooltip label={label} instant={instantRailTooltips} />
                  </>
                )}
              </NavLink>
              );
            })}

            {showLabItem && (
              <>
                <div className="my-1 h-px w-6 bg-white/18" aria-hidden="true" />
                <NavLink
                  to={LAB_RAIL_ITEM.to}
                  end={LAB_RAIL_ITEM.end}
                  aria-label={t(LAB_RAIL_ITEM.labelKey)}
                  className={({ isActive }) =>
                    cn(
                      "group relative flex h-10 w-10 items-center justify-center rounded-2xl transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] active:scale-[0.96]",
                      isActive
                        ? "bg-white text-[var(--navy)] shadow-xs"
                        : "text-slate-300/85 hover:bg-white/10 hover:text-white",
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <LabIcon
                        className={cn(
                          "h-[18px] w-[18px] shrink-0",
                          isActive ? "text-[var(--gold)]" : "text-slate-300/85 group-hover:text-white",
                        )}
                        aria-hidden="true"
                      />
                      <RailTooltip label={t(LAB_RAIL_ITEM.labelKey)} instant={instantRailTooltips} />
                    </>
                  )}
                </NavLink>
              </>
            )}
          </nav>

          {/* Bottom Theme Toggle */}
          <button
            type="button"
            onClick={(e) => handleToggleTheme(e.currentTarget)}
            aria-label={theme === "light" ? t("shell.darkMode") : t("shell.lightMode")}
            className="group relative z-10 flex h-10 w-10 items-center justify-center rounded-2xl text-slate-300/85 transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] hover:bg-white/10 hover:text-white active:scale-[0.96]"
          >
            {theme === "light" ? (
              <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
            <RailTooltip
              label={theme === "light" ? t("shell.darkMode") : t("shell.lightMode")}
              hint={realtimeStatus === "live" ? t("shell.live") : t("shell.reconnecting")}
              instant={instantRailTooltips}
            />
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-h-screen flex-col lg:pl-[76px]">
        {/* Top Operational Header Bar */}
        <header className="sticky top-0 z-20 border-b border-[var(--border-card)] bg-[var(--surface-canvas)]/92 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-8">
            {/* Left Operational Strip: Date/Time + Camera Online Status (Desktop) */}
            <div className="hidden items-center gap-4 lg:flex">
              <HeaderClock locale={locale} />

              {canReadCameras && camerasQuery.data && (
                <>
                  <span aria-hidden="true" className="h-3.5 w-px bg-[var(--border-strong)]/70" />
                  {cameraStatusTarget ? (
                    <NavLink
                      to={cameraStatusTarget}
                      title={t("shell.camerasStatusTitle")}
                      className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "h-2 w-2 rounded-full",
                          totalCameras === 0
                            ? "bg-[var(--ink-muted)]"
                            : onlineCameras === totalCameras
                              ? "bg-[var(--emerald)]"
                              : onlineCameras > 0
                                ? "bg-[var(--amber)]"
                                : "bg-[var(--crimson)]",
                        )}
                      />
                      <span className="tabular-nums">
                        {totalCameras === 0
                          ? t("dash.noCameras")
                          : t("shell.camerasOnline", { online: onlineCameras, total: totalCameras })}
                      </span>
                    </NavLink>
                  ) : (
                    <span
                      title={t("shell.camerasStatusTitle")}
                      className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--ink-secondary)]"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "h-2 w-2 rounded-full",
                          totalCameras === 0
                            ? "bg-[var(--ink-muted)]"
                            : onlineCameras === totalCameras
                              ? "bg-[var(--emerald)]"
                              : onlineCameras > 0
                                ? "bg-[var(--amber)]"
                                : "bg-[var(--crimson)]",
                        )}
                      />
                      <span className="tabular-nums">
                        {totalCameras === 0
                          ? t("dash.noCameras")
                          : t("shell.camerasOnline", { online: onlineCameras, total: totalCameras })}
                      </span>
                    </span>
                  )}
                </>
              )}

              {realtimeStatus === "reconnecting" && (
                <>
                  <span aria-hidden="true" className="h-3.5 w-px bg-[var(--border-strong)]/70" />
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--amber)]">
                    <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-[var(--amber)]" />
                    <span>{t("shell.reconnecting")}</span>
                  </span>
                </>
              )}
            </div>

            {/* Mobile Horizontal Nav */}
            <nav
              aria-label="Mobile navigation"
              className="flex items-center gap-4 overflow-x-auto lg:hidden"
            >
              {[...visibleRailItems, ...(showLabItem ? [LAB_RAIL_ITEM] : [])].map(({ to, labelKey, end }) => (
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
                  {t(labelKey)}
                </NavLink>
              ))}
            </nav>

            {/* Right Controls: Scope + Language + Account */}
            <div className="flex items-center gap-2.5">
              {hasScopeRestriction && (
                <span
                  title={`${t("shell.scope")}: ${scopeLabel}`}
                  className="hidden items-center gap-1.5 rounded-xl border border-[var(--gold)]/35 bg-[var(--gold-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--amber)] sm:inline-flex"
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="max-w-[200px] truncate">{scopeLabel}</span>
                </span>
              )}

              <LanguageToggle />

              {/* Icon-Only Account Popover Trigger */}
              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  onClick={() => setAccountOpen((prev) => !prev)}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  aria-label={t("shell.accountMenu")}
                  title={user.full_name}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] text-[var(--ink-primary)] transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out-expo)] hover:border-[var(--gold)] hover:bg-[var(--surface-sand)] active:scale-[0.96]"
                >
                  <UserIcon className="h-[18px] w-[18px]" aria-hidden="true" />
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
                          {t("shell.scope")}: {scopeLabel}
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
                          <span>{t("shell.changePassword")}</span>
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
                          <span>{t("shell.signOut")}</span>
                        </button>
                      )}

                      {!authEnabled && (
                        <div className="px-3 py-1.5 text-[11px] text-[var(--ink-muted)]">
                          {t("shell.localDevMode")}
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
