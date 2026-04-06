import { Minus } from "lucide-react";

import { defineBlock } from "@/lib/blocks/define-block";
import { resolveBlockPropValue } from "@/lib/bindings/runtime";

function asText(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const dividerBlockDefinition = defineBlock({
  type: "divider",
  label: "Divider",
  description: "Adds rhythm and separation between sections.",
  icon: Minus,
  categories: ["shared"],
  defaultProps: {
    label: "",
  },
  fields: [
    {
      key: "label",
      label: "Label",
      type: "text",
      placeholder: "Optional label",
    },
  ],
  compile: ({ block, sourceData }) => {
    const label = asText(resolveBlockPropValue(block, "label", sourceData));

    if (label) {
      return `<div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;">
  <div style="flex:1;height:1px;background:#e2e8f0;"></div>
  <span data-editor-prop="label" style="font-size:11px;color:#94a3b8;letter-spacing:0.18em;text-transform:uppercase;">${escapeHtml(label)}</span>
  <div style="flex:1;height:1px;background:#e2e8f0;"></div>
</div>`;
    }

    return `<div style="height:1px;background:#e2e8f0;margin-bottom:16px;"></div>`;
  },
  validate: ({ block }) => {
    const label = String(block.props.label ?? "").trim();
    if (label.length > 40) {
      return [
        {
          level: "info" as const,
          code: "divider.label.long",
          message: "The divider label is quite long and may feel cramped.",
        },
      ];
    }

    return [];
  },
  nesting: {
    acceptsChildren: false,
  },
});
