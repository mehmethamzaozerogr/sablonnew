import { useCallback, useEffect, useRef, useState } from "react";

import { getLocalTemplatePersistenceGateway } from "@/lib/persistence/template-persistence.local";
import { createTemplateDocumentMetadata } from "@/lib/persistence/template-persistence.utils";
import { setInMemoryEditorSession } from "@/lib/editor/editor-session-cache";
import { useVersionHistory } from "@/lib/persistence/use-version-history";
import type {
  PersistenceMutationResult,
  StorageUsageSummary,
} from "@/lib/persistence/template-persistence.types";
import { runTemplateValidation } from "@/lib/validation/template-validation";
import { useEditorStore } from "@/stores/editor-store";
import { toast } from "@/stores/toast-store";
import type { TemplateCategory, TemplateRecord } from "@/types/template";

const AUTOSAVE_DELAY = 1200;
const HYDRATION_TIMEOUT_MS = 4500;

type DraftSaveReason = "autosave" | "manual" | "overwrite" | "version" | "publish";
type SaveQueueKind =
  | "autosave"
  | "manual-save"
  | "overwrite-save"
  | "version-save"
  | "publish"
  | "restore-version"
  | "delete-version";

type PersistDraftResult =
  | {
      ok: true;
      didWrite: boolean;
      savedLatestSnapshot: boolean;
      revision: number | null;
      savedAt: string | null;
      details?: string;
      storage?: StorageUsageSummary;
      prunedVersionCount: number;
    }
  | {
      ok: false;
      isConflict: boolean;
      reason:
        | "conflict"
        | "validation"
        | "network"
        | "quota_exceeded"
        | "serialization"
        | "storage"
        | "unavailable"
        | "unknown";
      error: string;
      details?: string;
      revision: number | null;
      savedAt: string | null;
      storage?: StorageUsageSummary;
    };

type BannerActionKind =
  | "retrySave"
  | "retryVersion"
  | "retryPublish"
  | "resolveConflict";

type BannerId =
  | "draft-save-failed"
  | "version-save-failed"
  | "publish-failed"
  | "save-conflict"
  | "recovery-warning"
  | "storage-warning";

type QueueEntry = {
  kind: SaveQueueKind;
  priority: number;
  createdAt: number;
  coalesceKey?: string;
  run: () => Promise<void>;
};

export type EditorStatusNotice = {
  tone: "info" | "success";
  title: string;
  detail: string;
};

export type EditorStatusBanner = {
  id: BannerId;
  tone: "warning" | "error";
  title: string;
  detail: string;
  actionKind?: BannerActionKind;
  dismissible?: boolean;
};

type UseEditorAutosaveOptions = {
  initialTemplate: TemplateRecord;
  categorySources: Record<TemplateCategory, unknown>;
  autosaveEnabled: boolean;
};

const GENERIC_SAVE_ERROR_MESSAGE =
  "The latest draft could not be saved. Your edits are still open in this tab.";

