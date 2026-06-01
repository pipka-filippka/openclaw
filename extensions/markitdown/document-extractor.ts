import { execFile } from "node:child_process";
import { unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type {
  DocumentExtractorPlugin,
  DocumentExtractionRequest,
  DocumentExtractionResult,
} from "openclaw/plugin-sdk/document-extractor";

const execFileAsync = promisify(execFile);

export const MARKITDOWN_MIME_TYPES = [
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

// Path to the sibling Python converter script.
const CONVERTER_PY = new URL("converter.py", import.meta.url).pathname;

function extForMime(mimeType: string): string {
  if (mimeType.includes("wordprocessingml")) return ".docx";
  if (mimeType.includes("presentationml")) return ".pptx";
  return ".xlsx";
}

async function convertToMarkdown(buffer: Buffer, mimeType: string): Promise<string> {
  const tmpFile = join(
    tmpdir(),
    `openclaw-markitdown-${Date.now()}-${Math.random().toString(36).slice(2)}${extForMime(mimeType)}`,
  );
  await writeFile(tmpFile, buffer);
  try {
    const { stdout } = await execFileAsync("python3", [CONVERTER_PY, mimeType, tmpFile], {
      maxBuffer: 10 * 1024 * 1024,
      timeout: 30_000,
    });
    return stdout;
  } finally {
    await unlink(tmpFile).catch(() => {});
  }
}

export function createMarkitdownDocumentExtractor(): DocumentExtractorPlugin {
  return {
    id: "markitdown",
    label: "Markitdown (Office Documents)",
    mimeTypes: [...MARKITDOWN_MIME_TYPES],
    async extract(request: DocumentExtractionRequest): Promise<DocumentExtractionResult | null> {
      let text: string;
      try {
        text = await convertToMarkdown(request.buffer, request.mimeType);
      } catch (err) {
        const code = (err as { code?: string }).code;
        // python3 not installed — skip this extractor silently
        if (code === "ENOENT") return null;
        throw err;
      }
      return text.trim() ? { text: text.trim(), images: [] } : null;
    },
  };
}
