"use client";

import { useEffect, type RefObject } from "react";

import {
  resolvePrimaryEditorShortcutIntent,
  shouldHandleEditorKeyboardEvent,
} from "@/lib/editor/keyboard-shortcuts";
import { useEditorStore } from "@/stores/editor-store";
import { toast, toastDebounced, toastWithAction } from "@/stores/toast-store";

type UseEditorKeyboardOptions = {
  scopeRef: RefObject<HTMLElement | null>;
  onManualSave: () => void;
  onSaveVersion: () => void;
  onCommitEditSession: () => void;
  onTogglePreview: () => void;
  onOpenShortcuts: () => void;
};

export function useEditorKeyboard(options: UseEditorKeyboardOptions) {
  const {
    scopeRef,
    onManualSave,
    onSaveVersion,
    onCommitEditSession,
    onTogglePreview,
    onOpenShortcuts,
  } = options;

  const template = useEditorStore((state) => state.template);
  const selectedBlockId = useEditorStore((state) => state.selectedBlockId);
  const selection = useEditorStore((state) => state.selection);
  const editorMode = useEditorStore((state) => state.editorMode);
  const canUndo = useEditorStore((state) => state.canUndo);
  const canRedo = useEditorStore((state) => state.canRedo);

  const clearSelection = useEditorStore((state) => state.clearSelection);
  const setEditorMode = useEditorStore((state) => state.setEditorMode);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  const removeBlock = useEditorStore((state) => state.removeBlock);
  const duplicateBlock = useEditorStore((state) => state.duplicateBlock);
  const moveBlockUp = useEditorStore((state) => state.moveBlockUp);
  const moveBlockDown = useEditorStore((state) => state.moveBlockDown);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const scopeRoot = scopeRef.current;
      const primaryIntent = resolvePrimaryEditorShortcutIntent(event, scopeRoot);
      if (primaryIntent) {
        event.preventDefault();

        if (primaryIntent === "undo") {
          if (canUndo) {
            undo();
            toastDebounced("undo-redo", "Undid last change", "info", 1800);
          }
          return;
        }

        if (primaryIntent === "redo") {
          if (canRedo) {
            redo();
            toastDebounced("undo-redo", "Redid last change", "info", 1800);
          }
          return;
        }

        if (primaryIntent === "save") {
          if (template) {
            onManualSave();
          }
          return;
        }

        if (template) {
          onSaveVersion();
        }
        return;
      }

      if (!shouldHandleEditorKeyboardEvent(event, scopeRoot)) {
        return;
      }

      const ctrl = event.ctrlKey || event.metaKey;

      switch (event.key) {

        case "p":
          if (ctrl) {
            event.preventDefault();
            onTogglePreview();
            return;
          }
          break;

        case "Escape": {
          const activeElement = document.activeElement;

          if (editorMode !== "select") {
            event.preventDefault();
            onCommitEditSession();
            setEditorMode("select");
            if (activeElement instanceof HTMLElement) {
              activeElement.blur();
            }
            return;
          }

          if (selectedBlockId || selection.kind !== "none") {
            event.preventDefault();
            clearSelection();
            return;
          }
          break;
        }

        case "Delete":
        case "Backspace":
          if (selectedBlockId) {
            removeBlock(selectedBlockId);
            toastWithAction("Block deleted", {
              variant: "warning",
              duration: 3000,
              actionLabel: "Undo",
              onAction: () => {
                undo();
                toast("Block restored.", "info", 1800);
              },
            });
            return;
          }
          break;

        case "d":
          if (ctrl && selectedBlockId) {
            event.preventDefault();
            duplicateBlock(selectedBlockId);
            toast("Block duplicated", "success", 2000);
            return;
          }
          break;

        case "ArrowUp":
          if (event.altKey && selectedBlockId) {
            event.preventDefault();
            moveBlockUp(selectedBlockId);
            return;
          }
          break;

        case "ArrowDown":
          if (event.altKey && selectedBlockId) {
            event.preventDefault();
            moveBlockDown(selectedBlockId);
            return;
          }
          break;

        case "?":
          event.preventDefault();
          onOpenShortcuts();
          return;

        default:
          return;
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    canRedo,
    canUndo,
    clearSelection,
    duplicateBlock,
    editorMode,
    moveBlockDown,
    moveBlockUp,
    onCommitEditSession,
    onManualSave,
    onOpenShortcuts,
    onSaveVersion,
    onTogglePreview,
    redo,
    removeBlock,
    scopeRef,
    selectedBlockId,
    selection.kind,
    setEditorMode,
    template,
    undo,
  ]);
}
