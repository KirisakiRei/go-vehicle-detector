import { useQuery } from "@tanstack/react-query";
import { dashboardApi, type DashboardQueryParams } from "../api/dashboardApi";

export const dashboardKeys = {
  all: ["dashboard"] as const,
  summary: (params: DashboardQueryParams) => [...dashboardKeys.all, "summary", params] as const,
  hourly: (params: DashboardQueryParams) => [...dashboardKeys.all, "hourly", params] as const,
};

interface DashboardQueryOptions {
  enabled?: boolean;
}

export function useDashboardSummary(
  params: DashboardQueryParams = {},
  options: DashboardQueryOptions = {},
) {
  return useQuery({
    queryKey: dashboardKeys.summary(params),
    queryFn: ({ signal }) => dashboardApi.getSummary(params, signal),
    enabled: options.enabled ?? true,
    refetchInterval: 5_000,
    refetchIntervalInBackground: false,
  });
}

export function useDashboardHourly(
  params: DashboardQueryParams = {},
  options: DashboardQueryOptions = {},
) {
  return useQuery({
    queryKey: dashboardKeys.hourly(params),
    queryFn: ({ signal }) => dashboardApi.getHourly(params, signal),
    enabled: options.enabled ?? true,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });
}
