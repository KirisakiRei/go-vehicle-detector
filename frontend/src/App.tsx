import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { CameraCalibrationPage } from "./features/cameras/pages/CameraCalibrationPage";
import { CamerasPage } from "./features/cameras/pages/CamerasPage";
import { LiveMonitoringPage } from "./features/cameras/pages/LiveMonitoringPage";
import { DashboardPage } from "./features/dashboard/pages/DashboardPage";
import { EventsPage } from "./features/events/pages/EventsPage";
import { SitesPage } from "./features/sites/pages/SitesPage";

export function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/live" element={<LiveMonitoringPage />} />
          <Route path="/cameras" element={<CamerasPage />} />
          <Route path="/cameras/:cameraId/calibrate" element={<CameraCalibrationPage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/sites" element={<SitesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}
