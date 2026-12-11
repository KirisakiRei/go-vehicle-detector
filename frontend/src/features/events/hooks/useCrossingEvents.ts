import { useQuery } from "@tanstack/react-query";
import { eventsApi, type CrossingEventsQueryParams } from "../api/eventsApi";

export const eventKeys = {
  all: ["crossing-events"] as const,
  list: (params: CrossingEventsQueryParams) => [...eventKeys.all, "list", params] as const,
};

export function useCrossingEvents(params: CrossingEventsQueryParams) {
  return useQuery({
    queryKey: eventKeys.list(params),
    queryFn: ({ signal }) => eventsApi.list(params, signal),
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });
}
