import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Camera,
  Cpu,
  HardDrive,
  MemoryStick,
  Pause,
  Play,
  RefreshCw,
  Server,
  Thermometer,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState } from "../../../components/ui/States";
import { formatLocalDateTime } from "../../../lib/format";
import { systemApi, type WorkerTelemetry } from "../api/systemApi";

function formatUptime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatMemoryGB(mb: number): string {
  return `${(mb / 1024).toFixed(1)} GB`;
}

function usageTone(pct: number): "emerald" | "amber" | "rose" {
  if (pct >= 85) return "rose";
  if (pct >= 70) return "amber";
  return "emerald";
}

function tempTone(tempC: number): "emerald" | "amber" | "rose" {
  if (tempC >= 82) return "rose";
  if (tempC >= 72) return "amber";
  return "emerald";
}

function barFillClass(tone: "emerald" | "amber" | "rose"): string {
  if (tone === "rose") return "bg-[var(--crimson)]";
  if (tone === "amber") return "bg-[var(--amber)]";
  return "bg-[var(--emerald)]";
}

function UsageBar({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const tone = usageTone(clamped);
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-sand)]">
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${barFillClass(tone)}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

function WorkerCard({ worker }: { worker: WorkerTelemetry }) {
  const isOnline = worker.status === "online";
  const hasVram =
    typeof worker.vram_used_mb === "number" &&
    typeof worker.vram_total_mb === "number" &&
    worker.vram_total_mb > 0;
  const vramPct = hasVram
    ? Math.round((worker.vram_used_mb! / worker.vram_total_mb!) * 1000) / 10
    : null;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-[var(--ink-primary)]">
              {worker.worker_id}
            </h3>
            <Badge tone={isOnline ? "emerald" : "rose"}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${isOnline ? "bg-[var(--emerald)]" : "bg-[var(--crimson)]"}`}
              />
              {isOnline ? "Online" : "Stale"}
            </Badge>
          </div>
          <p className="mt-1 truncate text-xs text-[var(--ink-secondary)]">
            {worker.gpu_name || "CPU / GPU telemetry unavailable"}
          </p>
        </div>

        {typeof worker.gpu_temp_c === "number" && (
          <Badge tone={tempTone(worker.gpu_temp_c)}>
            <Thermometer className="h-3 w-3" aria-hidden="true" />
            {worker.gpu_temp_c.toFixed(0)}°C
          </Badge>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[var(--surface-sand)]/60 p-3">
        <div>
          <span className="flex items-center gap-1 text-[11px] font-medium text-[var(--ink-secondary)]">
            <Camera className="h-3 w-3" aria-hidden="true" />
            Active Cameras
          </span>
          <p className="mt-0.5 text-lg font-bold text-[var(--ink-primary)]">
            {worker.active_cameras}
          </p>
        </div>
        <div>
          <span className="flex items-center gap-1 text-[11px] font-medium text-[var(--ink-secondary)]">
            <Activity className="h-3 w-3" aria-hidden="true" />
            Total Throughput
          </span>
          <p className="mt-0.5 text-lg font-bold text-[var(--ink-primary)]">
            {worker.total_effective_fps.toFixed(1)}{" "}
            <span className="text-xs font-medium text-[var(--ink-secondary)]">FPS</span>
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {typeof worker.gpu_util_pct === "number" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ink-secondary)]">GPU Utilization</span>
              <span className="font-semibold text-[var(--ink-primary)]">
                {worker.gpu_util_pct.toFixed(1)}%
              </span>
            </div>
            <UsageBar percent={worker.gpu_util_pct} />
          </div>
        )}

        {hasVram && vramPct !== null && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ink-secondary)]">GPU VRAM</span>
              <span className="font-semibold text-[var(--ink-primary)]">
                {Math.round(worker.vram_used_mb!)} / {Math.round(worker.vram_total_mb!)} MB (
                {vramPct.toFixed(0)}%)
              </span>
            </div>
            <UsageBar percent={vramPct} />
          </div>
        )}
      </div>

      <p className="mt-4 border-t border-[var(--border-card)] pt-3 text-[11px] text-[var(--ink-secondary)]">
        Last heartbeat: {formatLocalDateTime(worker.last_seen_at)}
      </p>
    </Card>
  );
}

export function SystemMonitoringPage() {
  const [autoRefresh, setAutoRefresh] = useState(true);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["system-metrics"],
    queryFn: ({ signal }) => systemApi.getMetrics(signal),
    refetchInterval: autoRefresh ? 5_000 : false,
  });

  if (isLoading) {
    return <LoadingState label="Collecting host and worker telemetry..." />;
  }

  if (error || !data) {
    return (
      <ErrorBanner
        message={error instanceof Error ? error.message : "Failed to load system metrics"}
        onRetry={() => void refetch()}
      />
    );
  }

  const { host, workers } = data;
  const onlineWorkers = workers.filter((w) => w.status === "online").length;
  const totalCameras = workers.reduce((acc, w) => acc + w.active_cameras, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              System Monitoring
            </h1>
            <Badge tone={autoRefresh ? "emerald" : "neutral"}>
              {autoRefresh ? "Live · 5s" : "Paused"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            Host server utilization and GPU inference worker telemetry · Updated{" "}
            {formatLocalDateTime(data.collected_at)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setAutoRefresh((prev) => !prev)}
          >
            {autoRefresh ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Resume
              </>
            )}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </div>

      {/* Host Resource Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">CPU Usage</span>
            <Cpu className="h-4 w-4 text-[var(--sky)]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="text-2xl font-bold text-[var(--ink-primary)]">
              {host.cpu_usage_pct.toFixed(1)}%
            </p>
            <Badge tone={usageTone(host.cpu_usage_pct)}>
              {host.cpu_usage_pct >= 85
                ? "High"
                : host.cpu_usage_pct >= 70
                  ? "Elevated"
                  : "Normal"}
            </Badge>
          </div>
          <div className="mt-3">
            <UsageBar percent={host.cpu_usage_pct} />
          </div>
          <p className="mt-2.5 text-[11px] text-[var(--ink-secondary)]">
            {host.goroutines} active API goroutines
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">Memory (RAM)</span>
            <MemoryStick className="h-4 w-4 text-[var(--emerald)]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="text-2xl font-bold text-[var(--ink-primary)]">
              {host.ram_usage_pct.toFixed(1)}%
            </p>
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              {formatMemoryGB(host.ram_used_mb)} / {formatMemoryGB(host.ram_total_mb)}
            </span>
          </div>
          <div className="mt-3">
            <UsageBar percent={host.ram_usage_pct} />
          </div>
          <p className="mt-2.5 text-[11px] text-[var(--ink-secondary)]">
            {Math.round(host.ram_total_mb - host.ram_used_mb).toLocaleString()} MB available
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
              Snapshot Storage
            </span>
            <HardDrive className="h-4 w-4 text-[var(--amber)]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="text-2xl font-bold text-[var(--ink-primary)]">
              {host.disk_usage_pct.toFixed(1)}%
            </p>
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              {host.disk_used_gb.toFixed(1)} / {host.disk_total_gb.toFixed(1)} GB
            </span>
          </div>
          <div className="mt-3">
            <UsageBar percent={host.disk_usage_pct} />
          </div>
          <p
            className="mt-2.5 truncate text-[11px] text-[var(--ink-secondary)]"
            title={host.disk_path}
          >
            {host.disk_free_gb.toFixed(1)} GB free · {host.disk_path}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
              Server Runtime
            </span>
            <Server className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[var(--ink-primary)]">
            {formatUptime(data.uptime_seconds)}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge tone={onlineWorkers > 0 ? "emerald" : "neutral"}>
              {onlineWorkers}/{workers.length} Workers Online
            </Badge>
            <Badge tone="sky">{totalCameras} Active Cams</Badge>
          </div>
          <p className="mt-2.5 text-[11px] text-[var(--ink-secondary)]">
            Backend API continuous uptime
          </p>
        </Card>
      </div>

      {/* GPU / Detector Workers */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Detector Workers &amp; GPU Telemetry ({workers.length})
          </h2>
        </div>

        {workers.length === 0 ? (
          <Card className="p-6">
            <EmptyState
              title="No detector worker telemetry yet"
              description="Start detector-worker with --backend-url to report live GPU utilization, VRAM usage, temperature, and per-worker FPS."
            />
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {workers.map((worker) => (
              <WorkerCard key={worker.worker_id} worker={worker} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
