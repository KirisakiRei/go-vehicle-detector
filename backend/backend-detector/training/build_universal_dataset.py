"""Build a multi-camera 2-class YOLO dataset (four_wheeler + motorcycle) from raw MP4 footage.

Uses a high-resolution teacher pass (imgsz=1280) across all gate videos with:
- Class 0 (`four_wheeler`): COCO car(2), bus(5), truck(7) with intra-class dedup.
- Class 1 (`motorcycle`): COCO motorcycle(3) fused with riding person(0) via build_motor_dataset.
- Leakage-free temporal split per video (first 78% train, 4% gap, last 18% val).
- Intentional retention of up to 20% empty background frames as hard negatives
  (cones, concrete sign bases, barriers, standing pedestrians).
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
import yaml
from build_motor_dataset import (
    COCO_MOTORCYCLE,
    COCO_PERSON,
    Box,
    _box_iou_and_iomin,
    fuse_motorcycles_and_riders,
)
from ultralytics import YOLO

COCO_CAR = 2
COCO_BUS = 5
COCO_TRUCK = 7
COCO_FOUR_WHEELER_IDS = frozenset({COCO_CAR, COCO_BUS, COCO_TRUCK})

CLASS_FOUR_WHEELER = 0
CLASS_MOTORCYCLE = 1


@dataclass(frozen=True, slots=True)
class LabeledBox:
    class_id: int
    box: Box


def _dedup_four_wheelers(boxes: list[Box], frame_w: int, frame_h: int) -> list[Box]:
    kept: list[Box] = []
    min_w = frame_w * 0.04
    min_h = frame_h * 0.04
    for box in sorted(boxes, key=lambda b: b.conf, reverse=True):
        if box.conf < 0.48 or box.w < min_w or box.h < min_h:
            continue
        if any(
            iou > 0.60 or iomin > 0.85
            for iou, iomin in (_box_iou_and_iomin(box, existing) for existing in kept)
        ):
            continue
        kept.append(box)
    return kept


def build_frame_labels(
    four_wheelers: list[Box],
    motorcycles: list[Box],
    persons: list[Box],
    frame_w: int,
    frame_h: int,
) -> list[LabeledBox]:
    """Produce deduplicated 2-class labels for one frame."""
    clean_cars = _dedup_four_wheelers(four_wheelers, frame_w, frame_h)
    fused_motos, _ = fuse_motorcycles_and_riders(motorcycles, persons, frame_w, frame_h)

    labels: list[LabeledBox] = [LabeledBox(CLASS_FOUR_WHEELER, b) for b in clean_cars]

    for moto in fused_motos:
        # Drop weak/duplicate motorcycle boxes that heavily overlap an entire car box,
        # while preserving real motorcycles passing in front of a much larger car.
        conflicts_car = False
        for car in clean_cars:
            if car.conf < 0.45:
                continue
            iou, iomin = _box_iou_and_iomin(moto, car)
            if iou > 0.50 or (iomin > 0.80 and moto.area >= 0.45 * car.area):
                conflicts_car = True
                break
        if conflicts_car:
            continue
        labels.append(LabeledBox(CLASS_MOTORCYCLE, moto))

    return labels


def _write_yolo_labels(path: Path, labels: list[LabeledBox], frame_w: int, frame_h: int) -> None:
    lines: list[str] = []
    for item in labels:
        b = item.box
        cx = ((b.x1 + b.x2) * 0.5) / frame_w
        cy = ((b.y1 + b.y2) * 0.5) / frame_h
        bw = (b.x2 - b.x1) / frame_w
        bh = (b.y2 - b.y1) / frame_h
        if bw < 0.015 or bh < 0.015:
            continue
        lines.append(f"{item.class_id} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")


@dataclass
class SplitStats:
    frames: int = 0
    empty_frames: int = 0
    four_wheelers: int = 0
    motorcycles: int = 0


def _extract_segment(
    model: YOLO,
    video_path: Path,
    split: str,
    out_dir: Path,
    *,
    start_frac: float,
    end_frac: float,
    target_frames: int,
    teacher_imgsz: int,
    audit_samples: list[tuple[np.ndarray, list[LabeledBox], str]],
    collect_audit: bool,
) -> SplitStats:
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"failed to open {video_path}")

    fps = float(cap.get(cv2.CAP_PROP_FPS)) or 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    start_idx = int(total_frames * start_frac)
    end_idx = int(total_frames * end_frac)
    seg_frames = max(1, end_idx - start_idx)
    seg_dur = seg_frames / fps

    # Sample evenly across the entire segment with a 0.35s minimum spacing.
    interval_sec = max(0.35, seg_dur / max(1, target_frames))
    step = max(1, round(fps * interval_sec))

    img_dir = out_dir / "images" / split
    lbl_dir = out_dir / "labels" / split
    img_dir.mkdir(parents=True, exist_ok=True)
    lbl_dir.mkdir(parents=True, exist_ok=True)

    stats = SplitStats()
    max_empty = max(4, round(target_frames * 0.18))
    stem = video_path.stem
    best_audit: tuple[int, np.ndarray, list[LabeledBox], str] | None = None

    for frame_idx in range(start_idx, end_idx, step):
        if stats.frames >= target_frames:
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
            classes=[COCO_PERSON, COCO_CAR, COCO_MOTORCYCLE, COCO_BUS, COCO_TRUCK],
            device="cuda:0",
            verbose=False,
        )[0]

        cars: list[Box] = []
        motos: list[Box] = []
        persons: list[Box] = []
        if result.boxes is not None and len(result.boxes) > 0:
            xyxy = result.boxes.xyxy.detach().cpu().numpy()
            confs = result.boxes.conf.detach().cpu().numpy()
            clss = result.boxes.cls.detach().cpu().numpy()
            for coords, cf, cl in zip(xyxy, confs, clss, strict=True):
                box = Box(
                    float(coords[0]),
                    float(coords[1]),
                    float(coords[2]),
                    float(coords[3]),
                    float(cf),
                )
                cls_id = int(cl)
                if cls_id in COCO_FOUR_WHEELER_IDS:
                    cars.append(box)
                elif cls_id == COCO_MOTORCYCLE:
                    motos.append(box)
                elif cls_id == COCO_PERSON:
                    persons.append(box)

        labels = build_frame_labels(cars, motos, persons, w, h)
        if not labels:
            if stats.empty_frames >= max_empty:
                continue
            stats.empty_frames += 1

        frame_name = f"{stem}_f{frame_idx:06d}"
        cv2.imwrite(str(img_dir / f"{frame_name}.jpg"), frame, [cv2.IMWRITE_JPEG_QUALITY, 92])
        _write_yolo_labels(lbl_dir / f"{frame_name}.txt", labels, w, h)

        stats.frames += 1
        stats.four_wheelers += sum(1 for lb in labels if lb.class_id == CLASS_FOUR_WHEELER)
        stats.motorcycles += sum(1 for lb in labels if lb.class_id == CLASS_MOTORCYCLE)

        if collect_audit:
            score = len(labels)
            if best_audit is None or score > best_audit[0]:
                best_audit = (score, frame.copy(), labels, frame_name)

    if collect_audit and best_audit is not None:
        audit_samples.append((best_audit[1], best_audit[2], best_audit[3]))

    cap.release()
    return stats


def _save_audit_grid(
    samples: list[tuple[np.ndarray, list[LabeledBox], str]],
    out_path: Path,
) -> None:
    if not samples:
        return
    tiles: list[np.ndarray] = []
    for frame, labels, title in samples[:16]:
        vis = frame.copy()
        for item in labels:
            b = item.box
            if item.class_id == CLASS_FOUR_WHEELER:
                color = (60, 230, 80)
                tag = f"4W {b.conf:.2f}"
            else:
                color = (255, 60, 220)
                tag = f"MC {b.conf:.2f}"
            cv2.rectangle(vis, (int(b.x1), int(b.y1)), (int(b.x2), int(b.y2)), color, 3)
            cv2.putText(
                vis,
                tag,
                (int(b.x1), max(22, int(b.y1) - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.65,
                color,
                2,
                cv2.LINE_AA,
            )
        if not labels:
            cv2.putText(
                vis,
                "EMPTY (HARD NEG)",
                (14, 72),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.9,
                (0, 180, 255),
                2,
                cv2.LINE_AA,
            )
        cv2.putText(vis, title, (14, 34), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2)
        tiles.append(cv2.resize(vis, (480, 270)))

    cols = 4
    while len(tiles) % cols != 0:
        tiles.append(np.zeros((270, 480, 3), dtype=np.uint8))

    rows = [np.hstack(tiles[i : i + cols]) for i in range(0, len(tiles), cols)]
    grid = np.vstack(rows)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), grid, [cv2.IMWRITE_JPEG_QUALITY, 90])


def main() -> None:
    parser = argparse.ArgumentParser(description="Build universal 2-class gate detection dataset")
    parser.add_argument("--model", type=str, default="yolo26s.pt")
    parser.add_argument("--footage-dir", type=Path, default=Path("../../raw-footage"))
    parser.add_argument("--out-dir", type=Path, default=Path("datasets/gate_universal_v2"))
    parser.add_argument("--teacher-imgsz", type=int, default=1280)
    parser.add_argument("--train-per-video", type=int, default=110)
    parser.add_argument("--val-per-video", type=int, default=26)
    args = parser.parse_args()

    videos = sorted(args.footage_dir.resolve().glob("*.mp4"))
    if not videos:
        raise FileNotFoundError(f"no .mp4 videos found in {args.footage_dir.resolve()}")

    if args.out_dir.exists():
        import shutil

        shutil.rmtree(args.out_dir)

    model = YOLO(args.model)
    audit_samples: list[tuple[np.ndarray, list[LabeledBox], str]] = []
    total_train = SplitStats()
    total_val = SplitStats()

    for video in videos:
        tr = _extract_segment(
            model,
            video,
            "train",
            args.out_dir,
            start_frac=0.04,
            end_frac=0.72,
            target_frames=args.train_per_video,
            teacher_imgsz=args.teacher_imgsz,
            audit_samples=audit_samples,
            collect_audit=True,
        )
        va = _extract_segment(
            model,
            video,
            "val",
            args.out_dir,
            start_frac=0.76,
            end_frac=0.98,
            target_frames=args.val_per_video,
            teacher_imgsz=args.teacher_imgsz,
            audit_samples=audit_samples,
            collect_audit=False,
        )
        total_train.frames += tr.frames
        total_train.empty_frames += tr.empty_frames
        total_train.four_wheelers += tr.four_wheelers
        total_train.motorcycles += tr.motorcycles

        total_val.frames += va.frames
        total_val.empty_frames += va.empty_frames
        total_val.four_wheelers += va.four_wheelers
        total_val.motorcycles += va.motorcycles

        print(
            f"{video.name:28s} | "
            f"train={tr.frames:3d} "
            f"(empty={tr.empty_frames:2d}, 4W={tr.four_wheelers:3d}, MC={tr.motorcycles:3d}) | "
            f"val={va.frames:2d} "
            f"(empty={va.empty_frames:2d}, 4W={va.four_wheelers:3d}, MC={va.motorcycles:3d})"
        )

    data_yaml = {
        "path": str(args.out_dir.resolve()),
        "train": "images/train",
        "val": "images/val",
        "names": {
            CLASS_FOUR_WHEELER: "four_wheeler",
            CLASS_MOTORCYCLE: "motorcycle",
        },
    }
    (args.out_dir / "data.yaml").write_text(
        yaml.safe_dump(data_yaml, sort_keys=False),
        encoding="utf-8",
    )

    audit_path = args.out_dir / "audit_grid_v2.jpg"
    _save_audit_grid(audit_samples, audit_path)

    empty_pct = (
        (100.0 * total_train.empty_frames / total_train.frames) if total_train.frames else 0.0
    )
    print(
        f"\nDataset ready at {args.out_dir.resolve()}:\n"
        f"  train: {total_train.frames} frames "
        f"({total_train.empty_frames} empty / {empty_pct:.1f}%), "
        f"4W={total_train.four_wheelers}, MC={total_train.motorcycles}\n"
        f"  val  : {total_val.frames} frames ({total_val.empty_frames} empty), "
        f"4W={total_val.four_wheelers}, MC={total_val.motorcycles}\n"
        f"  audit: {audit_path}"
    )


if __name__ == "__main__":
    main()
