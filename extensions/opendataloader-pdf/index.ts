import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";

export default definePluginEntry({
  id: "opendataloader-pdf",
  name: "OpenDataLoader PDF",
  description:
    "Extract text from PDF attachments using OpenDataLoader for better table, accessibility, and RAG-optimized output.",
  register() {},
});
