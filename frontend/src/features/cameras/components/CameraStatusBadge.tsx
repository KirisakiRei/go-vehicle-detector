import { Badge } from "../../../components/ui/Badge";
import { useI18n, type MessageKey } from "../../../lib/i18n";
import type { CameraStatus } from "../../../types/domain";

const STATUS_STYLE: Record<
  CameraStatus,
  { labelKey: MessageKey; tone: "emerald" | "amber" | "gold" | "rose"; dot: string }
> = {
  online: { labelKey: "status.online", tone: "emerald", dot: "bg-[var(--emerald)]" },
  degraded: { labelKey: "status.degraded", tone: "amber", dot: "bg-[var(--amber)]" },
  reconnecting: {
    labelKey: "status.reconnecting",
    tone: "gold",
    dot: "bg-[var(--reconnecting)]",
  },
  offline: { labelKey: "status.offline", tone: "rose", dot: "bg-[var(--crimson)]" },
};

export function CameraStatusBadge({ status }: { status: CameraStatus }) {
  const { t } = useI18n();
  const meta = STATUS_STYLE[status] ?? STATUS_STYLE.offline;
  return (
    <Badge tone={meta.tone}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
      {t(meta.labelKey)}
    </Badge>
  );
}
