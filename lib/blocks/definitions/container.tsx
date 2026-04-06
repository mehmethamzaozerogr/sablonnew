import { SquareDashedBottom } from "lucide-react";

import { defineBlock } from "@/lib/blocks/define-block";
import { compileBlock } from "@/lib/preview/compile-to-html";

function asText(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return "";
}

export function compileContainerChildren(
  block: Parameters<NonNullable<Parameters<typeof defineBlock>[0]["compile"]>>[0]["block"],
  sourceData: unknown,
): string {
  const children = block.children ?? [];
  if (children.length === 0) {
    return `<div style="min-height:64px;border:1px dashed #cbd5e1;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:13px;">
      Container is empty - add blocks here
    </div>`;
  }

  return children
    .map((child) => compileBlock(child, sourceData))
    .join("\n");
}

export const containerBlockDefinition = defineBlock({
  type: "container",
  label: "Container",
  description: "Groups blocks and applies shared background and spacing.",
  icon: SquareDashedBottom,
  categories: ["shared"],
  defaultProps: {
    backgroundColor: "",
    borderColor: "",
    borderWidth: "0",
    borderRadius: "12",
    paddingTop: "24",
    paddingRight: "24",
    paddingBottom: "24",
    paddingLeft: "24",
    maxWidth: "",
    align: "center",
  },
  fields: [
    { key: "backgroundColor", label: "Background", type: "color" },
    { key: "borderColor", label: "Border color", type: "color" },
    { key: "borderWidth", label: "Border width (px)", type: "number", min: 0, max: 8 },
    { key: "borderRadius", label: "Corner radius (px)", type: "number", min: 0, max: 48 },
    { key: "paddingTop", label: "Top padding (px)", type: "number", min: 0, max: 120 },
    { key: "paddingRight", label: "Right padding (px)", type: "number", min: 0, max: 120 },
    { key: "paddingBottom", label: "Bottom padding (px)", type: "number", min: 0, max: 120 },
    { key: "paddingLeft", label: "Left padding (px)", type: "number", min: 0, max: 120 },
    { key: "maxWidth", label: "Maximum width (px)", type: "text", placeholder: "600" },
    {
      key: "align",
      label: "Alignment",
      type: "select",
      options: [
        { label: "Left", value: "left" },
        { label: "Center", value: "center" },
        { label: "Right", value: "right" },
      ],
    },
  ],
  compile: ({ block, sourceData }) => {
    const bg = asText(block.props["backgroundColor"] ?? "");
    const borderColor = asText(block.props["borderColor"] ?? "");
    const borderWidth = Number(block.props["borderWidth"] ?? 0);
    const radius = Number(block.props["borderRadius"] ?? 12);
    const pt = Number(block.props["paddingTop"] ?? 24);
    const pr = Number(block.props["paddingRight"] ?? 24);
    const pb = Number(block.props["paddingBottom"] ?? 24);
    const pl = Number(block.props["paddingLeft"] ?? 24);
    const maxWidth = asText(block.props["maxWidth"] ?? "");
    const align = asText(block.props["align"] ?? "center");

    const styles: string[] = [];
    if (bg) styles.push(`background:${bg}`);
    if (borderColor && borderWidth > 0) styles.push(`border:${borderWidth}px solid ${borderColor}`);
    if (radius) styles.push(`border-radius:${radius}px`);
    styles.push(`padding:${pt}px ${pr}px ${pb}px ${pl}px`);
    if (maxWidth) {
      styles.push(`max-width:${maxWidth}px`);
      const margin =
        align === "center"
          ? "0 auto"
          : align === "right"
            ? "0 0 0 auto"
            : "0";
      styles.push(`margin:${margin}`);
    }
    styles.push("margin-bottom:16px");

    const innerHtml = compileContainerChildren(block, sourceData);

    return `<div style="${styles.join(";")};"><div>
  ${innerHtml}
</div></div>`;
  },
  validate: ({ block }) => {
    const children = block.children ?? [];
    if (children.length === 0) {
      return [
        {
          level: "info" as const,
          code: "container.empty",
          message: "This container is empty. Add blocks inside it.",
        },
      ];
    }
    return [];
  },
  nesting: {
    acceptsChildren: true,
  },
});
