"use client";

import { Monitor, Minus, Plus, Smartphone, Tablet } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils";
import { useEditorStore } from "@/stores/editor-store";
import type { ColumnSpan, EditorBlock, ResponsiveColumnLayout } from "@/types/template";

type RowColumnManagerProps = {
  block: EditorBlock;
};

type BreakpointKey = "desktop" | "tablet" | "mobile";

const BREAKPOINTS: Array<{
  key: BreakpointKey;
  label: string;
  hint: string;
  icon: typeof Monitor;
}> = [
  { key: "desktop", label: "Desktop", hint: "1200px and up", icon: Monitor },
  { key: "tablet", label: "Tablet", hint: "Up to 900px", icon: Tablet },
  { key: "mobile", label: "Mobile", hint: "Up to 600px", icon: Smartphone },
];

const COLUMN_PRESETS: { label: string; spans: ColumnSpan[] }[] = [
  { label: "1", spans: [12] },
  { label: "1:1", spans: [6, 6] },
  { label: "1:2", spans: [4, 8] },
  { label: "2:1", spans: [8, 4] },
  { label: "1:1:1", spans: [4, 4, 4] },
  { label: "1:1:1:1", spans: [3, 3, 3, 3] },
];

function spanToPercent(span: ColumnSpan): string {
  return `${Math.round((span / 12) * 100)}%`;
}

function createEvenSpans(count: number): ColumnSpan[] {
  const safeCount = Math.max(1, count);
  const base = Math.floor(12 / safeCount);
  const remainder = 12 - base * safeCount;

  return Array.from({ length: safeCount }, (_, index) =>
    Math.max(1, Math.min(12, base + (index < remainder ? 1 : 0))) as ColumnSpan,
  );
}

function getBreakpointSpans(
  layout: ResponsiveColumnLayout | null | undefined,
  breakpoint: BreakpointKey,
  columnCount: number,
): ColumnSpan[] {
  const source =
    breakpoint === "desktop"
      ? layout?.desktop
      : breakpoint === "tablet"
        ? layout?.tablet ?? layout?.desktop
        : layout?.mobile ?? layout?.tablet ?? layout?.desktop;

  if (source?.length === columnCount) {
    return source;
  }

  return createEvenSpans(columnCount);
}

function buildLayoutWithBreakpoint(
  layout: ResponsiveColumnLayout | null | undefined,
  breakpoint: BreakpointKey,
  spans: ColumnSpan[],
  columnCount: number,
): ResponsiveColumnLayout {
  const desktop = getBreakpointSpans(layout, "desktop", columnCount);
  const tablet = getBreakpointSpans(layout, "tablet", columnCount);
  const mobile = getBreakpointSpans(layout, "mobile", columnCount);

  return {
    desktop: breakpoint === "desktop" ? spans : desktop,
    tablet: breakpoint === "tablet" ? spans : tablet,
    mobile: breakpoint === "mobile" ? spans : mobile,
  };
}

function rebalanceSpans(
  spans: ColumnSpan[],
  index: number,
  direction: 1 | -1,
): ColumnSpan[] | null {
  const next = [...spans];
  const current = next[index];
  if (current === undefined) return null;

  if (direction === 1) {
    if (current >= 12) return null;
    let donorIndex = -1;
    for (let spanIndex = next.length - 1; spanIndex >= 0; spanIndex -= 1) {
      if (spanIndex !== index && next[spanIndex] > 1) {
        donorIndex = spanIndex;
        break;
      }
    }
    if (donorIndex === -1) return null;
    next[index] = (current + 1) as ColumnSpan;
    next[donorIndex] = (next[donorIndex] - 1) as ColumnSpan;
    return next;
  }

  if (current <= 1) return null;
  const receiverIndex = next.findIndex((_, spanIndex) => spanIndex !== index);
  if (receiverIndex === -1) return null;
  next[index] = (current - 1) as ColumnSpan;
  next[receiverIndex] = (next[receiverIndex] + 1) as ColumnSpan;
  return next;
}

