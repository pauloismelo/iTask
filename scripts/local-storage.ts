// The bucket of the local storage server, which starts with none. Never for R2.
import { BucketAlreadyExists, BucketAlreadyOwnedByYou, CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { storageEnv } from "../src/server/env";

export async function createLocalBucket(bucket = storageEnv().S3_BUCKET) {
  const env = storageEnv();
  if (!["localhost", "127.0.0.1"].includes(new URL(env.S3_ENDPOINT).hostname)) {
    throw new Error("S3_ENDPOINT is not local.");
  }
  const client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
    forcePathStyle: true,
  });
  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
  } catch (error) {
    if (!(error instanceof BucketAlreadyOwnedByYou || error instanceof BucketAlreadyExists)) throw error;
  }
}
