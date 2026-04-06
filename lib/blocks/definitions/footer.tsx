import { PanelBottom } from "lucide-react";

import { defineBlock } from "@/lib/blocks/define-block";
import { resolveBlockPropValue } from "@/lib/bindings/runtime";

function asText(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

function asBoolean(value: unknown) {
  return typeof value === "boolean" ? value : false;
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const footerBlockDefinition = defineBlock({
  type: "footer",
  label: "Footer",
  description: "Company details and a support note.",
  icon: PanelBottom,
  categories: ["shared"],
  defaultProps: {
    companyName: "",
    address: "",
    unsubscribeText: "Get help with this notification",
    showSocialLinks: false,
  },
  fields: [
    { key: "companyName", label: "Company name", type: "text" },
    { key: "address", label: "Address", type: "text" },
    { key: "unsubscribeText", label: "Footer text", type: "text" },
    { key: "showSocialLinks", label: "Extra icons", type: "toggle" },
  ],
  compile: ({ block, sourceData }) => {
    const companyName =
      asText(resolveBlockPropValue(block, "companyName", sourceData)) ||
      "Company";
    const address = asText(resolveBlockPropValue(block, "address", sourceData));
    const unsubscribeText =
      asText(resolveBlockPropValue(block, "unsubscribeText", sourceData)) ||
      "Support details";
    const showSocialLinks = asBoolean(
      resolveBlockPropValue(block, "showSocialLinks", sourceData),
    );

    const socials = showSocialLinks
      ? `<div style="display:flex;justify-content:center;gap:8px;margin:12px 0;">
  ${["T", "L", "I"]
    .map(
      (label) =>
        `<div style="width:28px;height:28px;background:rgba(255,255,255,0.1);border-radius:999px;display:inline-flex;align-items:center;justify-content:center;color:#94a3b8;font-size:11px;font-weight:700;">${label}</div>`,
    )
    .join("")}
</div>`
      : "";

    return `<div style="background:#0f172a;border:1px solid #1e293b;border-radius:16px;padding:20px 24px;margin-bottom:16px;">
  <div style="text-align:center;">
    <p data-editor-prop="companyName" style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#94a3b8;">${escapeHtml(companyName)}</p>
    ${address ? `<p data-editor-prop="address" style="margin:0 0 8px;font-size:11px;color:#64748b;white-space:pre-line;">${escapeHtml(address)}</p>` : ""}
    ${socials}
    <p data-editor-prop="unsubscribeText" style="margin:0;font-size:11px;color:#64748b;text-decoration:underline;">${escapeHtml(unsubscribeText)}</p>
  </div>
</div>`;
  },
  validate: ({ block }) => {
    const companyName = String(block.props.companyName ?? "").trim();
    if (!companyName) {
      return [
        {
          level: "info" as const,
          code: "footer.company_name.empty",
          message: "The footer block does not have a company name yet.",
        },
      ];
    }

    return [];
  },
  nesting: {
    acceptsChildren: false,
  },
});
