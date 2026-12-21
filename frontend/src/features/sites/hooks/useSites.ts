import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sitesApi, type CreateSitePayload, type UpdateSitePayload } from "../api/sitesApi";

export const siteKeys = {
  all: ["sites"] as const,
  list: (params: { page?: number; per_page?: number; search?: string }) =>
    [...siteKeys.all, "list", params] as const,
};

export function useSites(params: { page?: number; per_page?: number; search?: string } = {}) {
  return useQuery({
    queryKey: siteKeys.list(params),
    queryFn: ({ signal }) => sitesApi.list({ page: 1, per_page: 50, ...params }, signal),
  });
}

export function useCreateSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateSitePayload) => sitesApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: siteKeys.all });
    },
  });
}

export function useUpdateSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateSitePayload }) =>
      sitesApi.update(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: siteKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["cameras"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDeleteSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => sitesApi.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: siteKeys.all });
    },
  });
}
