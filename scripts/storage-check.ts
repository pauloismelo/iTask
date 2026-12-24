// Checks that the storage named in .env.r2 does what ITask needs. Prints results only, never a
// key or a link. It writes one small file under "checks/" and removes it.
import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { storageEnv } from "../src/server/env";
import { storage } from "../src/server/storage";

const FILE = process.argv[2] ?? ".env.r2";
if (!existsSync(FILE)) {
  console.error(`FAIL there is no ${FILE} here. Create it with the five S3_ lines (docs/06-setup.md).`);
  process.exit(1);
}
config({ path: FILE, override: true, quiet: true });
const ORIGIN = "https://itask-omega.vercel.app";

function step(name: string, passed: boolean) {
  console.log(`${passed ? "ok  " : "FAIL"} ${name}`);
  if (!passed) process.exitCode = 1;
}

async function main() {
  try {
    storageEnv();
  } catch (error) {
    // Names the variables at fault, never their values.
    console.error(`FAIL ${(error as Error).message}`);
    process.exit(1);
  }
  const [from, to] = [`checks/${randomUUID()}`, `checks/${randomUUID()}`];
  const body = "ITask storage check";
  const type = "text/plain";
  const url = await storage.uploadUrl(from, { size: body.length, type });
  const put = (content: string) =>
    fetch(url, { method: "PUT", headers: { "Content-Type": type }, body: content }).then((r) => r.status);

  const preflight = await fetch(url, {
    method: "OPTIONS",
    headers: { Origin: ORIGIN, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" },
  });
  step("the live site may upload from the browser (CORS)", preflight.headers.get("access-control-allow-origin") === ORIGIN);
  step("a longer file is refused", (await put(`${body} and more`)) === 403);
  step("the announced file is accepted", (await put(body)) === 200);
  step("it can be moved", await storage.move(from, to));
  step("its size can be read", (await storage.size(to)) === body.length);
  step("its start can be read", new TextDecoder().decode(await storage.start(to, 5)) === "ITask");
  const got = await fetch(await storage.downloadUrl(to, "check.txt"));
  step("a link downloads it", got.status === 200 && (await got.text()) === body);
  step("it downloads as an attachment", !!got.headers.get("content-disposition")?.startsWith("attachment"));
  const bare = await fetch((await storage.downloadUrl(to, "check.txt")).split("?")[0]);
  step("without a signature it is refused", bare.status >= 400);
  await storage.remove(to);
  step("it can be removed", (await storage.size(to)) === null);
}

main().catch((error: unknown) => {
  // The name of the error only: its details may hold the request.
  console.error(`FAIL ${error instanceof Error ? `${error.name}` : "unknown error"}`);
  process.exit(1);
});
