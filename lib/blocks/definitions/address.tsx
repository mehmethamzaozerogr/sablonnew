import { MapPin } from "lucide-react";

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

export const addressBlockDefinition = defineBlock({
  type: "address",
  label: "Address",
  description: "Invoice, delivery, or return address details.",
  icon: MapPin,
  categories: ["order", "invoice", "return", "shipping"],
  defaultProps: {
    headline: "Address",
    body: "",
  },
  fields: [
    {
      key: "headline",
      label: "Heading",
      type: "text",
      bindingTarget: "title",
      placeholder: "Address",
    },
    {
      key: "body",
      label: "Content",
      type: "textarea",
      bindingTarget: "text",
      placeholder: "Address details",
    },
  ],
  compile: ({ block, sourceData }) => {
    const headline =
      asText(resolveBlockPropValue(block, "headline", sourceData)) || "Address";
    const body = asText(resolveBlockPropValue(block, "body", sourceData));

    return `<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:20px 24px;margin-bottom:16px;">
  <p data-editor-prop="headline" style="margin:0 0 12px;font-size:11px;color:#94a3b8;letter-spacing:0.18em;text-transform:uppercase;">${escapeHtml(headline)}</p>
  <p data-editor-prop="body" style="margin:0;font-size:14px;line-height:1.8;color:#475569;white-space:pre-line;">${escapeHtml(body) || "No address details available."}</p>
</div>`;
  },
  validate: ({ block }) => {
    const body = String(block.props.body ?? "").trim();
    if (!body) {
      return [
        {
          level: "info" as const,
          code: "address.body.empty",
          message: "The address block does not have any content yet.",
        },
      ];
    }

    return [];
  },
  nesting: {
    acceptsChildren: false,
  },
});
