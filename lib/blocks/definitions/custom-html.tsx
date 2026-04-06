import { Code2 } from "lucide-react";

import { defineBlock } from "@/lib/blocks/define-block";
import { resolveBlockPropValue } from "@/lib/bindings/runtime";
import { evaluateScriban } from "@/lib/preview/scriban-eval";

function asText(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

export const customHtmlBlockDefinition = defineBlock({
  type: "customHtml",
  label: "Custom HTML",
  description: "Stores the original workbook HTML as-is.",
  icon: Code2,
  categories: ["shared"],
  defaultProps: {
    html: "",
  },
  fields: [
    {
      key: "html",
      label: "HTML",
      type: "textarea",
      placeholder: "<table>...</table>",
    },
  ],
  compile: ({ block, sourceData }) => {
    const html = asText(resolveBlockPropValue(block, "html", sourceData));
    return `<div style="margin-bottom:16px;">${evaluateScriban(html, sourceData)}</div>`;
  },
  validate: ({ block }) => {
    const html = String(block.props.html ?? "").trim();
    if (!html) {
      return [
        {
          level: "warning" as const,
          code: "custom_html.empty",
          message: "The Custom HTML block does not contain any content.",
        },
      ];
    }

    return [];
  },
  nesting: {
    acceptsChildren: false,
  },
});
