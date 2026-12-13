import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { appendAuthTokenToUrl, getApiBaseUrl } from "./client";

export type RealtimeStatus = "connecting" | "live" | "reconnecting";

/**
 * Subscribes to backend-system SSE stream and invalidates affected React Query caches
 * immediately when crossing events or camera heartbeats arrive.
 */
export function useRealtimeEvents(): RealtimeStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<RealtimeStatus>("connecting");

  useEffect(() => {
    if (typeof EventSource === "undefined") {
      return;
    }

    const source = new EventSource(appendAuthTokenToUrl(`${getApiBaseUrl()}/api/v1/stream/events`));

    const onOpen = () => {
      setStatus("live");
    };

    const onError = () => {
      setStatus("reconnecting");
    };

    const onCrossingEvent = () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["crossing-events"] });
    };

    const onCameraUpdate = () => {
      void queryClient.invalidateQueries({ queryKey: ["cameras"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    };

    source.addEventListener("open", onOpen);
    source.addEventListener("error", onError);
    source.addEventListener("crossing_event", onCrossingEvent);
    source.addEventListener("camera_heartbeat", onCameraUpdate);
    source.addEventListener("camera_updated", onCameraUpdate);

    return () => {
      source.removeEventListener("open", onOpen);
      source.removeEventListener("error", onError);
      source.removeEventListener("crossing_event", onCrossingEvent);
      source.removeEventListener("camera_heartbeat", onCameraUpdate);
      source.removeEventListener("camera_updated", onCameraUpdate);
      source.close();
    };
  }, [queryClient]);

  return status;
}
