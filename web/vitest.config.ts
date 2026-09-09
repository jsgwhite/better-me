import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * Vitest config — the minimum needed for the alias.
 *
 * The unit suite runs over `src/` (see package.json). Until the first
 * component test, every `@/` import under test was type-only and erased at
 * transform time, so no config was needed. insight-capture.tsx imports
 * captureText by value, so the alias must actually resolve here. It mirrors
 * the `paths` entry in tsconfig.json — keep the two in step.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
