"use server";

import type { SettingsFormValues } from "@/lib/validators/settings";
import {
  StudioSettingsError,
  saveStudioSettings,
} from "@/lib/settings/studio-settings";

export type SaveStudioSettingsResult =
  | {
      success: true;
      message: string;
      savedAt: string;
      values: SettingsFormValues;
    }
  | {
      success: false;
      error: string;
      detail?: string;
    };

export async function saveStudioSettingsAction(
  values: SettingsFormValues,
): Promise<SaveStudioSettingsResult> {
  try {
    const snapshot = await saveStudioSettings(values);

    return {
      success: true,
      message: "Studio settings saved.",
      savedAt: snapshot.savedAt ?? new Date().toISOString(),
      values: snapshot.values,
    };
  } catch (error) {
    if (error instanceof StudioSettingsError) {
      return {
        success: false,
        error: error.message,
        detail: error.detail,
      };
    }

    return {
      success: false,
      error: "Studio settings could not be saved.",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}
