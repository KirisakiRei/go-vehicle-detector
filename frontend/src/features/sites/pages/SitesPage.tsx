import { AlertTriangle, Camera, MapPin, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { EmptyState, LoadingState, UnavailableState, useErrorToast } from "../../../components/ui/States";
import { toast } from "../../../components/ui/Toast";
import { getFriendlyError } from "../../../lib/errorMessage";
import { formatLocalDateTime } from "../../../lib/format";
import { useI18n } from "../../../lib/i18n";
import type { Camera as CameraItem, Site } from "../../../types/domain";
import { useAuth } from "../../auth/AuthGate";
import { PERMISSIONS } from "../../auth/authTypes";
import { useCameras } from "../../cameras/hooks/useCameras";
import { useCreateSite, useDeleteSite, useSites, useUpdateSite } from "../hooks/useSites";

const createSiteSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Location code must be at least 2 characters")
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens only"),
  name: z.string().trim().min(2, "Location name must be at least 2 characters").max(120),
  location: z.string().trim().max(255),
});

const updateSiteSchema = z.object({
  name: z.string().trim().min(2, "Location name must be at least 2 characters").max(120),
  location: z.string().trim().max(255),
});

function slugifySiteCode(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  return base ? `site-${base}` : "";
}

type SiteFormModalState = { mode: "create" } | { mode: "edit"; site: Site } | null;

