"use client";

import { useCallback } from "react";

import { getInMemoryEditorSession } from "@/lib/editor/editor-session-cache";
import { getLocalTemplatePersistenceGateway } from "@/lib/persistence/template-persistence.local";
import {
  pickRecoverableTemplateState,
  toVersionHistoryEntry,
  type RecoverableTemplateState,
} from "@/lib/persistence/template-version-history";
import type {
  CreateVersionResult,
  DeleteVersionResult,
  SaveDraftResult,
} from "@/lib/persistence/template-persistence.types";
import { useEditorStore } from "@/stores/editor-store";
import type { TemplateRecord } from "@/types/template";

type RefreshedVersionHistory = {
  entries: ReturnType<typeof toVersionHistoryEntry>[];
  publishedVersionId: string | null;
};

type RestoreVersionOutcome =
  | ({
      preservedUnsavedState: boolean;
    } & Extract<SaveDraftResult, { ok: true }>)
  | ({
      preservedUnsavedState: boolean;
    } & Extract<SaveDraftResult, { ok: false }>);

export async function loadRecoverableTemplateState(
  initialTemplate: TemplateRecord,
): Promise<RecoverableTemplateState> {
  const gateway = getLocalTemplatePersistenceGateway();
  const [draft, recovery, versions] = await Promise.all([
    gateway.getDraft(initialTemplate.id),
    gateway.getRecovery(initialTemplate.id),
    gateway.listVersions(initialTemplate.id),
  ]);

  return pickRecoverableTemplateState({
    initialTemplate,
    draft,
    recovery,
    versions,
    memoryState: getInMemoryEditorSession(initialTemplate.id),
  });
}

export function useVersionHistory() {
  const setVersionHistory = useEditorStore((state) => state.setVersionHistory);
  const syncPersistenceMetadata = useEditorStore(
    (state) => state.syncPersistenceMetadata,
  );
  const hydrateTemplate = useEditorStore((state) => state.hydrateTemplate);

  const refreshVersionHistory = useCallback(
    async (templateId: string): Promise<RefreshedVersionHistory> => {
      const gateway = getLocalTemplatePersistenceGateway();
      const [draft, versions] = await Promise.all([
        gateway.getDraft(templateId),
        gateway.listVersions(templateId),
      ]);

      syncPersistenceMetadata({
        revision: draft?.metadata.revision ?? null,
        lastSavedAt: draft?.metadata.savedAt ?? null,
        publishedAt: draft?.metadata.publishedAt ?? null,
        publishedVersionId: draft?.metadata.publishedVersionId ?? null,
      });

      const entries = versions.map((version) =>
        toVersionHistoryEntry(version, draft?.metadata.publishedVersionId ?? null),
      );
      setVersionHistory(entries);

      return {
        entries,
        publishedVersionId: draft?.metadata.publishedVersionId ?? null,
      };
    },
    [setVersionHistory, syncPersistenceMetadata],
  );

  const loadRecoverableState = useCallback(
    async (initialTemplate: TemplateRecord): Promise<RecoverableTemplateState> => {
      return loadRecoverableTemplateState(initialTemplate);
    },
    [],
  );

  const createVersion = useCallback(
    async (
      templateId: string,
      label: string,
      note?: string,
    ): Promise<CreateVersionResult> => {
      const gateway = getLocalTemplatePersistenceGateway();
      const result = await gateway.createVersion(templateId, label, note);

      if (result.ok) {
        await refreshVersionHistory(templateId);
      }

      return result;
    },
    [refreshVersionHistory],
  );

  const deleteVersion = useCallback(
    async (templateId: string, versionId: string): Promise<DeleteVersionResult> => {
      const gateway = getLocalTemplatePersistenceGateway();
      const result = await gateway.deleteVersion({
        templateId,
        versionId,
      });

      if (result.ok) {
        await refreshVersionHistory(templateId);
      }

      return result;
    },
    [refreshVersionHistory],
  );

  const restoreVersion = useCallback(
    async (
      templateId: string,
      versionId: string,
    ): Promise<RestoreVersionOutcome> => {
      const gateway = getLocalTemplatePersistenceGateway();
      const currentState = useEditorStore.getState();
      const currentTemplate = currentState.template;
      const shouldPreserveUnsavedState =
        currentState.isDirty &&
        currentTemplate?.id === templateId;

      if (shouldPreserveUnsavedState && currentTemplate) {
        const recoveryResult = await gateway.saveRecovery({
          templateId,
          template: currentTemplate,
          capturedAt: new Date().toISOString(),
          baseRevision: currentState.persistenceRevision,
          lastSavedAt: currentState.lastSavedAt,
        });

        if (!recoveryResult.ok) {
          return {
            ok: false,
            reason: "unknown",
            error: "The current unsaved draft could not be protected.",
            recoverable: true,
            details:
              recoveryResult.details ??
              "Version restore was stopped because the current unsaved work could not be copied to recovery storage first.",
            strategy: "local",
            preservedUnsavedState: false,
          };
        }
      }

      const result = await gateway.restoreVersion({
        templateId,
        versionId,
        baseRevision: currentState.persistenceRevision,
      });

      if (!result.ok) {
        return {
          ...result,
          preservedUnsavedState: shouldPreserveUnsavedState,
        };
      }

      await gateway.clearRecovery(templateId);
      const refreshed = await refreshVersionHistory(templateId);
      hydrateTemplate(result.document.template, {
        isDirty: false,
        saveStatus: "saved",
        lastSavedAt: result.document.metadata.savedAt,
        persistenceRevision: result.document.metadata.revision,
        publishedAt: result.document.metadata.publishedAt,
        publishedVersionId: result.document.metadata.publishedVersionId,
        versionHistory: refreshed.entries,
      });

      return {
        ...result,
        preservedUnsavedState: shouldPreserveUnsavedState,
      };
    },
    [hydrateTemplate, refreshVersionHistory],
  );

  return {
    createVersion,
    deleteVersion,
    loadRecoverableState,
    refreshVersionHistory,
    restoreVersion,
  };
}
