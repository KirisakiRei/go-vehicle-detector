import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Users as UsersIcon,
  X,
} from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { LoadingState, UnavailableState, useErrorToast } from "../../../components/ui/States";
import { toast } from "../../../components/ui/Toast";
import { cn } from "../../../lib/cn";
import { getFriendlyError } from "../../../lib/errorMessage";
import { formatGateType, formatLocalDateTime } from "../../../lib/format";
import { type Locale, useI18n } from "../../../lib/i18n";
import { useAuth } from "../../auth/AuthGate";
import { type AuthUser, PERMISSIONS } from "../../auth/authTypes";
import { sitesApi } from "../../sites/api/sitesApi";
import { type RoleRecord, usersApi } from "../api/usersApi";

type ActiveTab = "users" | "roles";

interface MatrixModuleRow {
  module: string;
  moduleId: string;
  description: string;
  descriptionId: string;
  view?: string;
  create?: string;
  edit?: string;
  delete?: string;
  extra?: { label: string; labelId: string; perm: string };
}

const PERMISSION_MATRIX: MatrixModuleRow[] = [
  {
    module: "Dashboard",
    moduleId: "Dashboard",
    description: "Daily totals, hourly charts, and location summaries",
    descriptionId: "Ringkasan harian, grafik per jam, dan rekap lokasi",
    view: PERMISSIONS.DASHBOARD_VIEW,
  },
  {
    module: "Live Monitor",
    moduleId: "Live Monitor",
    description: "Live multi-camera CCTV wall and gate counters",
    descriptionId: "Tampilan multi-kamera CCTV langsung dan penghitung gerbang",
    view: PERMISSIONS.LIVE_MONITOR_VIEW,
  },
  {
    module: "Crossing History",
    moduleId: "Riwayat Kendaraan",
    description: "Crossing records, vehicle snapshots, and Excel or PDF reports",
    descriptionId: "Catatan kendaraan, pratinjau Snapshot, serta laporan Excel dan PDF",
    view: PERMISSIONS.EVENTS_VIEW,
    extra: { label: "Export", labelId: "Ekspor", perm: PERMISSIONS.EVENTS_EXPORT },
  },
  {
    module: "Cameras",
    moduleId: "Kamera",
    description: "Camera list, network scan, and counting line calibration",
    descriptionId: "Daftar kamera, pencarian jaringan, dan kalibrasi garis hitung",
    view: PERMISSIONS.CAMERAS_VIEW,
    create: PERMISSIONS.CAMERAS_CREATE,
    edit: PERMISSIONS.CAMERAS_EDIT,
    delete: PERMISSIONS.CAMERAS_DELETE,
  },
  {
    module: "Locations",
    moduleId: "Lokasi",
    description: "Mall areas, zones, and parking locations",
    descriptionId: "Area mal, zona, dan lokasi parkir",
    view: PERMISSIONS.SITES_VIEW,
    create: PERMISSIONS.SITES_CREATE,
    edit: PERMISSIONS.SITES_EDIT,
    delete: PERMISSIONS.SITES_DELETE,
  },
  {
    module: "System Status",
    moduleId: "Status Sistem",
    description: "Server usage, GPU load, and detection service status",
    descriptionId: "Penggunaan server, beban GPU, dan status layanan deteksi",
    view: PERMISSIONS.SYSTEM_VIEW,
  },
  {
    module: "Video Lab",
    moduleId: "Video Lab",
    description: "Upload recorded videos to test counting lines offline",
    descriptionId: "Unggah rekaman video untuk menguji garis hitung secara offline",
    view: PERMISSIONS.VIDEO_LAB_VIEW,
    create: PERMISSIONS.VIDEO_LAB_CREATE,
    delete: PERMISSIONS.VIDEO_LAB_DELETE,
  },
  {
    module: "Access Control",
    moduleId: "Hak Akses",
    description: "User accounts, role permissions, and location or gate access",
    descriptionId: "Akun pengguna, izin peran, serta batasan akses lokasi dan gerbang",
    view: PERMISSIONS.USERS_VIEW,
    create: PERMISSIONS.USERS_CREATE,
    edit: PERMISSIONS.USERS_EDIT,
    delete: PERMISSIONS.USERS_DELETE,
  },
];

const GATE_TYPE_OPTIONS = [
  { value: "four_wheeler", label: "4-Wheeler Gate", labelId: "Gerbang Roda 4" },
  { value: "motorcycle", label: "Motorcycle Gate", labelId: "Gerbang Motor" },
  { value: "mixed", label: "Mixed Gate", labelId: "Gerbang Campuran" },
] as const;