export function SitesPage() {
  const { locale, t } = useI18n();
  const { can } = useAuth();
  const canCreate = can(PERMISSIONS.SITES_CREATE);
  const canEdit = can(PERMISSIONS.SITES_EDIT);
  const canDelete = can(PERMISSIONS.SITES_DELETE);
  const { data, isLoading, error, refetch } = useSites();
  const camerasQuery = useCameras({ per_page: 100 });
  const createSite = useCreateSite();
  const updateSite = useUpdateSite();
  const deleteSite = useDeleteSite();

  const [formModal, setFormModal] = useState<SiteFormModalState>(null);
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<Site | null>(null);

  const camerasBySite = useMemo(() => {
    const map = new Map<string, CameraItem[]>();
    for (const cam of camerasQuery.data?.items ?? []) {
      const list = map.get(cam.site_id) ?? [];
      list.push(cam);
      map.set(cam.site_id, list);
    }
    return map;
  }, [camerasQuery.data?.items]);

  useEffect(() => {
    if (!formModal && !deleteTarget) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFormModal(null);
        setDeleteTarget(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formModal, deleteTarget]);

  function openCreateModal() {
    setCode("");
    setCodeTouched(false);
    setName("");
    setLocation("");
    setFormModal({ mode: "create" });
  }

  function openEditModal(site: Site) {
    setCode(site.code);
    setCodeTouched(true);
    setName(site.name);
    setLocation(site.location);
    setFormModal({ mode: "edit", site });
  }

  function closeFormModal() {
    setFormModal(null);
  }

  function handleNameChange(nextName: string) {
    setName(nextName);
    if (formModal?.mode === "create" && !codeTouched) {
      setCode(slugifySiteCode(nextName));
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formModal) return;

    if (formModal.mode === "create") {
      const parsed = createSiteSchema.safeParse({ code, name, location });
      if (!parsed.success) {
        toast.error(
          locale === "id" ? "Data lokasi belum lengkap" : "Check location details",
          getFriendlyError(parsed.error.issues[0]?.message, locale),
        );
        return;
      }
      createSite.mutate(parsed.data, {
        onSuccess: (created) => {
          closeFormModal();
          toast.success(
            locale === "id" ? "Lokasi ditambahkan" : "Location added",
            created.name,
          );
        },
        onError: (err) => {
          toast.error(
            locale === "id" ? "Gagal menambah lokasi" : "Unable to add location",
            getFriendlyError(err, locale),
          );
        },
      });
      return;
    }

    const parsed = updateSiteSchema.safeParse({ name, location });
    if (!parsed.success) {
      toast.error(
        locale === "id" ? "Data lokasi belum lengkap" : "Check location details",
        getFriendlyError(parsed.error.issues[0]?.message, locale),
      );
      return;
    }
    updateSite.mutate(
      { id: formModal.site.code, payload: parsed.data },
      {
        onSuccess: (updated) => {
          closeFormModal();
          toast.success(
            locale === "id" ? "Lokasi diperbarui" : "Location updated",
            updated.name,
          );
        },
        onError: (err) => {
          toast.error(
            locale === "id" ? "Gagal memperbarui lokasi" : "Unable to update location",
            getFriendlyError(err, locale),
          );
        },
      },
    );
  }

  function openDeleteModal(site: Site) {
    setDeleteTarget(site);
  }

  useErrorToast(
    error,
    locale === "id" ? "Gagal memuat daftar lokasi" : "Unable to load locations",
  );

  const assignedCamerasForDelete = deleteTarget
    ? (camerasBySite.get(deleteTarget.code) ?? [])
    : [];
  const isSubmittingForm = createSite.isPending || updateSite.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
            {t("loc.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {t("loc.subtitle")}
          </p>
        </div>

        {canCreate && (
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
            {t("loc.addLocation")}
          </Button>
        )}
      </div>

      {isLoading && <LoadingState label={t("loc.loading")} />}
      {error && (
        <UnavailableState
          title={locale === "id" ? "Daftar lokasi belum tersedia" : "Locations unavailable"}
          onRetry={() => void refetch()}
        />
      )}

      {!isLoading && !error && (!data || data.items.length === 0) && (
        <EmptyState
          title={t("loc.emptyTitle")}
          description={t("loc.emptyDesc")}
          action={
            canCreate ? (
              <Button variant="gold" size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("loc.addLocation")}
              </Button>
            ) : undefined
          }
        />
      )}

      {!isLoading && !error && data && data.items.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((site) => {
            const assignedCameras = camerasBySite.get(site.code) ?? [];
            const camCount = assignedCameras.length;

            return (
              <Card key={site.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--navy)] text-[var(--gold)]">
                        <MapPin className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-[var(--ink-primary)]">
                          {site.name}
                        </h3>
                        <p className="truncate font-mono text-[11px] text-[var(--ink-muted)]">
                          {site.code}
                        </p>
                      </div>
                    </div>

                    {(canEdit || canDelete) && (
                      <div className="flex shrink-0 items-center gap-1">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(site)}
                            aria-label={`Edit ${site.name}`}
                            title="Edit location"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => openDeleteModal(site)}
                            aria-label={`Delete ${site.name}`}
                            title="Delete location"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
                    <span className="truncate">{site.location || t("loc.noAreaDetail")}</span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-card)] pt-3">
                  <Badge tone={camCount > 0 ? "gold" : "neutral"}>
                    <Camera className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {camCount} {camCount === 1 ? t("common.camera") : t("common.cameras")}
                    </span>
                  </Badge>
                  <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                    {formatLocalDateTime(site.created_at, locale)}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Site Modal */}
      {formModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="site-form-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={closeFormModal}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="site-form-modal-title"
                  className="text-base font-bold tracking-tight text-[var(--ink-primary)]"
                >
                  {formModal.mode === "create" ? t("loc.addLocation") : t("loc.editLocation")}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  {formModal.mode === "create" ? t("loc.createDesc") : t("loc.editDesc")}
                </p>
              </div>
              <button
                type="button"
                onClick={closeFormModal}
                aria-label={t("common.close")}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="site-name" className="ll-label">
                  {t("loc.nameLabel")}
                </label>
                <input
                  id="site-name"
                  autoFocus
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="Motorcycle Parking B1"
                  className="ll-input mt-1.5"
                />
              </div>

              <div>
                <label htmlFor="site-code" className="ll-label">
                  {t("loc.codeLabel")}
                </label>
                {formModal.mode === "edit" ? (
                  <p className="mt-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3.5 py-2 font-mono text-xs font-semibold text-[var(--ink-secondary)]">
                    {formModal.site.code}
                  </p>
                ) : (
                  <input
                    id="site-code"
                    value={code}
                    onChange={(e) => {
                      setCodeTouched(true);
                      setCode(e.target.value);
                    }}
                    placeholder="site-motorcycle-parking-b1"
                    className="ll-input mt-1.5 font-mono"
                  />
                )}
              </div>

              <div>
                <label htmlFor="site-location" className="ll-label">
                  {t("loc.areaLabel")}
                </label>
                <input
                  id="site-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Basement 1 · North Wing"
                  className="ll-input mt-1.5"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={closeFormModal}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={isSubmittingForm}>
                  {isSubmittingForm
                    ? t("common.saving")
                    : formModal.mode === "create"
                      ? t("loc.createLocation")
                      : t("common.saveChanges")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Site Confirmation / Guard Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-site-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {assignedCamerasForDelete.length > 0 ? (
              <>
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber)]">
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2
                      id="delete-site-title"
                      className="text-base font-bold text-[var(--ink-primary)]"
                    >
                      {t("loc.cannotDelete")}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {t("loc.cannotDeleteDesc", {
                        name: deleteTarget.name,
                        count: assignedCamerasForDelete.length,
                        cameras:
                          assignedCamerasForDelete.length === 1
                            ? t("common.camera")
                            : t("common.cameras"),
                      })}
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] p-3">
                  <p className="text-[10px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
                    {t("loc.assignedCameras")}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {assignedCamerasForDelete.slice(0, 4).map((cam) => (
                      <li
                        key={cam.camera_id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate font-semibold text-[var(--ink-primary)]">
                          {cam.name}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--ink-muted)]">
                          {cam.camera_id}
                        </span>
                      </li>
                    ))}
                    {assignedCamerasForDelete.length > 4 && (
                      <li className="text-[11px] font-medium text-[var(--ink-secondary)]">
                        +{assignedCamerasForDelete.length - 4} {t("common.cameras")}
                      </li>
                    )}
                  </ul>
                </div>

                <div className="mt-5 flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setDeleteTarget(null)}
                  >
                    {t("common.close")}
                  </Button>
                  <Link
                    to="/cameras"
                    className="inline-flex items-center justify-center rounded-xl bg-[var(--navy)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--navy-hover)]"
                  >
                    {t("loc.manageCameras")}
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--crimson-soft)] text-[var(--crimson)]">
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2
                      id="delete-site-title"
                      className="text-base font-bold text-[var(--ink-primary)]"
                    >
                      {t("loc.deleteConfirmTitle", { name: deleteTarget.name })}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {t("loc.deleteConfirmDesc", { code: deleteTarget.code })}
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setDeleteTarget(null)}
                  >
                    {t("common.cancel")}
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={deleteSite.isPending}
                    onClick={() => {
                      const targetName = deleteTarget.name;
                      deleteSite.mutate(deleteTarget.code, {
                        onSuccess: () => {
                          setDeleteTarget(null);
                          toast.success(
                            locale === "id" ? "Lokasi dihapus" : "Location deleted",
                            targetName,
                          );
                        },
                        onError: (err) => {
                          toast.error(
                            locale === "id" ? "Gagal menghapus lokasi" : "Unable to delete location",
                            getFriendlyError(err, locale),
                          );
                        },
                      });
                    }}
                  >
                    {deleteSite.isPending ? t("common.deleting") : t("loc.deleteLocation")}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
