import { VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "../../../components/ui/Badge";
import { useI18n } from "../../../lib/i18n";
import {
  acquireStreamSession,
  peekStreamState,
  type StreamState,
} from "../lib/webrtcStreamPool";

export type { StreamState };

interface LiveStreamPlayerProps {
  webrtcUrl: string;
  className?: string;
  hideStatusBadge?: boolean;
  onStateChange?: (state: StreamState) => void;
}

/**
 * WebRTC WHEP live player backed by the single-stream keep-alive pool.
 * Reattaches immediately on route return without flashing CONNECTING, and
 * auto-reconnects seamlessly if the camera or network drops.
 */
export function LiveStreamPlayer({
  webrtcUrl,
  className,
  hideStatusBadge = false,
  onStateChange,
}: LiveStreamPlayerProps) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [state, setState] = useState<StreamState>(() => peekStreamState(webrtcUrl));

  useEffect(() => {
    onStateChange?.(state);
  }, [state, onStateChange]);

  useEffect(() => {
    const trimmed = webrtcUrl.trim();
    const videoEl = videoRef.current;
    if (!trimmed) {
      setState("idle");
      return;
    }

    const unsubscribe = acquireStreamSession(trimmed, (nextState, stream) => {
      setState(nextState);
      if (videoEl && videoEl.srcObject !== stream) {
        videoEl.srcObject = stream;
        if (stream && typeof videoEl.play === "function") {
          void videoEl.play().catch(() => {});
        }
      }
    });

    return () => {
      unsubscribe();
      if (videoEl) {
        videoEl.srcObject = null;
      }
    };
  }, [webrtcUrl]);

  if (!webrtcUrl.trim()) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-slate-900 text-slate-400 ${className ?? ""}`}
      >
        <VideoOff className="h-6 w-6" aria-hidden="true" />
        <p className="text-xs font-medium">{t("rail.noWebrtc")}</p>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-slate-950 ${className ?? ""}`}>
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className="h-full w-full object-contain"
      />
      {!hideStatusBadge && (
        <div className="pointer-events-none absolute top-2.5 right-2.5">
          <Badge
            tone={
              state === "live"
                ? "emerald"
                : state === "connecting" || state === "reconnecting"
                  ? "amber"
                  : "rose"
            }
          >
            {state.toUpperCase()}
          </Badge>
        </div>
      )}
    </div>
  );
}
