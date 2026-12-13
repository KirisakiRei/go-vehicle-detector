import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { AuthGate } from "./features/auth/AuthGate";
import { CameraCalibrationPage } from "./features/cameras/pages/CameraCalibrationPage";
import { CamerasPage } from "./features/cameras/pages/CamerasPage";
import { LiveMonitoringPage } from "./features/cameras/pages/LiveMonitoringPage";
import { DashboardPage } from "./features/dashboard/pages/DashboardPage";
import { EventsPage } from "./features/events/pages/EventsPage";
import { VideoLabPage } from "./features/lab/pages/VideoLabPage";
import { SitesPage } from "./features/sites/pages/SitesPage";
import { SystemMonitoringPage } from "./features/system/pages/SystemMonitoringPage";

export function App() {
  return (
    <BrowserRouter>
      <AuthGate>
        <AppShell>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/live" element={<LiveMonitoringPage />} />
            <Route path="/cameras" element={<CamerasPage />} />
            <Route path="/cameras/:cameraId/calibrate" element={<CameraCalibrationPage />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/sites" element={<SitesPage />} />
            <Route path="/system" element={<SystemMonitoringPage />} />
            <Route path="/lab" element={<VideoLabPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </AuthGate>
    </BrowserRouter>
  );
}