function formatGateLabel(code: string, locale: Locale): string {
  if (code === "four_wheeler" || code === "motorcycle" || code === "mixed") {
    if (locale === "id") return formatGateType(code, locale);
    if (code === "four_wheeler") return "Four Wheeler";
    if (code === "motorcycle") return "Motorcycle";
    return "Mixed";
  }
  return code;
}

function formatLastLogin(iso: string | null | undefined, locale: Locale, neverLabel: string): string {
  if (!iso) return neverLabel;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return neverLabel;
  return formatLocalDateTime(iso, locale);
}

export function UsersPage() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const { can, user: currentUser } = useAuth();
  const canCreate = can(PERMISSIONS.USERS_CREATE);
  const canEdit = can(PERMISSIONS.USERS_EDIT);
  const canDelete = can(PERMISSIONS.USERS_DELETE);

  const [activeTab, setActiveTab] = useState<ActiveTab>("users");
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  const [userDrawerOpen, setUserDrawerOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);

  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [creatingRole, setCreatingRole] = useState(false);

  const usersQuery = useQuery({
    queryKey: ["rbac", "users"],
    queryFn: usersApi.listUsers,
  });

  const rolesQuery = useQuery({
    queryKey: ["rbac", "roles"],
    queryFn: usersApi.listRoles,
  });

  const sitesQuery = useQuery({
    queryKey: ["sites", "all-for-rbac"],
    queryFn: () => sitesApi.list({ per_page: 100 }),
  });

  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const sites = useMemo(() => sitesQuery.data?.items ?? [], [sitesQuery.data?.items]);

  const siteNameByCode = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of sites) m.set(s.code, s.name);
    return m;
  }, [sites]);

  useEffect(() => {
    const firstRole = roles[0];
    if (!selectedRoleId && firstRole && !creatingRole) {
      setSelectedRoleId(firstRole.id);
    }
  }, [roles, selectedRoleId, creatingRole]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter && u.role_id !== roleFilter) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.full_name.toLowerCase().includes(q) ||
        u.role_name.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, roleFilter]);

  const deleteUserMutation = useMutation({
    mutationFn: (id: string) => usersApi.deleteUser(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rbac", "users"] });
      toast.success(
        locale === "id" ? "Akun dihapus" : "Account deleted",
        locale === "id" ? "Akun pengguna berhasil dihapus." : "User account removed.",
      );
    },
    onError: (err) => {
      toast.error(
        locale === "id" ? "Gagal menghapus akun" : "Unable to delete account",
        getFriendlyError(err, locale),
      );
    },
  });

  const deleteRoleMutation = useMutation({
    mutationFn: (id: string) => usersApi.deleteRole(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rbac", "roles"] });
      setSelectedRoleId(null);
      toast.success(
        locale === "id" ? "Peran dihapus" : "Role deleted",
        locale === "id" ? "Peran berhasil dihapus." : "Role removed.",
      );
    },
    onError: (err) => {
      toast.error(
        locale === "id" ? "Gagal menghapus peran" : "Unable to delete role",
        getFriendlyError(err, locale),
      );
    },
  });

  useErrorToast(
    usersQuery.error ?? rolesQuery.error,
    t("users.loadFailed"),
  );

  if (usersQuery.isLoading || rolesQuery.isLoading) {
    return <LoadingState label={t("users.loading")} />;
  }

  if (usersQuery.isError || rolesQuery.isError) {
    return (
      <UnavailableState
        title={t("users.loadFailed")}
        onRetry={() => {
          void usersQuery.refetch();
          void rolesQuery.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
            {t("users.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {t("users.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div
            role="tablist"
            aria-label={locale === "id" ? "Tampilan hak akses" : "Access control views"}
            className="inline-flex rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "users"}
              onClick={() => setActiveTab("users")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150",
                activeTab === "users"
                  ? "bg-[var(--navy)] text-white"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
              )}
            >
              <UsersIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("users.tabUsers")} ({users.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "roles"}
              onClick={() => setActiveTab("roles")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150",
                activeTab === "roles"
                  ? "bg-[var(--navy)] text-white"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
              )}
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("users.tabRoles")} ({roles.length})</span>
            </button>
          </div>

          {canCreate && activeTab === "users" && (
            <Button
              onClick={() => {
                setEditingUser(null);
                setUserDrawerOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("users.newUser")}</span>
            </Button>
          )}

          {canCreate && activeTab === "roles" && (
            <Button
              onClick={() => {
                setCreatingRole(true);
                setSelectedRoleId(null);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("users.newRole")}</span>
            </Button>
          )}
        </div>
      </div>

      {activeTab === "users" && (
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-card)] px-5 py-4">
            <div className="relative w-full max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("users.searchPlaceholder")}
                className="ll-input pl-9"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label={locale === "id" ? "Filter berdasarkan peran" : "Filter by role"}
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="ll-input w-auto min-w-[160px]"
              >
                <option value="">{t("users.allRoles")}</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--surface-sand)]/55 text-[11px] font-semibold tracking-wide text-[var(--ink-secondary)] uppercase">
                  <th className="px-5 py-3">{t("users.colUser")}</th>
                  <th className="px-4 py-3">{t("users.colRole")}</th>
                  <th className="px-4 py-3">{t("users.colScope")}</th>
                  <th className="px-4 py-3">{t("users.colStatus")}</th>
                  <th className="px-4 py-3">{t("users.colLastLogin")}</th>
                  {(canEdit || canDelete) && (
                    <th className="px-5 py-3 text-right">{t("users.colActions")}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-card)]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canEdit || canDelete ? 6 : 5}
                      className="px-5 py-10 text-center text-sm text-[var(--ink-secondary)]"
                    >
                      {t("users.noMatch")}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelf = currentUser.id !== "" && u.id === currentUser.id;
                    const siteScopes = u.allowed_site_ids ?? [];
                    const gateScopes = u.allowed_gate_types ?? [];
                    const isUnrestricted =
                      u.role_code === "super_admin" ||
                      (siteScopes.length === 0 && gateScopes.length === 0);

                    return (
                      <tr
                        key={u.id}
                        className="transition-colors hover:bg-[var(--surface-sand)]/35"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--navy)]/10 text-xs font-bold text-[var(--navy)] dark:bg-white/10 dark:text-[var(--gold)]">
                              {(u.full_name || u.username).slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
                                <span className="truncate">{u.full_name}</span>
                                {isSelf && (
                                  <span className="rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--amber)]">
                                    {locale === "id" ? "Anda" : "You"}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-[var(--ink-secondary)]">@{u.username}</div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold",
                              u.role_code === "super_admin"
                                ? "bg-[var(--navy)] text-white"
                                : "bg-[var(--surface-sand)] text-[var(--ink-primary)]",
                            )}
                          >
                            {u.role_code === "super_admin" && (
                              <ShieldCheck className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                            )}
                            <span>{u.role_name}</span>
                          </span>
                        </td>

                        <td className="px-4 py-3.5">
                          {isUnrestricted ? (
                            <span className="text-xs text-[var(--ink-secondary)]">
                              {t("shell.allLocations")} · {t("shell.allGates")}
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {siteScopes.length === 0 ? (
                                <span className="rounded-md border border-[var(--border-card)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]">
                                  {t("shell.allLocations")}
                                </span>
                              ) : (
                                siteScopes.map((code) => (
                                  <span
                                    key={code}
                                    className="rounded-md bg-[var(--sky-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--sky)]"
                                  >
                                    {siteNameByCode.get(code) ?? code}
                                  </span>
                                ))
                              )}
                              {gateScopes.length === 0 ? (
                                <span className="rounded-md border border-[var(--border-card)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]">
                                  {t("shell.allGates")}
                                </span>
                              ) : (
                                gateScopes.map((gt) => (
                                  <span
                                    key={gt}
                                    className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--amber)]"
                                  >
                                    {formatGateLabel(gt, locale)}
                                  </span>
                                ))
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                              u.is_active
                                ? "bg-[var(--emerald-soft)] text-[var(--emerald)]"
                                : "bg-[var(--crimson-soft)] text-[var(--crimson)]",
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                u.is_active ? "bg-[var(--emerald)]" : "bg-[var(--crimson)]",
                              )}
                            />
                            {u.is_active ? t("status.active") : t("status.inactive")}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-xs text-[var(--ink-secondary)] tabular-nums">
                          {formatLastLogin(u.last_login_at, locale, t("users.never"))}
                        </td>

                        {(canEdit || canDelete) && (
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingUser(u);
                                      setUserDrawerOpen(true);
                                    }}
                                    title={locale === "id" ? "Ubah akun & akses" : "Edit account & access"}
                                    aria-label={
                                      locale === "id" ? `Ubah ${u.username}` : `Edit ${u.username}`
                                    }
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setResetTarget(u)}
                                    title={t("users.resetPassword")}
                                    aria-label={
                                      locale === "id"
                                        ? `Reset kata sandi untuk ${u.username}`
                                        : `Reset password for ${u.username}`
                                    }
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
                                  >
                                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </>
                              )}
                              {canDelete && !isSelf && (
                                <button
                                  type="button"
                                  disabled={deleteUserMutation.isPending}
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        locale === "id"
                                          ? `Hapus pengguna "${u.username}"? Tindakan ini tidak dapat dibatalkan.`
                                          : `Delete user "${u.username}"? This action cannot be undone.`,
                                      )
                                    ) {
                                      deleteUserMutation.mutate(u.id);
                                    }
                                  }}
                                  title={t("users.deleteUser")}
                                  aria-label={
                                    locale === "id" ? `Hapus ${u.username}` : `Delete ${u.username}`
                                  }
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === "roles" && (
        <div className="grid gap-5 lg:grid-cols-[290px_1fr]">
          <Card className="h-fit p-3">
            <div className="px-2 pb-2 text-xs font-semibold text-[var(--ink-secondary)]">
              {locale === "id" ? "Daftar Peran" : "Roles"}
            </div>
            <div className="space-y-1.5">
              {roles.map((role) => {
                const isSelected = !creatingRole && selectedRoleId === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => {
                      setCreatingRole(false);
                      setSelectedRoleId(role.id);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition-[transform,background-color,border-color] duration-150 active:scale-[0.98]",
                      isSelected
                        ? "border-[var(--navy)] bg-[var(--navy)] text-white"
                        : "border-transparent bg-transparent text-[var(--ink-primary)] hover:bg-[var(--surface-sand)]",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold">
                        <span className="truncate">{role.name}</span>
                        {role.is_system && (
                          <Lock
                            className={cn(
                              "h-3 w-3 shrink-0",
                              isSelected ? "text-[var(--gold)]" : "text-[var(--ink-muted)]",
                            )}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div
                        className={cn(
                          "mt-0.5 text-[11px]",
                          isSelected ? "text-slate-300" : "text-[var(--ink-secondary)]",
                        )}
                      >
                        {role.permissions.length} {locale === "id" ? "izin" : "permissions"}
                        {role.is_system ? (locale === "id" ? " · Bawaan" : " · Default") : ""}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <RoleMatrixEditor
            role={creatingRole ? null : roles.find((r) => r.id === selectedRoleId) ?? null}
            isCreating={creatingRole}
            canEdit={creatingRole ? canCreate : canEdit}
            canDelete={canDelete}
            onSaved={(saved) => {
              queryClient.invalidateQueries({ queryKey: ["rbac", "roles"] });
              queryClient.invalidateQueries({ queryKey: ["rbac", "users"] });
              setCreatingRole(false);
              setSelectedRoleId(saved.id);
              toast.success(
                locale === "id" ? "Peran disimpan" : "Role saved",
                saved.name,
              );
            }}
            onCancelCreate={() => {
              setCreatingRole(false);
              if (roles[0]) setSelectedRoleId(roles[0].id);
            }}
            onDelete={(role) => {
              if (
                window.confirm(
                  locale === "id" ? `Hapus peran "${role.name}"?` : `Delete role "${role.name}"?`,
                )
              ) {
                deleteRoleMutation.mutate(role.id);
              }
            }}
          />
        </div>
      )}

      <UserFormDrawer
        open={userDrawerOpen}
        user={editingUser}
        roles={roles}
        sites={sites}
        onClose={() => setUserDrawerOpen(false)}
        onSaved={(savedUser) => {
          queryClient.invalidateQueries({ queryKey: ["rbac", "users"] });
          setUserDrawerOpen(false);
          toast.success(
            editingUser
              ? locale === "id"
                ? "Akun diperbarui"
                : "Account updated"
              : locale === "id"
                ? "Akun dibuat"
                : "Account created",
            `@${savedUser.username}`,
          );
        }}
      />

      {resetTarget && (
        <ResetPasswordModal
          user={resetTarget}
          onClose={() => setResetTarget(null)}
          onReset={() => {
            const username = resetTarget.username;
            setResetTarget(null);
            toast.success(
              locale === "id" ? "Kata sandi direset" : "Password reset",
              `@${username}`,
            );
          }}
        />
      )}
    </div>
  );
}

interface RoleMatrixEditorProps {
  role: RoleRecord | null;
  isCreating: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onSaved: (role: RoleRecord) => void;
  onCancelCreate: () => void;
  onDelete: (role: RoleRecord) => void;
}

function RoleMatrixEditor({
  role,
  isCreating,
  canEdit,
  canDelete,
  onSaved,
  onCancelCreate,
  onDelete,
}: RoleMatrixEditorProps) {
  const { t, locale } = useI18n();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isCreating) {
      setCode("");
      setName("");
      setDescription("");
      setSelectedPerms(new Set([PERMISSIONS.DASHBOARD_VIEW, PERMISSIONS.LIVE_MONITOR_VIEW]));
    } else if (role) {
      setCode(role.code);
      setName(role.name);
      setDescription(role.description);
      setSelectedPerms(new Set(role.permissions));
    }
  }, [role, isCreating]);

  if (!isCreating && !role) {
    return (
      <Card className="flex min-h-[300px] items-center justify-center text-sm text-[var(--ink-secondary)]">
        {locale === "id"
          ? "Pilih peran di sebelah kiri untuk melihat atau mengubah izinnya."
          : "Select a role on the left to view or edit its permissions."}
      </Card>
    );
  }

  const isLockedSuperAdmin = !isCreating && role?.code === "super_admin";
  const readOnly = !canEdit || isLockedSuperAdmin;

  function togglePerm(perm: string) {
    if (readOnly) return;
    setSelectedPerms((prev) => {
      const next = new Set(prev);
      if (next.has(perm)) {
        next.delete(perm);
      } else {
        next.add(perm);
      }
      return next;
    });
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (readOnly) return;
    setSubmitting(true);
    try {
      const permissions = Array.from(selectedPerms);
      const saved = isCreating
        ? await usersApi.createRole({
            code: code.trim().toLowerCase(),
            name: name.trim(),
            description: description.trim(),
            permissions,
          })
        : await usersApi.updateRole(role!.id, {
            name: name.trim(),
            description: description.trim(),
            permissions,
          });
      onSaved(saved);
    } catch (err) {
      toast.error(
        locale === "id" ? "Gagal menyimpan peran" : "Unable to save role",
        getFriendlyError(err, locale),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSave} className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--ink-primary)]">
              {isCreating ? t("users.createRoleTitle") : role?.name}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              {isLockedSuperAdmin
                ? locale === "id"
                  ? "Super Admin memiliki akses penuh ke seluruh halaman dan tidak dapat diubah."
                  : "Super Admin has full access to every page and cannot be modified."
                : locale === "id"
                  ? "Pilih halaman dan tindakan yang dapat diakses oleh peran ini."
                  : "Choose which pages and actions this role can access."}
            </p>
          </div>
          {!isCreating && role && !role.is_system && canDelete && (
            <button
              type="button"
              onClick={() => onDelete(role)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--crimson)]/30 bg-[var(--crimson-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--crimson)] transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.97]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{locale === "id" ? "Hapus Peran" : "Delete Role"}</span>
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {isCreating && (
            <div>
              <label htmlFor="role-code" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                {locale === "id" ? "ID Peran" : "Role ID"}
              </label>
              <input
                id="role-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                placeholder={locale === "id" ? "mis. pengawas_parkir" : "e.g. parking_supervisor"}
                className="ll-input font-mono text-xs"
              />
            </div>
          )}
          <div>
            <label htmlFor="role-name" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              {locale === "id" ? "Nama Tampilan" : "Display Name"}
            </label>
            <input
              id="role-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              disabled={readOnly}
              placeholder={locale === "id" ? "mis. Pengawas Parkir" : "e.g. Parking Supervisor"}
              className="ll-input"
            />
          </div>
          <div className={isCreating ? "sm:col-span-2" : ""}>
            <label htmlFor="role-desc" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              {locale === "id" ? "Deskripsi" : "Description"}
            </label>
            <input
              id="role-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={readOnly}
              placeholder={
                locale === "id"
                  ? "Ringkasan singkat tanggung jawab"
                  : "Brief summary of responsibilities"
              }
              className="ll-input"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[var(--border-card)]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-card)] bg-[var(--surface-sand)]/60 text-[11px] font-semibold tracking-wide text-[var(--ink-secondary)] uppercase">
                <th className="px-4 py-3">{locale === "id" ? "Halaman" : "Page"}</th>
                <th className="px-3 py-3 text-center">{locale === "id" ? "Lihat" : "View"}</th>
                <th className="px-3 py-3 text-center">{locale === "id" ? "Buat" : "Create"}</th>
                <th className="px-3 py-3 text-center">{locale === "id" ? "Ubah" : "Edit"}</th>
                <th className="px-3 py-3 text-center">{locale === "id" ? "Hapus" : "Delete"}</th>
                <th className="px-3 py-3 text-center">{locale === "id" ? "Khusus" : "Special"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-card)]">
              {PERMISSION_MATRIX.map((row) => {
                const modName = locale === "id" ? row.moduleId : row.module;
                const modDesc = locale === "id" ? row.descriptionId : row.description;
                const extraLabel = row.extra
                  ? locale === "id"
                    ? row.extra.labelId
                    : row.extra.label
                  : "";
                return (
                  <tr key={row.module} className="hover:bg-[var(--surface-sand)]/25">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[var(--ink-primary)]">{modName}</div>
                      <div className="text-[11px] text-[var(--ink-secondary)]">{modDesc}</div>
                    </td>
                    {(["view", "create", "edit", "delete"] as const).map((col) => {
                      const perm = row[col];
                      return (
                        <td key={col} className="px-3 py-3 text-center">
                          {perm ? (
                            <MatrixCheckbox
                              checked={selectedPerms.has(perm)}
                              disabled={readOnly}
                              label={`${modName} ${col}`}
                              onChange={() => togglePerm(perm)}
                            />
                          ) : (
                            <span className="text-xs text-[var(--ink-muted)]">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-3 text-center">
                      {row.extra ? (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--ink-primary)]">
                          <MatrixCheckbox
                            checked={selectedPerms.has(row.extra.perm)}
                            disabled={readOnly}
                            label={`${modName} ${extraLabel}`}
                            onChange={() => togglePerm(row.extra!.perm)}
                          />
                          <span>{extraLabel}</span>
                        </label>
                      ) : (
                        <span className="text-xs text-[var(--ink-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!readOnly && (
          <div className="flex justify-end gap-2.5 pt-1">
            {isCreating && (
              <Button type="button" variant="secondary" onClick={onCancelCreate}>
                {t("common.cancel")}
              </Button>
            )}
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isCreating ? t("users.createRoleBtn") : t("users.savePermissions")}</span>
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

function MatrixCheckbox({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "inline-flex h-5 w-5 items-center justify-center rounded-md border transition-[transform,background-color,border-color] duration-150 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-60",
        checked
          ? "border-[var(--navy)] bg-[var(--navy)] text-white"
          : "border-[var(--border-strong)] bg-[var(--surface-input)] text-transparent hover:border-[var(--gold)]",
      )}
    >
      <Check className="h-3.5 w-3.5 stroke-[2.75]" aria-hidden="true" />
    </button>
  );
}

interface UserFormDrawerProps {
  open: boolean;
  user: AuthUser | null;
  roles: RoleRecord[];
  sites: { id: string; code: string; name: string }[];
  onClose: () => void;
  onSaved: (user: AuthUser) => void;
}

function UserFormDrawer({ open, user, roles, sites, onClose, onSaved }: UserFormDrawerProps) {
  const { t, locale } = useI18n();
  const isEdit = Boolean(user);
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [allSites, setAllSites] = useState(true);
  const [selectedSiteCodes, setSelectedSiteCodes] = useState<string[]>([]);
  const [allGates, setAllGates] = useState(true);
  const [selectedGateTypes, setSelectedGateTypes] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (user) {
      setUsername(user.username);
      setFullName(user.full_name);
      setPassword("");
      setRoleId(user.role_id);
      setIsActive(user.is_active);
      const userSites = user.allowed_site_ids ?? [];
      const userGates = user.allowed_gate_types ?? [];
      setAllSites(userSites.length === 0);
      setSelectedSiteCodes(userSites);
      setAllGates(userGates.length === 0);
      setSelectedGateTypes(userGates);
    } else {
      setUsername("");
      setFullName("");
      setPassword("");
      const defaultRole = roles.find((r) => r.code === "operator") ?? roles[0];
      setRoleId(defaultRole?.id ?? "");
      setIsActive(true);
      setAllSites(true);
      setSelectedSiteCodes([]);
      setAllGates(true);
      setSelectedGateTypes([]);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, user, roles, onClose]);

  if (!open) return null;

  const selectedRole = roles.find((r) => r.id === roleId);
  const isSuperAdminRole = selectedRole?.code === "super_admin";

  function toggleSite(code: string) {
    setSelectedSiteCodes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  }

  function toggleGate(gate: string) {
    setSelectedGateTypes((prev) =>
      prev.includes(gate) ? prev.filter((item) => item !== gate) : [...prev, gate],
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!allSites && selectedSiteCodes.length === 0) {
      toast.error(
        locale === "id" ? "Lokasi belum dipilih" : "Select a location",
        locale === "id"
          ? "Pilih minimal satu lokasi atau kembalikan ke Semua Lokasi."
          : "Select at least one location or switch back to All Locations.",
      );
      return;
    }
    if (!allGates && selectedGateTypes.length === 0) {
      toast.error(
        locale === "id" ? "Jenis gerbang belum dipilih" : "Select a gate type",
        locale === "id"
          ? "Pilih minimal satu jenis gerbang atau kembalikan ke Semua Gerbang."
          : "Select at least one gate type or switch back to All Gates.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const allowedSiteIds = isSuperAdminRole || allSites ? [] : selectedSiteCodes;
      const allowedGateTypes = isSuperAdminRole || allGates ? [] : selectedGateTypes;
      const saved = isEdit
        ? await usersApi.updateUser(user!.id, {
            full_name: fullName.trim(),
            role_id: roleId,
            allowed_site_ids: allowedSiteIds,
            allowed_gate_types: allowedGateTypes,
            is_active: isActive,
          })
        : await usersApi.createUser({
            username: username.trim(),
            full_name: fullName.trim(),
            password,
            role_id: roleId,
            allowed_site_ids: allowedSiteIds,
            allowed_gate_types: allowedGateTypes,
            is_active: isActive,
          });
      onSaved(saved);
    } catch (err) {
      toast.error(
        locale === "id" ? "Gagal menyimpan akun" : "Unable to save account",
        getFriendlyError(err, locale),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="flex h-full w-full max-w-[460px] flex-col border-l border-[var(--border-card)] bg-[var(--surface-card)] shadow-2xl"
        style={{ animation: "drawerSlideInRight 260ms var(--ease-drawer) both" }}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-card)] px-6 py-4">
          <div>
            <h2 id="user-drawer-title" className="text-base font-bold text-[var(--ink-primary)]">
              {isEdit
                ? t("users.editUserTitle", { username: user?.username ?? "" })
                : t("users.createUserTitle")}
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">{t("users.drawerSubtitle")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={locale === "id" ? "Tutup panel" : "Close drawer"}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto px-6 py-5">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="u-fullname" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                  {locale === "id" ? "Nama Lengkap" : "Full Name"}
                </label>
                <input
                  id="u-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  placeholder={locale === "id" ? "mis. Budi Santoso" : "e.g. Budi Santoso"}
                  className="ll-input"
                />
              </div>
              <div>
                <label htmlFor="u-username" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                  {locale === "id" ? "Nama Pengguna" : "Username"}
                </label>
                <input
                  id="u-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  disabled={isEdit}
                  placeholder={locale === "id" ? "mis. op_motor_podomoro" : "e.g. op_motor_podomoro"}
                  className="ll-input disabled:opacity-60"
                />
              </div>
            </div>

            {!isEdit && (
              <div>
                <label htmlFor="u-password" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                  {locale === "id" ? "Kata Sandi Awal" : "Initial Password"}
                </label>
                <input
                  id="u-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  placeholder={locale === "id" ? "Minimal 8 karakter" : "Minimum 8 characters"}
                  className="ll-input"
                />
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="u-role" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                  {locale === "id" ? "Peran" : "Assigned Role"}
                </label>
                <select
                  id="u-role"
                  value={roleId}
                  onChange={(e) => setRoleId(e.target.value)}
                  required
                  className="ll-input"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                  {locale === "id" ? "Status Akun" : "Account Status"}
                </span>
                <button
                  type="button"
                  onClick={() => setIsActive((prev) => !prev)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                    isActive
                      ? "border-[var(--emerald)]/35 bg-[var(--emerald-soft)] text-[var(--emerald)]"
                      : "border-[var(--crimson)]/35 bg-[var(--crimson-soft)] text-[var(--crimson)]",
                  )}
                >
                  <span>{isActive ? t("status.active") : t("status.inactive")}</span>
                  <span className="text-[11px] opacity-80">
                    {locale === "id" ? "Klik untuk ubah" : "Click to toggle"}
                  </span>
                </button>
              </div>
            </div>

            <div className="border-t border-[var(--border-card)] pt-4">
              <div className="text-xs font-bold text-[var(--ink-primary)]">
                {locale === "id" ? "Batasan Akses Data" : "Data Access Limits"}
              </div>
              {isSuperAdminRole ? (
                <p className="mt-2 rounded-xl bg-[var(--surface-sand)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]">
                  {locale === "id"
                    ? "Akun Super Admin selalu dapat mengakses seluruh lokasi dan jenis gerbang."
                    : "Super Admin accounts always have access to all locations and gate types."}
                </p>
              ) : (
                <div className="mt-3 space-y-4">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--ink-primary)]">
                        {t("users.allowedLocations")}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAllSites((prev) => {
                            const next = !prev;
                            if (next) setSelectedSiteCodes([]);
                            return next;
                          });
                        }}
                        className="text-xs font-semibold text-[var(--navy)] underline-offset-2 hover:underline dark:text-[var(--gold)]"
                      >
                        {allSites
                          ? locale === "id"
                            ? "Batasi lokasi tertentu"
                            : "Restrict to specific locations"
                          : locale === "id"
                            ? "Izinkan semua lokasi"
                            : "Allow all locations"}
                      </button>
                    </div>
                    {allSites ? (
                      <div className="mt-2 rounded-xl border border-dashed border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                        {locale === "id"
                          ? `Semua lokasi dapat diakses (${sites.length} terdaftar)`
                          : `All locations visible (${sites.length} registered)`}
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {sites.map((site) => {
                          const checked = selectedSiteCodes.includes(site.code);
                          return (
                            <button
                              key={site.id}
                              type="button"
                              onClick={() => toggleSite(site.code)}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-[transform,background-color,border-color] duration-150 active:scale-[0.97]",
                                checked
                                  ? "border-[var(--navy)] bg-[var(--navy)] text-white"
                                  : "border-[var(--border-card)] bg-[var(--surface-input)] text-[var(--ink-primary)] hover:border-[var(--gold)]",
                              )}
                            >
                              {checked && <Check className="h-3 w-3 text-[var(--gold)]" aria-hidden="true" />}
                              <span>{site.name}</span>
                            </button>
                          );
                        })}
                        {sites.length === 0 && (
                          <span className="text-xs text-[var(--ink-muted)]">
                            {locale === "id"
                              ? "Belum ada lokasi terdaftar."
                              : "No locations registered yet."}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--ink-primary)]">
                        {t("users.allowedGates")}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAllGates((prev) => {
                            const next = !prev;
                            if (next) setSelectedGateTypes([]);
                            return next;
                          });
                        }}
                        className="text-xs font-semibold text-[var(--navy)] underline-offset-2 hover:underline dark:text-[var(--gold)]"
                      >
                        {allGates
                          ? locale === "id"
                            ? "Batasi jenis gerbang"
                            : "Restrict by gate type"
                          : locale === "id"
                            ? "Izinkan semua jenis gerbang"
                            : "Allow all gate types"}
                      </button>
                    </div>
                    {allGates ? (
                      <div className="mt-2 rounded-xl border border-dashed border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                        {locale === "id"
                          ? "Semua jenis gerbang dapat diakses (Roda 4, Motor, Campuran)"
                          : "All gate types visible (Four Wheeler, Motorcycle, Mixed)"}
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {GATE_TYPE_OPTIONS.map((opt) => {
                          const checked = selectedGateTypes.includes(opt.value);
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => toggleGate(opt.value)}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-[transform,background-color,border-color] duration-150 active:scale-[0.97]",
                                checked
                                  ? "border-[var(--navy)] bg-[var(--navy)] text-white"
                                  : "border-[var(--border-card)] bg-[var(--surface-input)] text-[var(--ink-primary)] hover:border-[var(--gold)]",
                              )}
                            >
                              {checked && <Check className="h-3 w-3 text-[var(--gold)]" aria-hidden="true" />}
                              <span>{locale === "id" ? opt.labelId : opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-[var(--surface-sand)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {locale === "id" ? "Ringkasan akses: " : "Access summary: "}
                    </span>
                    {allSites
                      ? t("shell.allLocations")
                      : locale === "id"
                        ? `${selectedSiteCodes.length} lokasi dipilih`
                        : `${selectedSiteCodes.length} selected location(s)`}{" "}
                    ·{" "}
                    {allGates
                      ? t("shell.allGates")
                      : selectedGateTypes.map((code) => formatGateLabel(code, locale)).join(", ") ||
                        (locale === "id" ? "Belum dipilih" : "None selected")}
                    {locale === "id"
                      ? ". Berlaku di Dashboard, Live Monitor, Riwayat, laporan, dan pembaruan langsung."
                      : ". Applies to Dashboard, Live Monitor, Events, reports, and live updates."}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-auto flex justify-end gap-2.5 border-t border-[var(--border-card)] pt-4">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {isEdit
                  ? t("common.saveChanges")
                  : locale === "id"
                    ? "Buat Akun"
                    : "Create Account"}
              </span>
            </Button>
          </div>
        </form>
      </aside>
    </div>
  );
}

function ResetPasswordModal({
  user,
  onClose,
  onReset,
}: {
  user: AuthUser;
  onClose: () => void;
  onReset: () => void;
}) {
  const { t, locale } = useI18n();
  const [newPassword, setNewPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error(
        t("users.resetPassword"),
        locale === "id"
          ? "Kata sandi minimal terdiri atas 8 karakter."
          : "Password must be at least 8 characters.",
      );
      return;
    }
    setSubmitting(true);
    try {
      await usersApi.resetUserPassword(user.id, newPassword);
      onReset();
    } catch (err) {
      toast.error(
        locale === "id" ? "Gagal mereset kata sandi" : "Unable to reset password",
        getFriendlyError(err, locale),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-pw-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-[var(--border-card)] bg-[var(--surface-card)] p-6 shadow-2xl"
        style={{ animation: "surfaceEnter 180ms var(--ease-out-expo) both" }}
      >
        <h2 id="reset-pw-title" className="text-base font-bold text-[var(--ink-primary)]">
          {t("users.resetPassword")}
        </h2>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          {locale === "id" ? (
            <>
              Tetapkan kata sandi baru untuk <span className="font-semibold">@{user.username}</span>.
            </>
          ) : (
            <>
              Set a new password for <span className="font-semibold">@{user.username}</span>.
            </>
          )}
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="rp-new" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              {locale === "id" ? "Kata Sandi Baru" : "New Password"}
            </label>
            <input
              id="rp-new"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              autoFocus
              placeholder={locale === "id" ? "Minimal 8 karakter" : "Minimum 8 characters"}
              className="ll-input"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={submitting || newPassword.length < 8}>
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>{t("users.resetPassword")}</span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
