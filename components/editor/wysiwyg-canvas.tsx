"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  Check,
  Layers,
  LoaderCircle,
  MousePointerClick,
  Sparkles,
} from "lucide-react";

import { BlockOverlayLayer } from "@/components/editor/block-overlay-layer";
import {
  getBlockDescription,
  getBlockLabel,
} from "@/lib/blocks/registry";
import { renderTemplateArtifact } from "@/lib/render/render-template-artifact";
import type { EditorMode } from "@/stores/editor-store";
import type { BlockPreset, EditorBlock, TemplateRecord } from "@/types/template";
import { cn } from "@/lib/utils";

export type BlockRect = {
  top: number;
  left: number;
  width: number;
  height: number;
  bottom: number;
  right: number;
};

export type BlockGeometry = BlockRect & {
  blockId: string;
  type: string;
  name: string;
};

export type CanvasSurfaceFeedback = {
  id: number;
  message: string;
};

export type CustomHtmlFieldChoice =
  | "text"
  | "dynamicText"
  | "variable"
  | "mixed";

const COMPILE_DEBOUNCE_MS = 220;
const MIN_IFRAME_HEIGHT = 400;
const EDITOR_INTERACTION_STYLE_ID = "editor-selection-capture-style";

export type WysiwygCanvasProps = {
  template: TemplateRecord;
  blocks: EditorBlock[];
  sourceData: unknown;
  selectedBlockId: string | null;
  editorMode: EditorMode;
  revealSelectionKey?: number;
  isLibraryDragActive: boolean;
  isCanvasBlockDragActive?: boolean;
  activeDropIndex?: number | null;
  canvasFeedback?: CanvasSurfaceFeedback | null;
  spotlightBlockId?: string | null;
  spotlightKey?: number;
  customHtmlFieldTargetLabel?: string | null;
  quickInsertPresets?: BlockPreset[];
  recentQuickInsertTypes?: BlockPreset["type"][];
  onSelect: (blockId: string) => void;
  onDeselect?: () => void;
  onRemove: (blockId: string) => void;
  onDuplicate: (blockId: string) => void;
  onMoveUp?: (blockId: string) => void;
  onMoveDown?: (blockId: string) => void;
  onDblClick?: (blockId: string) => void;
  onBlockRectChange?: (rect: BlockRect | null) => void;
  onSelectRegion?: (blockId: string, regionId: string) => void;
  onInlineEditUnavailable?: (
    blockId: string,
    targetKind: "region",
    targetId: string,
    reason: string,
  ) => void;
  onInlineEditStart?: (
    blockId: string,
    targetKind: "prop" | "region",
    targetId: string,
  ) => void;
  onInlineEditEnd?: () => void;
  onInlineEditCommit?: (
    blockId: string,
    targetKind: "prop" | "region",
    targetId: string,
    value: string,
  ) => void;
  onQuickInsertBlockAt?: (preset: BlockPreset, index: number) => void;
  onChooseCustomHtmlFieldType?: (choice: CustomHtmlFieldChoice) => void;
};

function EmptyCanvasState({ isOver }: { isOver: boolean }) {
  return (
    <div
      className={cn(
        "motion-premium flex min-h-[400px] items-center justify-center rounded-xl border-2 border-dashed",
        isOver
          ? "border-primary/50 bg-primary/[0.04]"
          : "border-gray-200 bg-gray-50/50",
      )}
    >
      <div className="max-w-xs text-center">
        <div
          className={cn(
            "motion-premium mx-auto mb-4 inline-flex rounded-xl p-3.5",
            isOver
              ? "bg-primary/10 text-primary"
              : "bg-gray-100 text-gray-400",
          )}
        >
          {isOver ? (
            <Sparkles className="h-6 w-6" />
          ) : (
            <Layers className="h-6 w-6" />
          )}
        </div>
        <p className="text-base font-semibold text-foreground">
          {isOver ? "Drop to add block" : "Canvas is empty"}
        </p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {isOver
            ? "Release to insert the block."
            : "Open the library and drag or click a block to begin."}
        </p>
      </div>
    </div>
  );
}

function getCanvasModeLabel(mode: EditorMode) {
  if (mode === "edit-content") return "Editing content";
  if (mode === "edit-style") return "Editing styles";
  return "Selecting blocks";
}

type InlineTargetMeta = {
  kind: "prop" | "region";
  id: string;
  label: string;
  editable: boolean;
  reason: string;
};

type InlineEditDraft = {
  blockId: string;
  targetKind: "prop" | "region";
  targetId: string;
  initialValue: string;
  currentValue: string;
};

function getBlockEl(target: EventTarget | null) {
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  return element?.closest<HTMLElement>("[data-editor-block]") ?? null;
}

function getPropEl(target: EventTarget | null) {
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  return element?.closest<HTMLElement>("[data-editor-prop]") ?? null;
}

function getRegionEl(target: EventTarget | null) {
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  return element?.closest<HTMLElement>("[data-editor-region-id]") ?? null;
}

function readInlineValue(element: HTMLElement) {
  const value =
    typeof element.innerText === "string"
      ? element.innerText
      : (element.textContent ?? "");
  return value.replace(/\r\n/g, "\n");
}

function getRectOf(element: HTMLElement): BlockRect {
  const rect = element.getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    bottom: rect.bottom,
    right: rect.right,
  };
}

