import "server-only";

import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";

import { normalizeMojibakeText } from "@/lib/text/encoding";
import {
  settingsSchema,
  type SettingsFormValues,
} from "@/lib/validators/settings";

const STUDIO_STATE_DIR = path.join(process.cwd(), "data", ".studio");
const SETTINGS_FILE_PATH = path.join(STUDIO_STATE_DIR, "settings.json");

export const DEFAULT_STUDIO_SETTINGS: SettingsFormValues = {
  studioName: "Template Studio",
  defaultSheetName: "MessageTemplate",
  autosave: true,
  enablePreviewPane: true,
  requireReviewOnExport: false,
};

type StudioSettingsDocument = {
  version: 1;
  savedAt: string;
  values: SettingsFormValues;
};

export type StudioSettingsSnapshot = {
  values: SettingsFormValues;
  savedAt: string | null;
  source: "default" | "file";
};

export class StudioSettingsError extends Error {
  detail?: string;

  constructor(message: string, detail?: string) {
    super(message);
    this.name = "StudioSettingsError";
    this.detail = detail;
  }
}

function normalizeSettings(values: SettingsFormValues): SettingsFormValues {
  return {
    studioName: normalizeMojibakeText(values.studioName).trim(),
    defaultSheetName: normalizeMojibakeText(values.defaultSheetName).trim(),
    autosave: values.autosave,
    enablePreviewPane: values.enablePreviewPane,
    requireReviewOnExport: values.requireReviewOnExport,
  };
}

async function ensureStudioStateDir() {
  await fs.mkdir(STUDIO_STATE_DIR, { recursive: true });
}

async function readSettingsDocument(): Promise<StudioSettingsDocument | null> {
  try {
    const raw = await fs.readFile(SETTINGS_FILE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<StudioSettingsDocument> | null;

    if (!parsed?.values) {
      return null;
    }

    const validated = settingsSchema.parse(normalizeSettings(parsed.values));

    return {
      version: 1,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : new Date().toISOString(),
      values: validated,
    };
  } catch (error) {
    const errno = (error as NodeJS.ErrnoException | undefined)?.code;
    if (errno === "ENOENT") {
      return null;
    }

    if (error instanceof SyntaxError) {
      throw new StudioSettingsError(
        "Saved studio settings could not be read.",
        error.message,
      );
    }

    if (error instanceof Error && error.name === "ZodError") {
      throw new StudioSettingsError(
        "Saved studio settings are invalid.",
        error.message,
      );
    }

    throw new StudioSettingsError(
      "Saved studio settings could not be read.",
      error instanceof Error ? error.message : String(error),
    );
  }
}

const loadStudioSettingsSnapshot = cache(async (): Promise<StudioSettingsSnapshot> => {
  const document = await readSettingsDocument();

  if (!document) {
    return {
      values: DEFAULT_STUDIO_SETTINGS,
      savedAt: null,
      source: "default",
    };
  }

  return {
    values: document.values,
    savedAt: document.savedAt,
    source: "file",
  };
});

export async function getStudioSettingsSnapshot() {
  return loadStudioSettingsSnapshot();
}

export async function getStudioSettings() {
  const snapshot = await loadStudioSettingsSnapshot();
  return snapshot.values;
}

export async function saveStudioSettings(
  values: SettingsFormValues,
): Promise<StudioSettingsSnapshot> {
  const normalizedValues = normalizeSettings(values);
  const validated = settingsSchema.parse(normalizedValues);
  const document: StudioSettingsDocument = {
    version: 1,
    savedAt: new Date().toISOString(),
    values: validated,
  };

  try {
    await ensureStudioStateDir();
    await fs.writeFile(
      SETTINGS_FILE_PATH,
      `${JSON.stringify(document, null, 2)}\n`,
      "utf8",
    );
  } catch (error) {
    throw new StudioSettingsError(
      "Studio settings could not be saved.",
      error instanceof Error ? error.message : String(error),
    );
  }

  return {
    values: document.values,
    savedAt: document.savedAt,
    source: "file",
  };
}

export function getStudioSettingsFilePath() {
  return SETTINGS_FILE_PATH;
}
