import { useCallback, useState } from "react";
import { getBlockLabel, blockAcceptsChildren, canInsertChildInto } from "@/lib/blocks/registry";
import {
  PointerSensor,
  type DragOverEvent,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";

import { useEditorStore } from "@/stores/editor-store";
import type { BlockPreset, EditorBlock, TemplateRecord } from "@/types/template";

type ActiveDragData = {
  origin?: "library" | "canvas";
  preset?: BlockPreset;
  blockId?: string;
};

/** Recursively find a block by ID in a nested block tree. */
function findBlockInTree(
  blocks: EditorBlock[],
  id: string,
): EditorBlock | undefined {
  for (const block of blocks) {
    if (block.id === id) return block;
    if (block.children?.length) {
      const found = findBlockInTree(block.children, id);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Parse a gap droppable ID.
 * Top-level gaps: "gap-{index}"
 * Nested gaps:    "gap-{parentId}-{index}"
 */
function parseGapId(id: string): { parentId: string | null; index: number } | null {
  if (!id.startsWith("gap-")) return null;
  const rest = id.slice(4);

  // Try nested gap first: "gap-{parentId}-{index}" where parentId contains a dash
  const lastDash = rest.lastIndexOf("-");
  if (lastDash > 0) {
    const maybeIndex = parseInt(rest.slice(lastDash + 1), 10);
    if (!Number.isNaN(maybeIndex)) {
      return { parentId: rest.slice(0, lastDash), index: maybeIndex };
    }
  }

  // Top-level gap: "gap-{index}"
  const index = parseInt(rest, 10);
  if (!Number.isNaN(index)) {
    return { parentId: null, index };
  }

  return null;
}

export function useEditorDragDrop(template: TemplateRecord | null) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const [activeDragOrigin, setActiveDragOrigin] = useState<
    "library" | "canvas" | null
  >(null);
  const [activeDropIndex, setActiveDropIndex] = useState<number | null>(null);
  const [activeDropParentId, setActiveDropParentId] = useState<string | null>(null);

  const insertBlock = useEditorStore((state) => state.insertBlock);
  const moveBlock = useEditorStore((state) => state.moveBlock);
  const moveBlockToIndex = useEditorStore((state) => state.moveBlockToIndex);
  const selectBlock = useEditorStore((state) => state.selectBlock);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current as ActiveDragData | undefined;

    if (data?.origin === "library" && data.preset) {
      setActiveDragOrigin("library");
      setActiveLabel(data.preset.name);
      return;
    }

    if (data?.origin === "canvas") {
      setActiveDragOrigin("canvas");
      if (data.blockId && template) {
        const block = findBlockInTree(template.blocks, data.blockId);
        if (block) {
          setActiveLabel(getBlockLabel(block.type, block.name));
          selectBlock(block.id);
          return;
        }
      }
      setActiveLabel("Block");
    }
  }, [selectBlock, template]);

  const handleDragOver = useCallback((event: DragOverEvent) => {
    const { over } = event;

    if (!over) {
      setActiveDropIndex(null);
      setActiveDropParentId(null);
      return;
    }

    const overId = String(over.id);
    const gap = parseGapId(overId);
    if (gap) {
      setActiveDropIndex(gap.index);
      setActiveDropParentId(gap.parentId);
      return;
    }

    if (template) {
      // Check if hovering over a layout block that accepts children
      const overBlock = findBlockInTree(template.blocks, overId);
      if (overBlock && blockAcceptsChildren(overBlock.type)) {
        setActiveDropIndex(overBlock.children?.length ?? 0);
        setActiveDropParentId(overBlock.id);
        return;
      }

      const overIndex = template.blocks.findIndex((block) => block.id === overId);
      if (overIndex >= 0) {
        setActiveDropIndex(overIndex + 1);
        setActiveDropParentId(null);
        return;
      }
    }

    setActiveDropIndex(null);
    setActiveDropParentId(null);
  }, [template]);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const dropIndex = activeDropIndex;
      const dropParentId = activeDropParentId;

      setActiveLabel(null);
      setActiveDragOrigin(null);
      setActiveDropIndex(null);
      setActiveDropParentId(null);

      const { active, over } = event;
      if (!over || !template) return;

      const data = active.data.current as ActiveDragData | undefined;
      const overId = String(over.id);

      if (data?.origin === "library" && data.preset) {
        if (overId === "canvas-root") {
          insertBlock(data.preset);
          return;
        }

        const gap = parseGapId(overId);
        if (gap) {
          insertBlock(
            data.preset,
            gap.index,
            gap.parentId ?? undefined,
          );
          return;
        }

        // Dropping onto a layout block — insert as child
        const overBlock = findBlockInTree(template.blocks, overId);
        if (
          overBlock &&
          blockAcceptsChildren(overBlock.type) &&
          canInsertChildInto(overBlock.type, data.preset.type)
        ) {
          insertBlock(
            data.preset,
            overBlock.children?.length ?? 0,
            overBlock.id,
          );
          return;
        }

        const overIndex = template.blocks.findIndex(
          (block) => block.id === overId,
        );
        insertBlock(data.preset, overIndex < 0 ? undefined : overIndex + 1);
        return;
      }

      if (data?.origin === "canvas") {
        if (data.blockId && dropIndex !== null) {
          moveBlockToIndex(data.blockId, dropIndex, dropParentId ?? undefined);
          return;
        }

        if (overId === "canvas-root") return;
        if (active.id !== over.id) {
          moveBlock(String(active.id), overId);
        }
      }
    },
    [activeDropIndex, activeDropParentId, insertBlock, moveBlock, moveBlockToIndex, template],
  );

  const handleDragCancel = useCallback(() => {
    setActiveLabel(null);
    setActiveDragOrigin(null);
    setActiveDropIndex(null);
    setActiveDropParentId(null);
  }, []);

  return {
    sensors,
    activeLabel,
    activeDragOrigin,
    activeDropIndex,
    activeDropParentId,
    handleDragStart,
    handleDragOver,
    handleDragEnd,
    handleDragCancel,
  };
}
