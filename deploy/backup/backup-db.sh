#!/bin/sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
BACKUP_AT_HOUR="${BACKUP_AT_HOUR:-02}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
BACKUP_ON_START="${BACKUP_ON_START:-false}"

mkdir -p "${BACKUP_DIR}"

stop_requested=0
handle_signal() {
    stop_requested=1
}
trap handle_signal TERM INT

run_backup() {
    timestamp="$(date +%Y%m%d_%H%M%S)"
    tmp_file="${BACKUP_DIR}/${PGDATABASE}_${timestamp}.dump.tmp"
    final_file="${BACKUP_DIR}/${PGDATABASE}_${timestamp}.dump"

    echo "[db-backup] starting backup -> ${final_file}"
    if pg_dump -Fc --no-owner --no-acl -h "${PGHOST}" -p "${PGPORT:-5432}" -U "${PGUSER}" "${PGDATABASE}" > "${tmp_file}"; then
        mv "${tmp_file}" "${final_file}"
        echo "[db-backup] completed: $(du -h "${final_file}" | cut -f1)"
    else
        rm -f "${tmp_file}"
        echo "[db-backup] ERROR: pg_dump failed" >&2
        return 1
    fi

    if [ "${BACKUP_RETENTION_DAYS}" -gt 0 ] 2>/dev/null; then
        find "${BACKUP_DIR}" -type f -name "${PGDATABASE}_*.dump" -mtime +"${BACKUP_RETENTION_DAYS}" -delete
    fi
}

last_run_date=""

if [ "${BACKUP_ON_START}" = "true" ]; then
    run_backup || true
    last_run_date="$(date +%Y-%m-%d)"
fi

echo "[db-backup] scheduler ready (daily at ${BACKUP_AT_HOUR}:00, retention ${BACKUP_RETENTION_DAYS}d, dir=${BACKUP_DIR})"

while [ "${stop_requested}" -eq 0 ]; do
    current_hour="$(date +%H)"
    current_date="$(date +%Y-%m-%d)"

    if [ "${current_hour}" = "${BACKUP_AT_HOUR}" ] && [ "${last_run_date}" != "${current_date}" ]; then
        if run_backup; then
            last_run_date="${current_date}"
        fi
    fi

    # Sleep in short slices so SIGTERM stops the container promptly.
    i=0
    while [ "${i}" -lt 60 ] && [ "${stop_requested}" -eq 0 ]; do
        sleep 1
        i=$((i + 1))
    done
done

echo "[db-backup] shutdown gracefully"
