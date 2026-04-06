/**
 * RENDER PARITY CHECK
 *
 * Validates that canvas, preview, and export all derive from the same
 * renderTemplateArtifact pipeline. The canvas artifact may contain editor
 * metadata attributes, but it must otherwise match export output exactly.
 */

import { renderTemplateArtifact } from "@/lib/render/render-template-artifact";
import type { TemplateRecord } from "@/types/template";

function stripEditorMetadata(html: string): string {
  return html
    .replace(/\s*data-editor-block="[^"]*"/g, "")
    .replace(/\s*data-editor-block-type="[^"]*"/g, "")
    .replace(/\s*data-editor-prop="[^"]*"/g, "")
    .replace(/\s*data-editor-region-id="[^"]*"/g, "")
    .replace(/\s*data-editor-label="[^"]*"/g, "")
    .replace(/\s*data-editor-field-type="[^"]*"/g, "")
    .replace(/\s*data-editor-source-id="[^"]*"/g, "")
    .replace(/\s*data-editor-structured="[^"]*"/g, "")
    .replace(/\s*data-editor-inline-editable="[^"]*"/g, "")
    .replace(/\s*data-editor-inline-reason="[^"]*"/g, "")
    .replace(/\s*data-editor-dynamic="[^"]*"/g, "")
    .replace(/\s*data-editor-readonly="[^"]*"/g, "")
    .replace(/\s*data-template-field-id="[^"]*"/g, "")
    .replace(/\s*data-template-field-label="[^"]*"/g, "")
    .replace(/\s*data-template-field-type="[^"]*"/g, "")
    .replace(/\s*data-template-field-fallback="[^"]*"/g, "");
}

function normalizeWhitespace(html: string): string {
  return html
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n/g, "\n")
    .replace(/>\s+</g, "><")
    .trim();
}

export type ParityCheckResult = {
  pass: boolean;
  summary: string;
  details: {
    canvasBaseLength: number;
    exportLength: number;
    firstDivergence: number;
  };
};

export function checkRenderParity(
  template: TemplateRecord,
  sourceData: unknown,
): ParityCheckResult {
  const canvasRaw = renderTemplateArtifact(template, sourceData, {
    editorMetadata: true,
  }).html;
  const exportRaw = renderTemplateArtifact(template, sourceData).html;

  const canvasBase = normalizeWhitespace(stripEditorMetadata(canvasRaw));
  const exportNorm = normalizeWhitespace(exportRaw);

  if (canvasBase === exportNorm) {
    return {
      pass: true,
      summary: "Canvas and export produce identical base HTML.",
      details: {
        canvasBaseLength: canvasBase.length,
        exportLength: exportNorm.length,
        firstDivergence: -1,
      },
    };
  }

  let firstDivergence = 0;
  const limit = Math.min(canvasBase.length, exportNorm.length);
  while (
    firstDivergence < limit &&
    canvasBase[firstDivergence] === exportNorm[firstDivergence]
  ) {
    firstDivergence++;
  }

  return {
    pass: false,
    summary: `Parity mismatch at character ${firstDivergence}. Canvas base: ${canvasBase.length} chars, export: ${exportNorm.length} chars.`,
    details: {
      canvasBaseLength: canvasBase.length,
      exportLength: exportNorm.length,
      firstDivergence,
    },
  };
}
