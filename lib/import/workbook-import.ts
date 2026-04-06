import "server-only";

import fs from "node:fs/promises";
import path from "node:path";

import { normalizeMojibakeText } from "@/lib/text/encoding";
import { parseWorkbookBufferWithOptions } from "@/lib/xlsx/workbook-reader";
import type { ParsedWorkbookRow } from "@/lib/xlsx/types";
import {
  WORKBOOK_COLUMN_ORDER,
  type WorkbookExportRow,
} from "@/lib/xlsx/workbook-writer";

const DATA_SOURCES_DIR = path.join(process.cwd(), "data", "sources");
const WORKBOOK_FILE_NAME = "SCB-6 Guncel.xlsx";
const WORKBOOK_FILE_PATH = path.join(DATA_SOURCES_DIR, WORKBOOK_FILE_NAME);
const WORKBOOK_SHEET_NAME = "MessageTemplate";

const STUDIO_STATE_DIR = path.join(process.cwd(), "data", ".studio");
const IMPORT_BACKUP_DIR = path.join(STUDIO_STATE_DIR, "import-backups");
const IMPORT_HISTORY_PATH = path.join(STUDIO_STATE_DIR, "import-history.json");

type FileSignature = `${number}:${number}`;

export type WorkbookImportMode = "merge" | "replace";
export type WorkbookImportConflictResolution = "replace" | "skip";

export type WorkbookImportSelection = {
  rowKey: string;
  row: ParsedWorkbookRow;
  conflictResolution?: WorkbookImportConflictResolution;
};

export type WorkbookImportActionRecord = {
  rowKey: string;
  templateId: string;
  title: string;
  action: "inserted" | "replaced" | "skipped";
  reason?: string;
};

export type WorkbookImportCommitPayload = {
  expectedWorkbookSignature: string;
  mode: WorkbookImportMode;
  selections: WorkbookImportSelection[];
};

export type WorkbookImportCommitResult =
  | {
      success: true;
      outcome: "success" | "partial" | "noop";
      message: string;
      importId: string | null;
      workbookSignature: string;
      records: WorkbookImportActionRecord[];
      summary: {
        selectedCount: number;
        insertedCount: number;
        replacedCount: number;
        skippedCount: number;
        conflictCount: number;
      };
      firstImportedTemplateId: string | null;
      undoAvailable: boolean;
    }
  | {
      success: false;
      error: string;
      detail?: string;
    };

export type WorkbookImportUndoResult =
  | {
      success: true;
      message: string;
      importId: string;
      workbookSignature: string;
    }
  | {
      success: false;
      error: string;
      detail?: string;
    };

type ImportHistoryEntry = {
  id: string;
  createdAt: string;
  mode: WorkbookImportMode;
  workbookPath: string;
  workbookSignatureBefore: string;
  workbookSignatureAfter: string;
  backupPath: string;
  selectedCount: number;
  insertedCount: number;
  replacedCount: number;
  skippedCount: number;
  conflictCount: number;
  templateIds: string[];
  undoneAt: string | null;
};

type ImportHistoryDocument = {
  version: 1;
  entries: ImportHistoryEntry[];
};

export class WorkbookImportError extends Error {
  detail?: string;

  constructor(message: string, detail?: string) {
    super(message);
    this.name = "WorkbookImportError";
    this.detail = detail;
  }
}

function createFileSignature(stats: { mtimeMs: number; size: number }): FileSignature {
  return `${stats.mtimeMs}:${stats.size}`;
}

