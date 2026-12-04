import { basename } from "node:path";
import { createReadStream } from "node:fs";
import { StreamableFile } from "@nestjs/common";

export function normalizeFileName(value: string): string {
  return basename(value.replace(/\\/g, "/"))
    .replace(/[\u0000-\u001f\u007f]/g, "_")
    .trim().slice(0, 255) || "download";
}

export function encodeFilename(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function fileDownload(file: { path: string; name: string; size: number }): StreamableFile {
  const fallback = file.name.replace(/[^\x20-\x7e]|["\\;]/g, "_").slice(0, 150) || "download";
  return new StreamableFile(createReadStream(file.path), {
    type: "application/octet-stream",
    disposition: `attachment; filename="${fallback}"; filename*=UTF-8''${encodeFilename(file.name)}`,
    length: file.size,
  });
}
