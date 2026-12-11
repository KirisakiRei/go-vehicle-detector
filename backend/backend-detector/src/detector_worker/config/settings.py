"""Environment-backed runtime settings for detector_worker."""

from __future__ import annotations

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class WorkerSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    worker_id: str = Field(default="worker-local-01", min_length=1)
    detector_model_path: str = Field(default="yolo26s.pt", min_length=1)
    detector_device: str = Field(default="auto", min_length=1)
    detector_use_fp16: bool = Field(default=True)
    detector_img_size: int = Field(default=640, ge=320, le=1920)
    log_level: str = Field(default="INFO")
