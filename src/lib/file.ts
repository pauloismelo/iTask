export const FILE_MAX_BYTES = 25 * 1024 * 1024;
/** Per comment, per new ticket and per File column value. */
export const FILES_MAX = 10;
export const FILE_NAME_MAX = 200;

/** The types a person may attach. The type served is ours, never the one the browser claims. */
export const FILE_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  txt: "text/plain",
  csv: "text/csv",
  zip: "application/zip",
} as const;

export type FileExtension = keyof typeof FILE_TYPES;

export function extensionOf(name: string): FileExtension | undefined {
  const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return name.includes(".") && Object.hasOwn(FILE_TYPES, extension) ? (extension as FileExtension) : undefined;
}

/** "25 MB": as people read it, in steps of 1,024. */
export function fileSize(bytes: number) {
  const round = (n: number) => Math.round(n * 10) / 10;
  if (bytes < 1024) return `${bytes} B`;
  const kilobytes = round(bytes / 1024);
  return kilobytes < 1024 ? `${kilobytes} KB` : `${round(bytes / 1024 / 1024)} MB`;
}
