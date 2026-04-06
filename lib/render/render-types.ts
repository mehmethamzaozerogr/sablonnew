import type { EditorBlock, TemplateRecord } from "@/types/template";

export type RenderDiagnosticLevel = "info" | "warning" | "error";

export type RenderDiagnostic = {
  level: RenderDiagnosticLevel;
  code: string;
  message: string;
};

export type RenderManifestBlock = {
  blockId: string;
  blockType: EditorBlock["type"];
};

export type RenderManifest = {
  blocks: RenderManifestBlock[];
  regions: [];
  tokens: [];
};

export type RenderArtifact = {
  templateId: TemplateRecord["id"];
  html: string;
  manifest: RenderManifest;
  diagnostics: RenderDiagnostic[];
  hash: string;
};
