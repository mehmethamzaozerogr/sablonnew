/**
 * CANONICAL TEMPLATE COMPILER
 *
 * This is the single source of truth for converting a TemplateRecord into HTML.
 * Every rendering surface — canvas, preview, export — MUST derive its output
 * from this module. No parallel assembly logic should exist elsewhere.
 *
 * The pipeline:
 *   1. Assemble per-block HTML (compileBlock for typed blocks, raw HTML for
 *      customHtml blocks)
 *   2. Optionally annotate each block with data-editor-block attributes
 *   3. Handle row-flow envelope reconstruction
 *   4. Evaluate Scriban template expressions
 *   5. Wrap in a document shell (if the content isn't already a full document)
 *   6. Apply the template's design system (colors, typography)
 *
 * Canvas/editor-specific interaction is handled OUTSIDE this module by the
 * runtime canvas interaction layer. This compiler only emits canonical email
 * HTML plus optional metadata attributes.
 */

import { compileBlock, setCompileAnnotate } from "@/lib/preview/compile-to-html";
import {
  annotateCustomHtmlForEditor,
  stripCustomHtmlBuilderArtifacts,
} from "@/lib/editor/custom-html-text";
import { getCacheToken } from "@/lib/performance/cache-tokens";
import { sanitizeCustomHtmlForApp } from "@/lib/security/sanitize-custom-html";
import { evaluateScriban } from "@/lib/preview/scriban-eval";
import {
  applyDesignSystemToDocument,
  ensureTemplateDesignSystem,
} from "@/lib/editor/template-design";
import type { EditorBlock, TemplateRecord } from "@/types/template";

const BLOCK_HTML_CACHE_LIMIT = 256;
const blockHtmlCache = new Map<string, string>();

function readBlockHtmlCache(key: string) {
  const cached = blockHtmlCache.get(key);
  if (!cached) return null;
  blockHtmlCache.delete(key);
  blockHtmlCache.set(key, cached);
  return cached;
}

function writeBlockHtmlCache(key: string, value: string) {
  if (blockHtmlCache.has(key)) {
    blockHtmlCache.delete(key);
  }

  blockHtmlCache.set(key, value);
  while (blockHtmlCache.size > BLOCK_HTML_CACHE_LIMIT) {
    const firstKey = blockHtmlCache.keys().next().value;
    if (!firstKey) break;
    blockHtmlCache.delete(firstKey);
  }
}

function buildBlockHtmlCacheKey(
  block: EditorBlock,
  sourceData: unknown,
  rowFlowEnvelope: boolean,
  annotate: boolean,
) {
  return [
    getCacheToken(block, "block"),
    getCacheToken(sourceData, "source"),
    rowFlowEnvelope ? "row-flow:on" : "row-flow:off",
    annotate ? "annotate:on" : "annotate:off",
  ].join("|");
}

// ---------------------------------------------------------------------------
// Shared utilities (canonical — no duplicates elsewhere)
// ---------------------------------------------------------------------------

