import { promises as fs } from "node:fs";
import path from "node:path";

const ROOT_DIR = process.cwd();
const SOURCE_DIRECTORIES = ["app", "components", "lib", "stores", "types"];
const FILE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"]);
const IGNORED_PATHS = new Set([
  "lib/studio/presets.ts",
  "lib/text/encoding.ts",
  "scripts/check-text-encoding.mjs",
]);
const SUSPICIOUS_PATTERN = /Ã.|Ä.|Å.|â.|Â·|Ã¢|�/u;

async function walk(relativeDirectory) {
  const absoluteDirectory = path.join(ROOT_DIR, relativeDirectory);
  const entries = await fs.readdir(absoluteDirectory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const entryRelativePath = path.join(relativeDirectory, entry.name);
    const normalizedRelativePath = entryRelativePath.split(path.sep).join("/");

    if (IGNORED_PATHS.has(normalizedRelativePath)) {
      continue;
    }

    if (entry.isDirectory()) {
      files.push(...(await walk(normalizedRelativePath)));
      continue;
    }

    if (!FILE_EXTENSIONS.has(path.extname(entry.name))) {
      continue;
    }

    files.push(normalizedRelativePath);
  }

  return files;
}

function findFirstSuspiciousLine(text) {
  const lines = text.split(/\r?\n/u);

  for (let index = 0; index < lines.length; index += 1) {
    if (SUSPICIOUS_PATTERN.test(lines[index])) {
      return { lineNumber: index + 1, line: lines[index].trim() };
    }
  }

  return null;
}

const findings = [];

for (const directory of SOURCE_DIRECTORIES) {
  for (const relativeFilePath of await walk(directory)) {
    const absoluteFilePath = path.join(ROOT_DIR, relativeFilePath);
    const content = await fs.readFile(absoluteFilePath, "utf8");
    const match = findFirstSuspiciousLine(content);

    if (match) {
      findings.push(`${relativeFilePath}:${match.lineNumber} ${match.line}`);
    }
  }
}

if (findings.length > 0) {
  console.error("Potential mojibake detected:");
  for (const finding of findings) {
    console.error(`- ${finding}`);
  }
  process.exit(1);
}

console.log("No mojibake patterns detected in checked source files.");
