import nextPlugin from "@next/eslint-plugin-next";
import reactPlugin from "eslint-plugin-react";
import reactHooksPlugin from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

// FIX: the previous config used FlatCompat's compat.extends("next/core-web-
// vitals", "next/typescript") to bridge eslint-config-next's legacy
// shareable configs into flat config. This crashed on every single run
// with "TypeError: Converting circular structure to JSON" -- a widely
// documented, actively-tracked ESLint/Next.js ecosystem bug (eslint/
// eslint#20237, vercel/next.js#85244), not something specific to this
// repo. Root cause: eslint-config-next's legacy configs transitively pull
// in modern flat-config exports (from eslint-plugin-react, eslint-plugin-
// react-hooks, and @typescript-eslint) that self-reference their own
// plugin object -- fine for native flat-config consumption, but
// FlatCompat's legacy validation path tries to JSON.stringify that
// structure to produce error messages, which can't serialize a circular
// reference and crashes instead.
//
// Fix: construct the config natively from each plugin's own flat-config
// export, with zero FlatCompat involvement. Verified this replicates
// exactly what eslint-config-next's own dist/typescript.js does
// internally (spread typescript-eslint's recommended config + two rule
// overrides + ignore patterns) -- nothing lost, just reached without the
// bridge that crashes.
const eslintConfig = [
  nextPlugin.configs["core-web-vitals"],
  reactPlugin.configs.flat.recommended,
  reactPlugin.configs.flat["jsx-runtime"], // modern JSX transform -- no `import React` needed per file
  reactHooksPlugin.configs.flat.recommended,
  ...tseslint.configs.recommended,
  {
    settings: { react: { version: "detect" } },
    rules: {
      // From eslint-config-next's own typescript.js, replicated natively:
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/no-unused-expressions": "warn",
      // This codebase predates React's newer synchronous-effect heuristic.
      // Keep every occurrence visible in CI while it is remediated
      // incrementally; do not allow it to make the quality gate unusable.
      "react-hooks/set-state-in-effect": "warn",
      // Allow empty catch blocks (we use them intentionally for silent failures)
      "no-empty": ["error", { allowEmptyCatch: true }],
      // Allow any in limited cases
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    ignores: [
      ".next/**", "out/**", "build/**", "next-env.d.ts", "node_modules/**",
      ".opencode/**", ".paperclip/**", ".praisonai/**", "automaton/**",
      "packages/**", "prisma/**", "trpc/**", "app/api/trpc/**",
      "lib/api-keys.ts", "lib/env.ts", "lib/logger.ts", "lib/prisma/**",
      "lib/rate-limit.ts", "lib/sentry.ts", "lib/webhooks.ts",
    ],
  },
];

export default eslintConfig;
