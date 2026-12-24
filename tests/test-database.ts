export const TEST_DATABASE = "itask_test";
export const TEST_BUCKET = "itask-test";

/** The same server and role, in the test database. */
export function testDatabaseUrl(url: string) {
  return Object.assign(new URL(url), { pathname: `/${TEST_DATABASE}` }).toString();
}
