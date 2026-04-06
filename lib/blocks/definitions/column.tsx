import { RectangleVertical } from "lucide-react";

import { defineBlock } from "@/lib/blocks/define-block";
import { compileBlock } from "@/lib/preview/compile-to-html";

function asText(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return "";
}

export function compileColumnChildren(
  block: Parameters<NonNullable<Parameters<typeof defineBlock>[0]["compile"]>>[0]["block"],
  sourceData: unknown,
): string {
  const children = block.children ?? [];
  if (children.length === 0) {
    return `<div style="min-height:48px;border:1px dashed #cbd5e1;border-radius:8px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:12px;">
      Column is empty - add blocks here
    </div>`;
  }

  return children
    .map((child) => compileBlock(child, sourceData))
    .join("\n");
}

export const columnBlockDefinition = defineBlock({
  type: "column",
  label: "Column",
  description: "A single column inside a row. Add content blocks inside it.",
  icon: RectangleVertical,
  categories: ["shared"],
  defaultProps: {
    backgroundColor: "",
    paddingTop: "0",
    paddingRight: "0",
    paddingBottom: "0",
    paddingLeft: "0",
    verticalAlign: "top",
    borderRadius: "0",
  },
  fields: [
    {
      key: "backgroundColor",
      label: "Background",
      type: "color",
    },
    {
      key: "paddingTop",
      label: "Top padding (px)",
      type: "number",
      min: 0,
      max: 80,
    },
    {
      key: "paddingRight",
      label: "Right padding (px)",
      type: "number",
      min: 0,
      max: 80,
    },
    {
      key: "paddingBottom",
      label: "Bottom padding (px)",
      type: "number",
      min: 0,
      max: 80,
    },
    {
      key: "paddingLeft",
      label: "Left padding (px)",
      type: "number",
      min: 0,
      max: 80,
    },
    {
      key: "verticalAlign",
      label: "Vertical alignment",
      type: "select",
      options: [
        { label: "Top", value: "top" },
        { label: "Middle", value: "middle" },
        { label: "Bottom", value: "bottom" },
      ],
    },
    {
      key: "borderRadius",
      label: "Corner radius (px)",
      type: "number",
      min: 0,
      max: 32,
    },
  ],
  compile: ({ block, sourceData }) => {
    const bg = asText(block.props["backgroundColor"] ?? "");
    const pt = Number(block.props["paddingTop"] ?? 0);
    const pr = Number(block.props["paddingRight"] ?? 0);
    const pb = Number(block.props["paddingBottom"] ?? 0);
    const pl = Number(block.props["paddingLeft"] ?? 0);
    const radius = Number(block.props["borderRadius"] ?? 0);
    const bgStyle = bg ? `background:${bg};` : "";
    const radiusStyle = radius ? `border-radius:${radius}px;` : "";

    const innerHtml = compileColumnChildren(block, sourceData);

    return `<div style="${bgStyle}${radiusStyle}padding:${pt}px ${pr}px ${pb}px ${pl}px;">
  ${innerHtml}
</div>`;
  },
  validate: ({ block }) => {
    const children = block.children ?? [];
    if (children.length === 0) {
      return [
        {
          level: "info" as const,
          code: "column.empty",
          message: "This column is empty. Add content blocks inside it.",
        },
      ];
    }
    return [];
  },
  nesting: {
    acceptsChildren: true,
    allowedParents: ["row"],
  },
});
