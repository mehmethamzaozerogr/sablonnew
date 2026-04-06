import { Wallet } from "lucide-react";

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

export const totalsBlockDefinition = defineBlock({
  type: "totals",
  label: "Totals summary",
  description: "A summary block that emphasizes the total amount.",
  icon: Wallet,
  categories: ["invoice"],
  defaultProps: {
    headline: "Invoice summary",
    body: "",
  },
  fields: [
    {
      key: "headline",
      label: "Heading",
      type: "text",
      bindingTarget: "title",
      placeholder: "Invoice summary",
    },
    {
      key: "body",
      label: "Total",
      type: "textarea",
      bindingTarget: "price",
      placeholder: "0.00",
    },
  ],
  compile: ({ block, sourceData }) => {
    const headline =
      asText(resolveBlockPropValue(block, "headline", sourceData)) ||
      "Total";
    const body = asText(resolveBlockPropValue(block, "body", sourceData)) || "-";

    return `<div style="background:#0f172a;border:1px solid #1e293b;border-radius:16px;padding:20px 24px;margin-bottom:16px;">
  <p style="margin:0 0 4px;font-size:11px;color:#94a3b8;letter-spacing:0.18em;text-transform:uppercase;">Invoice summary</p>
  <div style="display:flex;align-items:flex-end;justify-content:space-between;margin-top:12px;">
    <div>
      <p data-editor-prop="headline" style="margin:0 0 4px;font-size:13px;color:#e2e8f0;">${escapeHtml(headline)}</p>
      <p data-editor-prop="body" style="margin:0;font-size:28px;font-weight:700;color:#ffffff;">${escapeHtml(body)}</p>
    </div>
    <span style="background:rgba(255,255,255,0.12);color:#ffffff;border-radius:999px;padding:3px 10px;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;">Fixed</span>
  </div>
</div>`;
  },
  validate: ({ block }) => {
    const body = String(block.props.body ?? "").trim();
    if (!body) {
      return [
        {
          level: "warning" as const,
          code: "totals.body.empty",
          message: "The totals summary does not have a total value yet.",
        },
      ];
    }

    return [];
  },
  nesting: {
    acceptsChildren: false,
  },
});
