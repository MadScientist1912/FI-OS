import tseslint from "typescript-eslint";
export default tseslint.config(
  {
    ignores: [
      "**/.next/**",
      "**/.next-e2e/**",
      "**/.next-production/**",
      "apps/desktop-demo/out/**",
      "**/node_modules/**",
      ".venv/**",
      ".local/**",
      ".pytest_cache/**",
      "pytest-cache-files-*/**",
      "playwright-report/**",
      "test-results/**",
      "**/next-env.d.ts",
    ],
  },
  ...tseslint.configs.recommended,
  { files: ["apps/desktop/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  { rules: { "@typescript-eslint/no-explicit-any": "error" } },
);
