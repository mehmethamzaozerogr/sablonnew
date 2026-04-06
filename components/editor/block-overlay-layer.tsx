"use client";

import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  GripVertical,
  Paintbrush,
  Search,
  SquareStack,
  Trash2,
} from "lucide-react";

import {
  getBlockDescription,
  getBlockLabel,
} from "@/lib/blocks/registry";
import { BlockIcon } from "@/components/editor/block-icon";
import {
  Menu,
  MenuAnchor,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
} from "@/components/ui/menu";
import type {
  BlockGeometry,
  BlockRect,
  CanvasSurfaceFeedback,
} from "@/components/editor/wysiwyg-canvas";
import type { BlockPreset, EditorBlock } from "@/types/template";
import { cn } from "@/lib/utils";

const CHROME_HEIGHT = 28;
const CHROME_GAP = 4;

type BlockOverlayLayerProps = {
  selectedBlockId: string | null;
  selectedBlock: EditorBlock | null;
  selectedRect: BlockRect | null;
  hoveredBlockId: string | null;
  hoveredBlock: EditorBlock | null;
  hoveredRect: BlockRect | null;
  isLibraryDragActive: boolean;
  isCanvasDragActive: boolean;
  activeDropIndex: number | null;
  isOver: boolean;
  isInlineEditing?: boolean;
  inlineEditRect?: BlockRect | null;
  inlineEditLabel?: string | null;
  blockRects?: BlockGeometry[];
  canvasFeedback?: CanvasSurfaceFeedback | null;
  spotlightBlockId?: string | null;
  spotlightKey?: number;
  customHtmlFieldTargetLabel?: string | null;
  quickInsertPresets?: BlockPreset[];
  recentQuickInsertTypes?: BlockPreset["type"][];
  onChooseCustomHtmlFieldType?: (
    choice: "text" | "dynamicText" | "variable" | "mixed",
  ) => void;
  contextMenu?: {
    blockId: string;
    blockLabel: string;
    x: number;
    y: number;
    canMoveUp: boolean;
    canMoveDown: boolean;
  } | null;
  onContextMenuOpenChange?: (open: boolean) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onQuickInsertAt?: (preset: BlockPreset, index: number) => void;
};

type OverlayRingProps = {
  rect: BlockRect;
  variant: "selected" | "hovered" | "spotlight";
};

type InsertionDropZoneConfig = {
  index: number;
  top: number;
  anchorLabel: string | null;
  placement: "above" | "below";
};

type QuickInsertGroup = {
  label: string;
  presets: BlockPreset[];
};

const LAYOUT_TYPES = new Set<BlockPreset["type"]>(["row", "container"]);
const CORE_TYPES = new Set<BlockPreset["type"]>([
  "hero",
  "richText",
  "cta",
  "divider",
  "spacer",
  "image",
]);
const DOCUMENT_TYPES = new Set<BlockPreset["type"]>([
  "address",
  "totals",
  "footer",
  "customHtml",
]);

function groupQuickInsertPresets(presets: BlockPreset[]): QuickInsertGroup[] {
  const layout: BlockPreset[] = [];
  const core: BlockPreset[] = [];
  const document: BlockPreset[] = [];

  for (const preset of presets) {
    if (LAYOUT_TYPES.has(preset.type)) {
      layout.push(preset);
      continue;
    }

    if (CORE_TYPES.has(preset.type)) {
      core.push(preset);
      continue;
    }

    if (DOCUMENT_TYPES.has(preset.type)) {
      document.push(preset);
      continue;
    }
  }

  return [
    { label: "Layout", presets: layout },
    { label: "Core", presets: core },
    { label: "Document", presets: document },
  ].filter((group) => group.presets.length > 0);
}

