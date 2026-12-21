import { apiClient } from "../../../api/client";
import type { AuthUser } from "../../auth/authTypes";

export interface RoleRecord {
  id: string;
  code: string;
  name: string;
  description: string;
  is_system: boolean;
  permissions: string[];
  created_at: string;
  updated_at: string;
}

export interface CreateRolePayload {
  code: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface UpdateRolePayload {
  name: string;
  description: string;
  permissions: string[];
}

export interface CreateUserPayload {
  username: string;
  full_name: string;
  password: string;
  role_id: string;
  allowed_site_ids: string[];
  allowed_gate_types: string[];
  is_active?: boolean;
}

export interface UpdateUserPayload {
  full_name: string;
  role_id: string;
  allowed_site_ids: string[];
  allowed_gate_types: string[];
  is_active: boolean;
}

export const usersApi = {
  listRoles: () => apiClient.get<RoleRecord[]>("/api/v1/roles"),
  createRole: (payload: CreateRolePayload) => apiClient.post<RoleRecord>("/api/v1/roles", payload),
  updateRole: (id: string, payload: UpdateRolePayload) =>
    apiClient.patch<RoleRecord>(`/api/v1/roles/${id}`, payload),
  deleteRole: (id: string) => apiClient.delete(`/api/v1/roles/${id}`),

  listUsers: () => apiClient.get<AuthUser[]>("/api/v1/users"),
  createUser: (payload: CreateUserPayload) => apiClient.post<AuthUser>("/api/v1/users", payload),
  updateUser: (id: string, payload: UpdateUserPayload) =>
    apiClient.patch<AuthUser>(`/api/v1/users/${id}`, payload),
  resetUserPassword: (id: string, newPassword: string) =>
    apiClient.post<null>(`/api/v1/users/${id}/password`, { new_password: newPassword }),
  deleteUser: (id: string) => apiClient.delete(`/api/v1/users/${id}`),

  changeOwnPassword: (currentPassword: string, newPassword: string) =>
    apiClient.post<null>("/api/v1/auth/change-password", {
      current_password: currentPassword,
      new_password: newPassword,
    }),
};
