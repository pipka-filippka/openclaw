import type { OpenClawConfig } from "../config/types.openclaw.js";
import { extractDocumentContent } from "./document-extractors.runtime.js";

export const OFFICE_DOCUMENT_MIME_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

export async function extractOfficeContent(params: {
  buffer: Buffer;
  mimeType: string;
  config?: OpenClawConfig;
}): Promise<{ text: string }> {
  const extracted = await extractDocumentContent({
    buffer: params.buffer,
    mimeType: params.mimeType,
    maxPages: 0,
    maxPixels: 0,
    minTextChars: 0,
    ...(params.config ? { config: params.config } : {}),
  });
  if (!extracted) {
    throw new Error(
      `Office document extraction disabled or unavailable: enable the markitdown plugin to process ${params.mimeType} files.`,
    );
  }
  return { text: extracted.text };
}
