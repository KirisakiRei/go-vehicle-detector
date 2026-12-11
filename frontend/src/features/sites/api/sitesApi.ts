import { apiClient } from "../../../api/client";
import type { PaginatedResult } from "../../../api/types";
import type { Site } from "../../../types/domain";

export interface CreateSitePayload {
  code: string;
  name: string;
  location: string;
}

export interface UpdateSitePayload {
  name?: string;
  location?: string;
}

export const sitesApi = {
  list(params?: { page?: number; per_page?: number; search?: string }, signal?: AbortSignal) {
    return apiClient.getPaginated<Site>("/api/v1/sites", { params, signal });
  },

  create(payload: CreateSitePayload) {
    return apiClient.post<Site>("/api/v1/sites", payload);
  },

  update(id: string, payload: UpdateSitePayload) {
    return apiClient.patch<Site>(`/api/v1/sites/${encodeURIComponent(id)}`, payload);
  },

  remove(id: string) {
    return apiClient.delete(`/api/v1/sites/${encodeURIComponent(id)}`);
  },
};

export type SitesListResult = PaginatedResult<Site>;
