import type {
  SaveStatus,
  TemplateDraftDocument,
  TemplateRecoveryDocument,
  TemplateVersionSnapshot,
} from "@/lib/persistence/template-persistence.types";
import type { InMemoryEditorSessionSnapshot } from "@/lib/editor/editor-session-cache";
import type { TemplateRecord } from "@/types/template";

export type VersionHistoryEntry = {
  id: string;
  label: string;
  savedAt: string;
  blocks: TemplateRecord["blocks"];
  note?: string | null;
  revision?: number;
  isPublished?: boolean;
  snapshot?: TemplateRecord;
};

export type RecoverableTemplateState = {
  template: TemplateRecord;
  source: "initial" | "draft" | "recovery" | "memory";
  isDirty: boolean;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  persistenceRevision: number | null;
  publishedAt: string | null;
  publishedVersionId: string | null;
  versionHistory: VersionHistoryEntry[];
};

export function toVersionHistoryEntry(
  version: TemplateVersionSnapshot,
  publishedVersionId: string | null,
): VersionHistoryEntry {
  return {
    id: version.id,
    label: version.label,
    savedAt: version.createdAt,
    blocks: version.snapshot.blocks,
    note: version.note,
    revision: version.revision,
    isPublished: version.id === publishedVersionId,
    snapshot: version.snapshot,
  };
}

function getIsoTimestamp(value: string | null | undefined) {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function pickRecoverableTemplateState(args: {
  initialTemplate: TemplateRecord;
  draft: TemplateDraftDocument | null;
  recovery: TemplateRecoveryDocument | null;
  versions: TemplateVersionSnapshot[];
  memoryState?: InMemoryEditorSessionSnapshot | null;
}): RecoverableTemplateState {
  const { initialTemplate, draft, recovery, versions, memoryState } = args;
  const publishedVersionId = draft?.metadata.publishedVersionId ?? null;
  const versionHistory = versions.map((version) =>
    toVersionHistoryEntry(version, publishedVersionId),
  );
  const draftSavedAt = draft?.metadata.savedAt ?? null;
  const shouldUseRecovery =
    Boolean(recovery) &&
    getIsoTimestamp(recovery?.capturedAt) > getIsoTimestamp(draftSavedAt);

  if (memoryState && memoryState.templateId === initialTemplate.id) {
    return {
      template: memoryState.template,
      source: "memory",
      isDirty: memoryState.isDirty,
      saveStatus: memoryState.isDirty ? "dirty" : memoryState.saveStatus,
      lastSavedAt: memoryState.lastSavedAt,
      persistenceRevision: memoryState.persistenceRevision,
      publishedAt: memoryState.publishedAt,
      publishedVersionId: memoryState.publishedVersionId,
      versionHistory:
        memoryState.versionHistory.length > 0
          ? memoryState.versionHistory
          : versionHistory,
    };
  }

  if (shouldUseRecovery && recovery) {
    return {
      template: recovery.template,
      source: "recovery",
      isDirty: true,
      saveStatus: "dirty",
      lastSavedAt: recovery.lastSavedAt,
      persistenceRevision: recovery.baseRevision,
      publishedAt: draft?.metadata.publishedAt ?? null,
      publishedVersionId,
      versionHistory,
    };
  }

  if (draft) {
    return {
      template: draft.template,
      source: "draft",
      isDirty: false,
      saveStatus: "saved",
      lastSavedAt: draft.metadata.savedAt ?? null,
      persistenceRevision: draft.metadata.revision,
      publishedAt: draft.metadata.publishedAt,
      publishedVersionId,
      versionHistory,
    };
  }

  return {
    template: initialTemplate,
    source: "initial",
    isDirty: false,
    saveStatus: "idle",
    lastSavedAt: null,
    persistenceRevision: null,
    publishedAt: null,
    publishedVersionId: null,
    versionHistory,
  };
}