function placeCaretAtEnd(element: HTMLElement) {
  const doc = element.ownerDocument;
  const selection = doc.defaultView?.getSelection();
  if (!selection) return;

  const range = doc.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

function placeCaretFromPoint(
  element: HTMLElement,
  clientX: number,
  clientY: number,
) {
  const doc = element.ownerDocument as Document & {
    caretPositionFromPoint?: (
      x: number,
      y: number,
    ) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const selection = doc.defaultView?.getSelection();
  if (!selection) {
    placeCaretAtEnd(element);
    return;
  }

  let range: Range | null = null;

  if (typeof doc.caretPositionFromPoint === "function") {
    const position = doc.caretPositionFromPoint(clientX, clientY);
    if (position) {
      range = doc.createRange();
      range.setStart(position.offsetNode, position.offset);
      range.collapse(true);
    }
  } else if (typeof doc.caretRangeFromPoint === "function") {
    range = doc.caretRangeFromPoint(clientX, clientY);
  }

  if (!range) {
    placeCaretAtEnd(element);
    return;
  }

  if (!element.contains(range.startContainer)) {
    placeCaretAtEnd(element);
    return;
  }

  selection.removeAllRanges();
  selection.addRange(range);
}

function getInlineTargetMeta(target: EventTarget | null): InlineTargetMeta | null {
  const propEl = getPropEl(target);
  if (propEl) {
    const propId = propEl.dataset.editorProp;
    if (!propId) return null;
    return {
      kind: "prop",
      id: propId,
      label: propId,
      editable: true,
      reason: "",
    };
  }

  const regionEl = getRegionEl(target);
  if (regionEl) {
    const regionId = regionEl.dataset.editorRegionId;
    if (!regionId) return null;
    return {
      kind: "region",
      id: regionId,
      label: regionEl.dataset.editorLabel ?? "Text region",
      editable: regionEl.dataset.editorInlineEditable !== "false",
      reason: regionEl.dataset.editorInlineReason ?? "",
    };
  }

  return null;
}

function ensureEditorInteractionStyles(document: Document) {
  const existing = document.getElementById(EDITOR_INTERACTION_STYLE_ID);
  if (existing instanceof HTMLStyleElement) {
    return existing;
  }

  const style = document.createElement("style");
  style.id = EDITOR_INTERACTION_STYLE_ID;
  style.textContent = `
    body[data-editor-interaction-mode="select"] [data-editor-block] {
      cursor: pointer;
      -webkit-user-drag: none;
    }

    body[data-editor-interaction-mode="select"] [data-editor-block] a:not([data-editor-region-id]):not([data-editor-prop]),
    body[data-editor-interaction-mode="select"] [data-editor-block] button:not([data-editor-region-id]):not([data-editor-prop]),
    body[data-editor-interaction-mode="select"] [data-editor-block] input:not([data-editor-region-id]):not([data-editor-prop]),
    body[data-editor-interaction-mode="select"] [data-editor-block] textarea:not([data-editor-region-id]):not([data-editor-prop]),
    body[data-editor-interaction-mode="select"] [data-editor-block] select:not([data-editor-region-id]):not([data-editor-prop]),
    body[data-editor-interaction-mode="select"] [data-editor-block] summary:not([data-editor-region-id]):not([data-editor-prop]),
    body[data-editor-interaction-mode="select"] [data-editor-block] label:not([data-editor-region-id]):not([data-editor-prop]),
    body[data-editor-interaction-mode="select"] [data-editor-block] [role="button"]:not([data-editor-region-id]):not([data-editor-prop]),
    body[data-editor-interaction-mode="select"] [data-editor-block] [role="link"]:not([data-editor-region-id]):not([data-editor-prop]) {
      pointer-events: none !important;
      cursor: inherit !important;
    }

    body[data-editor-interaction-mode="select"] [data-editor-block] [data-editor-region-id],
    body[data-editor-interaction-mode="select"] [data-editor-block] [data-editor-prop] {
      pointer-events: auto !important;
    }
  `;
  document.head.appendChild(style);
  return style;
}

export function WysiwygCanvas({
  template,
  blocks,
  sourceData,
  selectedBlockId,
  editorMode,
  revealSelectionKey = 0,
  isLibraryDragActive,
  isCanvasBlockDragActive = false,
  activeDropIndex = null,
  canvasFeedback = null,
  spotlightBlockId = null,
  spotlightKey = 0,
  customHtmlFieldTargetLabel = null,
  quickInsertPresets = [],
  recentQuickInsertTypes = [],
  onSelect,
  onDeselect,
  onRemove,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  onDblClick,
  onBlockRectChange,
  onInlineEditStart,
  onSelectRegion,
  onInlineEditUnavailable,
  onInlineEditEnd,
  onInlineEditCommit,
  onQuickInsertBlockAt,
  onChooseCustomHtmlFieldType,
}: WysiwygCanvasProps) {
  const { isOver, setNodeRef: setDropRef } = useDroppable({
    id: "canvas-root",
  });

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const savedScrollRef = useRef(0);
  const iframeReadyRef = useRef(false);
  const pendingSelectRef = useRef<string | null>(null);
  const latestCompileInputRef = useRef({ template, sourceData });
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectionRevealRef = useRef(false);
  const previousBlockIdsRef = useRef<string[]>(blocks.map((block) => block.id));
  const lastRevealKeyRef = useRef(revealSelectionKey);
  const cleanupInteractionRef = useRef<(() => void) | null>(null);
  const inlineCommitRef = useRef<(() => void) | null>(null);
  const inlineCancelRef = useRef<(() => void) | null>(null);

  const [canvasHtml, setCanvasHtml] = useState(() =>
    renderTemplateArtifact(template, sourceData, {
      editorMetadata: true,
    }).html,
  );
  const [iframeHeight, setIframeHeight] = useState(MIN_IFRAME_HEIGHT);
  const [isCanvasPreparing, setIsCanvasPreparing] = useState(true);
  const [selectedRect, setSelectedRect] = useState<BlockRect | null>(null);
  const [blockRects, setBlockRects] = useState<BlockGeometry[]>([]);
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
  const [hoveredRect, setHoveredRect] = useState<BlockRect | null>(null);
  const [hoveredEditableProp, setHoveredEditableProp] = useState<string | null>(null);
  const [hoveredEditableRegionLabel, setHoveredEditableRegionLabel] = useState<string | null>(null);
  const [hoveredInlineEditable, setHoveredInlineEditable] = useState(false);
  const [isInlineEditing, setIsInlineEditing] = useState(false);
  const [inlineEditBlockId, setInlineEditBlockId] = useState<string | null>(null);
  const [inlineEditRect, setInlineEditRect] = useState<BlockRect | null>(null);
  const [inlineEditLabel, setInlineEditLabel] = useState<string | null>(null);
  const [contextMenuState, setContextMenuState] = useState<{
    blockId: string;
    blockLabel: string;
    x: number;
    y: number;
  } | null>(null);
  const inlineDraftRef = useRef<InlineEditDraft | null>(null);

  useEffect(() => {
    onBlockRectChange?.(selectedRect);
  }, [onBlockRectChange, selectedRect]);

  useEffect(() => {
    return () => {
      cleanupInteractionRef.current?.();
      cleanupInteractionRef.current = null;
    };
  }, []);

  const measureBlockRects = useCallback(() => {
    const iframeDocument = iframeRef.current?.contentDocument;
    if (!iframeDocument) return;

    const nextRects = Array.from(
      iframeDocument.querySelectorAll<HTMLElement>("[data-editor-block]"),
    )
      .map((element) => {
        const blockId = element.dataset.editorBlock;
        const type = element.dataset.editorBlockType;
        if (!blockId || !type) return null;

        const rect = element.getBoundingClientRect();
        const block = blocks.find((entry) => entry.id === blockId);
        const name =
          block?.name ?? element.dataset.editorBlockName ?? type;

        return {
          blockId,
          type,
          name,
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
          bottom: rect.bottom,
          right: rect.right,
        };
      })
      .filter((value): value is BlockGeometry => Boolean(value));

    setBlockRects(nextRects);
  }, [blocks]);

  const reportHeight = useCallback(() => {
    const iframeDocument = iframeRef.current?.contentDocument;
    if (!iframeDocument?.body) return;
    setIframeHeight(
      Math.max(MIN_IFRAME_HEIGHT, iframeDocument.body.scrollHeight + 24),
    );
  }, []);

  const sendToIframe = useCallback((msg: Record<string, unknown>) => {
    const iframeWindow = iframeRef.current?.contentWindow;
    const iframeDocument = iframeRef.current?.contentDocument;
    if (!iframeWindow || !iframeDocument) return;

    if (msg.type === "EDITOR_CMD_RESTORE_SCROLL") {
      iframeWindow.scrollTo(0, Number(msg.scrollY ?? 0));
      return;
    }

    if (msg.type === "EDITOR_CMD_SELECT") {
      const blockId = typeof msg.blockId === "string" ? msg.blockId : null;
      if (!blockId) {
        setSelectedRect(null);
        return;
      }

      const blockEl = iframeDocument.querySelector<HTMLElement>(
        `[data-editor-block="${CSS.escape(blockId)}"]`,
      );
      if (!blockEl) {
        setSelectedRect(null);
        return;
      }

      if (msg.scrollIntoView) {
        blockEl.scrollIntoView({
          behavior: "smooth",
          block: msg.scrollBlock === "center" ? "center" : "nearest",
        });
      }

      setSelectedRect(getRectOf(blockEl));
      return;
    }
  }, []);

  const focusCanvas = useCallback(() => {
    try {
      iframeRef.current?.focus();
    } catch {
      // Ignore focus failures while the iframe is reloading
    }
  }, []);

  const handleIframeLoad = useCallback(() => {
    const iframe = iframeRef.current;
    const iframeDocument = iframe?.contentDocument;
    const iframeWindow = iframe?.contentWindow;
    if (!iframe || !iframeDocument || !iframeWindow) return;

    cleanupInteractionRef.current?.();
    cleanupInteractionRef.current = null;
    iframeReadyRef.current = false;
    setIsCanvasPreparing(true);
    let hoverTimer: ReturnType<typeof setTimeout> | null = null;
    let scrollTimer: ReturnType<typeof setTimeout> | null = null;
    let inlineEditElement: HTMLElement | null = null;
    let inlineEditBlockId: string | null = null;
    let inlineEditTargetKind: "prop" | "region" | null = null;
    let inlineEditTargetId: string | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let suppressNextBlurCommit = false;

    const clearHover = () => {
      setHoveredBlockId(null);
      setHoveredRect(null);
      setHoveredEditableProp(null);
      setHoveredEditableRegionLabel(null);
      setHoveredInlineEditable(false);
    };

    ensureEditorInteractionStyles(iframeDocument);
    iframeDocument.body.dataset.editorInteractionMode = "select";
    iframeDocument.body.style.userSelect = "none";
    iframeDocument.body.style.webkitUserSelect = "none";

    const selectBlockFromEventTarget = (target: EventTarget | null) => {
      const blockEl = getBlockEl(target);
      if (!blockEl) {
        return null;
      }

      const blockId = blockEl.dataset.editorBlock ?? "";
      onSelect(blockId);
      setSelectedRect(getRectOf(blockEl));
      measureBlockRects();
      return blockEl;
    };

    const commitInlineEdit = (shouldCommit: boolean) => {
      if (
        !inlineEditElement ||
        !inlineEditBlockId ||
        !inlineEditTargetKind ||
        !inlineEditTargetId
      ) {
        return;
      }

      const draft = inlineDraftRef.current;
      const currentValue = readInlineValue(inlineEditElement);

      if (shouldCommit && draft && currentValue !== draft.initialValue) {
        onInlineEditCommit?.(
          inlineEditBlockId,
          inlineEditTargetKind,
          inlineEditTargetId,
          currentValue,
        );
      } else if (draft) {
        inlineEditElement.textContent = draft.initialValue;
      }

      inlineEditElement.removeAttribute("contenteditable");
      inlineEditElement.style.outline = "";
      inlineEditElement.style.outlineOffset = "";
      inlineEditElement.style.borderRadius = "";
      inlineEditElement.style.cursor = "";
      inlineEditElement.style.userSelect = "";
      inlineEditElement.style.webkitUserSelect = "";
      inlineEditElement.style.minHeight = "";
      inlineEditElement.style.background = "";
      inlineEditElement.style.boxShadow = "";
      inlineEditElement.style.transition = "";

      const blockEl = getBlockEl(inlineEditElement);
      if (blockEl) {
        Array.from(blockEl.querySelectorAll<HTMLElement>("*")).forEach((node) => {
          node.style.userSelect = "";
          node.style.webkitUserSelect = "";
        });
      }

      inlineDraftRef.current = null;
      inlineCommitRef.current = null;
      inlineCancelRef.current = null;
      inlineEditElement = null;
      inlineEditBlockId = null;
      inlineEditTargetKind = null;
      inlineEditTargetId = null;
      setIsInlineEditing(false);
      setInlineEditBlockId(null);
      setInlineEditRect(null);
      setInlineEditLabel(null);
      iframeDocument.body.dataset.editorInteractionMode = "select";
      onInlineEditEnd?.();
      measureBlockRects();
    };

    const startInlineEdit = (
      targetEl: HTMLElement,
      blockEl: HTMLElement,
      meta: InlineTargetMeta,
      clientX: number,
      clientY: number,
    ) => {
      if (!meta.editable) {
        onInlineEditUnavailable?.(
          blockEl.dataset.editorBlock ?? "",
          "region",
          meta.id,
          meta.reason || "Inline editing is unavailable for this region.",
        );
        return;
      }

      if (inlineEditElement) {
        commitInlineEdit(true);
      }

      inlineEditElement = targetEl;
      inlineEditBlockId = blockEl.dataset.editorBlock ?? null;
      inlineEditTargetKind = meta.kind;
      inlineEditTargetId = meta.id;
      inlineDraftRef.current = {
        blockId: blockEl.dataset.editorBlock ?? "",
        targetKind: meta.kind,
        targetId: meta.id,
        initialValue: readInlineValue(targetEl),
        currentValue: readInlineValue(targetEl),
      };
      inlineCommitRef.current = () => commitInlineEdit(true);
      inlineCancelRef.current = () => {
        suppressNextBlurCommit = true;
        commitInlineEdit(false);
      };

      targetEl.setAttribute("contenteditable", "true");
      targetEl.setAttribute("spellcheck", "false");
      targetEl.style.outline = "2px solid rgba(59, 130, 246, 0.5)";
      targetEl.style.outlineOffset = "2px";
      targetEl.style.borderRadius = "4px";
      targetEl.style.cursor = "text";
      targetEl.style.userSelect = "text";
      targetEl.style.webkitUserSelect = "text";
      targetEl.style.minHeight = "1em";
      targetEl.style.background = "rgba(59, 130, 246, 0.08)";
      targetEl.style.boxShadow = "0 0 0 1px rgba(59, 130, 246, 0.18), 0 8px 20px -16px rgba(37, 99, 235, 0.55)";
      targetEl.style.transition = "outline-color 120ms ease, box-shadow 120ms ease, background-color 120ms ease";

      Array.from(blockEl.querySelectorAll<HTMLElement>("*")).forEach((node) => {
        node.style.userSelect = "text";
        node.style.webkitUserSelect = "text";
      });

      setIsInlineEditing(true);
      setInlineEditBlockId(blockEl.dataset.editorBlock ?? null);
      setInlineEditRect(getRectOf(targetEl));
      setInlineEditLabel(
        meta.kind === "region" ? `Editing text: ${meta.label}` : "Editing text",
      );
      iframeDocument.body.dataset.editorInteractionMode = "inline-edit";
      onInlineEditStart?.(blockEl.dataset.editorBlock ?? "", meta.kind, meta.id);

      targetEl.focus();
      placeCaretFromPoint(targetEl, clientX, clientY);
    };

    const handlePointerDownCapture = (event: PointerEvent) => {
      if (inlineEditElement) return;
      if (event.button !== 0) return;

      const blockEl = selectBlockFromEventTarget(event.target);
      if (!blockEl) {
        return;
      }

      const target =
        event.target instanceof Element
          ? event.target
          : event.target instanceof Node
            ? event.target.parentElement
            : null;

      if (
        target?.closest(
          'a[href], button, input, textarea, select, summary, label, [role="button"], [role="link"]',
        ) &&
        !getInlineTargetMeta(target)
      ) {
        event.preventDefault();
      }
    };

    const handleClick = (event: MouseEvent) => {
      setContextMenuState(null);
      const blockEl = getBlockEl(event.target);
      if (!blockEl) {
        if (inlineEditElement) {
          commitInlineEdit(true);
        }
        onDeselect?.();
        setSelectedRect(null);
        return;
      }

      if (inlineEditElement) {
        if (
          inlineEditElement === event.target ||
          (event.target instanceof Node && inlineEditElement.contains(event.target))
        ) {
          return;
        }
        commitInlineEdit(true);
      }

      const regionEl = getRegionEl(event.target);
      if (
        regionEl?.dataset.editorRegionId &&
        onSelectRegion &&
        blockEl.dataset.editorBlock
      ) {
        onSelectRegion(
          blockEl.dataset.editorBlock,
          regionEl.dataset.editorRegionId,
        );
      }

      event.preventDefault();
      event.stopPropagation();
    };

    const handleDoubleClick = (event: MouseEvent) => {
      setContextMenuState(null);
      const blockEl = getBlockEl(event.target);
      if (!blockEl) return;

      event.preventDefault();
      event.stopPropagation();
      onSelect(blockEl.dataset.editorBlock ?? "");
      setSelectedRect(getRectOf(blockEl));

      const regionEl = getRegionEl(event.target);
      if (regionEl) {
        const regionMeta = getInlineTargetMeta(regionEl);
        if (regionEl.dataset.editorRegionId && onSelectRegion) {
          onSelectRegion(blockEl.dataset.editorBlock ?? "", regionEl.dataset.editorRegionId);
        }

        if (regionMeta) {
          startInlineEdit(regionEl, blockEl, regionMeta, event.clientX, event.clientY);
        }
        return;
      }

      const propEl = getPropEl(event.target);
      const propMeta = getInlineTargetMeta(propEl);
      if (propEl && propMeta) {
        startInlineEdit(propEl, blockEl, propMeta, event.clientX, event.clientY);
        return;
      }

      onDblClick?.(blockEl.dataset.editorBlock ?? "");
    };

    const handleMouseOver = (event: MouseEvent) => {
      if (inlineEditElement) return;
      if (hoverTimer) clearTimeout(hoverTimer);

      const blockEl = getBlockEl(event.target);
      if (!blockEl) {
        clearHover();
        return;
      }

      const meta = getInlineTargetMeta(event.target);
      hoverTimer = setTimeout(() => {
        setHoveredBlockId(blockEl.dataset.editorBlock ?? null);
        setHoveredRect(getRectOf(blockEl));
        setHoveredEditableProp(meta?.kind === "prop" ? meta.label : null);
        setHoveredEditableRegionLabel(meta?.kind === "region" ? meta.label : null);
        setHoveredInlineEditable(Boolean(meta?.editable));
      }, 32);
    };

    const handleMouseOut = (event: MouseEvent) => {
      if (inlineEditElement) return;
      if (!getBlockEl(event.relatedTarget)) {
        if (hoverTimer) clearTimeout(hoverTimer);
        clearHover();
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (inlineEditElement) {
        const target = event.target;
        if (
          target instanceof Node &&
          (inlineEditElement === target || inlineEditElement.contains(target))
        ) {
          return;
        }
      }

      const blockEl = getBlockEl(event.target);
      if (!blockEl) {
        setContextMenuState(null);
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const blockId = blockEl.dataset.editorBlock ?? null;
      if (!blockId) {
        setContextMenuState(null);
        return;
      }

      onSelect(blockId);
      const blockRect = getRectOf(blockEl);
      setSelectedRect(blockRect);
      measureBlockRects();

      const iframeRect = iframe.getBoundingClientRect();
      const block = blocks.find((entry) => entry.id === blockId) ?? null;
      setContextMenuState({
        blockId,
        blockLabel: block
          ? getBlockLabel(block.type, block.name)
          : blockEl.dataset.editorBlockName ?? "Block",
        x: iframeRect.left + event.clientX,
        y: iframeRect.top + event.clientY,
      });
    };

    const handleInput = () => {
      if (
        !inlineEditElement ||
        !inlineEditBlockId ||
        !inlineEditTargetKind ||
        !inlineEditTargetId
      ) {
        return;
      }

      const nextValue = readInlineValue(inlineEditElement);
      if (inlineDraftRef.current) {
        inlineDraftRef.current.currentValue = nextValue;
      }
      setInlineEditRect(getRectOf(inlineEditElement));
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!inlineEditElement) return;

      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        suppressNextBlurCommit = true;
        commitInlineEdit(false);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        commitInlineEdit(true);
        return;
      }

      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        commitInlineEdit(true);
      }
    };

    const handleFocusOut = (event: FocusEvent) => {
      if (!inlineEditElement) return;
      const nextTarget = event.relatedTarget;
      if (nextTarget instanceof Node && inlineEditElement.contains(nextTarget)) {
        return;
      }

      if (suppressNextBlurCommit) {
        suppressNextBlurCommit = false;
        return;
      }

      commitInlineEdit(true);
    };

    const handleScroll = () => {
      setContextMenuState(null);
      savedScrollRef.current = iframeWindow.scrollY;
      if (inlineEditElement) {
        setInlineEditRect(getRectOf(inlineEditElement));
      }
      measureBlockRects();
      if (!selectedBlockId) return;
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        sendToIframe({
          type: "EDITOR_CMD_SELECT",
          blockId: selectedBlockId,
        });
        measureBlockRects();
      }, 16);
    };

    const handleResize = () => {
      setContextMenuState(null);
      reportHeight();
      if (inlineEditElement) {
        setInlineEditRect(getRectOf(inlineEditElement));
      }
      measureBlockRects();
    };

    iframeDocument.addEventListener("pointerdown", handlePointerDownCapture, true);
    iframeDocument.addEventListener("click", handleClick, true);
    iframeDocument.addEventListener("dblclick", handleDoubleClick, true);
    iframeDocument.addEventListener("mouseover", handleMouseOver);
    iframeDocument.addEventListener("mouseout", handleMouseOut);
    iframeDocument.addEventListener("contextmenu", handleContextMenu);
    iframeDocument.addEventListener("input", handleInput);
    iframeDocument.addEventListener("keydown", handleKeyDown);
    iframeDocument.addEventListener("focusout", handleFocusOut);
    iframeWindow.addEventListener("scroll", handleScroll, { passive: true });

    if (typeof ResizeObserver !== "undefined" && iframeDocument.body) {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(iframeDocument.body);
    }

    cleanupInteractionRef.current = () => {
      iframeDocument.removeEventListener("pointerdown", handlePointerDownCapture, true);
      iframeDocument.removeEventListener("click", handleClick, true);
      iframeDocument.removeEventListener("dblclick", handleDoubleClick, true);
      iframeDocument.removeEventListener("mouseover", handleMouseOver);
      iframeDocument.removeEventListener("mouseout", handleMouseOut);
      iframeDocument.removeEventListener("contextmenu", handleContextMenu);
      iframeDocument.removeEventListener("input", handleInput);
      iframeDocument.removeEventListener("keydown", handleKeyDown);
      iframeDocument.removeEventListener("focusout", handleFocusOut);
      iframeDocument.body.style.userSelect = "";
      iframeDocument.body.style.webkitUserSelect = "";
      delete iframeDocument.body.dataset.editorInteractionMode;
      iframeWindow.removeEventListener("scroll", handleScroll);
      resizeObserver?.disconnect();
      if (hoverTimer) clearTimeout(hoverTimer);
      if (scrollTimer) clearTimeout(scrollTimer);
    };

    reportHeight();
    measureBlockRects();
    iframeWindow.scrollTo(0, savedScrollRef.current);
    iframeReadyRef.current = true;
    setIsCanvasPreparing(false);

    const idToRestore = pendingSelectRef.current ?? selectedBlockId;
    pendingSelectRef.current = null;
    if (idToRestore) {
      const shouldReveal = selectionRevealRef.current;
      selectionRevealRef.current = false;
      window.setTimeout(() => {
        sendToIframe({
          type: "EDITOR_CMD_SELECT",
          blockId: idToRestore,
          scrollIntoView: shouldReveal,
          scrollBlock: shouldReveal ? "center" : "nearest",
        });
      }, 60);
    }
  }, [
    blocks,
    measureBlockRects,
    onDblClick,
    onDeselect,
    onInlineEditCommit,
    onInlineEditEnd,
    onInlineEditStart,
    onInlineEditUnavailable,
    onSelect,
    onSelectRegion,
    reportHeight,
    selectedBlockId,
    sendToIframe,
  ]);

  useEffect(() => {
    latestCompileInputRef.current = {
      template,
      sourceData,
    };
  }, [template, sourceData]);

  useEffect(() => {
    pendingSelectRef.current = selectedBlockId;
  }, [selectedBlockId]);

  useEffect(() => {
    if (!contextMenuState) return;
    if (contextMenuState.blockId === selectedBlockId || !selectedBlockId) return;
    setContextMenuState(null);
  }, [contextMenuState, selectedBlockId]);

  useEffect(() => {
    if (!isInlineEditing) return;
    setContextMenuState(null);
  }, [isInlineEditing]);

  useEffect(() => {
    if (!isLibraryDragActive && !isCanvasBlockDragActive) return;
    setContextMenuState(null);
  }, [isCanvasBlockDragActive, isLibraryDragActive]);

  useEffect(() => {
    if (!iframeReadyRef.current) return;

    const frame = window.requestAnimationFrame(() => {
      measureBlockRects();
    });

    return () => window.cancelAnimationFrame(frame);
  }, [blocks, measureBlockRects, selectedBlockId]);

  useEffect(() => {
    const selectedBlockIsNew =
      !!selectedBlockId &&
      !previousBlockIdsRef.current.includes(selectedBlockId);
    const revealRequested = revealSelectionKey !== lastRevealKeyRef.current;

    if (selectedBlockId && (selectedBlockIsNew || revealRequested)) {
      selectionRevealRef.current = true;
    }

    previousBlockIdsRef.current = blocks.map((block) => block.id);
    lastRevealKeyRef.current = revealSelectionKey;
  }, [blocks, revealSelectionKey, selectedBlockId]);

  useEffect(() => {
    // Suppress recompilation while the user is typing inline — recompiling
    // would destroy the contenteditable cursor and lose their position.
    if (isInlineEditing) return;

    if (debounceRef.current) clearTimeout(debounceRef.current);

    iframeReadyRef.current = false;
    setIsCanvasPreparing(true);

    debounceRef.current = setTimeout(() => {
      const {
        template: latestTemplate,
        sourceData: latestSourceData,
      } = latestCompileInputRef.current;

      setCanvasHtml(
        renderTemplateArtifact(latestTemplate, latestSourceData, {
          editorMetadata: true,
        }).html,
      );
    }, COMPILE_DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [template, sourceData, isInlineEditing]);

  useEffect(() => {
    if (!iframeReadyRef.current) {
      pendingSelectRef.current = selectedBlockId;
      return;
    }

    const shouldReveal = selectionRevealRef.current;
    selectionRevealRef.current = false;

    setSelectedRect(null);

    sendToIframe({
      type: "EDITOR_CMD_SELECT",
      blockId: selectedBlockId ?? null,
      scrollIntoView: shouldReveal,
      scrollBlock: shouldReveal ? "center" : "nearest",
    });

    if (selectedBlockId && shouldReveal) {
      focusCanvas();
    }
  }, [focusCanvas, selectedBlockId, sendToIframe]);

  const selectedBlock =
    blocks.find((block) => block.id === selectedBlockId) ?? null;
  const hoveredBlock =
    blocks.find((block) => block.id === hoveredBlockId) ?? null;
  const contextMenuBlock =
    blocks.find((block) => block.id === contextMenuState?.blockId) ?? null;
  const contextMenuBlockIndex = contextMenuBlock
    ? blocks.findIndex((block) => block.id === contextMenuBlock.id)
    : -1;
  const selectedBlockLabel = selectedBlock
    ? getBlockLabel(selectedBlock.type, selectedBlock.name)
    : null;
  const selectedBlockDescription = selectedBlock
    ? getBlockDescription(selectedBlock.type, selectedBlock.name)
    : "";
  const hoveredBlockLabel = hoveredBlock
    ? getBlockLabel(hoveredBlock.type, hoveredBlock.name)
    : null;
  const canvasBlocks = useMemo(
    () =>
      blockRects.map((rect) => {
        const block = blocks.find((entry) => entry.id === rect.blockId);
        return {
          ...rect,
          type: block?.type ?? rect.type,
          name: block?.name ?? rect.name,
        };
      }),
    [blockRects, blocks],
  );
  const contextMenuConfig =
    contextMenuState && contextMenuBlock
      ? {
          ...contextMenuState,
          canMoveUp: contextMenuBlockIndex > 0,
          canMoveDown:
            contextMenuBlockIndex >= 0 && contextMenuBlockIndex < blocks.length - 1,
        }
      : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-card px-5 py-2.5">
        <div className="flex items-center gap-3">
          <p className="text-xs font-semibold text-foreground">Canvas</p>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
            {blocks.length} {blocks.length === 1 ? "block" : "blocks"}
          </span>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
            Interactive
          </span>
          <span
            className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-600"
            title="Canvas renders the same HTML as preview and export"
          >
            Matches output
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
            {getCanvasModeLabel(editorMode)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isInlineEditing && inlineEditBlockId ? (
            <div className="hidden items-center gap-2 rounded-full border border-blue-200 bg-blue-50/90 px-3 py-1 text-[11px] font-medium text-blue-700 lg:inline-flex">
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                <span className="text-[9px]">T</span>
              </span>
              Editing Mode
            </div>
          ) : selectedBlockLabel ? (
            <div
              className="hidden max-w-[280px] items-center gap-2 rounded-full border border-primary/15 bg-primary/[0.05] px-3 py-1 text-[11px] font-medium text-slate-700 lg:inline-flex"
              title={
                selectedBlockDescription
                  ? `${selectedBlockLabel} - ${selectedBlockDescription}`
                  : selectedBlockLabel
              }
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <MousePointerClick className="h-3 w-3" />
              </span>
              <span className="truncate">{selectedBlockLabel}</span>
            </div>
          ) : hoveredBlockLabel ? (
            <div className="hidden rounded-full border border-sky-100 bg-sky-50/80 px-3 py-1 text-[11px] font-medium text-sky-700 lg:inline-flex">
              {hoveredEditableRegionLabel
                ? hoveredInlineEditable
                  ? hoveredEditableRegionLabel
                  : `${hoveredEditableRegionLabel} selected`
                : hoveredEditableProp
                  ? hoveredEditableProp
                  : `Hovering ${hoveredBlockLabel}`}
            </div>
          ) : null}

          {isLibraryDragActive ? (
            <div className="rounded-md border border-primary/20 bg-primary/5 px-2 py-0.5 text-[10px] font-medium text-primary drop-zone-pulse">
              Drag onto the page to insert
            </div>
          ) : isInlineEditing ? (
            <div className="hidden rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] text-blue-700 lg:inline-flex">
              Editing text
            </div>
          ) : null}
        </div>
      </div>

      <div
        ref={setDropRef}
        className={cn(
          "motion-premium flex-1 overflow-auto bg-[#e2e8f0] p-6 pb-12 scrollbar-thin",
          isOver && isLibraryDragActive && "bg-primary/[0.04]",
        )}
      >
        {blocks.length === 0 ? (
          <EmptyCanvasState isOver={isOver && isLibraryDragActive} />
        ) : (
          <div ref={containerRef} className="relative mx-auto max-w-[720px]">
            <div className="motion-panel relative overflow-visible rounded-[18px] border border-slate-300/30 bg-white shadow-[0_26px_80px_-48px_rgba(15,23,42,0.45)]">
              {isInlineEditing && inlineEditRect ? (
                <div
                  className="absolute z-30"
                  style={{
                    top: Math.max(12, inlineEditRect.top - 54),
                    left: Math.max(16, inlineEditRect.left),
                  }}
                >
                  <div className="motion-premium flex items-center gap-1 rounded-2xl border border-slate-200/90 bg-white/96 px-2 py-1.5 shadow-[0_18px_40px_-28px_rgba(15,23,42,0.4)] backdrop-blur">
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => inlineCommitRef.current?.()}
                      className="motion-premium inline-flex items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Done
                    </button>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => inlineCancelRef.current?.()}
                      className="motion-premium rounded-xl border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-950"
                    >
                      Esc
                    </button>
                    <div className="mx-1 h-4 w-px bg-slate-200" />
                    <button
                      type="button"
                      disabled
                      className="rounded-xl px-2 py-1 text-[11px] font-medium text-slate-400"
                      title="Bold formatting is coming next"
                    >
                      Bold
                    </button>
                    <button
                      type="button"
                      disabled
                      className="rounded-xl px-2 py-1 text-[11px] font-medium text-slate-400"
                      title="Link editing is coming next"
                    >
                      Link
                    </button>
                  </div>
                </div>
              ) : null}
                <iframe
                  ref={iframeRef}
                  srcDoc={canvasHtml}
                  onLoad={handleIframeLoad}
                  sandbox="allow-same-origin"
                title="Template editor canvas"
                className="block w-full rounded-[18px] border-0"
                style={{ height: iframeHeight }}
              />

              {isCanvasPreparing ? (
                <div className="motion-panel absolute inset-0 flex items-center justify-center rounded-[18px] bg-white/82 backdrop-blur-sm">
                  <div className="motion-premium rounded-2xl border border-slate-200 bg-white/95 px-5 py-4 text-center shadow-sm animate-in fade-in zoom-in-95 duration-150">
                    <div className="motion-premium mx-auto inline-flex rounded-2xl bg-sky-50 p-3 text-sky-600">
                      <LoaderCircle className="h-5 w-5 animate-spin" />
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-900">
                      Preparing canvas
                    </p>
                    <p className="mt-1 text-xs leading-6 text-slate-500">
                      Rebuilding the interactive editing surface so the page stays stable.
                    </p>
                  </div>
                </div>
              ) : null}

              <BlockOverlayLayer
                selectedBlockId={selectedBlockId}
                selectedBlock={selectedBlock}
                selectedRect={selectedRect}
                hoveredBlockId={hoveredBlockId}
                hoveredBlock={hoveredBlock}
                hoveredRect={hoveredRect}
                isLibraryDragActive={isLibraryDragActive}
                isCanvasDragActive={isCanvasBlockDragActive}
                activeDropIndex={activeDropIndex}
                isOver={isOver}
                isInlineEditing={isInlineEditing}
                inlineEditRect={inlineEditRect}
                inlineEditLabel={inlineEditLabel}
                blockRects={canvasBlocks}
                canvasFeedback={canvasFeedback}
                spotlightBlockId={spotlightBlockId}
                spotlightKey={spotlightKey}
                customHtmlFieldTargetLabel={customHtmlFieldTargetLabel}
                quickInsertPresets={quickInsertPresets}
                recentQuickInsertTypes={recentQuickInsertTypes}
                onChooseCustomHtmlFieldType={onChooseCustomHtmlFieldType}
                contextMenu={contextMenuConfig}
                onContextMenuOpenChange={(open) => {
                  if (!open) {
                    setContextMenuState(null);
                  }
                }}
                onDuplicate={() =>
                  contextMenuState?.blockId
                    ? onDuplicate(contextMenuState.blockId)
                    : selectedBlockId
                      ? onDuplicate(selectedBlockId)
                      : null
                }
                onRemove={() =>
                  contextMenuState?.blockId
                    ? onRemove(contextMenuState.blockId)
                    : selectedBlockId
                      ? onRemove(selectedBlockId)
                      : null
                }
                onMoveUp={() =>
                  contextMenuState?.blockId
                    ? onMoveUp?.(contextMenuState.blockId)
                    : selectedBlockId
                      ? onMoveUp?.(selectedBlockId)
                      : null
                }
                onMoveDown={() =>
                  contextMenuState?.blockId
                    ? onMoveDown?.(contextMenuState.blockId)
                    : selectedBlockId
                      ? onMoveDown?.(selectedBlockId)
                      : null
                }
                onQuickInsertAt={onQuickInsertBlockAt}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
