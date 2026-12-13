import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  camerasApi,
  type CreateCameraPayload,
  type ListCamerasParams,
  type UpdateCameraConfigPayload,
} from "../api/camerasApi";

export const cameraKeys = {
  all: ["cameras"] as const,
  list: (params: ListCamerasParams) => [...cameraKeys.all, "list", params] as const,
  detail: (cameraId: string) => [...cameraKeys.all, "detail", cameraId] as const,
};

export function useCameras(params: ListCamerasParams = {}, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: cameraKeys.list(params),
    queryFn: ({ signal }) => camerasApi.list(params, signal),
    enabled: options?.enabled ?? true,
    refetchInterval: 5_000,
    refetchIntervalInBackground: false,
  });
}

export function useCameraDetail(cameraId: string) {
  return useQuery({
    queryKey: cameraKeys.detail(cameraId),
    queryFn: ({ signal }) => camerasApi.get(cameraId, signal),
    enabled: Boolean(cameraId),
    refetchInterval: 5_000,
    refetchIntervalInBackground: false,
  });
}

export function useDiscoverCameras() {
  return useMutation({
    mutationFn: () => camerasApi.discover(),
  });
}

export function useCreateCamera() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateCameraPayload) => camerasApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cameraKeys.all });
    },
  });
}

export function useUpdateCameraConfig(cameraId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateCameraConfigPayload) => camerasApi.updateConfig(cameraId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cameraKeys.all });
      void queryClient.invalidateQueries({ queryKey: cameraKeys.detail(cameraId) });
    },
  });
}

export function useDeleteCamera() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cameraId: string) => camerasApi.remove(cameraId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cameraKeys.all });
    },
  });
}
