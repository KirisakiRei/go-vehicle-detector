import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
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
import { ApiError } from "../../../api/client";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ErrorBanner, LoadingState } from "../../../components/ui/States";
import { cn } from "../../../lib/cn";
import { useAuth } from "../../auth/AuthGate";
import { type AuthUser, PERMISSIONS } from "../../auth/authTypes";
import { sitesApi } from "../../sites/api/sitesApi";
import { type RoleRecord, usersApi } from "../api/usersApi";

type ActiveTab = "users" | "roles";

interface MatrixModuleRow {
  module: string;
  description: string;
  view?: string;
  create?: string;
  edit?: string;
  delete?: string;
  extra?: { label: string; perm: string };
}

const PERMISSION_MATRIX: MatrixModuleRow[] = [
  {
    module: "Dashboard",
    description: "KPI counters, hourly charts, and site summaries",
    view: PERMISSIONS.DASHBOARD_VIEW,
  },
  {
    module: "Live Monitor",
    description: "Multi-view CCTV wall, WebRTC streams, and real-time drawer",
    view: PERMISSIONS.LIVE_MONITOR_VIEW,
  },
  {
    module: "Events & Audit",
    description: "Crossing history, snapshot preview, and CSV/Excel reports",
    view: PERMISSIONS.EVENTS_VIEW,
    extra: { label: "Export", perm: PERMISSIONS.EVENTS_EXPORT },
  },
  {
    module: "Cameras",
    description: "Camera registry, ONVIF discovery, and virtual line calibration",
    view: PERMISSIONS.CAMERAS_VIEW,
    create: PERMISSIONS.CAMERAS_CREATE,
    edit: PERMISSIONS.CAMERAS_EDIT,
    delete: PERMISSIONS.CAMERAS_DELETE,
  },
  {
    module: "Locations",
    description: "Mall areas, zones, and parking locations",
    view: PERMISSIONS.SITES_VIEW,
    create: PERMISSIONS.SITES_CREATE,
    edit: PERMISSIONS.SITES_EDIT,
    delete: PERMISSIONS.SITES_DELETE,
  },
  {
    module: "System Health",
    description: "CPU, RAM, disk, GPU telemetry, and worker heartbeats",
    view: PERMISSIONS.SYSTEM_VIEW,
  },
  {
    module: "Video Lab",
    description: "Offline MP4 upload, calibration replay, and evaluation runs",
    view: PERMISSIONS.VIDEO_LAB_VIEW,
    create: PERMISSIONS.VIDEO_LAB_CREATE,
    delete: PERMISSIONS.VIDEO_LAB_DELETE,
  },
  {
    module: "Users & Roles",
    description: "Access control, role matrix, and site/gate scope assignments",
    view: PERMISSIONS.USERS_VIEW,
    create: PERMISSIONS.USERS_CREATE,
    edit: PERMISSIONS.USERS_EDIT,
    delete: PERMISSIONS.USERS_DELETE,
  },
];

const GATE_TYPE_OPTIONS = [
  { value: "four_wheeler", label: "Four Wheeler (R4+)" },
  { value: "motorcycle", label: "Motorcycle (R2)" },
  { value: "mixed", label: "Mixed Lane" },
] as const;