function createImportId() {
  return `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createRowKey(row: ParsedWorkbookRow) {
  return `${row.templateId}::${row.rowIndex}`;
}

function defaultColumnWidths() {
  return WORKBOOK_COLUMN_ORDER.map((column) => {
    if (column === "MessageDetail") return { wch: 80 };
    if (
      column === "Title" ||
      column === "Description" ||
      column === "MessageSubject"
    ) {
      return { wch: 40 };
    }
    if (column === "TemplateID") {
      return { wch: 24 };
    }
    return { wch: 20 };
  });
}

function toWorkbookRow(row: ParsedWorkbookRow): WorkbookExportRow {
  return {
    ParsedTemplateEngine: normalizeMojibakeText(row.parsedTemplateEngine ?? ""),
    ParsedTemplateType: normalizeMojibakeText(row.parsedTemplateType ?? ""),
    TemplateID: normalizeMojibakeText(row.templateId ?? ""),
    TemplateType: normalizeMojibakeText(row.templateType ?? ""),
    Title: normalizeMojibakeText(row.title ?? row.templateId ?? ""),
    Description: normalizeMojibakeText(row.description ?? ""),
    MessageSubject: normalizeMojibakeText(row.messageSubject ?? ""),
    MessageDetail: normalizeMojibakeText(row.messageDetail ?? ""),
    CreatedDate: normalizeMojibakeText(row.createdDate ?? ""),
    IsEnabled: Boolean(row.isEnabled),
    ContentType: normalizeMojibakeText(row.contentType ?? ""),
    ItemTemplate: normalizeMojibakeText(row.itemTemplate ?? ""),
    PageBreak: normalizeMojibakeText(row.pageBreak ?? ""),
    TemplateEngine: normalizeMojibakeText(row.templateEngine ?? ""),
  };
}

async function ensureImportStateDir() {
  await fs.mkdir(IMPORT_BACKUP_DIR, { recursive: true });
}

async function getWorkbookSignature(filePath = WORKBOOK_FILE_PATH) {
  try {
    const stats = await fs.stat(filePath);
    if (!stats.isFile()) {
      throw new WorkbookImportError("Workbook dosyasi bulunamadi.", filePath);
    }
    return createFileSignature(stats);
  } catch (error) {
    if (error instanceof WorkbookImportError) {
      throw error;
    }

    throw new WorkbookImportError(
      "Workbook dosyasi okunamadi.",
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function readWorkbookState() {
  const signature = await getWorkbookSignature();

  let workbookBuffer: Buffer;
  try {
    workbookBuffer = await fs.readFile(WORKBOOK_FILE_PATH);
  } catch (error) {
    throw new WorkbookImportError(
      "Workbook dosyasi okunamadi.",
      error instanceof Error ? error.message : String(error),
    );
  }

  const parsed = parseWorkbookBufferWithOptions(workbookBuffer, {
    sourceFileName: WORKBOOK_FILE_NAME,
    targetSheetNames: [WORKBOOK_SHEET_NAME],
    fallbackToFirstSheet: false,
  });

  if (!parsed.success) {
    throw new WorkbookImportError(parsed.error, parsed.detail);
  }

  return {
    buffer: workbookBuffer,
    signature,
    rows: parsed.rows,
  };
}

async function getXlsx() {
  return import("xlsx");
}

async function readHistoryDocument(): Promise<ImportHistoryDocument> {
  try {
    const raw = await fs.readFile(IMPORT_HISTORY_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<ImportHistoryDocument> | null;

    if (!parsed || !Array.isArray(parsed.entries)) {
      return { version: 1, entries: [] };
    }

    return {
      version: 1,
      entries: parsed.entries
        .filter((entry): entry is ImportHistoryEntry => Boolean(entry?.id && entry.backupPath))
        .map((entry) => ({
          ...entry,
          undoneAt: entry.undoneAt ?? null,
        })),
    };
  } catch (error) {
    const errno = (error as NodeJS.ErrnoException | undefined)?.code;
    if (errno === "ENOENT") {
      return { version: 1, entries: [] };
    }

    throw new WorkbookImportError(
      "Ice aktarma gecmisi okunamadi.",
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function writeHistoryDocument(document: ImportHistoryDocument) {
  await ensureImportStateDir();
  await fs.writeFile(
    IMPORT_HISTORY_PATH,
    `${JSON.stringify(document, null, 2)}\n`,
    "utf8",
  );
}

function getConflictResolution(
  mode: WorkbookImportMode,
  selection: WorkbookImportSelection,
) {
  if (selection.conflictResolution) {
    return selection.conflictResolution;
  }

  return mode === "replace" ? "replace" : "skip";
}

function normalizeSelection(
  selection: WorkbookImportSelection,
): WorkbookImportSelection {
  return {
    rowKey: selection.rowKey,
    conflictResolution: selection.conflictResolution,
    row: {
      ...selection.row,
      templateId: normalizeMojibakeText(selection.row.templateId ?? "").trim(),
      templateType: normalizeMojibakeText(selection.row.templateType ?? "").trim(),
      title: normalizeMojibakeText(selection.row.title ?? "").trim(),
      description: normalizeMojibakeText(selection.row.description ?? ""),
      messageSubject: normalizeMojibakeText(selection.row.messageSubject ?? ""),
      messageDetail: normalizeMojibakeText(selection.row.messageDetail ?? ""),
      contentType: normalizeMojibakeText(selection.row.contentType ?? ""),
      templateEngine: normalizeMojibakeText(selection.row.templateEngine ?? ""),
      parsedTemplateEngine: normalizeMojibakeText(
        selection.row.parsedTemplateEngine ?? "",
      ),
      parsedTemplateType: normalizeMojibakeText(selection.row.parsedTemplateType ?? ""),
      createdDate: normalizeMojibakeText(selection.row.createdDate ?? ""),
      itemTemplate: normalizeMojibakeText(selection.row.itemTemplate ?? ""),
      pageBreak: normalizeMojibakeText(selection.row.pageBreak ?? ""),
      sheetName: normalizeMojibakeText(selection.row.sheetName ?? ""),
      sourceFileName: normalizeMojibakeText(selection.row.sourceFileName ?? ""),
      importWarnings: Array.isArray(selection.row.importWarnings)
        ? selection.row.importWarnings.map((warning) => normalizeMojibakeText(warning))
        : [],
    },
  };
}

function buildCommitMessage(summary: {
  insertedCount: number;
  replacedCount: number;
  skippedCount: number;
}) {
  const changedCount = summary.insertedCount + summary.replacedCount;

  if (changedCount === 0) {
    return "Secilen kayitlarda uygulanacak degisiklik bulunamadi.";
  }

  if (summary.skippedCount > 0) {
    return `${changedCount} kayit uygulandi, ${summary.skippedCount} kayit atlandi.`;
  }

  return `${changedCount} kayit basariyla ice aktarildi.`;
}

export async function applyWorkbookImport(
  payload: WorkbookImportCommitPayload,
): Promise<WorkbookImportCommitResult> {
  if (!payload.expectedWorkbookSignature) {
    return {
      success: false,
      error: "Workbook imzasi eksik. Sayfayi yenileyip tekrar deneyin.",
    };
  }

  if (!Array.isArray(payload.selections) || payload.selections.length === 0) {
    return {
      success: false,
      error: "Iceri alinacak en az bir kayit secilmelidir.",
    };
  }

  let currentWorkbookSignature: string;
  try {
    currentWorkbookSignature = await getWorkbookSignature();
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof WorkbookImportError
          ? error.message
          : "Workbook dosyasi okunamadi.",
      detail:
        error instanceof WorkbookImportError
          ? error.detail
          : error instanceof Error
            ? error.message
            : String(error),
    };
  }

  if (currentWorkbookSignature !== payload.expectedWorkbookSignature) {
    return {
      success: false,
      error: "Workbook bu onizlemeden sonra degisti.",
      detail: "Guvenli ice aktarma icin sayfayi yenileyip onizlemeyi tekrar alin.",
    };
  }

  const normalizedSelections = payload.selections.map(normalizeSelection);
  const duplicateTemplateIds = new Set<string>();
  const selectedTemplateIds = new Map<string, string>();

  for (const selection of normalizedSelections) {
    if (!selection.row.templateId) {
      return {
        success: false,
        error: "Secilen satirlardan birinde TemplateID eksik.",
        detail: `Satir anahtari: ${selection.rowKey}`,
      };
    }

    const rowKey = selection.rowKey || createRowKey(selection.row);
    if (selectedTemplateIds.has(selection.row.templateId)) {
      duplicateTemplateIds.add(selection.row.templateId);
    } else {
      selectedTemplateIds.set(selection.row.templateId, rowKey);
    }
  }

  if (duplicateTemplateIds.size > 0) {
    return {
      success: false,
      error: "Ayni TemplateID icin birden fazla satir secildi.",
      detail: Array.from(duplicateTemplateIds).join(", "),
    };
  }

  let workbookState;
  try {
    workbookState = await readWorkbookState();
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof WorkbookImportError
          ? error.message
          : "Workbook dosyasi okunamadi.",
      detail:
        error instanceof WorkbookImportError
          ? error.detail
          : error instanceof Error
            ? error.message
            : String(error),
    };
  }

  const existingRows = workbookState.rows.map((row) => ({ ...row }));
  const nextRows = existingRows.map(toWorkbookRow);
  const existingRowIndexByTemplateId = new Map<string, number>();

  existingRows.forEach((row, index) => {
    existingRowIndexByTemplateId.set(row.templateId, index);
  });

  const records: WorkbookImportActionRecord[] = [];
  let insertedCount = 0;
  let replacedCount = 0;
  let skippedCount = 0;
  let conflictCount = 0;

  for (const selection of normalizedSelections) {
    const { row } = selection;
    const existingIndex = existingRowIndexByTemplateId.get(row.templateId);
    const hasConflict = existingIndex !== undefined;

    if (hasConflict) {
      conflictCount += 1;
    }

    const resolution = hasConflict
      ? getConflictResolution(payload.mode, selection)
      : "replace";

    if (hasConflict && resolution === "skip") {
      skippedCount += 1;
      records.push({
        rowKey: selection.rowKey || createRowKey(row),
        templateId: row.templateId,
        title: row.title || row.templateId,
        action: "skipped",
        reason: "Mevcut kayit korundu.",
      });
      continue;
    }

    const workbookRow = toWorkbookRow(row);

    if (hasConflict && existingIndex !== undefined) {
      nextRows[existingIndex] = workbookRow;
      replacedCount += 1;
      records.push({
        rowKey: selection.rowKey || createRowKey(row),
        templateId: row.templateId,
        title: row.title || row.templateId,
        action: "replaced",
        reason: "Mevcut kayit guncellendi.",
      });
      continue;
    }

    nextRows.push(workbookRow);
    existingRowIndexByTemplateId.set(row.templateId, nextRows.length - 1);
    insertedCount += 1;
    records.push({
      rowKey: selection.rowKey || createRowKey(row),
      templateId: row.templateId,
      title: row.title || row.templateId,
      action: "inserted",
      reason: "Yeni kayit eklendi.",
    });
  }

  const changedCount = insertedCount + replacedCount;
  if (changedCount === 0) {
    return {
      success: true,
      outcome: "noop",
      message: buildCommitMessage({
        insertedCount,
        replacedCount,
        skippedCount,
      }),
      importId: null,
      workbookSignature: workbookState.signature,
      records,
      summary: {
        selectedCount: normalizedSelections.length,
        insertedCount,
        replacedCount,
        skippedCount,
        conflictCount,
      },
      firstImportedTemplateId: null,
      undoAvailable: false,
    };
  }

  try {
    await ensureImportStateDir();
    const importId = createImportId();
    const backupPath = path.join(IMPORT_BACKUP_DIR, `${importId}.xlsx`);
    await fs.writeFile(backupPath, workbookState.buffer);

    const XLSX = await getXlsx();
    const workbook = XLSX.read(workbookState.buffer, {
      type: "buffer",
      cellDates: false,
      raw: false,
    });

    const currentSheet = workbook.Sheets[WORKBOOK_SHEET_NAME];
    if (!currentSheet) {
      throw new WorkbookImportError(
        `"${WORKBOOK_SHEET_NAME}" sayfasi bulunamadi.`,
      );
    }

    const nextSheet = XLSX.utils.json_to_sheet(nextRows, {
      header: [...WORKBOOK_COLUMN_ORDER],
    });
    nextSheet["!cols"] = currentSheet["!cols"] ?? defaultColumnWidths();
    workbook.Sheets[WORKBOOK_SHEET_NAME] = nextSheet;

    const nextBuffer = XLSX.write(workbook, {
      type: "buffer",
      bookType: "xlsx",
    }) as Buffer;

    await fs.writeFile(WORKBOOK_FILE_PATH, nextBuffer);
    const workbookSignatureAfter = await getWorkbookSignature();

    const history = await readHistoryDocument();
    history.entries = [
      {
        id: importId,
        createdAt: new Date().toISOString(),
        mode: payload.mode,
        workbookPath: WORKBOOK_FILE_PATH,
        workbookSignatureBefore: workbookState.signature,
        workbookSignatureAfter,
        backupPath,
        selectedCount: normalizedSelections.length,
        insertedCount,
        replacedCount,
        skippedCount,
        conflictCount,
        templateIds: records
          .filter((record) => record.action !== "skipped")
          .map((record) => record.templateId),
        undoneAt: null,
      },
      ...history.entries,
    ].slice(0, 25);
    await writeHistoryDocument(history);

    return {
      success: true,
      outcome: skippedCount > 0 ? "partial" : "success",
      message: buildCommitMessage({
        insertedCount,
        replacedCount,
        skippedCount,
      }),
      importId,
      workbookSignature: workbookSignatureAfter,
      records,
      summary: {
        selectedCount: normalizedSelections.length,
        insertedCount,
        replacedCount,
        skippedCount,
        conflictCount,
      },
      firstImportedTemplateId:
        records.find((record) => record.action !== "skipped")?.templateId ?? null,
      undoAvailable: true,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof WorkbookImportError
          ? error.message
          : "Workbook guncellenemedi.",
      detail:
        error instanceof WorkbookImportError
          ? error.detail
          : error instanceof Error
            ? error.message
            : String(error),
    };
  }
}

export async function undoLastWorkbookImport(): Promise<WorkbookImportUndoResult> {
  let history: ImportHistoryDocument;
  try {
    history = await readHistoryDocument();
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof WorkbookImportError
          ? error.message
          : "Ice aktarma gecmisi okunamadi.",
      detail:
        error instanceof WorkbookImportError
          ? error.detail
          : error instanceof Error
            ? error.message
            : String(error),
    };
  }

  const latestEntry = history.entries.find((entry) => !entry.undoneAt);
  if (!latestEntry) {
    return {
      success: false,
      error: "Geri alinacak bir ice aktarma bulunamadi.",
    };
  }

  try {
    const backupBuffer = await fs.readFile(latestEntry.backupPath);
    await fs.writeFile(WORKBOOK_FILE_PATH, backupBuffer);
    latestEntry.undoneAt = new Date().toISOString();
    await writeHistoryDocument(history);

    return {
      success: true,
      message: "The latest import was undone.",
      importId: latestEntry.id,
      workbookSignature: await getWorkbookSignature(),
    };
  } catch (error) {
    return {
      success: false,
      error: "The import could not be undone.",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}