function buildVersionLabel() {
  return `Checkpoint ${new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

function getQueuePriority(kind: SaveQueueKind) {
  switch (kind) {
    case "publish":
      return 50;
    case "version-save":
    case "restore-version":
      return 40;
    case "manual-save":
    case "overwrite-save":
      return 30;
    case "delete-version":
      return 20;
    case "autosave":
    default:
      return 10;
  }
}

function formatSavedAt(savedAt: string | null) {
  if (!savedAt) return "the last successful draft";
  try {
    return new Date(savedAt).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return savedAt;
  }
}

function formatStoragePercent(storage: StorageUsageSummary) {
  return `${Math.round(storage.usageRatio * 100)}%`;
}

export function useEditorAutosave(options: UseEditorAutosaveOptions) {
  const { initialTemplate, categorySources, autosaveEnabled } = options;

  const template = useEditorStore((state) => state.template);
  const isDirty = useEditorStore((state) => state.isDirty);
  const lastSavedAt = useEditorStore((state) => state.lastSavedAt);
  const saveStatus = useEditorStore((state) => state.saveStatus);
  const persistenceRevision = useEditorStore(
    (state) => state.persistenceRevision,
  );
  const publishedAt = useEditorStore((state) => state.publishedAt);
  const publishedVersionId = useEditorStore((state) => state.publishedVersionId);
  const versionHistory = useEditorStore((state) => state.versionHistory);

  const hydrateTemplate = useEditorStore((state) => state.hydrateTemplate);
  const markSaved = useEditorStore((state) => state.markSaved);
  const setSaveStatus = useEditorStore((state) => state.setSaveStatus);
  const syncPersistenceMetadata = useEditorStore(
    (state) => state.syncPersistenceMetadata,
  );

  const {
    createVersion,
    deleteVersion,
    loadRecoverableState,
    refreshVersionHistory,
    restoreVersion,
  } = useVersionHistory();

  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const templateRef = useRef(template);
  const isDirtyRef = useRef(isDirty);
  const persistenceRevisionRef = useRef(persistenceRevision);
  const lastSavedAtRef = useRef(lastSavedAt);
  const activeOperationRef = useRef<SaveQueueKind | null>(null);
  const queuedOperationsRef = useRef<QueueEntry[]>([]);
  const queueRunningRef = useRef(false);
  const statusBannerRef = useRef<EditorStatusBanner | null>(null);

  const [isHydrating, setIsHydrating] = useState(true);
  const [hydrationTimedOut, setHydrationTimedOut] = useState(false);
  const [hydrationError, setHydrationError] = useState<string | null>(null);
  const [hydrationAttempt, setHydrationAttempt] = useState(0);
  const [autosaveSuspended, setAutosaveSuspended] = useState(false);
  const [isSaveBusy, setIsSaveBusy] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [statusNotice, setStatusNotice] = useState<EditorStatusNotice | null>(
    null,
  );
  const [statusBanner, setStatusBanner] = useState<EditorStatusBanner | null>(
    null,
  );
  const effectiveAutosaveEnabled = autosaveEnabled && !autosaveSuspended;

  useEffect(() => {
    templateRef.current = template;
  }, [template]);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    persistenceRevisionRef.current = persistenceRevision;
  }, [persistenceRevision]);

  useEffect(() => {
    lastSavedAtRef.current = lastSavedAt;
  }, [lastSavedAt]);

  useEffect(() => {
    statusBannerRef.current = statusBanner;
  }, [statusBanner]);

  useEffect(() => {
    if (!template) return;

    setInMemoryEditorSession({
      templateId: template.id,
      template,
      isDirty,
      saveStatus,
      lastSavedAt,
      persistenceRevision,
      publishedAt,
      publishedVersionId,
      versionHistory,
    });
  }, [
    isDirty,
    lastSavedAt,
    persistenceRevision,
    publishedAt,
    publishedVersionId,
    saveStatus,
    template,
    versionHistory,
  ]);

  const setPersistentBanner = useCallback((banner: EditorStatusBanner | null) => {
    statusBannerRef.current = banner;
    setStatusBanner(banner);
  }, []);

  const clearBannerByIds = useCallback(
    (ids: BannerId[]) => {
      const current = statusBannerRef.current;
      if (!current || !ids.includes(current.id)) {
        return;
      }

      setPersistentBanner(null);
    },
    [setPersistentBanner],
  );

  const syncStorageWarning = useCallback(
    (storage?: StorageUsageSummary | null) => {
      if (!storage || storage.pressure === "normal") {
        clearBannerByIds(["storage-warning"]);
        return;
      }

      const current = statusBannerRef.current;
      if (current && current.tone === "error") {
        return;
      }

      const prunedDetail =
        storage.prunedVersionCount && storage.prunedVersionCount > 0
          ? ` The editor already pruned ${storage.prunedVersionCount} older version${storage.prunedVersionCount === 1 ? "" : "s"} to protect draft saves.`
          : "";

      setPersistentBanner({
        id: "storage-warning",
        tone: "warning",
        title: "Local storage is getting full",
        detail: `This template is using ${formatStoragePercent(storage)} of its local storage budget.${prunedDetail} Keep this tab open and clear old history soon so the next save has room.`,
        dismissible: true,
      });
    },
    [clearBannerByIds, setPersistentBanner],
  );

  const syncBusyIndicators = useCallback(() => {
    const active = activeOperationRef.current;
    setIsSaveBusy(Boolean(active || queuedOperationsRef.current.length > 0));
    setIsPublishing(active === "publish");
  }, []);

  const clearDraftErrorState = useCallback(() => {
    clearBannerByIds(["draft-save-failed", "save-conflict", "recovery-warning"]);
  }, [clearBannerByIds]);

  const clearVersionErrorState = useCallback(() => {
    clearBannerByIds(["version-save-failed"]);
  }, [clearBannerByIds]);

  const clearPublishErrorState = useCallback(() => {
    clearBannerByIds(["publish-failed"]);
  }, [clearBannerByIds]);

  const resumeAutosave = useCallback(() => {
    setAutosaveSuspended(false);
  }, []);

  const pauseAutosave = useCallback(() => {
    setAutosaveSuspended(true);
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  }, []);

  const drainQueue = useCallback(async () => {
    if (queueRunningRef.current) return;
    queueRunningRef.current = true;

    try {
      while (queuedOperationsRef.current.length > 0) {
        queuedOperationsRef.current.sort(
          (left, right) =>
            right.priority - left.priority || left.createdAt - right.createdAt,
        );

        const next = queuedOperationsRef.current.shift();
        if (!next) break;

        activeOperationRef.current = next.kind;
        syncBusyIndicators();

        try {
          await next.run();
        } finally {
          activeOperationRef.current = null;
          syncBusyIndicators();
        }
      }
    } finally {
      queueRunningRef.current = false;
      syncBusyIndicators();
    }
  }, [syncBusyIndicators]);

  const enqueueOperation = useCallback(
    (entry: Omit<QueueEntry, "priority" | "createdAt">) => {
      setStatusNotice(null);

      if (entry.kind !== "autosave" && autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }

      const nextEntry: QueueEntry = {
        ...entry,
        priority: getQueuePriority(entry.kind),
        createdAt: Date.now(),
      };

      queuedOperationsRef.current = queuedOperationsRef.current
        .filter((queued) => {
          if (entry.coalesceKey && queued.coalesceKey === entry.coalesceKey) {
            return false;
          }

          if (entry.kind !== "autosave" && queued.kind === "autosave") {
            return false;
          }

          return true;
        })
        .concat(nextEntry);

      syncBusyIndicators();
      void drainQueue();
    },
    [drainQueue, syncBusyIndicators],
  );

  useEffect(() => {
    if (isDirtyRef.current) {
      setStatusNotice(null);
    }
  }, [isDirty]);

  const showRecoveryWarning = useCallback(
    (result: PersistenceMutationResult) => {
      if (result.ok) {
        clearBannerByIds(["recovery-warning"]);
        return;
      }

      setPersistentBanner({
        id: "recovery-warning",
        tone: "warning",
        title: "Recovery copy could not be refreshed",
        detail:
          result.details ??
          "Keep this tab open until a draft save succeeds so this work is not lost.",
        actionKind: "retrySave",
      });
    },
    [clearBannerByIds, setPersistentBanner],
  );

  const persistRecoverySnapshot = useCallback(
    async (templateToPersist: TemplateRecord | null) => {
      if (!templateToPersist || !isDirtyRef.current) return;

      const result = await getLocalTemplatePersistenceGateway().saveRecovery({
        templateId: templateToPersist.id,
        template: templateToPersist,
        capturedAt: new Date().toISOString(),
        baseRevision: persistenceRevisionRef.current,
        lastSavedAt: lastSavedAtRef.current,
      });

      showRecoveryWarning(result);
    },
    [showRecoveryWarning],
  );

  const applyRecoverableState = useCallback(
    (
      recoverableState: Awaited<ReturnType<typeof loadRecoverableState>>,
      options?: {
        successNotice?:
          | {
              title: string;
              detail: string;
              tone?: EditorStatusNotice["tone"];
            }
          | null;
      },
    ) => {
      hydrateTemplate(recoverableState.template, {
        isDirty: recoverableState.isDirty,
        saveStatus: recoverableState.saveStatus,
        lastSavedAt: recoverableState.lastSavedAt,
        persistenceRevision: recoverableState.persistenceRevision,
        publishedAt: recoverableState.publishedAt,
        publishedVersionId: recoverableState.publishedVersionId,
        versionHistory: recoverableState.versionHistory,
      });

      setHydrationError(null);
      setHydrationTimedOut(false);
      setIsHydrating(false);

      const successNotice = options?.successNotice;
      if (successNotice) {
        setStatusNotice({
          tone: successNotice.tone ?? "info",
          title: successNotice.title,
          detail: successNotice.detail,
        });
        return;
      }

      if (recoverableState.source === "memory") {
        setStatusNotice({
          tone: "info",
          title: recoverableState.isDirty
            ? "Recovered your latest in-tab session"
            : "Reopened the latest in-tab draft",
          detail: recoverableState.isDirty
            ? "This tab restored the most recent in-memory editor state first so you can continue where you left off."
            : "This tab reopened the latest in-memory editor state before checking older sources.",
        });
        return;
      }

      if (recoverableState.source === "recovery") {
        setStatusNotice({
          tone: "info",
          title: "Recovered the latest local changes",
          detail:
            "This editor reopened the newest unsaved draft from this device. Review it, then save when you are ready.",
        });
      }
    },
    [hydrateTemplate],
  );

  const performDraftSave = useCallback(
    async ({
      reason,
      overwrite = false,
    }: {
      reason: DraftSaveReason;
      overwrite?: boolean;
    }): Promise<PersistDraftResult> => {
      const currentTemplate = templateRef.current;
      const currentRevision = persistenceRevisionRef.current;
      const hasUnsavedChanges = isDirtyRef.current;

      if (!currentTemplate) {
        return {
          ok: false,
          isConflict: false,
          reason: "unknown",
          error: GENERIC_SAVE_ERROR_MESSAGE,
          details: "No template is currently loaded.",
          revision: currentRevision,
          savedAt: lastSavedAtRef.current,
        };
      }

      if (!overwrite && !hasUnsavedChanges && currentRevision !== null) {
        setSaveStatus("saved");
        return {
          ok: true,
          didWrite: false,
          savedLatestSnapshot: true,
          revision: currentRevision,
          savedAt: lastSavedAtRef.current,
          details: undefined,
          storage: undefined,
          prunedVersionCount: 0,
        };
      }

      setSaveStatus("saving");

      const gateway = getLocalTemplatePersistenceGateway();
      const result = await gateway.saveDraft({
        template: currentTemplate,
        metadata: createTemplateDocumentMetadata(currentTemplate),
        baseRevision: overwrite ? null : currentRevision,
      });

      if (!result.ok) {
        const isConflict = result.reason === "conflict";

        setSaveStatus("save_error", {
          message: result.error,
          details: result.details ?? null,
          hasConflict: isConflict,
        });

        return {
          ok: false,
          isConflict,
          reason: result.reason,
          error: result.error,
          details: result.details,
          revision: currentRevision,
          savedAt: lastSavedAtRef.current,
          storage: result.storage,
        };
      }

      const savedAt = result.document.metadata.savedAt ?? new Date().toISOString();
      const revision = result.document.metadata.revision;

      syncPersistenceMetadata({
        revision,
        lastSavedAt: savedAt,
        publishedAt: result.document.metadata.publishedAt,
        publishedVersionId: result.document.metadata.publishedVersionId,
      });

      const savedLatestSnapshot = templateRef.current === currentTemplate;

      if (savedLatestSnapshot) {
        markSaved({
          savedAt,
          revision,
        });

        const clearRecoveryResult = await gateway.clearRecovery(currentTemplate.id);
        showRecoveryWarning(clearRecoveryResult);
      } else {
        setSaveStatus("dirty");
      }

      if (reason === "manual" || reason === "overwrite") {
        clearDraftErrorState();
      }

      syncStorageWarning(result.storage);
      resumeAutosave();

      return {
        ok: true,
        didWrite: true,
        savedLatestSnapshot,
        revision,
        savedAt,
        details: result.details,
        storage: result.storage,
        prunedVersionCount: result.storage?.prunedVersionCount ?? 0,
      };
    },
    [
      clearDraftErrorState,
      markSaved,
      resumeAutosave,
      setSaveStatus,
      showRecoveryWarning,
      syncStorageWarning,
      syncPersistenceMetadata,
    ],
  );

  const handleManualSave = useCallback(() => {
    enqueueOperation({
      kind: "manual-save",
      coalesceKey: "manual-save",
      run: async () => {
        const draftResult = await performDraftSave({ reason: "manual" });

        if (!draftResult.ok) {
          setPersistentBanner({
            id: draftResult.isConflict ? "save-conflict" : "draft-save-failed",
            tone: "error",
            title: draftResult.isConflict
              ? "A newer saved copy was found"
              : draftResult.reason === "quota_exceeded"
                ? "Storage full — saving failed"
              : "Draft save failed",
            detail:
              draftResult.details ??
              "Your edits are still open in this tab. Retry the save before leaving the page.",
            actionKind: draftResult.isConflict ? "resolveConflict" : "retrySave",
          });
          toast("Draft save failed.", "error");
          return;
        }

        if (draftResult.savedLatestSnapshot) {
          setStatusNotice({
            tone: draftResult.prunedVersionCount > 0 ? "info" : "success",
            title:
              draftResult.prunedVersionCount > 0
                ? "Old versions cleaned"
                : "Draft saved",
            detail:
              draftResult.prunedVersionCount > 0
                ? draftResult.details ??
                  "Old versions were cleaned to keep enough room for saving."
                : "All current changes are safe.",
          });
          toast(
            draftResult.prunedVersionCount > 0
              ? "Old versions cleaned and draft saved."
              : "Draft saved.",
            "success",
          );
          return;
        }

        setStatusNotice({
          tone: "info",
          title: "Draft saved, newer edits still open",
          detail:
            "The latest saved draft is safe, but newer unsaved edits were made while the save was running.",
        });
        toast("Draft saved, but newer edits still need to be saved.", "info");
      },
    });
  }, [enqueueOperation, performDraftSave, setPersistentBanner]);

  const handleOverwriteSave = useCallback(() => {
    enqueueOperation({
      kind: "overwrite-save",
      coalesceKey: "overwrite-save",
      run: async () => {
        const draftResult = await performDraftSave({
          reason: "overwrite",
          overwrite: true,
        });

        if (!draftResult.ok) {
          setPersistentBanner({
            id: "draft-save-failed",
            tone: "error",
            title:
              draftResult.reason === "quota_exceeded"
                ? "Storage full — saving failed"
                : "Could not replace the latest saved draft",
            detail:
              draftResult.details ??
              "Your edits are still open in this tab. Retry before leaving the page.",
            actionKind: "retrySave",
          });
          toast("The latest saved draft was not replaced.", "error");
          return;
        }

        setStatusNotice({
          tone: "success",
          title: "This page is now the latest saved copy",
          detail: "The draft in storage has been replaced with the version open in this tab.",
        });
        toast("This page is now the latest saved copy.", "success");
      },
    });
  }, [enqueueOperation, performDraftSave, setPersistentBanner]);

  const handleSaveVersion = useCallback(() => {
    enqueueOperation({
      kind: "version-save",
      coalesceKey: "version-save",
      run: async () => {
        const currentTemplate = templateRef.current;
        if (!currentTemplate) return;

        setSaveStatus("version_saving");
        clearVersionErrorState();

        const draftResult = await performDraftSave({ reason: "version" });
        if (!draftResult.ok) {
          setSaveStatus("version_error", {
            message: "Version was not created.",
            details:
              draftResult.details ??
              "The draft could not be saved first, so no version checkpoint was created.",
          });
          setPersistentBanner({
            id: draftResult.isConflict ? "save-conflict" : "version-save-failed",
            tone: "error",
            title: draftResult.isConflict
              ? "A newer saved copy was found"
              : draftResult.reason === "quota_exceeded"
                ? "Storage full — version not created"
              : "Version not created",
            detail:
              draftResult.details ??
              "The draft could not be saved first, so no version checkpoint was created.",
            actionKind: draftResult.isConflict ? "resolveConflict" : "retryVersion",
          });
          toast("Version was not created.", "error");
          return;
        }

        const label = buildVersionLabel();
        const result = await createVersion(currentTemplate.id, label);

        if (!result.ok) {
          setSaveStatus("version_error", {
            message: result.error,
            details: result.details ?? null,
          });
          setPersistentBanner({
            id: "version-save-failed",
            tone: "error",
            title: "Draft saved, but version creation failed",
            detail: `${result.details ?? result.error} The draft is still safe from ${formatSavedAt(draftResult.savedAt)}.`,
            actionKind: "retryVersion",
          });
          toast("Draft saved, but version creation failed.", "error");
          return;
        }

        setSaveStatus(isDirtyRef.current ? "dirty" : "saved");
        clearVersionErrorState();
        syncStorageWarning(result.storage);

        setStatusNotice({
          tone: "success",
          title: "Version saved",
          detail: draftResult.savedLatestSnapshot
            ? "The draft and version checkpoint are both safe."
            : "The version was created from the latest saved draft. Newer unsaved edits are still open in this tab.",
        });
        toast("Version saved to history.", "success");
      },
    });
  }, [
    clearVersionErrorState,
    createVersion,
    enqueueOperation,
    performDraftSave,
    setPersistentBanner,
    setSaveStatus,
    syncStorageWarning,
  ]);

  const handlePublish = useCallback(async () => {
    enqueueOperation({
      kind: "publish",
      coalesceKey: "publish",
      run: async () => {
        const currentTemplate = templateRef.current;
        if (!currentTemplate) return;

        clearPublishErrorState();

        const validationResult = runTemplateValidation(
          currentTemplate,
          categorySources[currentTemplate.category],
          "publish",
        );

        if (validationResult.hasBlockingErrors) {
          setPersistentBanner({
            id: "publish-failed",
            tone: "warning",
            title: "Publishing is paused",
            detail:
              "Fix the required checklist items before publishing this template.",
            actionKind: "retryPublish",
          });
          toast("Publishing is paused until the required issues are fixed.", "error");
          return;
        }

        const draftResult = await performDraftSave({ reason: "publish" });
        if (!draftResult.ok) {
          setPersistentBanner({
            id: draftResult.isConflict ? "save-conflict" : "publish-failed",
            tone: "error",
            title: draftResult.isConflict
              ? "A newer saved copy was found"
              : draftResult.reason === "quota_exceeded"
                ? "Storage full — publish did not start"
              : "Publish did not start",
            detail:
              draftResult.details ??
              "The draft could not be saved first, so publishing did not start.",
            actionKind: draftResult.isConflict ? "resolveConflict" : "retryPublish",
          });
          toast("Publish did not start because the draft could not be saved.", "error");
          return;
        }

        if (draftResult.revision === null) {
          setPersistentBanner({
            id: "publish-failed",
            tone: "error",
            title: "Publish did not start",
            detail: "No saved draft revision was available for publishing.",
            actionKind: "retryPublish",
          });
          toast("Publish did not start because no saved draft revision was available.", "error");
          return;
        }

        const publishResult = await getLocalTemplatePersistenceGateway().publishDraft({
          templateId: currentTemplate.id,
          baseRevision: draftResult.revision,
        });

        if (!publishResult.ok) {
          setPersistentBanner({
            id: publishResult.reason === "conflict" ? "save-conflict" : "publish-failed",
            tone: "error",
            title:
              publishResult.reason === "conflict"
                ? "A newer saved copy was found"
                : "Publish failed",
            detail:
              publishResult.details ??
              publishResult.error,
            actionKind:
              publishResult.reason === "conflict"
                ? "resolveConflict"
                : "retryPublish",
          });
          toast("Publish failed.", "error");
          return;
        }

        syncPersistenceMetadata({
          revision: publishResult.document.metadata.revision,
          lastSavedAt: publishResult.document.metadata.savedAt,
          publishedAt: publishResult.document.metadata.publishedAt,
          publishedVersionId: publishResult.document.metadata.publishedVersionId,
        });

        if (!isDirtyRef.current) {
          markSaved({
            savedAt: publishResult.document.metadata.savedAt ?? null,
            revision: publishResult.document.metadata.revision,
          });
          const clearRecoveryResult = await getLocalTemplatePersistenceGateway().clearRecovery(currentTemplate.id);
          showRecoveryWarning(clearRecoveryResult);
        } else {
          setSaveStatus("dirty");
        }

        await refreshVersionHistory(currentTemplate.id);
        clearPublishErrorState();
        syncStorageWarning(publishResult.storage);

        setStatusNotice({
          tone: "success",
          title: "Template published",
          detail: "The latest saved draft has been marked as published.",
        });
        toast("Template published.", "success");
      },
    });
  }, [
    categorySources,
    clearPublishErrorState,
    enqueueOperation,
    markSaved,
    performDraftSave,
    refreshVersionHistory,
    setPersistentBanner,
    setSaveStatus,
    showRecoveryWarning,
    syncStorageWarning,
    syncPersistenceMetadata,
  ]);

  const handleRestoreVersion = useCallback(
    (versionId: string, label: string) => {
      enqueueOperation({
        kind: "restore-version",
        coalesceKey: `restore-version-${versionId}`,
        run: async () => {
          const currentTemplate = templateRef.current;
          if (!currentTemplate) return;

          setSaveStatus("recovering");

          const result = await restoreVersion(currentTemplate.id, versionId);
          if (!result.ok) {
            setSaveStatus("save_error", {
              message: result.error,
              details: result.details ?? null,
              hasConflict: result.reason === "conflict",
            });
            setPersistentBanner({
              id: result.reason === "conflict" ? "save-conflict" : "draft-save-failed",
              tone: "error",
              title:
                result.reason === "conflict"
                  ? "A newer saved copy was found"
                  : "Version restore failed",
              detail:
                result.details ??
                "Your current draft is still open in this tab.",
              actionKind: result.reason === "conflict" ? "resolveConflict" : undefined,
            });
            toast(`"${label}" could not be restored.`, "error");
            return;
          }

          setSaveStatus("saved");
          clearDraftErrorState();
          clearVersionErrorState();
          syncStorageWarning(result.storage);

          if (result.preservedUnsavedState) {
            setStatusNotice({
              tone: "info",
              title: "Your previous draft was protected",
              detail:
                "Before restoring this version, the unsaved work from this device was stored as a recovery copy.",
            });
          } else {
            setStatusNotice({
              tone: "success",
              title: "Version restored",
              detail: `Restored "${label}" into the current draft.`,
            });
          }

          toast(`Restored "${label}".`, "success");
        },
      });
    },
    [
      clearDraftErrorState,
      clearVersionErrorState,
      enqueueOperation,
      restoreVersion,
      setPersistentBanner,
      setSaveStatus,
      syncStorageWarning,
    ],
  );

  const handleDeleteVersion = useCallback(
    (versionId: string, label: string) => {
      enqueueOperation({
        kind: "delete-version",
        coalesceKey: `delete-version-${versionId}`,
        run: async () => {
          const currentTemplate = templateRef.current;
          if (!currentTemplate) return;

          setSaveStatus("version_saving");

          const result = await deleteVersion(currentTemplate.id, versionId);
          if (!result.ok) {
            setSaveStatus("version_error", {
              message: result.error,
              details: result.details ?? null,
            });
            setPersistentBanner({
              id: "version-save-failed",
              tone: "error",
              title: "Version delete failed",
              detail: result.details ?? result.error,
            });
            toast(`"${label}" could not be removed.`, "error");
            return;
          }

          setSaveStatus(isDirtyRef.current ? "dirty" : "saved");
          clearVersionErrorState();
          syncStorageWarning(result.storage);
          setStatusNotice({
            tone: "success",
            title: "Version removed",
            detail: `"${label}" was removed from version history.`,
          });
          toast(`Removed "${label}" from version history.`, "success");
        },
      });
    },
    [
      clearVersionErrorState,
      deleteVersion,
      enqueueOperation,
      setPersistentBanner,
      setSaveStatus,
      syncStorageWarning,
    ],
  );

  useEffect(() => {
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      if (!cancelled) {
        setHydrationTimedOut(true);
      }
    }, HYDRATION_TIMEOUT_MS);

    setIsHydrating(true);
    setHydrationError(null);
    setHydrationTimedOut(false);
    setSaveStatus("recovering");

    void (async () => {
      try {
        const recoverableState = await loadRecoverableState(initialTemplate);
        if (cancelled) return;
        applyRecoverableState(recoverableState);
      } catch (error) {
        if (cancelled) return;
        setHydrationError(
          error instanceof Error
            ? error.message
            : "The editor could not reopen the latest working state.",
        );
        setIsHydrating(false);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [
    applyRecoverableState,
    hydrationAttempt,
    initialTemplate,
    loadRecoverableState,
    setSaveStatus,
  ]);

  useEffect(() => {
    if (recoveryTimerRef.current) {
      clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }

    if (isHydrating || !template) return;

    if (!isDirty) {
      void (async () => {
        const result = await getLocalTemplatePersistenceGateway().clearRecovery(
          template.id,
        );
        showRecoveryWarning(result);
      })();
      return;
    }

    recoveryTimerRef.current = setTimeout(() => {
      void persistRecoverySnapshot(templateRef.current);
    }, 800);

    return () => {
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    };
  }, [isDirty, isHydrating, persistRecoverySnapshot, showRecoveryWarning, template]);

  useEffect(() => {
    if (isHydrating || !template) return;

    let cancelled = false;

    void (async () => {
      const storage = await getLocalTemplatePersistenceGateway().getStorageUsage(
        template.id,
      );
      if (!cancelled) {
        syncStorageWarning(storage);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isHydrating, syncStorageWarning, template]);

  useEffect(() => {
    if (!effectiveAutosaveEnabled) {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      return;
    }

    if (!template || !isDirty || isHydrating) return;

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }

    autosaveTimerRef.current = setTimeout(() => {
      enqueueOperation({
        kind: "autosave",
        coalesceKey: "autosave",
        run: async () => {
          const draftResult = await performDraftSave({ reason: "autosave" });

          if (!draftResult.ok) {
            pauseAutosave();
            setPersistentBanner({
              id: draftResult.isConflict ? "save-conflict" : "draft-save-failed",
              tone: "error",
              title: draftResult.isConflict
                ? "A newer saved copy was found"
                : draftResult.reason === "quota_exceeded"
                  ? "Storage full — saving failed"
                : "Autosave failed",
              detail:
                draftResult.reason === "quota_exceeded"
                  ? `${draftResult.details ?? "Local storage is full, so this draft could not be saved."} Autosave is paused until you save successfully again.`
                  : `${draftResult.details ?? "Your edits are still open in this tab."} Autosave is paused until you save successfully again.`,
              actionKind: draftResult.isConflict ? "resolveConflict" : "retrySave",
            });
            return;
          }

          if (draftResult.savedLatestSnapshot) {
            clearDraftErrorState();
            if (draftResult.prunedVersionCount > 0) {
              setStatusNotice({
                tone: "info",
                title: "Old versions cleaned",
                detail:
                  draftResult.details ??
                  "Old versions were cleaned to keep enough room for saving.",
              });
            }
            if (templateRef.current) {
              const storage =
                await getLocalTemplatePersistenceGateway().getStorageUsage(
                  templateRef.current.id,
                );
              syncStorageWarning(storage);
            }
          }
        },
      });
    }, AUTOSAVE_DELAY);

    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [
    clearDraftErrorState,
    enqueueOperation,
    effectiveAutosaveEnabled,
    isDirty,
    isHydrating,
    pauseAutosave,
    performDraftSave,
    setPersistentBanner,
    syncStorageWarning,
    template,
  ]);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return;

      void persistRecoverySnapshot(templateRef.current);
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [persistRecoverySnapshot]);

  const retryHydration = useCallback(() => {
    setStatusNotice(null);
    setHydrationAttempt((current) => current + 1);
  }, []);

  const restoreLastSafeDraft = useCallback(async () => {
    setStatusNotice(null);
    setHydrationError(null);
    setHydrationTimedOut(false);
    setIsHydrating(true);
    setSaveStatus("recovering");

    try {
      const draft = await getLocalTemplatePersistenceGateway().getDraft(
        initialTemplate.id,
      );
      const recoverableState = await loadRecoverableState(initialTemplate);

      if (!draft) {
        setHydrationError(
          "No saved draft is available yet. Retry hydration to reopen the best available source.",
        );
        setIsHydrating(false);
        return;
      }

      hydrateTemplate(draft.template, {
        isDirty: false,
        saveStatus: "saved",
        lastSavedAt: draft.metadata.savedAt,
        persistenceRevision: draft.metadata.revision,
        publishedAt: draft.metadata.publishedAt,
        publishedVersionId: draft.metadata.publishedVersionId,
        versionHistory: recoverableState.versionHistory,
      });
      setHydrationError(null);
      setHydrationTimedOut(false);
      setIsHydrating(false);
      setStatusNotice({
        tone: "info",
        title: "Restored the last safe draft",
        detail:
          "The latest successfully saved draft is back in the editor. Unsaved local work was not promoted over this restore.",
      });
    } catch (error) {
      setHydrationError(
        error instanceof Error
          ? error.message
          : "The last safe draft could not be restored.",
      );
      setIsHydrating(false);
    }
  }, [hydrateTemplate, initialTemplate, loadRecoverableState, setSaveStatus]);

  const reloadCurrentTemplateState = useCallback(() => {
    retryHydration();
  }, [retryHydration]);

  return {
    isHydrating,
    hydrationTimedOut,
    hydrationError,
    autosaveEnabled: effectiveAutosaveEnabled,
    autosavePaused: autosaveSuspended,
    isSaveBusy,
    isPublishing,
    statusNotice,
    statusBanner,
    dismissStatusNotice: () => setStatusNotice(null),
    dismissStatusBanner: () => setPersistentBanner(null),
    retryHydration,
    restoreLastSafeDraft,
    reloadCurrentTemplateState,
    retryDraftSave: handleManualSave,
    retryVersionSave: handleSaveVersion,
    retryPublish: () => {
      void handlePublish();
    },
    handleManualSave,
    handleOverwriteSave,
    handleSaveVersion,
    handlePublish,
    handleRestoreVersion,
    handleDeleteVersion,
  };
}
