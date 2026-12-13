# syntax=docker/dockerfile:1.7

FROM nvidia/cuda:12.6.3-cudnn-runtime-ubuntu24.04 AS runtime

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PATH="/opt/venv/bin:${PATH}" \
    ULTRALYTICS_AUTOINSTALL=false \
    YOLO_OFFLINE=1 \
    YOLO_CONFIG_DIR=/tmp/ultralytics

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        python3.12 \
        python3.12-venv \
        python3-pip \
        ca-certificates \
        libgl1 \
        libglib2.0-0 \
        libsm6 \
        libxext6 && \
    rm -rf /var/lib/apt/lists/*

# Align non-root UID/GID 1000:1000 with backend-system so host snapshot bind mounts share permissions cleanly.
RUN userdel -r ubuntu 2>/dev/null || true && \
    groupadd -g 1000 appuser && \
    useradd -u 1000 -g 1000 -m -s /bin/sh appuser

RUN python3.12 -m venv /opt/venv && \
    pip install --no-cache-dir --upgrade pip setuptools wheel

WORKDIR /app

# Layer 1: heavy CUDA PyTorch wheels cached independently from app code.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install \
        --index-url https://download.pytorch.org/whl/cu126 \
        torch torchvision

# Layer 2: install project dependencies from pyproject.toml before copying src/ to preserve build cache.
COPY pyproject.toml ./
RUN --mount=type=cache,target=/root/.cache/pip \
    mkdir -p src/detector_worker && \
    touch src/detector_worker/__init__.py && \
    pip install --no-build-isolation .

# Layer 3: install actual package source (fast, no dependency re-download).
COPY src/ ./src/
COPY configs/ ./configs/
COPY scripts/ ./scripts/
RUN pip install --no-cache-dir --no-deps --no-build-isolation .

# Optional production hardening: compile Python modules to native .so and strip .py sources.
ARG COMPILE_NATIVE=false
RUN if [ "${COMPILE_NATIVE}" = "true" ]; then \
        apt-get update && \
        apt-get install -y --no-install-recommends gcc python3.12-dev && \
        pip install --no-cache-dir cython && \
        SITE_PKG="$(python -c 'import site; print(site.getsitepackages()[0])')" && \
        python scripts/build_native.py "${SITE_PKG}" && \
        pip uninstall -y cython && \
        apt-get purge -y --auto-remove gcc python3.12-dev && \
        rm -rf /var/lib/apt/lists/* /app/src /app/scripts /app/build; \
    else \
        rm -rf /app/scripts; \
    fi

RUN mkdir -p /app/models /app/snapshots /app/data/outbox /tmp/ultralytics && \
    chown -R appuser:appuser /app /tmp/ultralytics

USER appuser

ENTRYPOINT ["detector-worker"]
