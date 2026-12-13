"""Export a YOLO .pt checkpoint to TensorRT FP16 .engine on the target production GPU.

Run this script directly on the deployment server GPU (TensorRT plans are GPU-specific).
Example:
    python training/export_tensorrt.py --model models/yolo26s-gate-universal.pt --imgsz 960
"""

from __future__ import annotations

import argparse
from pathlib import Path

from ultralytics import YOLO


def main() -> None:
    parser = argparse.ArgumentParser(description="Export YOLO model to TensorRT FP16 .engine")
    parser.add_argument("--model", type=Path, default=Path("models/yolo26s-gate-universal.pt"))
    parser.add_argument("--imgsz", type=int, default=960)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--device", type=str, default="0")
    parser.add_argument("--workspace-gb", type=int, default=4)
    args = parser.parse_args()

    if not args.model.exists():
        raise FileNotFoundError(f"model weights not found: {args.model}")

    model = YOLO(str(args.model))
    exported = model.export(
        format="engine",
        imgsz=args.imgsz,
        batch=args.batch,
        dynamic=True,
        half=True,
        device=args.device,
        workspace=args.workspace_gb,
        simplify=True,
    )
    print(f"TensorRT FP16 engine exported -> {exported}")


if __name__ == "__main__":
    main()
