import { defineConfig } from "vitest/config";
import path from "path";

// Mirrors the "@/*" -> "./*" path alias from tsconfig.json so test files
// can import app code the same way application code does.
export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["node_modules", ".next"],
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts", "app/actions/**/*.ts"],
      exclude: ["**/*.test.ts"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
    },
  },
});
