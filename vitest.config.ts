import { defineConfig } from "vitest/config";
import path from "path";

// Mirrors the "@/*" -> "./*" path alias from tsconfig.json so test files
// can import app code the same way application code does.
export default defineConfig({
  test: {
    environment: "node",
    // Test only Citiviser's source roots. This workspace may contain
    // untracked nested repositories and tool installations with their own
    // test suites; discovering them makes `npm test` non-deterministic.
    include: ["app/**/*.test.ts", "db/**/*.test.ts", "lib/**/*.test.ts"],
    exclude: ["node_modules", ".next", ".opencode", ".paperclip", ".praisonai", "automaton", "packages", "prisma", "trpc"],
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts", "app/actions/**/*.ts"],
      exclude: ["**/*.test.ts"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
      // "server-only" isn't a real resolvable package outside Next.js's own
      // bundler (see test/server-only-stub.ts for the full explanation) --
      // aliased here so any test importing lib/auth.ts, lib/firebaseAdmin.ts,
      // lib/email.ts, lib/sms.ts, or lib/notifications.ts (all of which
      // start with `import "server-only"`) resolves instead of failing.
      "server-only": path.resolve(__dirname, "./test/server-only-stub.ts"),
    },
  },
});
