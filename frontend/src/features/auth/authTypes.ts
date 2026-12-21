export const PERMISSIONS = {
  DASHBOARD_VIEW: "dashboard:view",
  LIVE_MONITOR_VIEW: "live_monitor:view",
  EVENTS_VIEW: "events:view",
  EVENTS_EXPORT: "events:export",
  CAMERAS_VIEW: "cameras:view",
  CAMERAS_CREATE: "cameras:create",
  CAMERAS_EDIT: "cameras:edit",
  CAMERAS_DELETE: "cameras:delete",
  SITES_VIEW: "sites:view",
  SITES_CREATE: "sites:create",
  SITES_EDIT: "sites:edit",
  SITES_DELETE: "sites:delete",
  SYSTEM_VIEW: "system:view",
  VIDEO_LAB_VIEW: "video_lab:view",
  VIDEO_LAB_CREATE: "video_lab:create",
  VIDEO_LAB_DELETE: "video_lab:delete",
  USERS_VIEW: "users:view",
  USERS_CREATE: "users:create",
  USERS_EDIT: "users:edit",
  USERS_DELETE: "users:delete",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: Permission[] = Object.values(PERMISSIONS);

export interface AuthUser {
  id: string;
  username: string;
  full_name: string;
  role_id: string;
  role_code: string;
  role_name: string;
  permissions: string[];
  allowed_site_ids: string[];
  allowed_gate_types: string[];
  is_active: boolean;
  last_login_at?: string | null;
}

export const LOCAL_DEV_USER: AuthUser = {
  id: "",
  username: "local-dev",
  full_name: "Local Control Room",
  role_id: "",
  role_code: "super_admin",
  role_name: "Super Admin",
  permissions: [...ALL_PERMISSIONS],
  allowed_site_ids: [],
  allowed_gate_types: [],
  is_active: true,
};
