import "dotenv/config";
import { createLocalBucket } from "./local-storage";

createLocalBucket().then(
  () => console.log("The local bucket is ready."),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