function formatGateLabel(code: string): string {
  if (code === "four_wheeler") return "Four Wheeler";
  if (code === "motorcycle") return "Motorcycle";
  if (code === "mixed") return "Mixed";
  return code;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return "Never";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "Never";
  return dt.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function UsersPage() {
  const queryClient = useQueryClient();
  const { can, user: currentUser } = useAuth();
  const canCreate = can(PERMISSIONS.USERS_CREATE);
  const canEdit = can(PERMISSIONS.USERS_EDIT);
  const canDelete = can(PERMISSIONS.USERS_DELETE);

  const [activeTab, setActiveTab] = useState<ActiveTab>("users");
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);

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
      setFeedback({ kind: "success", text: "User account removed." });
    },
    onError: (err) => {
      setFeedback({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Failed to remove user.",
      });
    },
  });

  const deleteRoleMutation = useMutation({
    mutationFn: (id: string) => usersApi.deleteRole(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rbac", "roles"] });
      setSelectedRoleId(null);
      setFeedback({ kind: "success", text: "Role removed." });
    },
    onError: (err) => {
      setFeedback({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Failed to remove role.",
      });
    },
  });

  if (usersQuery.isLoading || rolesQuery.isLoading) {
    return <LoadingState label="Loading access control registry..." />;
  }

  if (usersQuery.isError || rolesQuery.isError) {
    return (
      <ErrorBanner
        message="Unable to load users and roles from backend-system."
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
            Access Control
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Manage operator accounts, per-page permission matrices, and site or gate visibility scope.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div
            role="tablist"
            aria-label="Access control views"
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
              <span>Users ({users.length})</span>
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
              <span>Roles ({roles.length})</span>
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
              <span>New User</span>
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
              <span>New Role</span>
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn(
            "flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium",
            feedback.kind === "success"
              ? "border-[var(--emerald)]/30 bg-[var(--emerald-soft)] text-[var(--emerald)]"
              : "border-[var(--crimson)]/30 bg-[var(--crimson-soft)] text-[var(--crimson)]",
          )}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="rounded-lg p-1 opacity-75 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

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
                placeholder="Search name, username, or role..."
                className="ll-input pl-9"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="ll-input w-auto min-w-[160px]"
              >
                <option value="">All Roles</option>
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
                  <th className="px-5 py-3">Operator</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Visibility Scope</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Login</th>
                  {(canEdit || canDelete) && <th className="px-5 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-card)]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canEdit || canDelete ? 6 : 5}
                      className="px-5 py-10 text-center text-sm text-[var(--ink-secondary)]"
                    >
                      No accounts match the current filter.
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
                                    You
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
                              All Locations · All Gates
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {siteScopes.length === 0 ? (
                                <span className="rounded-md border border-[var(--border-card)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]">
                                  All Locations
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
                                  All Gates
                                </span>
                              ) : (
                                gateScopes.map((gt) => (
                                  <span
                                    key={gt}
                                    className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--amber)]"
                                  >
                                    {formatGateLabel(gt)}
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
                            {u.is_active ? "Active" : "Suspended"}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-xs text-[var(--ink-secondary)] tabular-nums">
                          {formatDateTime(u.last_login_at)}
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
                                    title="Edit user & scope"
                                    aria-label={`Edit ${u.username}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setResetTarget(u)}
                                    title="Reset password"
                                    aria-label={`Reset password for ${u.username}`}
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
                                        `Delete user "${u.username}"? This action cannot be undone.`,
                                      )
                                    ) {
                                      deleteUserMutation.mutate(u.id);
                                    }
                                  }}
                                  title="Delete user"
                                  aria-label={`Delete ${u.username}`}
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
              Defined Roles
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
                        {role.permissions.length} permissions · {role.code}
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
              setFeedback({
                kind: "success",
                text: `Role "${saved.name}" saved.`,
              });
            }}
            onCancelCreate={() => {
              setCreatingRole(false);
              if (roles[0]) setSelectedRoleId(roles[0].id);
            }}
            onDelete={(role) => {
              if (window.confirm(`Delete role "${role.name}"?`)) {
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
          setFeedback({
            kind: "success",
            text: editingUser
              ? `Updated account "${savedUser.username}".`
              : `Created account "${savedUser.username}".`,
          });
        }}
      />

      {resetTarget && (
        <ResetPasswordModal
          user={resetTarget}
          onClose={() => setResetTarget(null)}
          onReset={() => {
            setResetTarget(null);
            setFeedback({
              kind: "success",
              text: `Password reset for "${resetTarget.username}".`,
            });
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
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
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
        Select a role on the left to inspect or edit its permission matrix.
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
    setError(null);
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
      setError(err instanceof ApiError ? err.message : "Unable to save role.");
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
              {isCreating ? "Create Custom Role" : role?.name}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              {isLockedSuperAdmin
                ? "Super Admin is a protected system role with full access across all modules."
                : "Configure exact View, Create, Edit, and Delete permissions per control-room module."}
            </p>
          </div>
          {!isCreating && role && !role.is_system && canDelete && (
            <button
              type="button"
              onClick={() => onDelete(role)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--crimson)]/30 bg-[var(--crimson-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--crimson)] transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.97]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Role</span>
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {isCreating && (
            <div>
              <label htmlFor="role-code" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                Role Code
              </label>
              <input
                id="role-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                placeholder="e.g. parking_supervisor"
                className="ll-input font-mono text-xs"
              />
            </div>
          )}
          <div>
            <label htmlFor="role-name" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              Display Name
            </label>
            <input
              id="role-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              disabled={readOnly}
              placeholder="e.g. Parking Supervisor"
              className="ll-input"
            />
          </div>
          <div className={isCreating ? "sm:col-span-2" : ""}>
            <label htmlFor="role-desc" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              Description
            </label>
            <input
              id="role-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={readOnly}
              placeholder="Brief summary of responsibilities"
              className="ll-input"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[var(--border-card)]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-card)] bg-[var(--surface-sand)]/60 text-[11px] font-semibold tracking-wide text-[var(--ink-secondary)] uppercase">
                <th className="px-4 py-3">Module</th>
                <th className="px-3 py-3 text-center">View</th>
                <th className="px-3 py-3 text-center">Create</th>
                <th className="px-3 py-3 text-center">Edit</th>
                <th className="px-3 py-3 text-center">Delete</th>
                <th className="px-3 py-3 text-center">Special</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-card)]">
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.module} className="hover:bg-[var(--surface-sand)]/25">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[var(--ink-primary)]">{row.module}</div>
                    <div className="text-[11px] text-[var(--ink-secondary)]">{row.description}</div>
                  </td>
                  {(["view", "create", "edit", "delete"] as const).map((col) => {
                    const perm = row[col];
                    return (
                      <td key={col} className="px-3 py-3 text-center">
                        {perm ? (
                          <MatrixCheckbox
                            checked={selectedPerms.has(perm)}
                            disabled={readOnly}
                            label={`${row.module} ${col}`}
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
                          label={`${row.module} ${row.extra.label}`}
                          onChange={() => togglePerm(row.extra!.perm)}
                        />
                        <span>{row.extra.label}</span>
                      </label>
                    ) : (
                      <span className="text-xs text-[var(--ink-muted)]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--crimson)]/30 bg-[var(--crimson-soft)] px-3.5 py-2.5 text-xs text-[var(--crimson)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {!readOnly && (
          <div className="flex justify-end gap-2.5 pt-1">
            {isCreating && (
              <Button type="button" variant="secondary" onClick={onCancelCreate}>
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isCreating ? "Create Role" : "Save Permissions"}</span>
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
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
    setError(null);

    if (!allSites && selectedSiteCodes.length === 0) {
      setError("Select at least one location or switch Location Scope back to All Locations.");
      return;
    }
    if (!allGates && selectedGateTypes.length === 0) {
      setError("Select at least one gate type or switch Gate Scope back to All Gates.");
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
      setError(err instanceof ApiError ? err.message : "Failed to save user.");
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
              {isEdit ? `Edit ${user?.username}` : "Create User Account"}
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Assign a role and restrict visible sites or parking gate types.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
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
                  Full Name
                </label>
                <input
                  id="u-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  placeholder="e.g. Budi Santoso"
                  className="ll-input"
                />
              </div>
              <div>
                <label htmlFor="u-username" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                  Username
                </label>
                <input
                  id="u-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  disabled={isEdit}
                  placeholder="e.g. op_motor_podomoro"
                  className="ll-input disabled:opacity-60"
                />
              </div>
            </div>

            {!isEdit && (
              <div>
                <label htmlFor="u-password" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                  Initial Password
                </label>
                <input
                  id="u-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  placeholder="Minimum 8 characters"
                  className="ll-input"
                />
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="u-role" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
                  Assigned Role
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
                  Account Status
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
                  <span>{isActive ? "Active" : "Suspended"}</span>
                  <span className="text-[11px] opacity-80">Click to toggle</span>
                </button>
              </div>
            </div>

            <div className="border-t border-[var(--border-card)] pt-4">
              <div className="text-xs font-bold text-[var(--ink-primary)]">
                Visibility Scope (Location &amp; Gate Isolation)
              </div>
              {isSuperAdminRole ? (
                <p className="mt-2 rounded-xl bg-[var(--surface-sand)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]">
                  Super Admin accounts always have unrestricted visibility across all locations and gate types.
                </p>
              ) : (
                <div className="mt-3 space-y-4">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--ink-primary)]">
                        Allowed Locations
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
                        {allSites ? "Restrict to specific locations" : "Allow all locations"}
                      </button>
                    </div>
                    {allSites ? (
                      <div className="mt-2 rounded-xl border border-dashed border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                        All locations visible ({sites.length} registered)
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
                          <span className="text-xs text-[var(--ink-muted)]">No locations registered yet.</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--ink-primary)]">
                        Allowed Gate Types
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
                        {allGates ? "Restrict by gate type" : "Allow all gate types"}
                      </button>
                    </div>
                    {allGates ? (
                      <div className="mt-2 rounded-xl border border-dashed border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                        All gate types visible (Four Wheeler, Motorcycle, Mixed)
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
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-[var(--surface-sand)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    <span className="font-semibold text-[var(--ink-primary)]">Effective scope: </span>
                    {allSites ? "All locations" : `${selectedSiteCodes.length} selected location(s)`} ·{" "}
                    {allGates
                      ? "All gate types"
                      : selectedGateTypes.map(formatGateLabel).join(", ") || "None selected"}
                    . Enforced across Dashboard, Live Monitor, Events, Exports, and real-time SSE.
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[var(--crimson)]/30 bg-[var(--crimson-soft)] px-3.5 py-2.5 text-xs text-[var(--crimson)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="mt-auto flex justify-end gap-2.5 border-t border-[var(--border-card)] pt-4">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isEdit ? "Save Changes" : "Create Account"}</span>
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
  const [newPassword, setNewPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await usersApi.resetUserPassword(user.id, newPassword);
      onReset();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reset password.");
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
          Reset Password
        </h2>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Set a new password for <span className="font-semibold">@{user.username}</span>.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="rp-new" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              New Password
            </label>
            <input
              id="rp-new"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              autoFocus
              placeholder="Minimum 8 characters"
              className="ll-input"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--crimson)]/30 bg-[var(--crimson-soft)] px-3 py-2 text-xs text-[var(--crimson)]"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || newPassword.length < 8}>
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Reset Password</span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
