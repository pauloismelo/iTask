import { connection } from "next/server";

// Loaded per request: the database client throws on import without its URL, and the build has none.
async function handler(request: Request) {
  await connection();
  const { auth } = await import("@/server/auth");
  return auth.handler(request);
}

export { handler as GET, handler as POST };
