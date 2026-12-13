import { ApiError } from "../api/client";
import type { Locale } from "./i18n";

const SYSTEMIC_PATTERN =
  /\b(backend|worker|payload|sql|postgres|database|db|goroutine|token|multipart|stream|http|status\s*\d{3}|timeout|deadline|econn\w*|failed to fetch|networkerror|json|traceback|python|ffmpeg|detector|bypass|query param|exit status|panic|nil|undefined|null|internal error|rpc|grpc|eof)\b/i;

function pick(locale: Locale, en: string, id: string): string {
  return locale === "id" ? id : en;
}

function mapKnownMessage(raw: string, locale: Locale): string | null {
  const lower = raw.toLowerCase();

  if (lower.includes("invalid username or password") || lower.includes("invalid credentials")) {
    return pick(locale, "Incorrect username or password.", "Nama pengguna atau kata sandi salah.");
  }
  if (lower.includes("current password")) {
    return pick(locale, "Current password is incorrect.", "Kata sandi saat ini salah.");
  }
  if (lower.includes("at least 8")) {
    return pick(
      locale,
      "Password must be at least 8 characters.",
      "Kata sandi minimal 8 karakter.",
    );
  }
  if (lower.includes("camera") && (lower.includes("assigned") || lower.includes("site") || lower.includes("location"))) {
    return pick(
      locale,
      "This location still has cameras assigned.",
      "Lokasi ini masih memiliki kamera terdaftar.",
    );
  }
  if (lower.includes("username") && (lower.includes("exist") || lower.includes("taken") || lower.includes("duplicate"))) {
    return pick(locale, "This username is already taken.", "Nama pengguna sudah digunakan.");
  }
  if (lower.includes("role") && (lower.includes("use") || lower.includes("assigned") || lower.includes("protected") || lower.includes("system"))) {
    return pick(
      locale,
      "This role cannot be modified or deleted while in use.",
      "Peran ini tidak dapat diubah atau dihapus saat masih digunakan.",
    );
  }
  if (lower.includes("video") && (lower.includes("unsupported") || lower.includes("extension") || lower.includes("format") || lower.includes("missing"))) {
    return pick(
      locale,
      "Upload a supported video file (MP4, MOV, MKV, or AVI).",
      "Unggah berkas video yang didukung (MP4, MOV, MKV, atau AVI).",
    );
  }
  if (lower.includes("already exists") || lower.includes("duplicate")) {
    return pick(
      locale,
      "This item already exists. Use a different name or ID.",
      "Data sudah ada. Gunakan nama atau ID lain.",
    );
  }
  if (lower.includes("not found")) {
    return pick(locale, "The requested item was not found.", "Data yang dicari tidak ditemukan.");
  }

  return null;
}

export function getFriendlyError(
  error: unknown,
  locale: Locale,
  fallback?: string,
): string {
  const defaultFallback =
    fallback ||
    pick(
      locale,
      "Something went wrong. Please try again.",
      "Terjadi kendala sementara. Silakan coba lagi.",
    );

  if (error instanceof ApiError) {
    if (error.status === 0 || error.code === "NETWORK_ERROR") {
      return pick(
        locale,
        "Cannot connect right now. Check your network connection.",
        "Tidak dapat terhubung saat ini. Periksa koneksi jaringan Anda.",
      );
    }
    if (error.code === "INVALID_CREDENTIALS") {
      return pick(locale, "Incorrect username or password.", "Nama pengguna atau kata sandi salah.");
    }
    if (error.code === "ACCOUNT_LOCKED" || error.code === "RATE_LIMITED" || error.status === 429) {
      return pick(
        locale,
        "Too many attempts. Wait a moment and try again.",
        "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
      );
    }
    if (error.status === 401 || error.code === "UNAUTHORIZED") {
      return pick(
        locale,
        "Your session has ended. Please sign in again.",
        "Sesi Anda telah berakhir. Silakan masuk kembali.",
      );
    }
    if (error.status === 403 || error.code === "FORBIDDEN") {
      return pick(
        locale,
        "You do not have permission for this action.",
        "Anda tidak memiliki izin untuk tindakan ini.",
      );
    }
    if (error.status === 413) {
      return pick(
        locale,
        "The file is too large to upload.",
        "Ukuran berkas terlalu besar untuk diunggah.",
      );
    }
    if (error.code === "DISCOVERY_FAILED") {
      return pick(
        locale,
        "Could not scan the local network for cameras.",
        "Gagal memindai kamera di jaringan lokal.",
      );
    }
    if (error.code === "UNSUPPORTED") {
      return pick(
        locale,
        "This action is not available for your account.",
        "Tindakan ini tidak tersedia untuk akun Anda.",
      );
    }

    const mapped = mapKnownMessage(error.message, locale);
    if (mapped) return mapped;

    if (error.status === 404 || error.code === "NOT_FOUND") {
      return pick(locale, "The requested data was not found.", "Data yang dicari tidak ditemukan.");
    }
    if (error.status === 409 || error.code === "CONFLICT" || error.code === "ALREADY_EXISTS") {
      return pick(
        locale,
        "This data already exists. Use a different name or ID.",
        "Data sudah ada. Gunakan nama atau ID lain.",
      );
    }
    if (error.status === 400 || error.code === "VALIDATION_ERROR") {
      return pick(
        locale,
        "Check your input and try again.",
        "Periksa kembali data yang diisi lalu coba lagi.",
      );
    }
    if (error.status >= 500) {
      return defaultFallback;
    }

    if (error.message && !SYSTEMIC_PATTERN.test(error.message) && error.message.length <= 140) {
      return error.message;
    }
    return defaultFallback;
  }

  if (error instanceof Error) {
    const mapped = mapKnownMessage(error.message, locale);
    if (mapped) return mapped;
    if (error.message && !SYSTEMIC_PATTERN.test(error.message) && error.message.length <= 140) {
      return error.message;
    }
    return defaultFallback;
  }

  if (typeof error === "string" && error.trim()) {
    const mapped = mapKnownMessage(error, locale);
    if (mapped) return mapped;
    if (!SYSTEMIC_PATTERN.test(error) && error.length <= 140) {
      return error.trim();
    }
  }

  return defaultFallback;
}
