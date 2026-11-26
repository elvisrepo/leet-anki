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
    ".desktop-builds/**",
    ".windows-build/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated third-party editor and PDF reader bundles.
    "public/python-language/**",
    "public/monaco/**",
    "public/pdf-reader/**",
    "public/excalidraw/**",
  ]),
]);

export default eslintConfig;
