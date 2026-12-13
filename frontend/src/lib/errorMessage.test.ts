import { describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import { getFriendlyError } from "./errorMessage";

describe("getFriendlyError", () => {
  it("strips systemic/internal backend wording in both EN and ID", () => {
    const payloadErr = new ApiError(400, "VALIDATION_ERROR", "invalid camera config payload");
    expect(getFriendlyError(payloadErr, "en")).toBe("Check your input and try again.");
    expect(getFriendlyError(payloadErr, "id")).toBe("Periksa kembali data yang diisi lalu coba lagi.");

    const netErr = new ApiError(0, "NETWORK_ERROR", "Unable to reach backend server");
    expect(getFriendlyError(netErr, "en")).not.toMatch(/backend/i);
    expect(getFriendlyError(netErr, "id")).toMatch(/jaringan/i);

    const dbErr = new Error("sql: connection refused by postgres worker");
    expect(getFriendlyError(dbErr, "en")).not.toMatch(/sql|postgres|worker/i);
    expect(getFriendlyError(dbErr, "id")).not.toMatch(/sql|postgres|worker/i);
  });

  it("maps known user-facing errors accurately in EN and ID", () => {
    const authErr = new ApiError(401, "INVALID_CREDENTIALS", "invalid username or password");
    expect(getFriendlyError(authErr, "en")).toBe("Incorrect username or password.");
    expect(getFriendlyError(authErr, "id")).toBe("Nama pengguna atau kata sandi salah.");

    const permErr = new ApiError(403, "FORBIDDEN", "insufficient permissions for this action");
    expect(getFriendlyError(permErr, "id")).toBe("Anda tidak memiliki izin untuk tindakan ini.");
  });
});
