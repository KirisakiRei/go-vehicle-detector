"""Fine-tune YOLO26s on the curated motorcycle+rider gate dataset (RTX 3050 6GB safe)."""

from __future__ import annotations

import argparse
import shutil
from pathlib import Path

from ultralytics import YOLO


def main() -> None:
    parser = argparse.ArgumentParser(description="Fine-tune YOLO26s for motorcycle gate counting")
    parser.add_argument("--data", type=Path, default=Path("datasets/motor_gate_v1/data.yaml"))
    parser.add_argument("--base-model", type=str, default="yolo26s.pt")
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--epochs", type=int, default=45)
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--project", type=str, default="runs/motor_gate")
    parser.add_argument("--name", type=str, default="yolo26s_v1")
    parser.add_argument("--output-weights", type=Path, default=Path("models/yolo26s-motor-gate.pt"))
    args = parser.parse_args()

    model = YOLO(args.base_model)
    results = model.train(
        data=str(args.data.resolve()),
        epochs=args.epochs,
        patience=12,
        imgsz=args.imgsz,
        batch=args.batch,
        nbs=64,
        device="0",
        workers=args.workers,
        amp=True,
        cache=False,
        optimizer="AdamW",
        lr0=0.001,
        cos_lr=True,
        mosaic=1.0,
        close_mosaic=10,
        mixup=0.1,
        erasing=0.25,
        scale=0.35,
        hsv_v=0.4,
        fliplr=0.5,
        degrees=5.0,
        project=args.project,
        name=args.name,
        exist_ok=True,
        plots=True,
    )

    save_dir = Path(results.save_dir)
    best_pt = save_dir / "weights" / "best.pt"
    if not best_pt.exists():
        raise FileNotFoundError(f"training finished without best.pt at {best_pt}")

    args.output_weights.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(best_pt, args.output_weights)
    print(f"Exported best fine-tuned weights -> {args.output_weights.resolve()}")


if __name__ == "__main__":
    main()
