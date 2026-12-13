# syntax=docker/dockerfile:1.7

FROM golang:1.24-alpine AS builder

WORKDIR /src

# Download dependencies first so layer cache survives source edits.
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod \
    go mod download

COPY . .

RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server && \
    CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/migrate ./cmd/migrate


FROM alpine:3.21 AS runtime

RUN apk add --no-cache ca-certificates tzdata wget && \
    addgroup -g 1000 -S appuser && \
    adduser -u 1000 -S -G appuser appuser

WORKDIR /app

COPY --from=builder --chown=appuser:appuser /out/server /app/server
COPY --from=builder --chown=appuser:appuser /out/migrate /app/migrate
COPY --from=builder --chown=appuser:appuser /src/migrations /app/migrations

RUN mkdir -p /app/uploads/snapshots /app/uploads/lab && \
    chown -R appuser:appuser /app/uploads

USER appuser

ENV APP_ENV=production \
    APP_PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- "http://127.0.0.1:${APP_PORT}/health" >/dev/null || exit 1

ENTRYPOINT ["/app/server"]
