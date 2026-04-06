"use client";

import type * as React from "react";

export type EditorErrorScope = "global" | "block";

export type EditorErrorContext = {
  scope: EditorErrorScope;
  component: string;
  templateId?: string | null;
  blockId?: string | null;
  blockType?: string | null;
};

export type LoggedEditorError = {
  id: string;
  timestamp: string;
  message: string;
  stack?: string;
  componentStack?: string;
  context: EditorErrorContext;
};

const STORAGE_KEY = "template-studio-editor-errors";
const MAX_LOG_ENTRIES = 50;

function isStorageAvailable() {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function createErrorId() {
  return `editor-error-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readStoredErrors(): LoggedEditorError[] {
  if (!isStorageAvailable()) {
    return [];
  }

  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as LoggedEditorError[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredErrors(entries: LoggedEditorError[]) {
  if (!isStorageAvailable()) {
    return;
  }

  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(entries.slice(-MAX_LOG_ENTRIES)),
    );
  } catch {
    // Ignore logging storage failures to avoid cascading editor crashes.
  }
}

export function getLoggedEditorErrors() {
  return readStoredErrors();
}

export function clearLoggedEditorErrors() {
  if (!isStorageAvailable()) {
    return;
  }

  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore logging storage failures.
  }
}

export function logEditorError(
  error: Error,
  info: React.ErrorInfo | null,
  context: EditorErrorContext,
) {
  const entry: LoggedEditorError = {
    id: createErrorId(),
    timestamp: new Date().toISOString(),
    message: error.message,
    stack: error.stack,
    componentStack: info?.componentStack ?? undefined,
    context,
  };

  const nextEntries = [...readStoredErrors(), entry];
  writeStoredErrors(nextEntries);

  if (typeof console !== "undefined") {
    console.error("[editor-error]", entry);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("template-studio:editor-error", { detail: entry }));
  }

  return entry;
}
