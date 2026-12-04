// lib/tailwindClassContract.test.ts — fail the build on utilities that compile
// to nothing.
//
// Two P0 rendering bugs shipped because a class *looked* right and Tailwind
// silently emitted no rule for it: `bg-white/97` (not in Tailwind's opacity
// scale, so the sticky header had no background) and `w-4.5` (not in the
// spacing scale). Neither typechecks, neither fails a build, and no browser
// test notices. This guard reads the same source Tailwind reads and rejects the
// value families that are not generated:
//
//   • opacity modifiers outside Tailwind's default opacity scale
//     (use bracket syntax, e.g. `bg-white/[0.97]`)
//   • half-step spacing outside the scale that exists (0.5 / 1.5 / 2.5 / 3.5)
//   • classes owned by the `tailwindcss-animate` plugin, which is not installed

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = ["app", "components"];

// Tailwind's default `opacity` scale (tailwindcss/stubs/config.full.js). A
// modifier outside this set emits nothing unless it is written as `/[0.97]`.
const VALID_OPACITY = new Set([
  "0", "5", "10", "20", "25", "30", "40", "50", "60", "70", "75", "80", "90", "95", "100",
]);

// Half-step spacing that exists in the default spacing scale.
const VALID_HALF_STEPS = new Set(["0.5", "1.5", "2.5", "3.5"]);

const COLOR_UTILITY =
  /(?:^|[\s"'`{])((?:bg|border|text|ring|ring-offset|divide|from|via|to|placeholder|outline|decoration|shadow|fill|stroke)-[A-Za-z0-9_.#[\]]+\/(\d+))(?=[\s"'`}]|$)/g;
const SPACING_UTILITY = /(?:^|[\s"'`{])([whmpg][a-z]?|size)-(\d+\.\d)(?=[\s"'`}]|$)/g;
const PLUGIN_ONLY =
  /(?:^|[\s"'`{])(animate-in|animate-out|slide-in-from-[a-z0-9-]+|slide-out-to-[a-z0-9-]+|zoom-in-\d+|zoom-out-\d+|fade-out)(?=[\s"'`}]|$)/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx|ts)$/.test(entry) ? [path] : [];
  });
}

function scan(text: string, pattern: RegExp): RegExpMatchArray[] {
  return [...text.matchAll(new RegExp(pattern.source, "g"))];
}

const sources = ROOTS.flatMap(sourceFiles).map((path) => ({
  path,
  text: readFileSync(path, "utf8"),
}));

describe("tailwind class contract", () => {
  it("finds the UI it is supposed to scan", () => {
    expect(sources.length).toBeGreaterThan(100);
  });

  it("only uses opacity modifiers Tailwind generates", () => {
    const offenders: string[] = [];
    for (const { path, text } of sources) {
      for (const match of scan(text, COLOR_UTILITY)) {
        if (!VALID_OPACITY.has(match[2])) offenders.push(`${path}: ${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("only uses spacing half-steps that exist in the scale", () => {
    const offenders: string[] = [];
    for (const { path, text } of sources) {
      for (const match of scan(text, SPACING_UTILITY)) {
        if (!VALID_HALF_STEPS.has(match[2])) offenders.push(`${path}: ${match[0].trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("does not use plugin-only animation utilities", () => {
    const offenders: string[] = [];
    for (const { path, text } of sources) {
      for (const match of scan(text, PLUGIN_ONLY)) offenders.push(`${path}: ${match[1]}`);
    }
    expect(offenders).toEqual([]);
  });

  it("keeps html/body free of overflow values that break position: sticky", () => {
    // Any overflow value other than `visible`/`clip` on html or body makes the
    // document a scroll container, and every `sticky top-0` ancestor chain stops
    // sticking. `clip` is the allowed way to suppress sideways overflow.
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    const html = css.match(/\n\s*html\s*\{([^}]*)\}/);
    const body = css.match(/\n\s*body\s*\{([^}]*)\}/);
    expect(html?.[1] ?? "").not.toMatch(/overflow(-[xy])?:\s*(hidden|auto|scroll)/);
    expect(body?.[1] ?? "").not.toMatch(/overflow-x:\s*(hidden|auto|scroll)/);
  });

  it("points the body at the canvas token rather than a competing background", () => {
    const layout = readFileSync(join(process.cwd(), "app/layout.tsx"), "utf8");
    expect(layout).toContain("bg-canvas");
  });
});
