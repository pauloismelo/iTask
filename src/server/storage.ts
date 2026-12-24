// No "server-only" here: tests and scripts import this module.
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { storageEnv } from "./env";

/** How long a link to send or receive one file works. */
export const LINK_SECONDS = 5 * 60;

/** Where files are kept. The links it returns are secrets: never log or audit them. */
export type Storage = {
  /** A link that accepts exactly this many bytes of this type, sent with PUT and that Content-Type. */
  uploadUrl(key: string, file: { size: number; type: string }): Promise<string>;
  /** A link that downloads the file under this name. It is never opened inside ITask. */
  downloadUrl(key: string, name: string): Promise<string>;
  size(key: string): Promise<number | null>;
  start(key: string, bytes: number): Promise<Uint8Array>;
  /** False when there is nothing to move. */
  move(from: string, to: string): Promise<boolean>;
  remove(key: string): Promise<void>;
};

let client: S3Client | undefined;

function s3() {
  const env = storageEnv();
  client ??= new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
    // Buckets in the path: R2 accepts it, and a local server needs it.
    forcePathStyle: true,
    // The newer checksums are not part of what R2 and other S3 servers all accept.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return { client, Bucket: env.S3_BUCKET };
}

async function size(Key: string) {
  const { client, Bucket } = s3();
  try {
    return (await client.send(new HeadObjectCommand({ Bucket, Key }))).ContentLength ?? null;
  } catch (error) {
    if (error instanceof NotFound) return null;
    throw error;
  }
}

async function remove(Key: string) {
  const { client, Bucket } = s3();
  await client.send(new DeleteObjectCommand({ Bucket, Key }));
}

export const storage: Storage = {
  async uploadUrl(Key, file) {
    const { client, Bucket } = s3();
    const command = new PutObjectCommand({ Bucket, Key, ContentLength: file.size, ContentType: file.type });
    // Signed, so the server refuses another length or type.
    const signableHeaders = new Set(["content-length", "content-type"]);
    return getSignedUrl(client, command, { expiresIn: LINK_SECONDS, signableHeaders });
  },

  async downloadUrl(Key, name) {
    const { client, Bucket } = s3();
    const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
    const disposition = `attachment; filename*=UTF-8''${encoded}`;
    const command = new GetObjectCommand({ Bucket, Key, ResponseContentDisposition: disposition });
    return getSignedUrl(client, command, { expiresIn: LINK_SECONDS });
  },

  size,

  async start(Key, bytes) {
    const { client, Bucket } = s3();
    const found = await client.send(new GetObjectCommand({ Bucket, Key, Range: `bytes=0-${bytes - 1}` }));
    return found.Body!.transformToByteArray();
  },

  async move(from, to) {
    if ((await size(from)) === null) return false;
    const { client, Bucket } = s3();
    await client.send(new CopyObjectCommand({ Bucket, Key: to, CopySource: `${Bucket}/${from}` }));
    await remove(from);
    return true;
  },

  remove,
};
