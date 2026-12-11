"""CLI entrypoint for detector_worker (offline MP4 evaluation and 24/7 multi-camera RTSP)."""

from __future__ import annotations

import argparse
import json
import logging
import signal
import sys
from collections.abc import Sequence
from pathlib import Path

from detector_worker.capture.video_reader import probe_video_metadata
from detector_worker.config.camera_schema import CameraConfig, load_cameras_config
from detector_worker.config.settings import WorkerSettings
from detector_worker.domain.errors import ConfigurationError, DetectorError
from detector_worker.inference.yolo_engine import YoloDetectionEngine
from detector_worker.observability.logging import configure_logging
from detector_worker.pipeline.orchestrator import MultiCameraOrchestrator
from detector_worker.pipeline.video_runner import run_video_pipeline
from detector_worker.sink.http_sink import BackendApiClient, HttpBackendSink

logger = logging.getLogger(__name__)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="detector-worker",
        description="Vehicle detection and virtual double-line counting worker",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    inspect_cmd = subparsers.add_parser(
        "inspect-video",
        help="Print video resolution, FPS, frame count, and duration",
    )
    inspect_cmd.add_argument("--source", type=Path, required=True, help="Path to .mp4 file")

    video_cmd = subparsers.add_parser(
        "run-video",
        help="Run deterministic counting on a local .mp4 file",
    )
    video_cmd.add_argument("--config", type=Path, required=True, help="Path to cameras YAML")
    video_cmd.add_argument("--camera-id", type=str, required=True, help="Camera ID from YAML")
    video_cmd.add_argument("--source", type=Path, required=True, help="Path to .mp4 file")
    video_cmd.add_argument("--model", type=str, default=None, help="Override YOLO model path")
    video_cmd.add_argument(
        "--device",
        type=str,
        default=None,
        help="Override device (auto/cuda:0/cpu)",
    )
    video_cmd.add_argument("--debug-output", type=Path, default=None, help="Annotated .mp4 output")
    video_cmd.add_argument("--watermark", type=str, default=None, help="HUD watermark text")
    video_cmd.add_argument("--events-output", type=Path, default=None, help="Events JSON output")
    video_cmd.add_argument(
        "--backend-url",
        type=str,
        default=None,
        help="Optional backend-system base URL to stream events via SQLite outbox",
    )
    video_cmd.add_argument(
        "--outbox-path",
        type=Path,
        default=Path("data/outbox/events.sqlite"),
        help="SQLite outbox path when --backend-url is enabled",
    )
    video_cmd.add_argument("--max-frames", type=int, default=None, help="Limit processed frames")

    rtsp_cmd = subparsers.add_parser(
        "run-rtsp",
        help="Run 24/7 multi-camera RTSP batched inference worker",
    )
    rtsp_cmd.add_argument(
        "--config",
        type=Path,
        default=None,
        help="Optional fallback cameras YAML (not required when --backend-url is set)",
    )
    rtsp_cmd.add_argument("--worker-id", type=str, default=None, help="Override worker ID")
    rtsp_cmd.add_argument("--model", type=str, default=None, help="Override YOLO model path")
    rtsp_cmd.add_argument(
        "--device",
        type=str,
        default=None,
        help="Override device (auto/cuda:0/cpu)",
    )
    rtsp_cmd.add_argument(
        "--backend-url",
        type=str,
        default=None,
        help="backend-system base URL for events, heartbeat, and automatic camera discovery",
    )
    rtsp_cmd.add_argument(
        "--outbox-path",
        type=Path,
        default=Path("data/outbox/events.sqlite"),
        help="SQLite outbox path for resilient event delivery",
    )
    rtsp_cmd.add_argument(
        "--heartbeat-interval",
        type=float,
        default=30.0,
        help="Heartbeat & camera roster sync interval in seconds",
    )

    return parser


