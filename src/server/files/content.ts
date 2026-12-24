// No "server-only" here: tests import this module.
import type { FileExtension } from "@/lib/file";

/** How much of a file is read to check it. */
export const HEAD_BYTES = 8192;

const starts = (bytes: Uint8Array, signature: number[] | string, at = 0) =>
  [...signature].every((byte, i) => bytes[at + i] === (typeof byte === "string" ? byte.charCodeAt(0) : byte));

const zip = (bytes: Uint8Array) => starts(bytes, [0x50, 0x4b, 0x03, 0x04]) || starts(bytes, [0x50, 0x4b, 0x05, 0x06]);
const oldOffice = (bytes: Uint8Array) => starts(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
// Text has no signature. A zero byte says it is not text, unless it is UTF-16, which says so first.
const text = (bytes: Uint8Array) => starts(bytes, [0xff, 0xfe]) || starts(bytes, [0xfe, 0xff]) || !bytes.includes(0);

const CHECKS: Record<FileExtension, (bytes: Uint8Array) => boolean> = {
  png: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (b) => starts(b, [0xff, 0xd8, 0xff]),
  jpeg: (b) => starts(b, [0xff, 0xd8, 0xff]),
  gif: (b) => starts(b, "GIF87a") || starts(b, "GIF89a"),
  webp: (b) => starts(b, "RIFF") && starts(b, "WEBP", 8),
  heic: (b) => starts(b, "ftyp", 4) && ["heic", "heix", "mif1", "msf1", "hevc"].some((kind) => starts(b, kind, 8)),
  pdf: (b) => starts(b, "%PDF-"),
  doc: oldOffice,
  xls: oldOffice,
  ppt: oldOffice,
  docx: zip,
  xlsx: zip,
  pptx: zip,
  odt: zip,
  ods: zip,
  odp: zip,
  zip,
  txt: text,
  csv: text,
};

/** Whether the first bytes are those of the type the name claims. Not a virus scan. */
export const contentMatches = (extension: FileExtension, head: Uint8Array) => CHECKS[extension](head);
