import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { AppErrorBoundary, NotFoundPage } from "./ErrorPages";

function CrashWidget(): null {
  throw new Error("boom: postgres pool exhausted");
}

describe("ErrorPages (404 & 500)", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders a clean cardless 404 page in EN and ID", () => {
    const { unmount } = render(
      <LanguageProvider>
        <MemoryRouter>
          <NotFoundPage />
        </MemoryRouter>
      </LanguageProvider>,
    );

    expect(screen.getByText("404")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Dashboard" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("button", { name: /go back/i })).not.toBeInTheDocument();
    unmount();

    window.localStorage.setItem("go-detector-lang", "id");
    render(
      <LanguageProvider>
        <MemoryRouter>
          <NotFoundPage fallbackPath="/live" />
        </MemoryRouter>
      </LanguageProvider>,
    );

    expect(screen.getByRole("heading", { name: "Halaman tidak ditemukan" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Kembali ke Dashboard" })).toHaveAttribute(
      "href",
      "/live",
    );
  });

  it("catches render errors in AppErrorBoundary and shows a clean 500 screen without stack traces", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    render(
      <LanguageProvider>
        <AppErrorBoundary>
          <CrashWidget />
        </AppErrorBoundary>
      </LanguageProvider>,
    );

    expect(screen.getByText("500")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
    expect(screen.queryByText(/postgres|boom/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload Page" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to Sign In" })).toBeInTheDocument();
  });
});
