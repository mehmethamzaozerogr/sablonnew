import { useCallback, useEffect, useMemo, useRef } from "react";

import {
  extractHtmlVarOccurrences,
  type HtmlVarOccurrence,
} from "@/lib/bindings/html-vars";
import {
  annotateCustomHtmlForEditor,
  createCustomHtmlField,
  createVariableSegment,
  getCustomHtmlInsertionTargets,
  getInlineEditAvailability,
  getCustomHtmlTextRegionsWithFallback,
  normalizeInlineSegments,
  updateCustomHtmlRegionDefinition,
  updateCustomHtmlRegionContent,
  updateCustomHtmlRegionHref,
  updateCustomHtmlRegionStyle,
  type CreateCustomHtmlFieldInput,
  type HtmlInsertionTarget,
  type HtmlTextRegion,
  type HtmlTextRegionStyle,
  type InlineSegment,
} from "@/lib/editor/custom-html-text";
import { sanitizeCustomHtmlForApp } from "@/lib/security/sanitize-custom-html";
import { useEditorStore } from "@/stores/editor-store";

type UseEditorEditSessionOptions = {
  setTextEditorFocusToken: React.Dispatch<React.SetStateAction<number>>;
};

/**
 * Owns the edit-commit timer, begin/commit session wrappers, derived
 * custom-HTML state, selection-sync effects, and all custom-HTML editing
 * callbacks that were previously inline in EditorShellContent.
 */
