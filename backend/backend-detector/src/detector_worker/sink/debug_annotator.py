"""Debug video writer overlaying ROI, double-line zone, track IDs, anchors, and counts."""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path

import cv2
import numpy as np
import numpy.typing as npt

from detector_worker.config.camera_schema import CameraConfig
from detector_worker.counter.geometry import normalized_to_pixel
from detector_worker.domain.errors import VideoSourceError
from detector_worker.domain.types import (
    DirectionMode,
    InDirection,
    TrackedObject,
    VehicleType,
)

_COLOR_ROI = (200, 180, 60)
_COLOR_ENTRY = (0, 215, 255)
_COLOR_EXIT = (80, 220, 100)
_COLOR_R4 = (255, 170, 40)
_COLOR_MOTO = (240, 90, 220)
_COLOR_ANCHOR = (0, 60, 255)
_COLOR_TEXT = (255, 255, 255)
_COLOR_HUD_BG = (20, 22, 26)
_COLOR_HUD_DIVIDER = (70, 74, 82)
_COLOR_WATERMARK_TEXT = (235, 240, 245)


class DebugVideoAnnotator:
    """Draws visual diagnostics onto frames and writes them to an MP4 file."""

    def __init__(
        self,
        output_path: Path,
        camera_config: CameraConfig,
        frame_width: int,
        frame_height: int,
        fps: float,
        *,
        watermark: str | None = None,
    ) -> None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        fourcc = cv2.VideoWriter.fourcc(*"mp4v")
        writer = cv2.VideoWriter(
            str(output_path),
            fourcc,
            max(1.0, fps),
            (frame_width, frame_height),
        )
        if not writer.isOpened():
            raise VideoSourceError(f"failed to open debug video writer: {output_path}")

        self._writer = writer
        self._config = camera_config
        self._width = frame_width
        self._height = frame_height
        self._watermark = watermark.strip() if watermark and watermark.strip() else None

    def write_frame(
        self,
        frame: npt.NDArray[np.uint8],
        tracked_objects: Sequence[TrackedObject],
        count_in: int,
        count_out: int,
        frame_index: int,
    ) -> None:
        canvas = frame.copy()
        self._draw_roi(canvas)
        self._draw_counting_zone(canvas)
        self._draw_tracked_objects(canvas, tracked_objects)
        self._draw_hud(canvas, count_in, count_out, frame_index)
        self._writer.write(canvas)

    def close(self) -> None:
        self._writer.release()

    def _draw_roi(self, canvas: npt.NDArray[np.uint8]) -> None:
        roi_points = self._config.roi_points()
        if len(roi_points) < 3:
            return

        pixel_pts = np.array(
            [normalized_to_pixel(pt, self._width, self._height) for pt in roi_points],
            dtype=np.int32,
        )
        cv2.polylines(canvas, [pixel_pts], isClosed=True, color=_COLOR_ROI, thickness=2)

    def _draw_counting_zone(self, canvas: npt.NDArray[np.uint8]) -> None:
        entry_a, entry_b = self._config.counting_zone.entry_segment()
        exit_a, exit_b = self._config.counting_zone.exit_segment()

        ep1 = normalized_to_pixel(entry_a, self._width, self._height)
        ep2 = normalized_to_pixel(entry_b, self._width, self._height)
        xp1 = normalized_to_pixel(exit_a, self._width, self._height)
        xp2 = normalized_to_pixel(exit_b, self._width, self._height)

        cv2.line(canvas, ep1, ep2, _COLOR_ENTRY, 2, cv2.LINE_AA)
        cv2.line(canvas, xp1, xp2, _COLOR_EXIT, 2, cv2.LINE_AA)

        cv2.putText(
            canvas,
            "ENTRY",
            (ep1[0] + 6, max(18, ep1[1] - 6)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            _COLOR_ENTRY,
            2,
            cv2.LINE_AA,
        )
        cv2.putText(
            canvas,
            "EXIT",
            (xp1[0] + 6, max(18, xp1[1] - 6)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            _COLOR_EXIT,
            2,
            cv2.LINE_AA,
        )

        entry_mid = ((ep1[0] + ep2[0]) // 2, (ep1[1] + ep2[1]) // 2)
        exit_mid = ((xp1[0] + xp2[0]) // 2, (xp1[1] + xp2[1]) // 2)
        in_start, in_end = (
            (entry_mid, exit_mid)
            if self._config.counting_zone.in_direction == InDirection.ENTRY_TO_EXIT
            else (exit_mid, entry_mid)
        )
        mode = self._config.counting_zone.direction_mode
        if mode in (DirectionMode.IN, DirectionMode.BOTH):
            cv2.arrowedLine(canvas, in_start, in_end, _COLOR_EXIT, 2, tipLength=0.35)
        if mode in (DirectionMode.OUT, DirectionMode.BOTH):
            offset = 14 if mode == DirectionMode.BOTH else 0
            out_start = (in_end[0] + offset, in_end[1])
            out_end = (in_start[0] + offset, in_start[1])
            cv2.arrowedLine(canvas, out_start, out_end, _COLOR_ENTRY, 2, tipLength=0.35)

    def _draw_tracked_objects(
        self,
        canvas: npt.NDArray[np.uint8],
        tracked_objects: Sequence[TrackedObject],
    ) -> None:
        for obj in tracked_objects:
            color = _COLOR_R4 if obj.vehicle_type == VehicleType.FOUR_WHEELER else _COLOR_MOTO
            p1 = (int(obj.bbox.x1), int(obj.bbox.y1))
            p2 = (int(obj.bbox.x2), int(obj.bbox.y2))
            cv2.rectangle(canvas, p1, p2, color, 2)

            anchor_px = normalized_to_pixel(obj.anchor, self._width, self._height)
            cv2.circle(canvas, anchor_px, 4, _COLOR_ANCHOR, -1)

            short_cls = "R4" if obj.vehicle_type == VehicleType.FOUR_WHEELER else "MOTO"
            label = f"#{obj.track_id} {short_cls} {obj.confidence:.2f}"
            cv2.putText(
                canvas,
                label,
                (p1[0], max(16, p1[1] - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.5,
                color,
                2,
                cv2.LINE_AA,
            )

    def _draw_hud(
        self,
        canvas: npt.NDArray[np.uint8],
        count_in: int,
        count_out: int,
        frame_index: int,
    ) -> None:
        x1, y1, x2 = 12, 12, 316
        y2 = 132 if self._watermark else 98

        # Semi-transparent HUD backdrop for clean readability over bright/dark footage.
        overlay = canvas.copy()
        cv2.rectangle(overlay, (x1, y1), (x2, y2), _COLOR_HUD_BG, -1)
        cv2.addWeighted(overlay, 0.76, canvas, 0.24, 0.0, dst=canvas)
        cv2.rectangle(canvas, (x1, y1), (x1 + 4, y2), _COLOR_EXIT, -1)

        cv2.putText(
            canvas,
            f"CAM: {self._config.camera_id}",
            (26, 36),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.54,
            _COLOR_TEXT,
            1,
            cv2.LINE_AA,
        )
        mode = self._config.counting_zone.direction_mode
        if mode == DirectionMode.IN:
            count_text = f"IN: {count_in}"
        elif mode == DirectionMode.OUT:
            count_text = f"OUT: {count_out}"
        else:
            count_text = f"IN: {count_in}   OUT: {count_out}"
        cv2.putText(
            canvas,
            count_text,
            (26, 65),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.72,
            _COLOR_EXIT,
            2,
            cv2.LINE_AA,
        )
        cv2.putText(
            canvas,
            f"FRAME: {frame_index}",
            (26, 87),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.46,
            (180, 184, 194),
            1,
            cv2.LINE_AA,
        )

        if self._watermark is None:
            return

        cv2.line(canvas, (26, 98), (x2 - 14, 98), _COLOR_HUD_DIVIDER, 1, cv2.LINE_AA)
        cv2.circle(canvas, (31, 116), 4, _COLOR_ENTRY, -1, cv2.LINE_AA)
        cv2.putText(
            canvas,
            self._watermark,
            (43, 121),
            cv2.FONT_HERSHEY_DUPLEX,
            0.58,
            _COLOR_WATERMARK_TEXT,
            1,
            cv2.LINE_AA,
        )
