import { ArrowLeftRight, GitBranch, Layers, Plus, Trash2 } from "lucide-react";
import { cn } from "../../../lib/cn";
import { useI18n } from "../../../lib/i18n";
import type { CountingBranch, CountingLane, CountingZone, Direction, DirectionMode } from "../../../types/domain";

export const BRANCH_COLORS = [
  "#10b981", // Emerald
  "#a855f7", // Violet
  "#f59e0b", // Amber
  "#06b6d4", // Cyan
  "#ec4899", // Pink
  "#3b82f6", // Blue
] as const;

const MAX_ITEMS = 6;

interface BranchListEditorProps {
  countingZone: CountingZone;
  onChangeZone: (next: CountingZone) => void;
}

type LayoutMode = "standard" | "split" | "lanes";

function slugifyId(label: string, prefix: string, fallbackIndex: number): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || `${prefix}_${fallbackIndex + 1}`;
}

function makeUniqueId<T extends { id: string }>(base: string, existing: T[], skipIndex: number): string {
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

function deriveLanesDirectionMode(lanes: CountingLane[], fallback?: DirectionMode): DirectionMode | undefined {
  if (lanes.length === 0) return fallback;
  const hasIn = lanes.some((l) => l.direction === "in");
  const hasOut = lanes.some((l) => l.direction === "out");
  if (hasIn && hasOut) return "both";
  return hasOut ? "out" : "in";
}

function createSeparateInOutPreset(): CountingLane[] {
  return [
    {
      id: "entry",
      label: "Entry",
      direction: "in",
      color: "#10b981",
      entry_line: [
        { x: 0.1, y: 0.42 },
        { x: 0.46, y: 0.42 },
      ],
      exit_line: [
        { x: 0.1, y: 0.7 },
        { x: 0.46, y: 0.7 },
      ],
    },
    {
      id: "exit",
      label: "Exit",
      direction: "out",
      color: "#f59e0b",
      entry_line: [
        { x: 0.54, y: 0.7 },
        { x: 0.9, y: 0.7 },
      ],
      exit_line: [
        { x: 0.54, y: 0.42 },
        { x: 0.9, y: 0.42 },
      ],
    },
  ];
}

function createMergePreset(): CountingLane[] {
  return [
    {
      id: "left_entry",
      label: "Left Entry",
      direction: "in",
      color: "#10b981",
      entry_line: [
        { x: 0.08, y: 0.36 },
        { x: 0.44, y: 0.36 },
      ],
      exit_line: [
        { x: 0.22, y: 0.71 },
        { x: 0.72, y: 0.71 },
      ],
    },
    {
      id: "right_entry",
      label: "Right Entry",
      direction: "in",
      color: "#a855f7",
      entry_line: [
        { x: 0.56, y: 0.36 },
        { x: 0.92, y: 0.36 },
      ],
      exit_line: [
        { x: 0.28, y: 0.75 },
        { x: 0.78, y: 0.75 },
      ],
    },
  ];
}

function createParallelPreset(): CountingLane[] {
  return [
    {
      id: "lane_1",
      label: "Lane 1",
      direction: "in",
      color: "#10b981",
      entry_line: [
        { x: 0.1, y: 0.4 },
        { x: 0.45, y: 0.4 },
      ],
      exit_line: [
        { x: 0.1, y: 0.72 },
        { x: 0.45, y: 0.72 },
      ],
    },
    {
      id: "lane_2",
      label: "Lane 2",
      direction: "in",
      color: "#06b6d4",
      entry_line: [
        { x: 0.55, y: 0.4 },
        { x: 0.9, y: 0.4 },
      ],
      exit_line: [
        { x: 0.55, y: 0.72 },
        { x: 0.9, y: 0.72 },
      ],
    },
  ];
}

function createMotorcycleSplitPreset(): CountingBranch[] {
  return [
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
  ];
}

export function BranchListEditor({ countingZone, onChangeZone }: BranchListEditorProps) {
  const { t } = useI18n();
  const branches = countingZone.branches ?? [];
  const lanes = countingZone.lanes ?? [];
  const activeMode: LayoutMode =
    lanes.length > 0 ? "lanes" : branches.length > 0 ? "split" : "standard";

  function setBranches(next: CountingBranch[]) {
    onChangeZone({
      ...countingZone,
      lanes: undefined,
      branches: next.length > 0 ? next : undefined,
      direction_mode: next.length > 0 ? "in" : countingZone.direction_mode,
    });
  }

  function setLanes(next: CountingLane[]) {
    onChangeZone({
      ...countingZone,
      branches: undefined,
      lanes: next.length > 0 ? next : undefined,
      direction_mode: deriveLanesDirectionMode(next, countingZone.direction_mode),
    });
  }

  function switchMode(mode: LayoutMode) {
    if (mode === activeMode) return;
    if (mode === "standard") {
      onChangeZone({
        ...countingZone,
        branches: undefined,
        lanes: undefined,
      });
    } else if (mode === "split") {
      setBranches(branches.length > 0 ? branches : createMotorcycleSplitPreset());
    } else {
      setLanes(lanes.length > 0 ? lanes : createSeparateInOutPreset());
    }
  }

  // --- Split (1 -> N) handlers ---
  function addBranch() {
    if (branches.length >= MAX_ITEMS) return;
    const idx = branches.length;
    const color = BRANCH_COLORS[idx % BRANCH_COLORS.length] ?? "#10b981";
    const label = idx === 0 ? "Visitor" : idx === 1 ? "Ojol" : `Lane ${idx + 1}`;
    const id = makeUniqueId(slugifyId(label, "branch", idx), branches, -1);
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
      if (idx !== index) return branch;
      const nextId = makeUniqueId(slugifyId(nextLabel, "branch", idx), branches, idx);
      return { ...branch, label: nextLabel, id: nextId };
    });
    setBranches(next);
  }

  function cycleBranchColor(index: number) {
    const next = branches.map((branch, idx) => {
      if (idx !== index) return branch;
      const currentIdx = BRANCH_COLORS.indexOf(branch.color as (typeof BRANCH_COLORS)[number]);
      const nextColor = BRANCH_COLORS[(currentIdx + 1) % BRANCH_COLORS.length] ?? "#10b981";
      return { ...branch, color: nextColor };
    });
    setBranches(next);
  }

  // --- Multi-Lane Pairs handlers ---
  function addLane() {
    if (lanes.length >= MAX_ITEMS) return;
    const idx = lanes.length;
    const direction: Direction = "in";
    const color = BRANCH_COLORS[idx % BRANCH_COLORS.length] ?? "#10b981";
    const label = `Lane ${idx + 1}`;
    const id = makeUniqueId(slugifyId(label, "lane", idx), lanes, -1);
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const xStart = col === 0 ? 0.1 : 0.54;
    const xEnd = col === 0 ? 0.45 : 0.9;
    const yEntry = Math.min(0.62, 0.34 + row * 0.12);
    const yExit = Math.min(0.88, yEntry + 0.24);
    setLanes([
      ...lanes,
      {
        id,
        label,
        direction,
        color,
        entry_line: [
          { x: xStart, y: yEntry },
          { x: xEnd, y: yEntry },
        ],
        exit_line: [
          { x: xStart, y: yExit },
          { x: xEnd, y: yExit },
        ],
      },
    ]);
  }

  function updateLaneLabel(index: number, nextLabel: string) {
    const next = lanes.map((lane, idx) => {
      if (idx !== index) return lane;
      const nextId = makeUniqueId(slugifyId(nextLabel, "lane", idx), lanes, idx);
      return { ...lane, label: nextLabel, id: nextId };
    });
    setLanes(next);
  }

  function toggleLaneDirection(index: number) {
    const next = lanes.map((lane, idx) => {
      if (idx !== index) return lane;
      const nextDir: Direction = lane.direction === "in" ? "out" : "in";
      const nextColor =
        lane.color === "#10b981" && nextDir === "out"
          ? "#f59e0b"
          : lane.color === "#f59e0b" && nextDir === "in"
            ? "#10b981"
            : lane.color;
      return { ...lane, direction: nextDir, color: nextColor };
    });
    setLanes(next);
  }

  function flipLaneLines(index: number) {
    const next = lanes.map((lane, idx) =>
      idx === index ? { ...lane, entry_line: lane.exit_line, exit_line: lane.entry_line } : lane,
    );
    setLanes(next);
  }

  function cycleLaneColor(index: number) {
    const next = lanes.map((lane, idx) => {
      if (idx !== index) return lane;
      const currentIdx = BRANCH_COLORS.indexOf(lane.color as (typeof BRANCH_COLORS)[number]);
      const nextColor = BRANCH_COLORS[(currentIdx + 1) % BRANCH_COLORS.length] ?? "#10b981";
      return { ...lane, color: nextColor };
    });
    setLanes(next);
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {activeMode === "lanes" ? (
            <Layers className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
          ) : (
            <GitBranch className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
          )}
          <span className="text-xs font-bold text-[var(--ink-primary)]">
            {t("cal.countingLines")}
          </span>
        </div>
      </div>

      {/* 3-Mode Selector */}
      <div
        role="group"
        aria-label="Counting line mode"
        className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] p-0.5 text-[11px] font-semibold"
      >
        {(
          [
            { id: "standard", label: t("cal.modeSingle") },
            { id: "split", label: t("cal.modeSplit") },
            { id: "lanes", label: t("cal.modeMulti") },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeMode === tab.id}
            onClick={() => switchMode(tab.id)}
            className={cn(
              "rounded-md px-2 py-1 transition-colors",
              activeMode === tab.id
                ? "bg-[var(--navy)] text-white"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeMode === "standard" && (
        <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
          {t("cal.singleDesc")}
        </p>
      )}

      {activeMode === "split" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-[var(--ink-secondary)]">
              {t("cal.splitDesc")}
            </p>
            <button
              type="button"
              onClick={() => setBranches(createMotorcycleSplitPreset())}
              className="shrink-0 text-[10px] font-semibold text-[var(--navy)] hover:underline dark:text-[var(--gold)]"
            >
              {t("cal.presetVisitorOjol")}
            </button>
          </div>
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
                  onClick={() => setBranches(branches.filter((_, i) => i !== idx))}
                  className="rounded-md p-1 text-[var(--ink-muted)] transition-colors hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          {branches.length < MAX_ITEMS && (
            <button
              type="button"
              onClick={addBranch}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[var(--border-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--navy)] hover:text-[var(--ink-primary)]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              {t("cal.addBranch")} ({branches.length}/{MAX_ITEMS})
            </button>
          )}
        </div>
      )}

      {activeMode === "lanes" && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setLanes(createSeparateInOutPreset())}
              className="rounded-md border border-[var(--border-card)] bg-[var(--surface-card)] px-2 py-1 text-[10px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)]"
            >
              {t("cal.presetEntryExit")}
            </button>
            <button
              type="button"
              onClick={() => setLanes(createMergePreset())}
              className="rounded-md border border-[var(--border-card)] bg-[var(--surface-card)] px-2 py-1 text-[10px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)]"
            >
              {t("cal.presetMerge")}
            </button>
            <button
              type="button"
              onClick={() => setLanes(createParallelPreset())}
              className="rounded-md border border-[var(--border-card)] bg-[var(--surface-card)] px-2 py-1 text-[10px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)]"
            >
              {t("cal.presetParallel")}
            </button>
          </div>

          <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
            {t("cal.multiDesc")}
          </p>

          <div className="space-y-1.5">
            {lanes.map((lane, idx) => (
              <div
                key={`${lane.id}-${idx}`}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] px-2 py-1.5"
              >
                <button
                  type="button"
                  title="Change lane color"
                  aria-label={`Change color for ${lane.label}`}
                  onClick={() => cycleLaneColor(idx)}
                  className="h-4 w-4 shrink-0 rounded-full border-2 border-white shadow-xs transition-transform hover:scale-110"
                  style={{ backgroundColor: lane.color }}
                />
                <input
                  type="text"
                  aria-label={`Lane ${idx + 1} label`}
                  value={lane.label}
                  onChange={(e) => updateLaneLabel(idx, e.target.value)}
                  placeholder={`Lane ${idx + 1}`}
                  maxLength={32}
                  className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-[var(--ink-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  title="Switch between IN and OUT"
                  aria-label={`Toggle direction for ${lane.label}`}
                  onClick={() => toggleLaneDirection(idx)}
                  className={cn(
                    "rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase transition-colors",
                    lane.direction === "in"
                      ? "bg-[var(--emerald-soft)] text-[var(--emerald)]"
                      : "bg-[var(--amber-soft)] text-[var(--amber)]",
                  )}
                >
                  {lane.direction}
                </button>
                <button
                  type="button"
                  title="Reverse arrow direction"
                  aria-label={`Flip lines for ${lane.label}`}
                  onClick={() => flipLaneLines(idx)}
                  className="rounded-md p-1 text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove lane ${lane.label}`}
                  onClick={() => setLanes(lanes.filter((_, i) => i !== idx))}
                  className="rounded-md p-1 text-[var(--ink-muted)] transition-colors hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          {lanes.length < MAX_ITEMS && (
            <button
              type="button"
              onClick={addLane}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[var(--border-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--navy)] hover:text-[var(--ink-primary)]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              {t("cal.addLane")} ({lanes.length}/{MAX_ITEMS})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