function OverlayRing({ rect, variant }: OverlayRingProps) {
  const ringClassName =
    variant === "selected"
      ? "border-primary/55 bg-primary/[0.045] shadow-[0_0_0_1px_rgba(124,58,237,0.18),0_0_0_6px_rgba(124,58,237,0.08)]"
      : variant === "spotlight"
        ? "border-emerald-400/75 bg-emerald-300/10 shadow-[0_0_0_1px_rgba(16,185,129,0.22),0_0_0_12px_rgba(16,185,129,0.12)] animate-pulse"
        : "border-sky-300/80 bg-sky-400/[0.045] shadow-[0_0_0_1px_rgba(125,211,252,0.28),0_10px_24px_-22px_rgba(14,165,233,0.45)]";

  return (
    <div
      className={cn(
        "motion-geometry pointer-events-none absolute rounded-[20px] border",
        ringClassName,
      )}
      style={{
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      }}
    />
  );
}

function InlineEditingBadge({
  rect,
  label,
}: {
  rect: BlockRect;
  label: string;
}) {
  const top = Math.max(12, rect.top - 64);
  const left = Math.max(20, rect.left + 16);

  return (
    <div
      className="pointer-events-none absolute z-30"
      style={{ top, left }}
    >
      <div className="motion-premium rounded-2xl border border-blue-200/90 bg-white/96 px-4 py-3 text-slate-900 shadow-[0_24px_48px_-30px_rgba(37,99,235,0.45)] backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[10px] font-semibold uppercase tracking-[0.08em] text-blue-700">
            T
          </span>
          <div>
            <p className="text-xs font-semibold text-blue-700">Editing Mode</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-950">
              {label}
            </p>
          </div>
        </div>
        <p className="mt-2 text-xs leading-5 text-slate-500">
          Press ESC to exit.
        </p>
      </div>
    </div>
  );
}

function BlockBadge({
  block,
  tone,
  hint,
}: {
  block: EditorBlock;
  tone: "selected" | "hovered";
  hint: string;
}) {
  const blockLabel = getBlockLabel(block.type, block.name);
  const blockDescription = getBlockDescription(block.type, block.name);

  return (
    <div
      className={cn(
        "motion-premium pointer-events-auto inline-flex min-w-0 max-w-[280px] items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-semibold shadow-[0_10px_30px_-22px_rgba(15,23,42,0.45)] backdrop-blur",
        tone === "selected"
          ? "border-primary/25 bg-white/96 text-slate-900"
          : "border-sky-200/80 bg-white/92 text-slate-700",
      )}
      title={blockDescription ? `${blockLabel} - ${blockDescription}` : blockLabel}
    >
      <span
        className={cn(
          "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
          tone === "selected"
            ? "bg-primary/10 text-primary"
            : "bg-sky-100 text-sky-700",
        )}
      >
        <GripVertical className="h-3.5 w-3.5" />
      </span>
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <BlockIcon type={block.type} className="h-3 w-3 shrink-0" />
        <span className="truncate">{blockLabel}</span>
      </span>
      <span
        className={cn(
          "shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em]",
          tone === "selected"
            ? "bg-primary/10 text-primary"
            : "bg-sky-50 text-sky-700",
        )}
      >
        {hint}
      </span>
    </div>
  );
}

function CanvasFeedbackBubble({
  feedback,
}: {
  feedback: CanvasSurfaceFeedback;
}) {
  return (
    <div className="pointer-events-none absolute right-5 top-5 z-20">
      <div className="motion-premium rounded-2xl border border-emerald-200 bg-white/96 px-4 py-3 text-sm font-medium text-slate-900 shadow-[0_18px_38px_-24px_rgba(15,23,42,0.42)] backdrop-blur animate-in fade-in slide-in-from-top-2 duration-150">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          <span>{feedback.message}</span>
        </div>
      </div>
    </div>
  );
}

function RailButton({
  title,
  variant,
  onClick,
  children,
}: {
  title: string;
  variant?: "danger";
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn(
        "motion-premium flex h-7 w-7 items-center justify-center rounded-xl hover:-translate-y-px",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
        variant === "danger"
          ? "text-slate-400 hover:bg-red-50 hover:text-red-500"
          : "text-slate-500 hover:bg-slate-100 hover:text-slate-950",
      )}
    >
      {children}
    </button>
  );
}

