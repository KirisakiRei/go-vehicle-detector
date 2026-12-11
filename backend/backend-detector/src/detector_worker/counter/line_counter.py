"""Pure-logic double-line hysteresis vehicle counter with TTL anti double-count."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

from detector_worker.config.camera_schema import CameraConfig
from detector_worker.counter.geometry import segment_intersection_t
from detector_worker.domain.types import (
    CrossingEvent,
    Direction,
    DirectionMode,
    InDirection,
    NormalizedPoint,
    TrackedObject,
    VehicleType,
)

LineLabel = Literal["entry", "exit"]
TransitionKind = Literal["entry_to_exit", "exit_to_entry"]


@dataclass(slots=True)
class _TrackState:
    frame_count: int
    last_point: NormalizedPoint
    last_seen_monotonic: float
    first_crossed_line: LineLabel | None = None
    pending_transition: TransitionKind | None = None


class DoubleLineCounter:
    """Counts vehicles completing an entry_line <-> exit_line transition per camera."""

    def __init__(
        self,
        camera_config: CameraConfig,
        *,
        prune_interval_seconds: float = 10.0,
    ) -> None:
        self._config = camera_config
        self._entry_line = camera_config.counting_zone.entry_segment()
        self._exit_line = camera_config.counting_zone.exit_segment()
        self._in_direction = camera_config.counting_zone.in_direction
        self._direction_mode = camera_config.counting_zone.direction_mode
        self._min_track_frames = camera_config.min_track_frames
        self._count_ttl_seconds = camera_config.count_ttl_seconds
        self._state_ttl_seconds = max(camera_config.track_buffer_seconds * 2.0, 30.0)
        self._prune_interval_seconds = prune_interval_seconds

        self._track_states: dict[int, _TrackState] = {}
        self._counted_tracks: dict[int, float] = {}
        self._last_prune_monotonic: float | None = None

        self.count_in: int = 0
        self.count_out: int = 0
        self.counts_by_vehicle_type: dict[str, dict[str, int]] = {
            VehicleType.FOUR_WHEELER.value: {Direction.IN.value: 0, Direction.OUT.value: 0},
            VehicleType.MOTORCYCLE.value: {Direction.IN.value: 0, Direction.OUT.value: 0},
        }

    @property
    def active_track_count(self) -> int:
        return len(self._track_states)

    @property
    def remembered_counted_tracks(self) -> int:
        return len(self._counted_tracks)

    def update(
        self,
        tracked_objects: Sequence[TrackedObject],
        now_monotonic: float,
        captured_at_utc: datetime | None = None,
    ) -> list[CrossingEvent]:
        self._maybe_prune(now_monotonic)
        if not tracked_objects:
            return []

        event_time = captured_at_utc or datetime.now(UTC)
        events: list[CrossingEvent] = []
        for obj in tracked_objects:
            event = self._process_object(obj, now_monotonic, event_time)
            if event is not None:
                events.append(event)

        return events

    def prune_expired_tracks(self, now_monotonic: float) -> int:
        removed = 0

        expired_states = [
            track_id
            for track_id, state in self._track_states.items()
            if (now_monotonic - state.last_seen_monotonic) > self._state_ttl_seconds
        ]
        for track_id in expired_states:
            del self._track_states[track_id]
            removed += 1

        expired_counted = [
            track_id
            for track_id, counted_at in self._counted_tracks.items()
            if (now_monotonic - counted_at) > self._count_ttl_seconds
        ]
        for track_id in expired_counted:
            del self._counted_tracks[track_id]
            removed += 1

        self._last_prune_monotonic = now_monotonic
        return removed

    def _maybe_prune(self, now_monotonic: float) -> None:
        if self._last_prune_monotonic is None:
            self._last_prune_monotonic = now_monotonic
            return

        if (now_monotonic - self._last_prune_monotonic) >= self._prune_interval_seconds:
            self.prune_expired_tracks(now_monotonic)

    def _process_object(
        self,
        obj: TrackedObject,
        now_monotonic: float,
        captured_at_utc: datetime,
    ) -> CrossingEvent | None:
        if obj.track_id in self._counted_tracks:
            return None

        state = self._track_states.get(obj.track_id)
        if state is None:
            self._track_states[obj.track_id] = _TrackState(
                frame_count=1,
                last_point=obj.anchor,
                last_seen_monotonic=now_monotonic,
            )
            return None

        prev_point = state.last_point
        state.frame_count += 1
        state.last_point = obj.anchor
        state.last_seen_monotonic = now_monotonic

        transition = self._detect_transition(state, prev_point, obj.anchor)
        if transition is not None:
            state.pending_transition = transition

        if state.pending_transition is None:
            return None

        if state.frame_count < self._min_track_frames:
            return None

        direction = self._map_transition_to_direction(state.pending_transition)
        if not self._is_direction_enabled(direction):
            # Single-lane gate ignores reverse-direction movement without locking the track.
            state.first_crossed_line = None
            state.pending_transition = None
            return None

        self._counted_tracks[obj.track_id] = now_monotonic
        del self._track_states[obj.track_id]

        self._increment_counters(obj.vehicle_type, direction)
        return self._build_event(obj, direction, captured_at_utc)

    def _detect_transition(
        self,
        state: _TrackState,
        prev_point: NormalizedPoint,
        curr_point: NormalizedPoint,
    ) -> TransitionKind | None:
        t_entry = segment_intersection_t(
            prev_point,
            curr_point,
            self._entry_line[0],
            self._entry_line[1],
        )
        t_exit = segment_intersection_t(
            prev_point,
            curr_point,
            self._exit_line[0],
            self._exit_line[1],
        )

        # Fast-moving vehicle crossed both virtual lines within a single frame step.
        if t_entry is not None and t_exit is not None:
            if t_entry < t_exit:
                return "entry_to_exit"
            if t_exit < t_entry:
                return "exit_to_entry"
            return None

        if t_entry is not None:
            if state.first_crossed_line == "exit":
                return "exit_to_entry"
            state.first_crossed_line = "entry"
            return None

        if t_exit is not None:
            if state.first_crossed_line == "entry":
                return "entry_to_exit"
            state.first_crossed_line = "exit"
            return None

        return None

    def _map_transition_to_direction(self, transition: TransitionKind) -> Direction:
        if self._in_direction == InDirection.ENTRY_TO_EXIT:
            return Direction.IN if transition == "entry_to_exit" else Direction.OUT
        return Direction.IN if transition == "exit_to_entry" else Direction.OUT

    def _is_direction_enabled(self, direction: Direction) -> bool:
        if self._direction_mode == DirectionMode.BOTH:
            return True
        if self._direction_mode == DirectionMode.IN:
            return direction == Direction.IN
        return direction == Direction.OUT

    def _increment_counters(self, vehicle_type: VehicleType, direction: Direction) -> None:
        if direction == Direction.IN:
            self.count_in += 1
        else:
            self.count_out += 1
        self.counts_by_vehicle_type[vehicle_type.value][direction.value] += 1

    def _build_event(
        self,
        obj: TrackedObject,
        direction: Direction,
        captured_at_utc: datetime,
    ) -> CrossingEvent:
        crossed_at = captured_at_utc.astimezone(UTC).isoformat().replace("+00:00", "Z")
        return CrossingEvent(
            event_id=str(uuid4()),
            site_id=self._config.site_id,
            camera_id=self._config.camera_id,
            gate_type=self._config.gate_type,
            vehicle_type=obj.vehicle_type,
            direction=direction,
            track_id=obj.track_id,
            confidence=obj.confidence,
            crossed_at=crossed_at,
            snapshot_path=None,
        )
