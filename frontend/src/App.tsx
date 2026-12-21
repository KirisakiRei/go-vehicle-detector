import type { ReactNode } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import {
  AppErrorBoundary,
  NotFoundPage,
  ServerErrorPage,
  StatusPage,
} from "./components/ui/ErrorPages";
import { Toaster } from "./components/ui/Toast";
import { LanguageProvider, useI18n } from "./lib/i18n";
import { AuthGate, useAuth } from "./features/auth/AuthGate";
import { PERMISSIONS, type Permission } from "./features/auth/authTypes";
import { CameraCalibrationPage } from "./features/cameras/pages/CameraCalibrationPage";
import { CamerasPage } from "./features/cameras/pages/CamerasPage";
import { LiveMonitoringPage } from "./features/cameras/pages/LiveMonitoringPage";
import { DashboardPage } from "./features/dashboard/pages/DashboardPage";
import { EventsPage } from "./features/events/pages/EventsPage";
import { VideoLabPage } from "./features/lab/pages/VideoLabPage";
import { SitesPage } from "./features/sites/pages/SitesPage";
import { SystemMonitoringPage } from "./features/system/pages/SystemMonitoringPage";
import { UsersPage } from "./features/users/pages/UsersPage";

const ROUTE_PRIORITY: { path: string; permission: Permission }[] = [
  { path: "/", permission: PERMISSIONS.DASHBOARD_VIEW },
  { path: "/live", permission: PERMISSIONS.LIVE_MONITOR_VIEW },
  { path: "/events", permission: PERMISSIONS.EVENTS_VIEW },
  { path: "/cameras", permission: PERMISSIONS.CAMERAS_VIEW },
  { path: "/sites", permission: PERMISSIONS.SITES_VIEW },
  { path: "/system", permission: PERMISSIONS.SYSTEM_VIEW },
  { path: "/users", permission: PERMISSIONS.USERS_VIEW },
  { path: "/lab", permission: PERMISSIONS.VIDEO_LAB_VIEW },
];

function useFirstAllowedRoute(): string {
  const { can } = useAuth();
  return ROUTE_PRIORITY.find((r) => can(r.permission))?.path ?? "/";
}

function ProtectedRoute({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const { can } = useAuth();
  const fallback = useFirstAllowedRoute();

  if (can(permission)) {
    return <>{children}</>;
  }

  return (
    <StatusPage
      code="403"
      title={t("auth.restrictedTitle")}
      description={t("auth.restrictedDesc")}
      actions={
        fallback !== window.location.pathname ? (
          <Link
            to={fallback}
            className="inline-flex items-center justify-center rounded-xl bg-[var(--navy)] px-4 py-2 text-sm font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--navy-hover)] active:scale-[0.97]"
          >
            {t("auth.goPermitted")}
          </Link>
        ) : undefined
      }
    />
  );
}

function NotFoundRoute() {
  const fallback = useFirstAllowedRoute();
  return <NotFoundPage fallbackPath={fallback} />;
}

function HomeRoute() {
  const { can } = useAuth();
  const fallback = useFirstAllowedRoute();
  if (!can(PERMISSIONS.DASHBOARD_VIEW) && fallback !== "/") {
    return <Navigate to={fallback} replace />;
  }
  return (
    <ProtectedRoute permission={PERMISSIONS.DASHBOARD_VIEW}>
      <DashboardPage />
    </ProtectedRoute>
  );
}

export function App() {
  return (
    <LanguageProvider>
      <AppErrorBoundary>
        <BrowserRouter>
          <Toaster />
          <AuthGate>
            <AppShell>
              <Routes>
              <Route path="/" element={<HomeRoute />} />
              <Route
                path="/live"
                element={
                  <ProtectedRoute permission={PERMISSIONS.LIVE_MONITOR_VIEW}>
                    <LiveMonitoringPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cameras"
                element={
                  <ProtectedRoute permission={PERMISSIONS.CAMERAS_VIEW}>
                    <CamerasPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cameras/:cameraId/calibrate"
                element={
                  <ProtectedRoute permission={PERMISSIONS.CAMERAS_EDIT}>
                    <CameraCalibrationPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/events"
                element={
                  <ProtectedRoute permission={PERMISSIONS.EVENTS_VIEW}>
                    <EventsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sites"
                element={
                  <ProtectedRoute permission={PERMISSIONS.SITES_VIEW}>
                    <SitesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/system"
                element={
                  <ProtectedRoute permission={PERMISSIONS.SYSTEM_VIEW}>
                    <SystemMonitoringPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/users"
                element={
                  <ProtectedRoute permission={PERMISSIONS.USERS_VIEW}>
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/lab"
                element={
                  <ProtectedRoute permission={PERMISSIONS.VIDEO_LAB_VIEW}>
                    <VideoLabPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/500" element={<ServerErrorPage />} />
              <Route path="*" element={<NotFoundRoute />} />
              </Routes>
            </AppShell>
          </AuthGate>
        </BrowserRouter>
      </AppErrorBoundary>
    </LanguageProvider>
  );
}