def _handle_inspect_video(source: Path) -> int:
    meta = probe_video_metadata(source)
    duration_seconds = meta.total_frames / meta.source_fps if meta.source_fps > 0 else 0.0
    print(
        json.dumps(
            {
                "source_path": meta.source_path,
                "width": meta.width,
                "height": meta.height,
                "source_fps": round(meta.source_fps, 3),
                "total_frames": meta.total_frames,
                "duration_seconds": round(duration_seconds, 2),
            },
            indent=2,
        )
    )
    return 0


def _handle_run_video(args: argparse.Namespace, settings: WorkerSettings) -> int:
    cameras_cfg = load_cameras_config(args.config)
    camera = cameras_cfg.get_camera(args.camera_id)

    engine = YoloDetectionEngine(
        model_path=args.model or settings.detector_model_path,
        device=args.device or settings.detector_device,
        use_fp16=settings.detector_use_fp16,
        img_size=settings.detector_img_size,
    )
    engine.warmup()

    sink: HttpBackendSink | None = None
    if args.backend_url:
        sink = HttpBackendSink(
            backend_base_url=args.backend_url,
            outbox_path=args.outbox_path,
        )

    try:
        summary = run_video_pipeline(
            video_path=args.source,
            camera_config=camera,
            detector=engine,
            debug_output=args.debug_output,
            watermark=args.watermark,
            event_sink=sink,
            max_frames=args.max_frames,
        )
        if sink is not None:
            sink.flush(timeout_seconds=15.0)
    finally:
        if sink is not None:
            sink.close()

    if args.events_output is not None:
        args.events_output.parent.mkdir(parents=True, exist_ok=True)
        payload = [event.to_payload() for event in summary.events]
        args.events_output.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    print(
        json.dumps(
            {
                "camera_id": summary.camera_id,
                "frames_processed": summary.frames_processed,
                "count_in": summary.count_in,
                "count_out": summary.count_out,
                "counts_by_vehicle_type": summary.counts_by_vehicle_type,
                "total_events": len(summary.events),
            },
            indent=2,
        )
    )
    return 0


def _handle_run_rtsp(args: argparse.Namespace, settings: WorkerSettings) -> int:
    if not args.backend_url and args.config is None:
        raise ConfigurationError("provide either --backend-url or --config for run-rtsp")

    sink: HttpBackendSink | None = None
    control_client: BackendApiClient | None = None
    initial_cameras: list[CameraConfig] = []

    if args.backend_url:
        sink = HttpBackendSink(
            backend_base_url=args.backend_url,
            outbox_path=args.outbox_path,
        )
        control_client = BackendApiClient(backend_base_url=args.backend_url)
        try:
            initial_cameras = control_client.list_cameras()
        except Exception as exc:
            logger.warning(
                "initial backend camera discovery failed; falling back to local config",
                extra={"error": str(exc)},
            )

    if not initial_cameras and args.config is not None:
        initial_cameras = list(load_cameras_config(args.config).cameras)

    engine = YoloDetectionEngine(
        model_path=args.model or settings.detector_model_path,
        device=args.device or settings.detector_device,
        use_fp16=settings.detector_use_fp16,
        img_size=settings.detector_img_size,
    )
    engine.warmup()

    orchestrator = MultiCameraOrchestrator(
        worker_id=args.worker_id or settings.worker_id,
        camera_configs=initial_cameras,
        detector=engine,
        event_sink=sink,
        control_client=control_client,
        heartbeat_interval_seconds=args.heartbeat_interval,
        auto_discover=control_client is not None,
    )

    def _request_stop(_signum: int, _frame: object) -> None:
        orchestrator.stop()

    signal.signal(signal.SIGINT, _request_stop)
    signal.signal(signal.SIGTERM, _request_stop)

    orchestrator.run_forever()
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    settings = WorkerSettings()
    configure_logging(settings.log_level)
    parser = _build_parser()
    args = parser.parse_args(argv)

    try:
        if args.command == "inspect-video":
            return _handle_inspect_video(args.source)
        if args.command == "run-video":
            return _handle_run_video(args, settings)
        if args.command == "run-rtsp":
            return _handle_run_rtsp(args, settings)
    except DetectorError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    return 2


if __name__ == "__main__":
    raise SystemExit(main())