function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function asText(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

function stripLeadingHtmlTrivia(html: string): string {
  let next = html.trimStart();
  while (next.startsWith("<!--")) {
    const end = next.indexOf("-->");
    if (end === -1) break;
    next = next.slice(end + 3).trimStart();
  }
  return next;
}

function isTableRowSection(html: string): boolean {
  return /^<tr\b/i.test(stripLeadingHtmlTrivia(html));
}

// ---------------------------------------------------------------------------
// Block wrapping — plain (export/preview) vs annotated (canvas)
// ---------------------------------------------------------------------------

function wrapFragmentInRow(fragment: string): string {
  const content = fragment.trim();
  if (!content) return "";
  return `<tr>\n  <td style="padding:0 16px 16px 16px;">\n    ${content}\n  </td>\n</tr>`;
}

function annotateExistingTr(
  trHtml: string,
  blockId: string,
  blockType: string,
): string {
  return trHtml.replace(
    /(<tr\b)/i,
    `<tr data-editor-block="${blockId}" data-editor-block-type="${blockType}"`,
  );
}

function wrapInAnnotatedRow(
  fragment: string,
  blockId: string,
  blockType: string,
): string {
  const content = fragment.trim();
  if (!content) return "";
  return `<tr data-editor-block="${blockId}" data-editor-block-type="${blockType}">\n  <td style="padding:0 16px 16px 16px;">\n    ${content}\n  </td>\n</tr>`;
}

function wrapInAnnotatedDiv(
  html: string,
  blockId: string,
  blockType: string,
): string {
  return `<div data-editor-block="${blockId}" data-editor-block-type="${blockType}" style="position:relative;">${html}</div>`;
}

// ---------------------------------------------------------------------------
// Per-block assembly — single implementation used by all surfaces
// ---------------------------------------------------------------------------

function assembleBlockHtml(
  block: EditorBlock,
  sourceData: unknown,
  rowFlowEnvelope: boolean,
  annotate: boolean,
): string {
  const cacheKey = buildBlockHtmlCacheKey(
    block,
    sourceData,
    rowFlowEnvelope,
    annotate,
  );
  const cached = readBlockHtmlCache(cacheKey);
  if (cached) {
    return cached;
  }

  const { id, type } = block;
  let html = "";

  if (type === "customHtml") {
    const rawHtml = asText(block.props["html"] ?? "");
    const sectionKind = asText(block.props["htmlSectionKind"] ?? "");
    const sanitizedHtml = sanitizeCustomHtmlForApp(rawHtml);
    const outputHtml = stripCustomHtmlBuilderArtifacts(sanitizedHtml);
    const customHtml = annotate
      ? annotateCustomHtmlForEditor(sanitizedHtml, sectionKind === "tbody-row")
          .annotatedHtml
      : outputHtml;

    if (!rowFlowEnvelope) {
      html = annotate ? wrapInAnnotatedDiv(customHtml, id, type) : outputHtml;
    } else {
      const isRow = sectionKind === "tbody-row" || isTableRowSection(customHtml);
      if (isRow) {
        html = annotate ? annotateExistingTr(customHtml, id, type) : outputHtml;
      } else {
        html = annotate
          ? wrapInAnnotatedRow(customHtml, id, type)
          : wrapFragmentInRow(outputHtml);
      }
    }
  } else {
    const compiled = compileBlock(block, sourceData);

    if (!rowFlowEnvelope) {
      html = annotate ? wrapInAnnotatedDiv(compiled, id, type) : compiled;
    } else {
      html = annotate
        ? wrapInAnnotatedRow(compiled, id, type)
        : wrapFragmentInRow(compiled);
    }
  }

  writeBlockHtmlCache(cacheKey, html);
  return html;
}

// ---------------------------------------------------------------------------
// Document shell
// ---------------------------------------------------------------------------

/**
 * Wrap block HTML in a minimal HTML document.
 *
 * All surfaces (canvas, preview, export) use this same document shell.
 * Editor-specific styling (canvas padding, interaction cursors) is injected
 * Editor interaction is layered at runtime and never changes this output.
 */
function wrapInDocument(bodyHtml: string, templateName: string): string {
  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; script-src 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; img-src https: http: data: cid:; font-src https: http: data:; style-src 'unsafe-inline'; media-src https: http: data:"
  />
  <title>${esc(templateName)}</title>
</head>
<body style="margin:0;padding:0;">
${bodyHtml}
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Public API — the single canonical compile pipeline
// ---------------------------------------------------------------------------

export type CompileDocumentOptions = {
  /**
   * When true, each block's root element is annotated with data-editor-block
   * and data-editor-block-type attributes for the canvas overlay system.
   */
  annotate?: boolean;

  /**
   * @deprecated No longer used — all surfaces share the same "email"
   * document shell. Editor-specific styling is injected as a non-destructive
   * Kept for API compatibility;
   * the value is ignored.
   */
  documentPurpose?: "email" | "editor";
};

/**
 * Compile a template to a complete HTML document.
 *
 * This is the ONE canonical compile path. Canvas, preview, and export all
 * call this function (with different options) to produce their HTML.
 *
 * After calling this function, canvas-specific code may inject additional
 * elements (editor bridge script, editor styles) but the core HTML is
 * identical across all surfaces.
 */
export function compileCanonicalDocument(
  template: TemplateRecord,
  sourceData: unknown,
  options: CompileDocumentOptions = {},
): string {
  const { annotate = false } = options;
  const designSystem = ensureTemplateDesignSystem(template);
  const rowFlowEnvelope = template.htmlEnvelope?.kind === "row-sections";

  // Enable annotation context so nested blocks (children of layout blocks)
  // are automatically annotated by compileBlock when called recursively.
  setCompileAnnotate(annotate);

  // 1. Assemble per-block HTML
  const blockFragments = template.blocks
    .map((block) =>
      assembleBlockHtml(block, sourceData, rowFlowEnvelope, annotate),
    )
    .filter(Boolean);

  const blocksHtml = blockFragments.join(rowFlowEnvelope ? "" : "\n");

  // 2. Reconstruct row-flow envelope if needed
  const reconstructedHtml =
    rowFlowEnvelope && template.htmlEnvelope
      ? `${template.htmlEnvelope.envelopeOpen}${blocksHtml}${template.htmlEnvelope.envelopeClose}`
      : blocksHtml;

  // 3. Evaluate Scriban template expressions
  const evaluatedHtml = evaluateScriban(reconstructedHtml, sourceData);

  // 4. Wrap in document shell if the HTML isn't already a full document
  const hasHtmlTag = /<html[\s>]/i.test(evaluatedHtml);
  const hasBodyTag = /<body[\s>]/i.test(evaluatedHtml);

  const documentHtml =
    hasHtmlTag && hasBodyTag
      ? evaluatedHtml
      : wrapInDocument(evaluatedHtml, template.name);

  // 5. Reset compile annotation context
  setCompileAnnotate(false);

  // 6. Apply design system (colors, typography replacements)
  return applyDesignSystemToDocument(documentHtml, designSystem);
}

// ---------------------------------------------------------------------------
// Convenience re-export — compile for final email output
