"""Build a curated YOLO motorcycle (+ rider unit) dataset from gate MP4 footage.

Uses a high-resolution teacher pass (imgsz=1280) with geometric motorcycle+rider fusion
so occluded riders in dense mall queues are labeled as complete motorcycle units while
standing pedestrians/guards remain background hard negatives.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
import yaml
from ultralytics import YOLO

COCO_PERSON = 0
COCO_MOTORCYCLE = 3


@dataclass(frozen=True, slots=True)
class Box:
    x1: float
    y1: float
    x2: float
    y2: float
    conf: float

    @property
    def w(self) -> float:
        return max(1.0, self.x2 - self.x1)

    @property
    def h(self) -> float:
        return max(1.0, self.y2 - self.y1)

    @property
    def area(self) -> float:
        return self.w * self.h


def _x_overlap_ratio(a: Box, b: Box) -> float:
    inter = max(0.0, min(a.x2, b.x2) - max(a.x1, b.x1))
    return inter / max(1.0, min(a.w, b.w))


def _box_iou_and_iomin(a: Box, b: Box) -> tuple[float, float]:
    ix1, iy1 = max(a.x1, b.x1), max(a.y1, b.y1)
    ix2, iy2 = min(a.x2, b.x2), min(a.y2, b.y2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0.0:
        return (0.0, 0.0)
    iou = inter / max(1.0, a.area + b.area - inter)
    iomin = inter / max(1.0, min(a.area, b.area))
    return (iou, iomin)


def _is_rider_of_motorcycle(person: Box, moto: Box, frame_h: int) -> bool:
    """Return True if person box sits on/rides the given motorcycle box (not a standing guard)."""
    # Guardrail: small parked top-row scooters must not absorb a tall pedestrian standing below.
    if moto.y2 < frame_h * 0.25 and person.y2 > moto.y2 + frame_h * 0.04:
        return False

    x_ov = _x_overlap_ratio(person, moto)
    if x_ov < 0.35:
        return False

    starts_above_seat = person.y1 <= moto.y1 + 0.45 * moto.h
    touches_moto_vertically = person.y2 >= moto.y1 - 0.05 * moto.h
    not_standing_far_below = person.y2 <= moto.y2 + 0.12 * moto.h
    reasonable_scale = person.w <= moto.w * 1.45

    return (
        starts_above_seat
        and touches_moto_vertically
        and not_standing_far_below
        and reasonable_scale
    )


def fuse_motorcycles_and_riders(
    motorcycles: list[Box],
    persons: list[Box],
    frame_w: int,
    frame_h: int,
) -> tuple[list[Box], int]:
    """Merge riding persons into their motorcycle boxes; return (fused_boxes, riding_count)."""
    sorted_motos = sorted(motorcycles, key=lambda b: b.conf, reverse=True)
    fused: list[Box] = []
    riding_count = 0

    for moto in sorted_motos:
        matched_riders = [
            p for p in persons if p.conf >= 0.35 and _is_rider_of_motorcycle(p, moto, frame_h)
        ]
        # Weak motorcycle detections (0.14..0.28) are kept only when backed by a confident rider.
        if moto.conf < 0.28 and not any(r.conf >= 0.48 for r in matched_riders):
            continue

        x1, y1, x2, y2 = moto.x1, moto.y1, moto.x2, moto.y2
        if matched_riders:
            riding_count += 1
            for rider in matched_riders:
                x1 = min(x1, rider.x1)
                y1 = min(y1, rider.y1)
                x2 = max(x2, rider.x2)
                y2 = max(y2, rider.y2)

        merged = Box(
            x1=max(0.0, min(float(frame_w), x1)),
            y1=max(0.0, min(float(frame_h), y1)),
            x2=max(0.0, min(float(frame_w), x2)),
            y2=max(0.0, min(float(frame_h), y2)),
            conf=moto.conf,
        )
        is_dup = False
        for existing in fused:
            iou, iomin = _box_iou_and_iomin(merged, existing)
            if iou > 0.52 or iomin > 0.72:
                is_dup = True
                break
        if is_dup:
            continue
        fused.append(merged)

    return fused, riding_count


def _write_yolo_labels(path: Path, boxes: list[Box], frame_w: int, frame_h: int) -> None:
    lines: list[str] = []
    for box in boxes:
        cx = ((box.x1 + box.x2) * 0.5) / frame_w
        cy = ((box.y1 + box.y2) * 0.5) / frame_h
        bw = (box.x2 - box.x1) / frame_w
        bh = (box.y2 - box.y1) / frame_h
        if bw < 0.015 or bh < 0.015:
            continue
        lines.append(f"0 {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")


def _extract_from_video(
    model: YOLO,
    video_path: Path,
    split: str,
    out_dir: Path,
    *,
    sample_interval_sec: float,
    start_frac: float,
    end_frac: float,
    max_frames: int,
    teacher_imgsz: int,
    audit_samples: list[tuple[np.ndarray, list[Box], str]],
) -> int:
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"failed to open {video_path}")

    fps = float(cap.get(cv2.CAP_PROP_FPS)) or 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    start_idx = int(total_frames * start_frac)
    end_idx = int(total_frames * end_frac)
    step = max(1, round(fps * sample_interval_sec))

    img_dir = out_dir / "images" / split
    lbl_dir = out_dir / "labels" / split
    img_dir.mkdir(parents=True, exist_ok=True)
    lbl_dir.mkdir(parents=True, exist_ok=True)

    saved = 0
    empty_kept = 0
    stem = video_path.stem

    for frame_idx in range(start_idx, end_idx, step):
        if saved >= max_frames:
            break
        cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
        ok, frame = cap.read()
        if not ok or frame is None:
            continue

        h, w = frame.shape[:2]
        result = model.predict(
            source=frame,
            imgsz=teacher_imgsz,
            conf=0.14,
            classes=[COCO_PERSON, COCO_MOTORCYCLE],
            device="cuda:0",
            verbose=False,
        )[0]

        motos: list[Box] = []
        persons: list[Box] = []
        if result.boxes is not None and len(result.boxes) > 0:
            xyxy = result.boxes.xyxy.detach().cpu().numpy()
            confs = result.boxes.conf.detach().cpu().numpy()
            clss = result.boxes.cls.detach().cpu().numpy()
            for coords, cf, cl in zip(xyxy, confs, clss, strict=True):
                b = Box(
                    float(coords[0]),
                    float(coords[1]),
                    float(coords[2]),
                    float(coords[3]),
                    float(cf),
                )
                if int(cl) == COCO_MOTORCYCLE:
                    motos.append(b)
                elif int(cl) == COCO_PERSON:
                    persons.append(b)

        fused, riding_count = fuse_motorcycles_and_riders(motos, persons, w, h)

        # Prioritize active riding frames; keep at most 10% empty/parked-only frames for balance.
        if riding_count == 0:
            if empty_kept >= max(5, max_frames // 10):
                continue
            empty_kept += 1

        frame_name = f"{stem}_f{frame_idx:06d}"
        cv2.imwrite(str(img_dir / f"{frame_name}.jpg"), frame, [cv2.IMWRITE_JPEG_QUALITY, 92])
        _write_yolo_labels(lbl_dir / f"{frame_name}.txt", fused, w, h)
        saved += 1

        if riding_count >= 2 and len(audit_samples) < 8 and saved % 10 == 0:
            audit_samples.append((frame.copy(), fused, frame_name))

    cap.release()
    return saved


def _save_audit_grid(samples: list[tuple[np.ndarray, list[Box], str]], out_path: Path) -> None:
    if not samples:
        return
    tiles: list[np.ndarray] = []
    for frame, boxes, label in samples[:6]:
        vis = frame.copy()
        for b in boxes:
            cv2.rectangle(vis, (int(b.x1), int(b.y1)), (int(b.x2), int(b.y2)), (255, 60, 220), 3)
            cv2.putText(
                vis,
                f"moto {b.conf:.2f}",
                (int(b.x1), max(22, int(b.y1) - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.65,
                (255, 60, 220),
                2,
                cv2.LINE_AA,
            )
        cv2.putText(vis, label, (14, 34), cv2.FONT_HERSHEY_SIMPLEX, 0.85, (0, 255, 255), 2)
        tiles.append(cv2.resize(vis, (640, 360)))

    while len(tiles) % 2 != 0:
        tiles.append(np.zeros((360, 640, 3), dtype=np.uint8))

    rows = [np.hstack([tiles[i], tiles[i + 1]]) for i in range(0, len(tiles), 2)]
    grid = np.vstack(rows)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), grid, [cv2.IMWRITE_JPEG_QUALITY, 90])


def main() -> None:
    parser = argparse.ArgumentParser(description="Build motorcycle+rider fine-tuning dataset")
    parser.add_argument("--model", type=str, default="yolo26s.pt")
    parser.add_argument("--out-dir", type=Path, default=Path("datasets/motor_gate_v1"))
    parser.add_argument("--teacher-imgsz", type=int, default=1280)
    args = parser.parse_args()

    root_footage = Path("../../raw-footage").resolve()
    vid_a = root_footage / "VID_20261212_135658.mp4"
    vid_b = root_footage / "VID_20261212_140547.mp4"

    model = YOLO(args.model)
    audit_samples: list[tuple[np.ndarray, list[Box], str]] = []

    # Leakage-free temporal split:
    # Train = full VID_135658 + first 72% of VID_140547; Val = last 22% of VID_140547 (6% gap).
    n_train_a = _extract_from_video(
        model,
        vid_a,
        "train",
        args.out_dir,
        sample_interval_sec=1.0,
        start_frac=0.02,
        end_frac=0.98,
        max_frames=220,
        teacher_imgsz=args.teacher_imgsz,
        audit_samples=audit_samples,
    )
    n_train_b = _extract_from_video(
        model,
        vid_b,
        "train",
        args.out_dir,
        sample_interval_sec=1.0,
        start_frac=0.05,
        end_frac=0.72,
        max_frames=300,
        teacher_imgsz=args.teacher_imgsz,
        audit_samples=audit_samples,
    )
    n_val_b = _extract_from_video(
        model,
        vid_b,
        "val",
        args.out_dir,
        sample_interval_sec=1.0,
        start_frac=0.78,
        end_frac=0.98,
        max_frames=90,
        teacher_imgsz=args.teacher_imgsz,
        audit_samples=audit_samples,
    )

    data_yaml = {
        "path": str(args.out_dir.resolve()),
        "train": "images/train",
        "val": "images/val",
        "names": {0: "motorcycle"},
    }
    (args.out_dir / "data.yaml").write_text(
        yaml.safe_dump(data_yaml, sort_keys=False),
        encoding="utf-8",
    )

    audit_path = args.out_dir / "audit_grid.jpg"
    _save_audit_grid(audit_samples, audit_path)

    print(
        f"Dataset ready at {args.out_dir.resolve()}: "
        f"train={n_train_a + n_train_b} (v135658={n_train_a}, v140547={n_train_b}), "
        f"val={n_val_b}, audit_grid={audit_path}"
    )


if __name__ == "__main__":
    main()
