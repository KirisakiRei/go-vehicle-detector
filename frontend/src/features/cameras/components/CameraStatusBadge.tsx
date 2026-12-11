import { Badge } from "../../../components/ui/Badge";
import type { CameraStatus } from "../../../types/domain";

const STATUS_STYLE: Record<
  CameraStatus,
  { label: string; tone: "emerald" | "amber" | "gold" | "rose"; dot: string }
> = {
  online: { label: "Online", tone: "emerald", dot: "bg-[var(--emerald)]" },
  degraded: { label: "Degraded", tone: "amber", dot: "bg-[var(--amber)]" },
  reconnecting: { label: "Reconnecting", tone: "gold", dot: "bg-[var(--reconnecting)]" },
  offline: { label: "Offline", tone: "rose", dot: "bg-[var(--crimson)]" },
};

export function CameraStatusBadge({ status }: { status: CameraStatus }) {
  const meta = STATUS_STYLE[status] ?? STATUS_STYLE.offline;
  return (
    <Badge tone={meta.tone}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
      {meta.label}
    </Badge>
  );
}
