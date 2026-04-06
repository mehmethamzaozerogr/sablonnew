import { ArrowUpDown } from "lucide-react";

import { defineBlock } from "@/lib/blocks/define-block";
import { resolveBlockPropValue } from "@/lib/bindings/runtime";

function asNumber(value: unknown, fallback: number) {
  return typeof value === "number" ? value : fallback;
}

export const spacerBlockDefinition = defineBlock({
  type: "spacer",
  label: "Spacer",
  description: "Controls vertical spacing.",
  icon: ArrowUpDown,
  categories: ["shared"],
  defaultProps: {
    height: 32,
  },
  fields: [
    {
      key: "height",
      label: "Height",
      type: "number",
      min: 8,
      max: 120,
    },
  ],
  compile: ({ block, sourceData }) => {
    const height = asNumber(resolveBlockPropValue(block, "height", sourceData), 32);
    return `<div style="height:${height}px;"></div>`;
  },
  validate: ({ block }) => {
    const height = Number(block.props.height ?? 32);
    if (Number.isNaN(height) || height < 0) {
      return [
        {
          level: "warning" as const,
          code: "spacer.height.invalid",
          message: "Spacer height must be a valid number.",
        },
      ];
    }

    return [];
  },
  nesting: {
    acceptsChildren: false,
  },
});
