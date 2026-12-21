import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { labApi, type LabRunRecord, type LabStartRunRequest } from "../api/labApi";

export const labKeys = {
  all: ["lab"] as const,
  videos: () => [...labKeys.all, "videos"] as const,
  runs: () => [...labKeys.all, "runs"] as const,
  runDetail: (runId: string) => [...labKeys.all, "run", runId] as const,
};

function isActiveRun(status?: LabRunRecord["status"]): boolean {
  return status === "queued" || status === "running";
}

export function useLabVideos() {
  return useQuery({
    queryKey: labKeys.videos(),
    queryFn: ({ signal }) => labApi.listVideos(signal),
    staleTime: 10_000,
  });
}

export function useLabRuns() {
  return useQuery({
    queryKey: labKeys.runs(),
    queryFn: ({ signal }) => labApi.listRuns(signal),
    refetchInterval: (query) => {
      const hasActive = query.state.data?.some((run) => isActiveRun(run.status));
      return hasActive ? 2_000 : false;
    },
  });
}

export function useLabRunDetail(runId: string | null) {
  return useQuery({
    queryKey: labKeys.runDetail(runId ?? ""),
    queryFn: ({ signal }) => labApi.getRun(runId!, signal),
    enabled: Boolean(runId),
    refetchInterval: (query) => (isActiveRun(query.state.data?.status) ? 1_200 : false),
  });
}

export function useStartLabRun() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: LabStartRunRequest) => labApi.startRun(payload),
    onSuccess: (created) => {
      queryClient.setQueryData(labKeys.runDetail(created.run_id), created);
      void queryClient.invalidateQueries({ queryKey: labKeys.runs() });
    },
  });
}

export function useCancelLabRun() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) => labApi.cancelRun(runId),
    onSuccess: (updated) => {
      queryClient.setQueryData(labKeys.runDetail(updated.run_id), updated);
      void queryClient.invalidateQueries({ queryKey: labKeys.runs() });
    },
  });
}

export function useDeleteLabRun() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) => labApi.deleteRun(runId),
    onSuccess: (_res, runId) => {
      queryClient.removeQueries({ queryKey: labKeys.runDetail(runId) });
      void queryClient.invalidateQueries({ queryKey: labKeys.runs() });
    },
  });
}

export function useDeleteUploadedVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => labApi.deleteUploadedVideo(name),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: labKeys.videos() });
    },
  });
}
