"""Offline deterministic video pipeline runner for calibration and accuracy evaluation."""

from __future__ import annotations

import logging
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Protocol

import numpy as np
import numpy.typing as npt

from detector_worker.capture.video_reader import DeterministicVideoReader
from detector_worker.config.camera_schema import CameraConfig
from detector_worker.counter.line_counter import DoubleLineCounter
from detector_worker.counter.tracker import ByteTracker
from detector_worker.domain.types import (
    CountingSummary,
    CrossingEvent,
    Detection,
    GateType,
    TrackedObject,
)
from detector_worker.inference.roi_filter import filter_detections_by_roi
from detector_worker.sink.base import EventSink
from detector_worker.sink.debug_annotator import DebugVideoAnnotator

logger = logging.getLogger(__name__)


class BatchDetector(Protocol):
    def predict_batch(
        self,
        frames: Sequence[npt.NDArray[np.uint8]],
        gate_types: Sequence[GateType],
        confidence_thresholds: Sequence[float],
    ) -> list[list[Detection]]: ...


class ObjectTracker(Protocol):
    def update(
        self,
        detections: Sequence[Detection],
        frame_width: int,
        frame_height: int,
    ) -> list[TrackedObject]: ...


def run_video_pipeline(
    video_path: Path,
    camera_config: CameraConfig,
    detector: BatchDetector,
    *,
    debug_output: Path | None = None,
    watermark: str | None = None,
    event_sink: EventSink | None = None,
    max_frames: int | None = None,
    tracker: ObjectTracker | None = None,
) -> CountingSummary:
    reader = DeterministicVideoReader(
        video_path=video_path,
        camera_id=camera_config.camera_id,
        target_fps=camera_config.target_fps,
        max_frames=max_frames,
    )
    meta = reader.metadata
    effective_fps = reader.effective_fps
    roi_points = camera_config.roi_points()

    active_tracker: ObjectTracker = tracker or ByteTracker(
        frame_rate=effective_fps,
        track_buffer_seconds=camera_config.track_buffer_seconds,
        high_conf_threshold=camera_config.confidence_threshold,
    )
    counter = DoubleLineCounter(camera_config)

    annotator: DebugVideoAnnotator | None = None
    if debug_output is not None:
        annotator = DebugVideoAnnotator(
            output_path=debug_output,
            camera_config=camera_config,
            frame_width=meta.width,
            frame_height=meta.height,
            fps=effective_fps,
            watermark=watermark,
        )

    all_events: list[CrossingEvent] = []
    frames_processed = 0
    started_at = time.monotonic()

    logger.info(
        "video processing started",
        extra={
            "camera_id": camera_config.camera_id,
            "source_path": str(video_path),
            "resolution": f"{meta.width}x{meta.height}",
            "source_fps": round(meta.source_fps, 2),
            "effective_fps": round(effective_fps, 2),
            "frame_stride": reader.frame_stride,
        },
    )

    try:
        for packet in reader.frames():
            detections = detector.predict_batch(
                frames=[packet.frame],
                gate_types=[camera_config.gate_type],
                confidence_thresholds=[camera_config.confidence_threshold],
            )[0]

            roi_detections = filter_detections_by_roi(
                detections=detections,
                roi_polygon=roi_points,
                frame_width=meta.width,
                frame_height=meta.height,
            )

            tracked_objects = active_tracker.update(
                detections=roi_detections,
                frame_width=meta.width,
                frame_height=meta.height,
            )

            events = counter.update(
                tracked_objects=tracked_objects,
                now_monotonic=packet.timestamp_monotonic,
                captured_at_utc=packet.captured_at_utc,
            )
            all_events.extend(events)
            if event_sink is not None:
                for event in events:
                    event_sink.publish(event)

            if annotator is not None:
                annotator.write_frame(
                    frame=packet.frame,
                    tracked_objects=tracked_objects,
                    count_in=counter.count_in,
                    count_out=counter.count_out,
                    frame_index=packet.frame_index,
                )

            frames_processed += 1
    finally:
        reader.close()
        if annotator is not None:
            annotator.close()

    elapsed_sec = max(1e-6, time.monotonic() - started_at)
    logger.info(
        "video processing completed",
        extra={
            "camera_id": camera_config.camera_id,
            "frames_processed": frames_processed,
            "processing_fps": round(frames_processed / elapsed_sec, 2),
            "count_in": counter.count_in,
            "count_out": counter.count_out,
        },
    )

    return CountingSummary(
        camera_id=camera_config.camera_id,
        frames_processed=frames_processed,
        count_in=counter.count_in,
        count_out=counter.count_out,
        counts_by_vehicle_type=counter.counts_by_vehicle_type,
        events=tuple(all_events),
    )
