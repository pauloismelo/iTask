import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  // No cacheComponents: with it, a page streams before it knows who is asking, and 403 and 404 answer 200.
  experimental: { authInterrupts: true },
  // Read from disk while the server runs, so the build cannot see that these are needed.
  outputFileTracingIncludes: {
    "/help": ["content/help/*.md"],
    "/help/*": ["content/help/*.md"],
    "/api/help/chat": ["content/help/*.md"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
