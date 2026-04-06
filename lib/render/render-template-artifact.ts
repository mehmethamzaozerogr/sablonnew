import { compileCanonicalDocument } from "@/lib/preview/compile-template";
import { getCacheToken } from "@/lib/performance/cache-tokens";
import type { RenderArtifact, RenderManifest } from "@/lib/render/render-types";
import type { TemplateRecord } from "@/types/template";

type RenderTemplateArtifactOptions = {
  editorMetadata?: boolean;
  refreshToken?: number;
};

const RENDER_ARTIFACT_CACHE_LIMIT = 24;
const artifactCache = new Map<string, RenderArtifact>();

function pushArtifactCache(key: string, artifact: RenderArtifact) {
  if (artifactCache.has(key)) {
    artifactCache.delete(key);
  }

  artifactCache.set(key, artifact);

  if (artifactCache.size <= RENDER_ARTIFACT_CACHE_LIMIT) {
    return;
  }

  const firstKey = artifactCache.keys().next().value;
  if (firstKey) {
    artifactCache.delete(firstKey);
  }
}

function buildInitialManifest(template: TemplateRecord): RenderManifest {
  return {
    blocks: template.blocks.map((block) => ({
      blockId: block.id,
      blockType: block.type,
    })),
    regions: [],
    tokens: [],
  };
}

function buildCacheKey(
  template: TemplateRecord,
  sourceData: unknown,
  options: RenderTemplateArtifactOptions,
) {
  return [
    getCacheToken(template, "template"),
    getCacheToken(sourceData, "source"),
    options.editorMetadata ? "editor-meta:on" : "editor-meta:off",
    options.refreshToken ?? 0,
  ].join("|");
}

/**
 * Single rendering entry point for canvas, preview, version preview, and export.
 *
 * Canvas may opt into editor metadata attributes so the interaction layer can
 * bind overlays to blocks, but the canonical HTML always comes from the same
 * compiler path as preview and export.
 */
export function renderTemplateArtifact(
  template: TemplateRecord,
  sourceData: unknown,
  options: RenderTemplateArtifactOptions = {},
): RenderArtifact {
  const cacheKey = buildCacheKey(template, sourceData, options);
  const cached = artifactCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const html = compileCanonicalDocument(template, sourceData, {
    annotate: options.editorMetadata,
    documentPurpose: "email",
  });

  const artifact: RenderArtifact = {
    templateId: template.id,
    html,
    manifest: buildInitialManifest(template),
    diagnostics: [],
    hash: cacheKey,
  };

  pushArtifactCache(cacheKey, artifact);
  return artifact;
}
