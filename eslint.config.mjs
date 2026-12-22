import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "mobile/dist/**",
    "android/app/src/main/assets/public/**",
    "ios/App/App/public/**",
    "next-env.d.ts",
    // Non è codice del progetto: progetti nativi con le loro build, worktree
    // degli agenti, note locali, mappa di graphify.
    "android/**",
    "ios/**",
    ".claude/**",
    ".gemini/**",
    "reviews/**",
    "graphify-out/**",
  ]),
]);

export default eslintConfig;
