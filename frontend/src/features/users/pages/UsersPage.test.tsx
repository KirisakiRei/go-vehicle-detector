import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ALL_PERMISSIONS } from "../../auth/authTypes";
import { UsersPage } from "./UsersPage";

vi.mock("../api/usersApi", () => ({
  usersApi: {
    listUsers: vi.fn().mockResolvedValue([
      {
        id: "u-1",
        username: "admin",
        full_name: "System Administrator",
        role_id: "r-1",
        role_code: "super_admin",
        role_name: "Super Admin",
        permissions: ALL_PERMISSIONS,
        allowed_site_ids: [],
        allowed_gate_types: [],
        is_active: true,
        last_login_at: null,
      },
      {
        id: "u-2",
        username: "op_motor",
        full_name: "Operator Motor Podomoro",
        role_id: "r-2",
        role_code: "operator",
        role_name: "Operator",
        permissions: ["dashboard:view", "live_monitor:view"],
        allowed_site_ids: ["site-mall-podomoro"],
        allowed_gate_types: ["motorcycle"],
        is_active: true,
        last_login_at: null,
      },
    ]),
    listRoles: vi.fn().mockResolvedValue([
      {
        id: "r-1",
        code: "super_admin",
        name: "Super Admin",
        description: "Full access",
        is_system: true,
        permissions: ALL_PERMISSIONS,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "r-2",
        code: "operator",
        name: "Operator",
        description: "Gate operator",
        is_system: false,
        permissions: ["dashboard:view", "live_monitor:view"],
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]),
    createUser: vi.fn(),
    updateUser: vi.fn(),
    deleteUser: vi.fn(),
    createRole: vi.fn(),
    updateRole: vi.fn(),
    deleteRole: vi.fn(),
    resetUserPassword: vi.fn(),
  },
}));

vi.mock("../../sites/api/sitesApi", () => ({
  sitesApi: {
    list: vi.fn().mockResolvedValue({
      items: [
        {
          id: "s-1",
          code: "site-mall-podomoro",
          name: "Mall Podomoro",
          location: "Medan",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      meta: { current_page: 1, per_page: 100, total_items: 1, total_pages: 1 },
    }),
  },
}));

function renderUsersPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <UsersPage />
    </QueryClientProvider>,
  );
}

describe("UsersPage", () => {
  it("renders scoped user visibility pills and opens the Roles permission matrix", async () => {
    renderUsersPage();

    expect(await screen.findByText("Operator Motor Podomoro")).toBeInTheDocument();
    expect(screen.getByText("Mall Podomoro")).toBeInTheDocument();
    expect(screen.getByText("Motorcycle")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Roles/i }));
    expect(await screen.findByText("Defined Roles")).toBeInTheDocument();
    expect(screen.getByText("Live Monitor")).toBeInTheDocument();
  });

  it("opens the slide-over drawer to create a scoped user", async () => {
    renderUsersPage();
    await screen.findByText("System Administrator");

    fireEvent.click(screen.getByRole("button", { name: /New User/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Create User Account")).toBeInTheDocument();
    expect(screen.getByText(/Visibility Scope \(Location & Gate Isolation\)/i)).toBeInTheDocument();
  });
});
