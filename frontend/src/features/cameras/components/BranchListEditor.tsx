import { GitBranch, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { CountingBranch, CountingZone } from "../../../types/domain";

export const BRANCH_COLORS = [
  "#10b981", // Emerald (Visitor)
  "#a855f7", // Violet (Ojol)
  "#06b6d4", // Cyan
  "#f97316", // Orange
  "#ec4899", // Pink
  "#3b82f6", // Blue
] as const;

const MAX_BRANCHES = 6;

interface BranchListEditorProps {
  countingZone: CountingZone;
  onChangeZone: (next: CountingZone) => void;
}

function slugifyBranchId(label: string, fallbackIndex: number): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || `branch_${fallbackIndex + 1}`;
}

function makeUniqueId(base: string, existing: CountingBranch[], skipIndex: number): string {
  const taken = new Set(
    existing.filter((_, idx) => idx !== skipIndex).map((item) => item.id.toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  let suffix = 2;
  while (taken.has(`${base}_${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export function BranchListEditor({ countingZone, onChangeZone }: BranchListEditorProps) {
  const branches = countingZone.branches ?? [];

  function setBranches(next: CountingBranch[]) {
    onChangeZone({
      ...countingZone,
      branches: next.length > 0 ? next : undefined,
      direction_mode: next.length > 0 ? "in" : countingZone.direction_mode,
    });
  }

  function applyMotorcyclePreset() {
    setBranches([
      {
        id: "visitor",
        label: "Visitor",
        color: BRANCH_COLORS[0],
        line: [
          { x: 0.14, y: 0.68 },
          { x: 0.48, y: 0.68 },
        ],
      },
      {
        id: "ojol",
        label: "Ojol",
        color: BRANCH_COLORS[1],
        line: [
          { x: 0.54, y: 0.68 },
          { x: 0.88, y: 0.68 },
        ],
      },
    ]);
  }

  function addBranch() {
    if (branches.length >= MAX_BRANCHES) {
      return;
    }
    const idx = branches.length;
    const color = BRANCH_COLORS[idx % BRANCH_COLORS.length] ?? "#10b981";
    const label = idx === 0 ? "Visitor" : idx === 1 ? "Ojol" : `Lane ${idx + 1}`;
    const id = makeUniqueId(slugifyBranchId(label, idx), branches, -1);
    const yPos = Math.min(0.86, 0.62 + (idx % 3) * 0.09);
    const xStart = idx % 2 === 0 ? 0.14 : 0.52;
    const xEnd = idx % 2 === 0 ? 0.46 : 0.86;
    setBranches([
      ...branches,
      {
        id,
        label,
        color,
        line: [
          { x: xStart, y: yPos },
          { x: xEnd, y: yPos },
        ],
      },
    ]);
  }

  function updateBranchLabel(index: number, nextLabel: string) {
    const next = branches.map((branch, idx) => {
      if (idx !== index) {
        return branch;
      }
      const nextId = makeUniqueId(slugifyBranchId(nextLabel, idx), branches, idx);
      return { ...branch, label: nextLabel, id: nextId };
    });
    setBranches(next);
  }

  function cycleBranchColor(index: number) {
    const next = branches.map((branch, idx) => {
      if (idx !== index) {
        return branch;
      }
      const currentIdx = BRANCH_COLORS.indexOf(branch.color as (typeof BRANCH_COLORS)[number]);
      const nextColor = BRANCH_COLORS[(currentIdx + 1) % BRANCH_COLORS.length] ?? "#10b981";
      return { ...branch, color: nextColor };
    });
    setBranches(next);
  }

  function removeBranch(index: number) {
    setBranches(branches.filter((_, idx) => idx !== index));
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <GitBranch className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
          <span className="text-xs font-bold text-[var(--ink-primary)]">
            Multi-Branch Split
          </span>
        </div>
        {branches.length > 0 && (
          <button
            type="button"
            onClick={() => setBranches([])}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            2-Line Mode
          </button>
        )}
      </div>

      {branches.length === 0 ? (
        <div className="space-y-2">
          <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
            Using standard 2-line gate. Split 1 shared entry (<strong className="text-[var(--ink-primary)]">IN 1</strong>) into labeled destination lanes to count categories separately.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={applyMotorcyclePreset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)]"
            >
              <GitBranch className="h-3 w-3 text-[var(--emerald)]" aria-hidden="true" />
              Visitor + Ojol Preset
            </button>
            <button
              type="button"
              onClick={addBranch}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Add Branch
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] text-[var(--ink-secondary)]">
            Vehicles arm at <strong className="text-[var(--ink-primary)]">IN 1</strong> and count once on their first crossed branch.
          </p>
          <div className="space-y-1.5">
            {branches.map((branch, idx) => (
              <div
                key={`${branch.id}-${idx}`}
                className="flex items-center gap-2 rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1.5"
              >
                <button
                  type="button"
                  title="Change branch color"
                  aria-label={`Change color for ${branch.label}`}
                  onClick={() => cycleBranchColor(idx)}
                  className="h-4 w-4 shrink-0 rounded-full border-2 border-white shadow-xs transition-transform hover:scale-110"
                  style={{ backgroundColor: branch.color }}
                />
                <input
                  type="text"
                  aria-label={`Branch ${idx + 1} label`}
                  value={branch.label}
                  onChange={(e) => updateBranchLabel(idx, e.target.value)}
                  placeholder={`Lane ${idx + 1}`}
                  maxLength={32}
                  className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-[var(--ink-primary)] focus:outline-none"
                />
                <span className="hidden font-mono text-[10px] text-[var(--ink-muted)] sm:inline">
                  {branch.id}
                </span>
                <button
                  type="button"
                  aria-label={`Remove branch ${branch.label}`}
                  onClick={() => removeBranch(idx)}
                  className="rounded-md p-1 text-[var(--ink-muted)] transition-colors hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          {branches.length < MAX_BRANCHES && (
            <button
              type="button"
              onClick={addBranch}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[var(--border-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--navy)] hover:text-[var(--ink-primary)]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Add Branch ({branches.length}/{MAX_BRANCHES})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
