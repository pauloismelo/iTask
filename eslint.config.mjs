import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // authDb bypasses company isolation. Tests may use it to prove what its role cannot do.
  {
    files: ["src/**", "scripts/**", "prisma/**"],
    ignores: ["src/server/auth.ts", "src/server/invitations/accept-invitation.ts", "src/server/db.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "(^|/)db$",
              importNames: ["authDb"],
              message: "authDb bypasses company isolation. Use withActor().",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "docs/**/reference/**",
    "src/generated/**",
    // Skills installed for coding agents, and the video package, which has its own tools.
    ".agents/**",
    ".claude/**",
    "video/**",
  ]),
]);

export default eslintConfig;
