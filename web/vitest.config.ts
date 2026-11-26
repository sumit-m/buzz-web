import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "broker/**/*.test.ts",
      "app/**/*.test.ts",
      "../plugins/**/*.test.{ts,mjs}",
    ],
    environment: "node",
  },
});
