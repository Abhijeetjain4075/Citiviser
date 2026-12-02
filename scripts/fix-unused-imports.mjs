#!/usr/bin/env node
// One-shot codemod: drop named imports that ESLint reports as unused.
// Only removes a specifier when the identifier occurs exactly once in the file
// (the import itself), so aliases used elsewhere or re-exports are untouched.
import fs from "node:fs";

const lint = JSON.parse(fs.readFileSync("/tmp/lint.json", "utf8"));
let removed = 0;

for (const file of lint) {
  const unused = new Map();
  for (const m of file.messages) {
    if (!m.ruleId?.includes("no-unused-vars")) continue;
    const hit = /'([^']+)' is defined but never used/.exec(m.message);
    if (hit) unused.set(hit[1], m.line);
  }
  if (unused.size === 0) continue;

  const original = fs.readFileSync(file.filePath, "utf8");
  let next = original;

  for (const [name] of unused) {
    const occurrences = next.match(new RegExp(`\\b${name}\\b`, "g"))?.length ?? 0;
    if (occurrences !== 1) continue;
    const before = next;
    next = next
      // `{ a, Name, b }` / `{ Name, b }`
      .replace(new RegExp(`(\\{[^}]*?)\\b${name}\\s*,\\s*`, "m"), "$1")
      // `{ a, Name }`
      .replace(new RegExp(`(\\{[^}]*?)\\s*,\\s*\\b${name}\\b(\\s*\\})`, "m"), "$1$2")
      // `import Name from "…"`
      .replace(new RegExp(`^import\\s+${name}\\s+from[^\\n]*\\n`, "m"), "");
    if (next !== before) removed += 1;
  }

  if (next !== original) fs.writeFileSync(file.filePath, next);
}

console.log(`removed ${removed} unused import specifiers`);
