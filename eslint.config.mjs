import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // Allow empty catch blocks (we use them intentionally for silent failures)
      "no-empty": ["error", { allowEmptyCatch: true }],
      // Warn on unused vars but ignore underscore-prefixed
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      // Allow any in limited cases
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
];

export default eslintConfig;

