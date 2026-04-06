import { Columns3 } from "lucide-react";

import { defineBlock } from "@/lib/blocks/define-block";
import { compileBlock } from "@/lib/preview/compile-to-html";
import type { ColumnSpan, EditorBlock } from "@/types/template";

function asText(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

function spanToPercent(span: ColumnSpan): string {
  return `${((span / 12) * 100).toFixed(4)}%`;
}

function getBalancedSpans(childCount: number): ColumnSpan[] {
  const safeCount = Math.max(1, childCount);
  const base = Math.floor(12 / safeCount);
  const remainder = 12 - base * safeCount;

  return Array.from({ length: safeCount }, (_, index) =>
    Math.max(1, Math.min(12, base + (index < remainder ? 1 : 0))) as ColumnSpan,
  );
}

function getColumnSpans(
  block: EditorBlock,
  childCount: number,
  breakpoint: "desktop" | "tablet" | "mobile",
): ColumnSpan[] {
  const layout = block.columnLayout;
  const spans =
    breakpoint === "desktop"
      ? layout?.desktop
      : breakpoint === "tablet"
        ? layout?.tablet ?? layout?.desktop
        : layout?.mobile ?? layout?.tablet ?? layout?.desktop;

  if (spans && spans.length === childCount) {
    return spans;
  }

  return getBalancedSpans(childCount);
}

function getMobileStacking(block: EditorBlock): "stack" | "row" {
  const value = asText(block.props["mobileStacking"] ?? "stack");
  return value === "row" ? "row" : "stack";
}

function getRowCssClass(blockId: string) {
  return `row-layout-${blockId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

export function compileRowChildren(
  block: EditorBlock,
  sourceData: unknown,
): string {
  const children = block.children ?? [];
  if (children.length === 0) {
    return `<div style="padding:24px;text-align:center;color:#94a3b8;font-size:13px;border:1px dashed #e2e8f0;border-radius:12px;">
      Drop blocks here to build a row layout.
    </div>`;
  }

  const desktopSpans = getColumnSpans(block, children.length, "desktop");
  const tabletSpans = getColumnSpans(block, children.length, "tablet");
  const mobileSpans = getColumnSpans(block, children.length, "mobile");
  const gap = asText(block.props["gap"] ?? "16");
  const gapPx = Number(gap) || 16;
  const mobileStack = getMobileStacking(block);
  const align = asText(block.props["verticalAlign"] ?? "stretch");
  const rowClass = getRowCssClass(block.id);

  const colsHtml = children
    .map((child, index) => {
      const width = spanToPercent(desktopSpans[index] ?? 6);
      const childHtml = compileBlock(child, sourceData);
      return `<td style="width:${width};vertical-align:${align};padding:0 ${gapPx / 2}px;" class="row-col ${rowClass}__col ${rowClass}__col-${index}">${childHtml}</td>`;
    })
    .join("\n");

  const tabletRules = tabletSpans
    .map(
      (span, index) =>
        `.${rowClass}__col-${index}{width:${spanToPercent(span)}!important;}`,
    )
    .join("");

  const mobileRules =
    mobileStack === "stack"
      ? `.${rowClass}__col{display:block!important;width:100%!important;padding:0 0 12px 0!important;}`
      : mobileSpans
          .map(
            (span, index) =>
              `.${rowClass}__col-${index}{display:table-cell!important;width:${spanToPercent(span)}!important;padding:0 ${gapPx / 2}px!important;}`,
          )
          .join("");

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="table-layout:fixed;">
  <tr class="${rowClass}">${colsHtml}</tr>
</table>
<style>
  @media only screen and (max-width: 900px) {
    ${tabletRules}
  }
  @media only screen and (max-width: 600px) {
    ${mobileRules}
  }
</style>`;
}

export const rowBlockDefinition = defineBlock({
  type: "row",
  label: "Row",
  description: "Creates side-by-side columns. Drag column blocks into it.",
  icon: Columns3,
  categories: ["shared"],
  defaultProps: {
    gap: "16",
    verticalAlign: "stretch",
    mobileStacking: "stack",
    backgroundColor: "",
    paddingY: "16",
    paddingX: "0",
  },
  fields: [
    { key: "gap", label: "Column gap (px)", type: "number", min: 0, max: 64 },
    {
      key: "verticalAlign",
      label: "Vertical alignment",
      type: "select",
      options: [
        { label: "Top", value: "top" },
        { label: "Middle", value: "middle" },
        { label: "Bottom", value: "bottom" },
        { label: "Stretch", value: "stretch" },
      ],
    },
    {
      key: "mobileStacking",
      label: "Mobile layout",
      type: "select",
      options: [
        { label: "Stack vertically", value: "stack" },
        { label: "Keep side by side", value: "row" },
      ],
    },
    { key: "backgroundColor", label: "Background", type: "color" },
    { key: "paddingY", label: "Vertical padding (px)", type: "number", min: 0, max: 80 },
    { key: "paddingX", label: "Horizontal padding (px)", type: "number", min: 0, max: 80 },
  ],
  compile: ({ block, sourceData }) => {
    const bg = asText(block.props["backgroundColor"] ?? "");
    const py = Number(block.props["paddingY"] ?? 16);
    const px = Number(block.props["paddingX"] ?? 0);
    const bgStyle = bg ? `background:${bg};` : "";
    const innerHtml = compileRowChildren(block, sourceData);

    return `<div style="${bgStyle}padding:${py}px ${px}px;margin-bottom:16px;border-radius:8px;">
  ${innerHtml}
</div>`;
  },
  validate: ({ block }) => {
    const issues = [];
    const children = block.children ?? [];
    if (children.length === 0) {
      issues.push({
        level: "info" as const,
        code: "row.empty",
        message: "This row is empty. Add blocks inside it.",
      });
    }
    if (children.length > 6) {
      issues.push({
        level: "warning" as const,
        code: "row.too_many_columns",
        message: "This row contains more than 6 columns.",
      });
    }
    return issues;
  },
  nesting: {
    acceptsChildren: true,
    allowedChildren: ["column"],
    maxChildren: 6,
  },
});
