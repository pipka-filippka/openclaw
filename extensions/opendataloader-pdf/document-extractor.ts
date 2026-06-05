import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import type {
  DocumentExtractionRequest,
  DocumentExtractionResult,
  DocumentExtractorPlugin,
} from "openclaw/plugin-sdk/document-extractor";
import { resolvePreferredOpenClawTmpDir, tempWorkspace } from "openclaw/plugin-sdk/temp-path";

const execFileAsync = promisify(execFile);

// Higher priority (lower number) than clawpdf (10) so OpenDataLoader runs first
// when installed; clawpdf remains the fallback when this returns null.
const AUTO_DETECT_ORDER = 5;

const COMMAND = "opendataloader-pdf";
const TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 50 * 1024 * 1024;

function isCommandNotFoundError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "EACCES";
}

async function runExtraction(pdfPath: string): Promise<string | null> {
  // --format markdown: clean markdown suitable for LLMs
  // --sanitize: strip prompt-injection risks from extracted text
  const args = ["--format", "markdown", "--sanitize", pdfPath];
  try {
    const { stdout } = await execFileAsync(COMMAND, args, {
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_OUTPUT_BYTES,
    });
    return stdout;
  } catch (err) {
    if (isCommandNotFoundError(err)) {
      // Tool not installed — return null so clawpdf handles this request.
      return null;
    }
    throw new Error("opendataloader-pdf extraction failed", { cause: err });
  }
}

export function createOpenDataLoaderPdfDocumentExtractor(): DocumentExtractorPlugin {
  return {
    id: "opendataloader-pdf",
    label: "OpenDataLoader PDF",
    mimeTypes: ["application/pdf"],
    autoDetectOrder: AUTO_DETECT_ORDER,

    async extract(request: DocumentExtractionRequest): Promise<DocumentExtractionResult | null> {
      const temp = await tempWorkspace({
        rootDir: resolvePreferredOpenClawTmpDir(),
        prefix: "openclaw-odl-pdf-",
      });
      try {
        await temp.write("input.pdf", request.buffer);
        const pdfPath = path.join(temp.dir, "input.pdf");

        const markdown = await runExtraction(pdfPath);
        if (markdown === null) {
          return null;
        }

        const text = markdown.trim();
        if (!text) {
          return null;
        }

        return { text, images: [] };
      } finally {
        await temp.cleanup();
      }
    },
  };
}