export function useEditorEditSession(options: UseEditorEditSessionOptions) {
  const { setTextEditorFocusToken } = options;

  const template = useEditorStore((state) => state.template);
  const selectedBlockId = useEditorStore((state) => state.selectedBlockId);
  const selection = useEditorStore((state) => state.selection);
  const editorMode = useEditorStore((state) => state.editorMode);

  const selectBlock = useEditorStore((state) => state.selectBlock);
  const selectRegion = useEditorStore((state) => state.selectRegion);
  const selectToken = useEditorStore((state) => state.selectToken);
  const clearSelection = useEditorStore((state) => state.clearSelection);
  const setEditorMode = useEditorStore((state) => state.setEditorMode);
  const beginEditSession = useEditorStore((state) => state.beginEditSession);
  const commitEditSession = useEditorStore((state) => state.commitEditSession);
  const updateBlockProp = useEditorStore((state) => state.updateBlockProp);
  const replaceHtmlVar = useEditorStore((state) => state.replaceHtmlVar);

  // ---- edit commit timer ----
  const editCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingEditCommit = useCallback(() => {
    if (editCommitTimerRef.current) {
      clearTimeout(editCommitTimerRef.current);
      editCommitTimerRef.current = null;
    }
  }, []);

  const scheduleEditCommit = useCallback(
    (delay = 900) => {
      clearPendingEditCommit();
      editCommitTimerRef.current = setTimeout(() => {
        commitEditSession();
        editCommitTimerRef.current = null;
      }, delay);
    },
    [clearPendingEditCommit, commitEditSession],
  );

  const commitCustomHtmlEditSession = useCallback(() => {
    clearPendingEditCommit();
    commitEditSession();
  }, [clearPendingEditCommit, commitEditSession]);

  const beginCustomHtmlEditSession = useCallback(() => {
    beginEditSession();
  }, [beginEditSession]);

  // cleanup on unmount
  useEffect(() => () => clearPendingEditCommit(), [clearPendingEditCommit]);

  // ---- derived custom-HTML state ----
  const selectedBlock = useMemo(
    () =>
      template?.blocks.find((block) => block.id === selectedBlockId) ?? null,
    [template, selectedBlockId],
  );

  const selectedCustomHtmlRowMode = useMemo(() => {
    if (!selectedBlock || selectedBlock.type !== "customHtml") return false;
    return String(selectedBlock.props["htmlSectionKind"] ?? "") === "tbody-row";
  }, [selectedBlock]);

  const selectedCustomHtmlRegions = useMemo(() => {
    if (!selectedBlock || selectedBlock.type !== "customHtml") return [];
    const rawHtml = String(selectedBlock.props["html"] ?? "");
    const annotated = annotateCustomHtmlForEditor(
      rawHtml,
      selectedCustomHtmlRowMode,
    );
    return annotated.regions.length
      ? annotated.regions
      : getCustomHtmlTextRegionsWithFallback(
          sanitizeCustomHtmlForApp(rawHtml),
          rawHtml,
          selectedCustomHtmlRowMode,
        );
  }, [selectedBlock, selectedCustomHtmlRowMode]);

  const selectedCustomHtmlInsertionTargets = useMemo<HtmlInsertionTarget[]>(
    () => {
      if (!selectedBlock || selectedBlock.type !== "customHtml") return [];
      const rawHtml = String(selectedBlock.props["html"] ?? "");
      return getCustomHtmlInsertionTargets(rawHtml, selectedCustomHtmlRowMode);
    },
    [selectedBlock, selectedCustomHtmlRowMode],
  );

  const activeHtmlVar = useMemo(
    () =>
      selection.kind === "token"
        ? { blockId: selection.blockId, occurrenceId: selection.occurrenceId }
        : null,
    [selection],
  );

  const activeTextRegion = useMemo(
    () =>
      selection.kind === "region"
        ? { blockId: selection.blockId, regionId: selection.regionId }
        : null,
    [selection],
  );

  // ---- selection sync effects ----
  useEffect(() => {
    if (!selectedBlock || selectedBlock.type !== "customHtml") {
      if (selection.kind === "region" || selection.kind === "token") {
        if (selectedBlockId) {
          selectBlock(selectedBlockId);
        } else {
          clearSelection();
        }
      }
      return;
    }

    if (selection.kind === "token" && selection.blockId === selectedBlock.id) {
      const rawHtml = String(selectedBlock.props["html"] ?? "");
      const occurrences = extractHtmlVarOccurrences(rawHtml);
      if (
        !occurrences.some(
          (occurrence) => occurrence.id === selection.occurrenceId,
        )
      ) {
        selectBlock(selectedBlock.id);
      }
    }

    if (selection.kind === "region" && selection.blockId === selectedBlock.id) {
      if (
        !selectedCustomHtmlRegions.some(
          (region) => region.id === selection.regionId,
        )
      ) {
        selectBlock(selectedBlock.id);
      }
    }
  }, [
    clearSelection,
    selectBlock,
    selectedBlock,
    selectedBlockId,
    selectedCustomHtmlRegions,
    selection,
  ]);

  useEffect(() => {
    if (editorMode === "select") return;
    if (!selectedBlock || selectedBlock.type !== "customHtml") {
      setEditorMode("select");
      return;
    }
    if (!activeTextRegion || activeTextRegion.blockId !== selectedBlock.id) {
      setEditorMode("select");
    }
  }, [activeTextRegion, editorMode, selectedBlock, setEditorMode]);

  // ---- custom HTML editing callbacks ----

  const findCustomHtmlRegionById = useCallback(
    (blockId: string, regionId: string) => {
      const block = template?.blocks.find((entry) => entry.id === blockId);
      if (!block || block.type !== "customHtml") {
        return null;
      }

      const rowMode =
        String(block.props["htmlSectionKind"] ?? "") === "tbody-row";
      const rawHtml = String(block.props["html"] ?? "");
      const annotated = annotateCustomHtmlForEditor(rawHtml, rowMode);
      const regions = annotated.regions.length
        ? annotated.regions
        : getCustomHtmlTextRegionsWithFallback(
            sanitizeCustomHtmlForApp(rawHtml),
            rawHtml,
            rowMode,
          );
      const region = regions.find((entry) => entry.id === regionId) ?? null;

      return region ? { block, region, rowMode } : null;
    },
    [template],
  );

  const handleSelect = useCallback(
    (id: string) => {
      commitCustomHtmlEditSession();
      selectBlock(id);
      setEditorMode("select");
    },
    [commitCustomHtmlEditSession, selectBlock, setEditorMode],
  );

  const handleSelectHtmlOccurrence = useCallback(
    (blockId: string, occurrence: HtmlVarOccurrence) => {
      commitCustomHtmlEditSession();
      selectToken(blockId, occurrence.id);
      setEditorMode("select");
    },
    [commitCustomHtmlEditSession, selectToken, setEditorMode],
  );

  const handleReplaceHtmlOccurrence = useCallback(
    (blockId: string, occurrenceId: string, newPath: string) => {
      replaceHtmlVar(blockId, occurrenceId, newPath);
      selectToken(blockId, occurrenceId);
    },
    [replaceHtmlVar, selectToken],
  );

  const handleSelectTextRegion = useCallback(
    (blockId: string, region: HtmlTextRegion) => {
      commitCustomHtmlEditSession();
      selectRegion(blockId, region.id);
      setEditorMode("select");
    },
    [commitCustomHtmlEditSession, selectRegion, setEditorMode],
  );

  const handleSelectTextRegionById = useCallback(
    (blockId: string, regionId: string) => {
      const match = findCustomHtmlRegionById(blockId, regionId);
      if (!match) return;

      handleSelectTextRegion(blockId, match.region);
    },
    [findCustomHtmlRegionById, handleSelectTextRegion],
  );

  const handleEditTextRegion = useCallback(
    (blockId: string, region: HtmlTextRegion) => {
      commitCustomHtmlEditSession();
      selectRegion(blockId, region.id);
      setEditorMode("edit-content");
      setTextEditorFocusToken((current) => current + 1);
    },
    [commitCustomHtmlEditSession, selectRegion, setEditorMode, setTextEditorFocusToken],
  );

  const handleEditTextRegionById = useCallback(
    (blockId: string, regionId: string) => {
      const match = findCustomHtmlRegionById(blockId, regionId);
      if (!match) {
        return {
          ok: false as const,
          reason:
            "This text region could not be matched back to the current Custom HTML source.",
        };
      }

      const availability = getInlineEditAvailability(match.region);
      if (!availability.editable) {
        handleSelectTextRegion(blockId, match.region);
        return {
          ok: false as const,
          reason:
            availability.reason ??
            "This region cannot be edited inline. Use the inspector editor instead.",
        };
      }

      handleEditTextRegion(blockId, match.region);
      return {
        ok: true as const,
      };
    },
    [findCustomHtmlRegionById, handleEditTextRegion, handleSelectTextRegion],
  );

  const handleStyleTextRegion = useCallback(
    (blockId: string, region: HtmlTextRegion) => {
      commitCustomHtmlEditSession();
      selectRegion(blockId, region.id);
      setEditorMode("edit-style");
    },
    [commitCustomHtmlEditSession, selectRegion, setEditorMode],
  );

  const handleInsertVariableIntoRegion = useCallback(
    (blockId: string, path: string) => {
      if (!template) return;

      const block = template.blocks.find((entry) => entry.id === blockId);
      if (!block || block.type !== "customHtml") return;

      const rowMode =
        String(block.props["htmlSectionKind"] ?? "") === "tbody-row";
      const rawHtml = String(block.props["html"] ?? "");
      const safeHtml = sanitizeCustomHtmlForApp(rawHtml);
      const regions = getCustomHtmlTextRegionsWithFallback(
        safeHtml,
        rawHtml,
        rowMode,
      );
      const targetRegionId =
        activeTextRegion?.blockId === blockId
          ? activeTextRegion.regionId
          : null;
      const region = regions.find((entry) => entry.id === targetRegionId);
      if (!region || !region.supportsStructuredEditing || region.readonly) {
        return;
      }

      beginCustomHtmlEditSession();
      const nextSegments = normalizeInlineSegments([
        ...region.segments,
        createVariableSegment(path),
      ]);
      const currentHtml = String(block.props["html"] ?? "");
      const nextHtml = updateCustomHtmlRegionContent(
        currentHtml,
        region.id,
        nextSegments,
        rowMode,
      );

      if (nextHtml !== currentHtml) {
        updateBlockProp(block.id, "html", nextHtml);
      }

      selectRegion(block.id, region.id);
      setEditorMode("edit-content");
      setTextEditorFocusToken((current) => current + 1);
      commitCustomHtmlEditSession();
    },
    [
      activeTextRegion,
      beginCustomHtmlEditSession,
      commitCustomHtmlEditSession,
      selectRegion,
      setEditorMode,
      setTextEditorFocusToken,
      template,
      updateBlockProp,
    ],
  );

  const handleCreateField = useCallback(
    (input: CreateCustomHtmlFieldInput) => {
      if (!selectedBlock || selectedBlock.type !== "customHtml") {
        return {
          ok: false as const,
          reason: "Select a Custom HTML block before creating a field.",
        };
      }

      const currentHtml = String(selectedBlock.props["html"] ?? "");
      const result = createCustomHtmlField(
        currentHtml,
        input,
        selectedCustomHtmlRowMode,
      );

      if (!result.ok) {
        return result;
      }

      beginCustomHtmlEditSession();
      updateBlockProp(selectedBlock.id, "html", result.html);
      selectRegion(selectedBlock.id, result.regionId);
      setEditorMode("edit-content");
      setTextEditorFocusToken((current) => current + 1);
      commitCustomHtmlEditSession();

      return result;
    },
    [
      beginCustomHtmlEditSession,
      commitCustomHtmlEditSession,
      selectedBlock,
      selectedCustomHtmlRowMode,
      selectRegion,
      setEditorMode,
      setTextEditorFocusToken,
      updateBlockProp,
    ],
  );

  const handleUpdateSelectedRegionDefinition = useCallback(
    (patch: { label?: string; fieldType?: HtmlTextRegion["fieldType"]; fallbackText?: string }) => {
      if (
        !selectedBlock ||
        selectedBlock.type !== "customHtml" ||
        !activeTextRegion ||
        activeTextRegion.blockId !== selectedBlock.id
      ) {
        return;
      }

      const currentHtml = String(selectedBlock.props["html"] ?? "");
      const nextHtml = updateCustomHtmlRegionDefinition(
        currentHtml,
        activeTextRegion.regionId,
        patch,
        selectedCustomHtmlRowMode,
      );

      if (nextHtml === currentHtml) {
        return;
      }

      beginCustomHtmlEditSession();
      updateBlockProp(selectedBlock.id, "html", nextHtml);
      scheduleEditCommit();
    },
    [
      activeTextRegion,
      beginCustomHtmlEditSession,
      scheduleEditCommit,
      selectedBlock,
      selectedCustomHtmlRowMode,
      updateBlockProp,
    ],
  );

  const handleChangeSelectedRegionSegments = useCallback(
    (segments: InlineSegment[]) => {
      if (
        !selectedBlock ||
        selectedBlock.type !== "customHtml" ||
        !activeTextRegion ||
        activeTextRegion.blockId !== selectedBlock.id
      ) {
        return;
      }

      const selectedRegion = selectedCustomHtmlRegions.find(
        (region) => region.id === activeTextRegion.regionId,
      );
      if (!selectedRegion || selectedRegion.readonly) return;

      beginCustomHtmlEditSession();
      setEditorMode("edit-content");

      const currentHtml = String(selectedBlock.props["html"] ?? "");
      const nextHtml = updateCustomHtmlRegionContent(
        currentHtml,
        activeTextRegion.regionId,
        segments,
        selectedCustomHtmlRowMode,
      );

      if (nextHtml !== currentHtml) {
        updateBlockProp(selectedBlock.id, "html", nextHtml);
        scheduleEditCommit();
      }
    },
    [
      activeTextRegion,
      beginCustomHtmlEditSession,
      scheduleEditCommit,
      selectedBlock,
      selectedCustomHtmlRegions,
      selectedCustomHtmlRowMode,
      setEditorMode,
      updateBlockProp,
    ],
  );

  const handleCommitTextRegionSegments = useCallback(
    (blockId: string, region: HtmlTextRegion, segments: InlineSegment[]) => {
      if (!template) return;

      const block = template.blocks.find((entry) => entry.id === blockId);
      if (!block || block.type !== "customHtml" || region.readonly) return;

      const rowMode =
        String(block.props["htmlSectionKind"] ?? "") === "tbody-row";
      const currentHtml = String(block.props["html"] ?? "");
      const nextHtml = updateCustomHtmlRegionContent(
        currentHtml,
        region.id,
        segments,
        rowMode,
      );

      if (nextHtml === currentHtml) {
        selectRegion(block.id, region.id);
        setEditorMode("select");
        return;
      }

      beginCustomHtmlEditSession();
      updateBlockProp(block.id, "html", nextHtml);
      selectRegion(block.id, region.id);
      commitCustomHtmlEditSession();
      setEditorMode("select");
    },
    [
      beginCustomHtmlEditSession,
      commitCustomHtmlEditSession,
      selectRegion,
      setEditorMode,
      template,
      updateBlockProp,
    ],
  );

  const handleInlineCanvasRegionChange = useCallback(
    (blockId: string, regionId: string, value: string) => {
      const match = findCustomHtmlRegionById(blockId, regionId);
      if (!match) return;

      const availability = getInlineEditAvailability(match.region);
      if (!availability.editable) return;

      beginCustomHtmlEditSession();
      selectRegion(blockId, regionId);
      setEditorMode("edit-content");

      const currentHtml = String(match.block.props["html"] ?? "");
      const nextHtml = updateCustomHtmlRegionContent(
        currentHtml,
        regionId,
        normalizeInlineSegments([{ type: "text", value }]),
        match.rowMode,
      );

      if (nextHtml !== currentHtml) {
        updateBlockProp(match.block.id, "html", nextHtml);
        scheduleEditCommit();
      }
    },
    [
      beginCustomHtmlEditSession,
      findCustomHtmlRegionById,
      scheduleEditCommit,
      selectRegion,
      setEditorMode,
      updateBlockProp,
    ],
  );

  const handleInlineCanvasRegionCommit = useCallback(
    (blockId: string, regionId: string, value: string) => {
      const match = findCustomHtmlRegionById(blockId, regionId);
      if (!match) return;

      const availability = getInlineEditAvailability(match.region);
      if (!availability.editable) return;

      beginCustomHtmlEditSession();
      selectRegion(blockId, regionId);
      setEditorMode("edit-content");

      const currentHtml = String(match.block.props["html"] ?? "");
      const nextHtml = updateCustomHtmlRegionContent(
        currentHtml,
        regionId,
        normalizeInlineSegments([{ type: "text", value }]),
        match.rowMode,
      );

      if (nextHtml !== currentHtml) {
        updateBlockProp(match.block.id, "html", nextHtml);
      }

      commitCustomHtmlEditSession();
      setEditorMode("select");
    },
    [
      beginCustomHtmlEditSession,
      commitCustomHtmlEditSession,
      findCustomHtmlRegionById,
      selectRegion,
      setEditorMode,
      updateBlockProp,
    ],
  );

  const handleChangeSelectedRegionStyle = useCallback(
    (patch: Partial<HtmlTextRegionStyle>) => {
      if (
        !selectedBlock ||
        selectedBlock.type !== "customHtml" ||
        !activeTextRegion ||
        activeTextRegion.blockId !== selectedBlock.id
      ) {
        return;
      }

      const selectedRegion = selectedCustomHtmlRegions.find(
        (region) => region.id === activeTextRegion.regionId,
      );
      if (!selectedRegion || selectedRegion.readonly) return;

      beginCustomHtmlEditSession();
      setEditorMode("edit-style");

      const currentHtml = String(selectedBlock.props["html"] ?? "");
      const nextHtml = updateCustomHtmlRegionStyle(
        currentHtml,
        activeTextRegion.regionId,
        patch,
        selectedCustomHtmlRowMode,
      );

      if (nextHtml !== currentHtml) {
        updateBlockProp(selectedBlock.id, "html", nextHtml);
        scheduleEditCommit();
      }
    },
    [
      activeTextRegion,
      beginCustomHtmlEditSession,
      scheduleEditCommit,
      selectedBlock,
      selectedCustomHtmlRegions,
      selectedCustomHtmlRowMode,
      setEditorMode,
      updateBlockProp,
    ],
  );

  const handleChangeSelectedRegionHref = useCallback(
    (href: string) => {
      if (
        !selectedBlock ||
        selectedBlock.type !== "customHtml" ||
        !activeTextRegion ||
        activeTextRegion.blockId !== selectedBlock.id
      ) {
        return;
      }

      const selectedRegion = selectedCustomHtmlRegions.find(
        (region) => region.id === activeTextRegion.regionId,
      );
      if (!selectedRegion || selectedRegion.readonly) return;

      beginCustomHtmlEditSession();
      setEditorMode("edit-content");

      const currentHtml = String(selectedBlock.props["html"] ?? "");
      const nextHtml = updateCustomHtmlRegionHref(
        currentHtml,
        activeTextRegion.regionId,
        href,
        selectedCustomHtmlRowMode,
      );

      if (nextHtml !== currentHtml) {
        updateBlockProp(selectedBlock.id, "html", nextHtml);
        scheduleEditCommit();
      }
    },
    [
      activeTextRegion,
      beginCustomHtmlEditSession,
      scheduleEditCommit,
      selectedBlock,
      selectedCustomHtmlRegions,
      selectedCustomHtmlRowMode,
      setEditorMode,
      updateBlockProp,
    ],
  );

  const handleChangeSelectedRawHtml = useCallback(
    (value: string) => {
      if (!selectedBlock || selectedBlock.type !== "customHtml") return;
      beginCustomHtmlEditSession();
      updateBlockProp(selectedBlock.id, "html", value);
      scheduleEditCommit(1200);
    },
    [
      beginCustomHtmlEditSession,
      scheduleEditCommit,
      selectedBlock,
      updateBlockProp,
    ],
  );

  return {
    // derived state needed by JSX
    selectedBlock,
    selectedCustomHtmlRegions,
    selectedCustomHtmlInsertionTargets,
    selectedCustomHtmlRowMode,
    activeHtmlVar,
    activeTextRegion,

    // session control
    commitCustomHtmlEditSession,

    // handlers consumed by canvas / inspector
    handleSelect,
    handleSelectHtmlOccurrence,
    handleReplaceHtmlOccurrence,
    handleSelectTextRegion,
    handleSelectTextRegionById,
    handleEditTextRegion,
    handleEditTextRegionById,
    handleStyleTextRegion,
    handleInsertVariableIntoRegion,
    handleCreateField,
    handleUpdateSelectedRegionDefinition,
    handleChangeSelectedRegionSegments,
    handleCommitTextRegionSegments,
    handleInlineCanvasRegionChange,
    handleInlineCanvasRegionCommit,
    handleChangeSelectedRegionStyle,
    handleChangeSelectedRegionHref,
    handleChangeSelectedRawHtml,
  };
}
