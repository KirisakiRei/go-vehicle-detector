import { KeyRound, Loader2, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "../../components/ui/Toast";
import { getFriendlyError } from "../../lib/errorMessage";
import { useI18n } from "../../lib/i18n";
import { usersApi } from "../users/api/usersApi";

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export function ChangePasswordModal({ open, onClose }: ChangePasswordModalProps) {
  const { locale, t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (newPassword.length < 8) {
      toast.error(t("pw.title"), t("pw.minLengthError"));
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(t("pw.title"), t("pw.mismatchError"));
      return;
    }

    setSubmitting(true);
    try {
      await usersApi.changeOwnPassword(currentPassword, newPassword);
      toast.success(t("pw.title"), t("pw.updateSuccess"));
      onClose();
    } catch (err) {
      toast.error(t("pw.title"), getFriendlyError(err, locale, t("pw.updateFailed")));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-[var(--border-card)] bg-[var(--surface-card)] p-6 shadow-2xl"
        style={{ animation: "surfaceEnter 180ms var(--ease-out-expo) both" }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--surface-sand)] text-[var(--navy)]">
              <KeyRound className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="change-password-title" className="text-base font-bold text-[var(--ink-primary)]">
                {t("pw.title")}
              </h2>
              <p className="text-xs text-[var(--ink-secondary)]">{t("pw.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="cp-current" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              {t("pw.current")}
            </label>
            <input
              id="cp-current"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              required
              disabled={submitting}
              className="ll-input"
            />
          </div>

          <div>
            <label htmlFor="cp-new" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              {t("pw.new")}
            </label>
            <input
              id="cp-new"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              required
              minLength={8}
              disabled={submitting}
              className="ll-input"
            />
          </div>

          <div>
            <label htmlFor="cp-confirm" className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              {t("pw.confirm")}
            </label>
            <input
              id="cp-confirm"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
              minLength={8}
              disabled={submitting}
              className="ll-input"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-[transform,background-color] duration-150 hover:bg-[var(--surface-sand)] active:scale-[0.97]"
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              disabled={submitting || !currentPassword || !newPassword || !confirmPassword}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--navy)] px-4 py-2 text-xs font-semibold text-white transition-[transform,background-color,opacity] duration-150 hover:bg-[var(--navy-hover)] active:scale-[0.97] disabled:opacity-55"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>{submitting ? t("pw.updating") : t("pw.submit")}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