export function RowColumnManager({ block }: RowColumnManagerProps) {
  const addColumnToRow = useEditorStore((state) => state.addColumnToRow);
  const removeColumnFromRow = useEditorStore((state) => state.removeColumnFromRow);
  const updateColumnLayout = useEditorStore((state) => state.updateColumnLayout);
  const [activeBreakpoint, setActiveBreakpoint] = useState<BreakpointKey>("desktop");

  const children = block.children ?? [];
  const columnCount = children.length;
  const activeSpans = getBreakpointSpans(
    block.columnLayout,
    activeBreakpoint,
    columnCount,
  );

  if (block.type !== "row") return null;

  const handlePreset = (preset: typeof COLUMN_PRESETS[number]) => {
    const targetCount = preset.spans.length;

    if (targetCount > columnCount) {
      for (let index = 0; index < targetCount - columnCount; index += 1) {
        addColumnToRow(block.id);
      }
    } else if (targetCount < columnCount) {
      for (let index = columnCount - 1; index >= targetCount; index -= 1) {
        removeColumnFromRow(block.id, index);
      }
    }

    updateColumnLayout(
      block.id,
      buildLayoutWithBreakpoint(
        block.columnLayout,
        activeBreakpoint,
        preset.spans,
        targetCount,
      ),
    );
  };

  const handleAddColumn = () => {
    if (columnCount >= 6) return;
    addColumnToRow(block.id);
  };

  const handleRemoveColumn = (index: number) => {
    if (columnCount <= 1) return;
    removeColumnFromRow(block.id, index);
  };

  const handleAdjustSpan = (index: number, direction: 1 | -1) => {
    const nextSpans = rebalanceSpans(activeSpans, index, direction);
    if (!nextSpans) return;

    updateColumnLayout(
      block.id,
      buildLayoutWithBreakpoint(
        block.columnLayout,
        activeBreakpoint,
        nextSpans,
        columnCount,
      ),
    );
  };

  return (
    <div className="grid gap-4">
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2">
        <div className="grid grid-cols-3 gap-1.5">
          {BREAKPOINTS.map((breakpoint) => {
            const Icon = breakpoint.icon;
            const active = breakpoint.key === activeBreakpoint;

            return (
              <button
                key={breakpoint.key}
                type="button"
                onClick={() => setActiveBreakpoint(breakpoint.key)}
                className={cn(
                  "rounded-2xl border px-3 py-2.5 text-left transition",
                  active
                    ? "border-slate-900 bg-white text-slate-950 shadow-sm"
                    : "border-transparent text-slate-500 hover:border-slate-200 hover:bg-white/70 hover:text-slate-800",
                )}
              >
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4" />
                  <span className="text-sm font-semibold">{breakpoint.label}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{breakpoint.hint}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-[0_18px_40px_-34px_rgba(15,23,42,0.35)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
              {activeBreakpoint} preview
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-950">
              Adjust widths for this breakpoint
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-medium text-slate-600">
            12-column grid
          </span>
        </div>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex min-h-16 items-stretch gap-2">
            {activeSpans.map((span, index) => (
              <div
                key={`${activeBreakpoint}-${index}`}
                className="flex min-w-[40px] flex-col justify-between rounded-xl bg-white px-2 py-2 shadow-[inset_0_0_0_1px_rgba(226,232,240,0.9)]"
                style={{ width: `${(span / 12) * 100}%` }}
              >
                <span className="text-[11px] font-semibold text-slate-500">
                  Col {index + 1}
                </span>
                <span className="text-sm font-semibold text-slate-900">
                  {spanToPercent(span)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-medium text-muted-foreground">
          Quick layouts for {activeBreakpoint}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {COLUMN_PRESETS.map((preset) => {
            const isActive =
              preset.spans.length === columnCount &&
              preset.spans.every((span, index) => activeSpans[index] === span);

            return (
              <button
                key={`${activeBreakpoint}-${preset.label}`}
                type="button"
                onClick={() => handlePreset(preset)}
                className={cn(
                  "flex h-8 items-center gap-0.5 rounded-lg border px-2 text-[11px] font-medium transition-colors",
                  isActive
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-white text-muted-foreground hover:border-primary/30 hover:bg-slate-50",
                )}
              >
                {preset.spans.map((span, index) => (
                  <div
                    key={`${preset.label}-${index}`}
                    className={cn(
                      "h-4 rounded-sm",
                      isActive ? "bg-primary/30" : "bg-slate-200",
                    )}
                    style={{ width: `${Math.max(8, span * 3)}px` }}
                  />
                ))}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-medium text-muted-foreground">
            Columns ({columnCount})
          </p>
          <button
            type="button"
            onClick={handleAddColumn}
            disabled={columnCount >= 6}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-slate-50 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            title="Add column"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid gap-2">
          {children.map((child, index) => {
            const span = activeSpans[index] ?? 12;

            return (
              <div
                key={child.id}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-3 shadow-[0_12px_24px_-24px_rgba(15,23,42,0.45)]"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      Column {index + 1}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {span}/12 width · {spanToPercent(span)} · {child.children?.length ?? 0} blocks
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleAdjustSpan(index, -1)}
                      disabled={span <= 1 || columnCount <= 1}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
                      title="Make narrower"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdjustSpan(index, 1)}
                      disabled={span >= 12 || columnCount <= 1}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
                      title="Make wider"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveColumn(index)}
                      disabled={columnCount <= 1}
                      className="ml-1 flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-35"
                      title="Remove column"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-12 gap-1">
                  {Array.from({ length: 12 }, (_, gridIndex) => (
                    <div
                      key={gridIndex}
                      className={cn(
                        "h-2 rounded-full transition",
                        gridIndex < span ? "bg-slate-900" : "bg-slate-200",
                      )}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