function BlockChrome({
  rect,
  block,
  onDuplicate,
  onRemove,
}: {
  rect: BlockRect;
  block: EditorBlock;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const chromeTop = Math.max(2, rect.top - CHROME_HEIGHT - CHROME_GAP);

  return (
    <div
      className="motion-premium pointer-events-none absolute left-0 right-0 flex items-center justify-between"
      style={{ top: chromeTop, paddingLeft: rect.left }}
    >
      <BlockBadge block={block} tone="selected" hint="Selected" />

      <div className="pointer-events-auto ml-2 flex shrink-0 items-center gap-2">
        <div
          className="motion-premium inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/96 px-3 py-1 text-[10px] font-semibold text-slate-500 shadow-[0_10px_30px_-22px_rgba(15,23,42,0.45)] backdrop-blur"
          title="Drag the handle on the left edge to move this block"
        >
          <GripVertical className="h-3.5 w-3.5 text-slate-400" />
          Drag to reorder
        </div>
        <div className="motion-premium flex items-center gap-0.5 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-[0_4px_16px_-4px_rgba(15,23,42,0.18)] backdrop-blur">
          <RailButton
            title="Duplicate"
            onClick={(event) => {
              event.stopPropagation();
              onDuplicate();
            }}
          >
            <Copy className="h-3.5 w-3.5" />
          </RailButton>
          <div className="mx-0.5 h-4 w-px bg-slate-200" />
          <RailButton
            title="Delete"
            variant="danger"
            onClick={(event) => {
              event.stopPropagation();
              onRemove();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </RailButton>
        </div>
      </div>
    </div>
  );
}

function CustomHtmlFieldComposerTrigger({
  rect,
  targetLabel,
  onChoose,
}: {
  rect: BlockRect;
  targetLabel: string;
  onChoose: (choice: "text" | "dynamicText" | "variable" | "mixed") => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const top = rect.top + 12;
  const left = Math.max(20, rect.left + 18);

  const options: Array<{
    id: "text" | "dynamicText" | "variable" | "mixed";
    label: string;
    description: string;
  }> = [
    {
      id: "text",
      label: "Text",
      description: "Add editable text content",
    },
    {
      id: "dynamicText",
      label: "Dynamic text",
      description: "Add content with fallback text",
    },
    {
      id: "variable",
      label: "Variable",
      description: "Insert a variable-only field",
    },
    {
      id: "mixed",
      label: "Mixed",
      description: "Combine text and variables",
    },
  ];

  return (
    <div
      className="pointer-events-auto absolute z-20"
      style={{ top, left }}
    >
      <div className="flex flex-col items-start gap-2">
        <div className="motion-premium rounded-full border border-primary/15 bg-white/95 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-[0_12px_28px_-24px_rgba(15,23,42,0.4)]">
          {targetLabel}
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen((current) => !current);
            }}
            className="motion-premium inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary px-4 py-2 text-xs font-semibold text-white shadow-[0_16px_32px_-24px_rgba(124,58,237,0.7)] hover:-translate-y-px hover:bg-primary/90"
          >
            <span className="text-sm leading-none">+</span>
            Add field here
          </button>

          {menuOpen ? (
            <div className="motion-premium absolute left-0 top-[calc(100%+10px)] w-[240px] rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_24px_52px_-28px_rgba(15,23,42,0.45)] animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="px-2 pb-2 pt-1">
                <p className="text-xs font-semibold text-slate-900">
                  Choose a field type
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Start with the kind of content you want to place here.
                </p>
              </div>
              <div className="grid gap-1">
                {options.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setMenuOpen(false);
                      onChoose(option.id);
                    }}
                    className="motion-premium rounded-2xl px-3 py-2.5 text-left hover:bg-slate-50"
                  >
                    <p className="text-sm font-medium text-slate-900">
                      {option.label}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {option.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function HoverChrome({
  rect,
  block,
}: {
  rect: BlockRect;
  block: EditorBlock;
}) {
  const chromeTop = Math.max(2, rect.top - CHROME_HEIGHT - CHROME_GAP);

  return (
    <div
      className="pointer-events-none absolute left-0 right-0 flex items-center"
      style={{ top: chromeTop, paddingLeft: rect.left }}
    >
      <BlockBadge block={block} tone="hovered" hint="Click to select" />
    </div>
  );
}

function BlockDragHandle({
  block,
  rect,
  emphasized,
}: {
  block: EditorBlock;
  rect: BlockRect;
  emphasized: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: block.id,
      data: {
        origin: "canvas",
        blockId: block.id,
      },
    });

  const handleTop = rect.top + Math.max(24, rect.height / 2 - 24);
  const handleLeft = Math.max(8, rect.left - 58);

  return (
    <button
      ref={setNodeRef}
      type="button"
      title={`Drag ${getBlockLabel(block.type, block.name)}`}
      aria-label={`Drag ${getBlockLabel(block.type, block.name)}`}
      className={cn(
        "motion-premium pointer-events-auto absolute z-20 flex h-12 w-12 items-center justify-center rounded-2xl border shadow-[0_18px_32px_-20px_rgba(15,23,42,0.45)] backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
        emphasized
          ? "border-primary/30 bg-white/96 text-primary"
          : "border-slate-200/90 bg-white/92 text-slate-500 hover:-translate-y-px hover:border-slate-300 hover:text-slate-900",
        isDragging && "cursor-grabbing opacity-80",
      )}
      style={{
        top: handleTop,
        left: handleLeft,
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
      }}
      onClick={(event) => event.stopPropagation()}
      {...listeners}
      {...attributes}
    >
      <GripVertical className="h-5 w-5" />
    </button>
  );
}

function buildInsertionZones(blockRects: BlockGeometry[]) {
  if (!blockRects.length) return [];

  const zones: InsertionDropZoneConfig[] = [];
  const first = blockRects[0];
  const last = blockRects[blockRects.length - 1];

  zones.push({
    index: 0,
    top: first.top,
    anchorLabel: first.name,
    placement: "above",
  });

  for (let index = 1; index < blockRects.length; index += 1) {
    const previous = blockRects[index - 1];
    const next = blockRects[index];
    zones.push({
      index,
      top: (previous.bottom + next.top) / 2,
      anchorLabel: previous.name,
      placement: "below",
    });
  }

  zones.push({
    index: blockRects.length,
    top: last.bottom,
    anchorLabel: last.name,
    placement: "below",
  });

  return zones;
}

function QuickInsertPopover({
  zone,
  presets,
  recentPresets,
  query,
  onQueryChange,
  onInsert,
}: {
  zone: InsertionDropZoneConfig;
  presets: BlockPreset[];
  recentPresets: BlockPreset[];
  query: string;
  onQueryChange: (value: string) => void;
  onInsert: (preset: BlockPreset) => void;
}) {
  const filteredPresets = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return presets;
    return presets.filter(
      (preset) =>
        preset.name.toLowerCase().includes(normalizedQuery) ||
        preset.description.toLowerCase().includes(normalizedQuery),
    );
  }, [presets, query]);

  const groups = useMemo(
    () => groupQuickInsertPresets(filteredPresets),
    [filteredPresets],
  );

  return (
    <div
      data-quick-insert-root
      className="motion-premium absolute left-1/2 z-30 w-[320px] -translate-x-1/2 animate-in fade-in zoom-in-95 slide-in-from-top-2 duration-150"
      style={{ top: zone.top + 18 }}
    >
      <div className="overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-[0_28px_80px_-42px_rgba(15,23,42,0.4)]">
        <div className="border-b border-slate-200 px-4 py-3">
          <p className="text-sm font-semibold text-slate-950">Quick insert</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            {zone.anchorLabel
              ? `${zone.placement === "below" ? "Add below" : "Add above"} ${zone.anchorLabel}`
              : "Choose a block to insert here."}
          </p>

          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search blocks..."
              className="motion-premium h-10 w-full rounded-2xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-slate-300 focus:bg-white"
            />
          </div>
        </div>

        <div className="max-h-[420px] overflow-y-auto px-4 py-4 scrollbar-thin">
          {!query.trim() ? (
            <div className="mb-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                Recent blocks
              </p>
              {recentPresets.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {recentPresets.map((preset) => (
                    <button
                      key={`recent-${preset.type}`}
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onInsert(preset);
                      }}
                      className="motion-premium inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:-translate-y-px hover:border-slate-300 hover:bg-white"
                    >
                      <BlockIcon type={preset.type} className="h-3.5 w-3.5" />
                      {preset.name}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  Recently used blocks will appear here after you insert them.
                </p>
              )}
            </div>
          ) : null}

          {groups.length ? (
            <div className="grid gap-4">
              {groups.map((group) => (
                <section key={group.label}>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    {group.label}
                  </p>
                  <div className="mt-2 grid gap-2">
                    {group.presets.map((preset) => (
                      <button
                        key={`${group.label}-${preset.type}`}
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onInsert(preset);
                        }}
                        className="motion-premium flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-left hover:-translate-y-px hover:border-slate-300 hover:bg-white"
                      >
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-primary/8 text-primary">
                          <BlockIcon type={preset.type} className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-950">
                            {preset.name}
                          </p>
                          <p className="mt-1 text-xs leading-5 text-slate-500">
                            {preset.description}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
              <p className="text-sm font-medium text-slate-900">No matching block</p>
              <p className="mt-1 text-xs text-slate-500">
                Try a broader search term.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function InsertionDropZone({
  zone,
  interactive,
  active,
  dragging,
  open,
  presets,
  recentPresets,
  query,
  onQueryChange,
  onToggleMenu,
  onInsertPreset,
  onHoverChange,
}: {
  zone: InsertionDropZoneConfig;
  interactive: boolean;
  active: boolean;
  dragging: boolean;
  open: boolean;
  presets: BlockPreset[];
  recentPresets: BlockPreset[];
  query: string;
  onQueryChange: (value: string) => void;
  onToggleMenu: (index: number) => void;
  onInsertPreset?: (preset: BlockPreset, index: number) => void;
  onHoverChange: (index: number | null) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `gap-${zone.index}`,
    disabled: !interactive,
  });

  const isHighlighted = active || open || (dragging && isOver);
  const label = zone.anchorLabel
    ? `${zone.placement === "below" ? "Insert below" : "Insert above"} ${zone.anchorLabel}`
    : "Insert block here";

  return (
    <div
      ref={setNodeRef}
      className="pointer-events-auto absolute left-0 right-0 z-10"
      style={{ top: zone.top - 18, height: 36 }}
      onMouseEnter={() => onHoverChange(zone.index)}
      onMouseLeave={() => onHoverChange(null)}
    >
      <div className="relative flex h-full items-center justify-center">
        <div
          className={cn(
            "motion-premium absolute inset-x-8 h-px rounded-full",
            isHighlighted
              ? "bg-primary shadow-[0_0_0_4px_rgba(124,58,237,0.14)]"
              : "bg-slate-200/80",
          )}
        />
        <button
          data-quick-insert-root
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleMenu(zone.index);
          }}
          className={cn(
            "motion-premium relative inline-flex h-9 items-center justify-center rounded-full border px-3 text-[11px] font-semibold shadow-[0_10px_26px_-18px_rgba(15,23,42,0.45)]",
            isHighlighted
              ? "border-primary/25 bg-white text-primary"
              : "border-slate-200/80 bg-white/96 text-slate-500 hover:-translate-y-px hover:border-slate-300 hover:text-slate-900",
            dragging && !isHighlighted && "opacity-70",
          )}
          title={label}
          aria-label={label}
        >
          <span className="text-sm leading-none">+</span>
        </button>

        {open ? (
          <QuickInsertPopover
            zone={zone}
            presets={presets}
            recentPresets={recentPresets}
            query={query}
            onQueryChange={onQueryChange}
            onInsert={(preset) => onInsertPreset?.(preset, zone.index)}
          />
        ) : null}
      </div>
    </div>
  );
}

function LibraryDropOverlay({ isOver }: { isOver: boolean }) {
  return (
    <div
      className={cn(
        "motion-premium pointer-events-none absolute inset-0 overflow-hidden rounded-[18px] border-2 border-dashed",
        isOver
          ? "border-primary/60 bg-primary/[0.06]"
          : "border-primary/20 bg-primary/[0.02]",
      )}
    >
      <div
        className={cn(
          "motion-premium absolute left-1/2 top-4 -translate-x-1/2 rounded-full border px-3 py-1 text-[11px] font-semibold shadow-sm",
          isOver
            ? "border-primary/10 bg-primary text-white shadow-lg"
            : "border-primary/15 bg-white/80 text-primary",
        )}
      >
        {isOver ? "Drop to add this block" : "Canvas drop target"}
      </div>

      <div className="absolute inset-x-10 top-1/2 -translate-y-1/2">
        <div
          className={cn(
            "motion-premium flex items-center gap-4 rounded-[24px] border px-5 py-4 shadow-[0_22px_60px_-40px_rgba(15,23,42,0.45)] backdrop-blur",
            isOver
              ? "border-primary/25 bg-white/96"
              : "border-white/80 bg-white/88",
          )}
        >
          <div
            className={cn(
              "motion-premium inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border text-lg font-semibold",
              isOver
                ? "border-primary/20 bg-primary/10 text-primary"
                : "border-slate-200 bg-slate-50 text-slate-500",
            )}
          >
            +
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-950">
              {isOver
                ? "Drop to add this block to the page"
                : "Drag a block onto the page"}
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {isOver
                ? "The new block will be selected and highlighted so you can keep editing without hunting for it."
                : "When you drop, the editor will show the exact insertion line and select the new block."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BlockOverlayLayer({
  selectedBlockId,
  selectedBlock,
  selectedRect,
  hoveredBlockId,
  hoveredBlock,
  hoveredRect,
  isLibraryDragActive,
  isCanvasDragActive,
  activeDropIndex,
  isOver,
  isInlineEditing = false,
  inlineEditRect = null,
  inlineEditLabel = null,
  blockRects = [],
  canvasFeedback = null,
  spotlightBlockId = null,
  spotlightKey = 0,
  customHtmlFieldTargetLabel = null,
  quickInsertPresets = [],
  recentQuickInsertTypes = [],
  onChooseCustomHtmlFieldType,
  contextMenu = null,
  onContextMenuOpenChange,
  onDuplicate,
  onRemove,
  onMoveUp,
  onMoveDown,
  onQuickInsertAt,
}: BlockOverlayLayerProps) {
  const [hoveredInsertionIndex, setHoveredInsertionIndex] = useState<number | null>(
    null,
  );
  const [openQuickInsertIndex, setOpenQuickInsertIndex] = useState<number | null>(
    null,
  );
  const [quickInsertQuery, setQuickInsertQuery] = useState("");
  const quickInsertRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isLibraryDragActive || isCanvasDragActive) {
      setHoveredInsertionIndex(null);
      setOpenQuickInsertIndex(null);
    }
  }, [isCanvasDragActive, isLibraryDragActive]);

  useEffect(() => {
    if (openQuickInsertIndex === null) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        setOpenQuickInsertIndex(null);
        return;
      }

      if (target.closest("[data-quick-insert-root]")) {
        return;
      }

      setOpenQuickInsertIndex(null);
    };

    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [openQuickInsertIndex]);

  const showHoverRing =
    !isInlineEditing &&
    hoveredBlockId &&
    hoveredRect &&
    hoveredBlockId !== selectedBlockId &&
    !isLibraryDragActive &&
    !isCanvasDragActive;

  const showSelectedRing =
    !isInlineEditing && selectedBlockId && selectedRect;

  const showChrome =
    !isInlineEditing &&
    selectedBlock &&
    selectedRect &&
    !isLibraryDragActive &&
    !isCanvasDragActive;

  const insertionZones =
    !isInlineEditing &&
    blockRects.length > 0 &&
    onQuickInsertAt
      ? buildInsertionZones(blockRects)
      : [];

  const recentQuickInsertPresets = useMemo(
    () =>
      recentQuickInsertTypes
        .map((type) =>
          quickInsertPresets.find((preset) => preset.type === type) ?? null,
        )
        .filter((preset): preset is BlockPreset => Boolean(preset)),
    [quickInsertPresets, recentQuickInsertTypes],
  );

  const spotlightRect =
    spotlightBlockId && blockRects.length
      ? blockRects.find((rect) => rect.blockId === spotlightBlockId) ?? null
      : null;
  const contextMenuAnchorStyle = contextMenu
    ? {
        position: "fixed" as const,
        left: contextMenu.x,
        top: contextMenu.y,
        width: 1,
        height: 1,
        pointerEvents: "none" as const,
      }
    : null;

  const hoverHandleVisible =
    !isInlineEditing &&
    hoveredBlock &&
    hoveredRect &&
    hoveredBlockId !== selectedBlockId &&
    !isLibraryDragActive &&
    !isCanvasDragActive;

  return (
    <div
      ref={quickInsertRootRef}
      className="pointer-events-none absolute inset-0 overflow-visible"
    >
      {canvasFeedback ? <CanvasFeedbackBubble feedback={canvasFeedback} /> : null}

      {showHoverRing ? (
        <OverlayRing rect={hoveredRect} variant="hovered" />
      ) : null}

      {!isInlineEditing &&
      hoveredBlock &&
      hoveredRect &&
      hoveredBlockId &&
      hoveredBlockId !== selectedBlockId ? (
        <HoverChrome rect={hoveredRect} block={hoveredBlock} />
      ) : null}

      {showSelectedRing ? (
        <OverlayRing rect={selectedRect} variant="selected" />
      ) : null}

      {spotlightRect ? (
        <div key={`${spotlightBlockId}-${spotlightKey}`}>
          <OverlayRing rect={spotlightRect} variant="spotlight" />
        </div>
      ) : null}

      {showChrome ? (
        <BlockChrome
          rect={selectedRect}
          block={selectedBlock}
          onDuplicate={onDuplicate}
          onRemove={onRemove}
        />
      ) : null}

      {!isInlineEditing &&
      selectedRect &&
      customHtmlFieldTargetLabel &&
      onChooseCustomHtmlFieldType &&
      !isLibraryDragActive &&
      !isCanvasDragActive ? (
        <CustomHtmlFieldComposerTrigger
          rect={selectedRect}
          targetLabel={customHtmlFieldTargetLabel}
          onChoose={onChooseCustomHtmlFieldType}
        />
      ) : null}

      {!isInlineEditing && selectedBlock && selectedRect && !isLibraryDragActive ? (
        <BlockDragHandle
          block={selectedBlock}
          rect={selectedRect}
          emphasized
        />
      ) : null}

      {hoverHandleVisible ? (
        <BlockDragHandle
          block={hoveredBlock}
          rect={hoveredRect}
          emphasized={false}
        />
      ) : null}

      {insertionZones.map((zone) => (
        <InsertionDropZone
          key={`gap-${zone.index}`}
          zone={zone}
          interactive={!isInlineEditing}
          active={hoveredInsertionIndex === zone.index || activeDropIndex === zone.index}
          dragging={isLibraryDragActive || isCanvasDragActive}
          open={openQuickInsertIndex === zone.index}
          presets={quickInsertPresets}
          recentPresets={recentQuickInsertPresets}
          query={quickInsertQuery}
          onQueryChange={setQuickInsertQuery}
          onToggleMenu={(index) => {
            setOpenQuickInsertIndex((current) => (current === index ? null : index));
            setQuickInsertQuery("");
          }}
          onInsertPreset={(preset, index) => {
            setOpenQuickInsertIndex(null);
            setQuickInsertQuery("");
            onQuickInsertAt?.(preset, index);
          }}
          onHoverChange={setHoveredInsertionIndex}
        />
      ))}

      {isLibraryDragActive ? (
        <LibraryDropOverlay isOver={isOver} />
      ) : null}

      {isInlineEditing && selectedRect ? (
        <>
          <div
            className="pointer-events-none absolute inset-0 rounded-[18px] bg-slate-950/10"
          />
          <div
            className="pointer-events-none absolute rounded-[24px] bg-transparent shadow-[0_0_0_9999px_rgba(15,23,42,0.14)]"
            style={{
              top: selectedRect.top - 8,
              left: selectedRect.left - 8,
              width: selectedRect.width + 16,
              height: selectedRect.height + 16,
            }}
          />
          <div
            className="pointer-events-none absolute rounded-[20px] border border-blue-500/45 bg-blue-500/[0.03] shadow-[0_0_0_1px_rgba(59,130,246,0.14),0_0_0_12px_rgba(59,130,246,0.12)]"
            style={{
              top: selectedRect.top,
              left: selectedRect.left,
              width: selectedRect.width,
              height: selectedRect.height,
            }}
          />
          {inlineEditRect ? (
            <div
              className="motion-geometry pointer-events-none absolute rounded-xl border-2 border-blue-500 bg-blue-500/[0.07] shadow-[0_0_0_1px_rgba(59,130,246,0.18),0_0_0_18px_rgba(59,130,246,0.14)]"
              style={{
                top: inlineEditRect.top - 2,
                left: inlineEditRect.left - 2,
                width: inlineEditRect.width + 4,
                height: inlineEditRect.height + 4,
              }}
            />
          ) : null}
          {inlineEditRect && inlineEditLabel ? (
            <InlineEditingBadge rect={inlineEditRect} label={inlineEditLabel} />
          ) : null}
        </>
      ) : null}

      <Menu
        open={Boolean(contextMenu)}
        onOpenChange={(open) => {
          if (!open) {
            onContextMenuOpenChange?.(false);
          }
        }}
      >
        {contextMenuAnchorStyle ? (
          <MenuAnchor style={contextMenuAnchorStyle} />
        ) : null}
        <MenuContent
          align="start"
          sideOffset={10}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <MenuLabel>{contextMenu?.blockLabel ?? "Block actions"}</MenuLabel>
          <MenuItem
            onSelect={(event) => {
              event.preventDefault();
              onDuplicate();
              onContextMenuOpenChange?.(false);
            }}
          >
            <Copy className="h-4 w-4 text-slate-400" />
            Duplicate
          </MenuItem>
          <MenuItem
            disabled={!contextMenu?.canMoveUp}
            onSelect={(event) => {
              event.preventDefault();
              onMoveUp?.();
              onContextMenuOpenChange?.(false);
            }}
          >
            <ChevronUp className="h-4 w-4 text-slate-400" />
            Move up
          </MenuItem>
          <MenuItem
            disabled={!contextMenu?.canMoveDown}
            onSelect={(event) => {
              event.preventDefault();
              onMoveDown?.();
              onContextMenuOpenChange?.(false);
            }}
          >
            <ChevronDown className="h-4 w-4 text-slate-400" />
            Move down
          </MenuItem>
          <MenuSeparator />
          <MenuItem disabled>
            <Paintbrush className="h-4 w-4 text-slate-400" />
            Copy style
          </MenuItem>
          <MenuItem disabled>
            <SquareStack className="h-4 w-4 text-slate-400" />
            Wrap in section
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            className="text-rose-600 focus:bg-rose-50 focus:text-rose-700"
            onSelect={(event) => {
              event.preventDefault();
              onRemove();
              onContextMenuOpenChange?.(false);
            }}
          >
            <Trash2 className="h-4 w-4 text-rose-400" />
            Delete
          </MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}
