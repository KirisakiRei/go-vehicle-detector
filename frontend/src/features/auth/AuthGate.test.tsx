import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, clearAuthToken } from "../../api/client";
import { LanguageProvider } from "../../lib/i18n";
import { ALL_PERMISSIONS } from "./authTypes";
import { AuthGate } from "./AuthGate";

function CurrentPathViewer() {
  const location = useLocation();
  return <div data-testid="current-path">{location.pathname}</div>;
}

describe("AuthGate unauthenticated 404 & post-login routing", () => {
  beforeEach(() => {
    clearAuthToken();
    window.localStorage.clear();
  });

  afterEach(() => {
    clearAuthToken();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("shows 404 with Back to Sign In for unknown URLs when logged out, then lands on / after login", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue({ auth_enabled: true });
    vi.spyOn(apiClient, "post").mockResolvedValue({
      username: "admin",
      access_token: "jwt.test",
      user: {
        id: "u-1",
        username: "admin",
        full_name: "Admin",
        role_id: "r-1",
        role_code: "super_admin",
        role_name: "Super Admin",
        permissions: ALL_PERMISSIONS,
        allowed_site_ids: [],
        allowed_gate_types: [],
        is_active: true,
        last_login_at: null,
      },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <LanguageProvider>
          <MemoryRouter initialEntries={["/tes-404"]}>
            <AuthGate>
              <CurrentPathViewer />
            </AuthGate>
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("404")).toBeInTheDocument();
    const signInLink = screen.getByRole("link", { name: "Back to Sign In" });
    fireEvent.click(signInLink);

    const userInput = await screen.findByPlaceholderText("Enter Username");
    fireEvent.change(userInput, { target: { value: "admin" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByTestId("current-path")).toHaveTextContent("/");
    });
  });

  it("preserves valid app deep links after signing in", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue({ auth_enabled: true });
    vi.spyOn(apiClient, "post").mockResolvedValue({
      username: "admin",
      access_token: "jwt.test",
      user: {
        id: "u-1",
        username: "admin",
        full_name: "Admin",
        role_id: "r-1",
        role_code: "super_admin",
        role_name: "Super Admin",
        permissions: ALL_PERMISSIONS,
        allowed_site_ids: [],
        allowed_gate_types: [],
        is_active: true,
        last_login_at: null,
      },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <LanguageProvider>
          <MemoryRouter initialEntries={["/events"]}>
            <AuthGate>
              <CurrentPathViewer />
            </AuthGate>
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    );

    const userInput = await screen.findByPlaceholderText("Enter Username");
    fireEvent.change(userInput, { target: { value: "admin" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByTestId("current-path")).toHaveTextContent("/events");
    });
  });
});
