import { describe, expect, it } from "vitest";
import { extensionOf, FILE_TYPES, type FileExtension } from "@/lib/file";
import { contentMatches } from "@/server/files/content";

const bytes = (...parts: (string | number)[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === "number" ? [p] : [...Buffer.from(p, "latin1")])));

const SAMPLES: Record<FileExtension, Uint8Array> = {
  png: bytes(0x89, "PNG\r\n", 0x1a, "\n"),
  jpg: bytes(0xff, 0xd8, 0xff, 0xe0),
  jpeg: bytes(0xff, 0xd8, 0xff, 0xe1),
  gif: bytes("GIF89a"),
  webp: bytes("RIFF", 1, 2, 3, 4, "WEBPVP8 "),
  heic: bytes(0, 0, 0, 24, "ftypheic"),
  pdf: bytes("%PDF-1.7"),
  doc: bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1),
  xls: bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1),
  ppt: bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1),
  docx: bytes("PK", 3, 4),
  xlsx: bytes("PK", 3, 4),
  pptx: bytes("PK", 3, 4),
  odt: bytes("PK", 3, 4),
  ods: bytes("PK", 3, 4),
  odp: bytes("PK", 3, 4),
  zip: bytes("PK", 5, 6),
  txt: bytes("plain text, com acentuação"),
  csv: bytes("a;b\n1;2\n"),
};
const program = bytes("MZ", 0x90, 0, 3, 0, 0, 0);

describe("the type of a file", () => {
  it("is read from the end of its name", () => {
    expect(extensionOf("Report.PDF")).toBe("pdf");
    expect(extensionOf("a.tar.zip")).toBe("zip");
    for (const name of ["setup.exe", "page.html", "script.js", "pdf", "x.", "a.constructor"]) {
      expect(extensionOf(name)).toBeUndefined();
    }
  });
  it.each(Object.keys(FILE_TYPES) as FileExtension[])("accepts a real %s and refuses a program", (extension) => {
    expect(contentMatches(extension, SAMPLES[extension])).toBe(true);
    expect(contentMatches(extension, program)).toBe(false);
  });
});
