import type { SaveStatus } from "@/lib/persistence/template-persistence.types";
import type { VersionHistoryEntry } from "@/lib/persistence/template-version-history";
import type { TemplateRecord } from "@/types/template";

export type InMemoryEditorSessionSnapshot = {
  templateId: string;
  template: TemplateRecord;
  isDirty: boolean;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  persistenceRevision: number | null;
  publishedAt: string | null;
  publishedVersionId: string | null;
  versionHistory: VersionHistoryEntry[];
  capturedAt: string;
};

const sessionCache = new Map<string, InMemoryEditorSessionSnapshot>();

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function setInMemoryEditorSession(
  snapshot: Omit<InMemoryEditorSessionSnapshot, "capturedAt">,
) {
  sessionCache.set(snapshot.templateId, {
    ...clone(snapshot),
    capturedAt: new Date().toISOString(),
  });
}

export function getInMemoryEditorSession(templateId: string) {
  const snapshot = sessionCache.get(templateId);
  return snapshot ? clone(snapshot) : null;
}

export function clearInMemoryEditorSession(templateId: string) {
  sessionCache.delete(templateId);
}
