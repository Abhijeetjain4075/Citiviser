// Generates the deterministic local Journal editorial placeholders.
// Run: node scripts/generate-journal-placeholders.mjs
// These are clearly marked generic illustrations, not photographs of venues.
// Text is drawn with a built-in 5x7 pixel font so the images are identical on
// machines with no system fonts installed.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const GLYPHS = {
  A: ".###./#...#/#...#/#####/#...#/#...#/#...#",
  B: "####./#...#/#...#/####./#...#/#...#/####.",
  C: ".###./#...#/#..../#..../#..../#...#/.###.",
  D: "####./#...#/#...#/#...#/#...#/#...#/####.",
  E: "#####/#..../#..../####./#..../#..../#####",
  F: "#####/#..../#..../####./#..../#..../#....",
  G: ".###./#...#/#..../#.###/#...#/#...#/.###.",
  H: "#...#/#...#/#...#/#####/#...#/#...#/#...#",
  I: "#####/..#../..#../..#../..#../..#../#####",
  J: "..###/...#./...#./...#./...#./#..#./.##..",
  K: "#...#/#..#./#.#../##.../#.#../#..#./#...#",
  L: "#..../#..../#..../#..../#..../#..../#####",
  M: "#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#",
  N: "#...#/##..#/#.#.#/#..##/#...#/#...#/#...#",
  O: ".###./#...#/#...#/#...#/#...#/#...#/.###.",
  P: "####./#...#/#...#/####./#..../#..../#....",
  Q: ".###./#...#/#...#/#...#/#.#.#/#..#./.##.#",
  R: "####./#...#/#...#/####./#.#../#..#./#...#",
  S: ".####/#..../#..../.###./....#/....#/####.",
  T: "#####/..#../..#../..#../..#../..#../..#..",
  U: "#...#/#...#/#...#/#...#/#...#/#...#/.###.",
  V: "#...#/#...#/#...#/#...#/#...#/.#.#./..#..",
  W: "#...#/#...#/#...#/#.#.#/#.#.#/#.#.#/.#.#.",
  X: "#...#/#...#/.#.#./..#../.#.#./#...#/#...#",
  Y: "#...#/#...#/.#.#./..#../..#../..#../..#..",
  Z: "#####/....#/...#./..#../.#.../#..../#####",
  0: ".###./#...#/#..##/#.#.#/##..#/#...#/.###.",
  1: "..#../.##../..#../..#../..#../..#../.###.",
  2: ".###./#...#/....#/...#./..#../.#.../#####",
  3: "####./....#/....#/.###./....#/....#/####.",
  4: "...#./..##./.#.#./#..#./#####/...#./...#.",
  5: "#####/#..../####./....#/....#/#...#/.###.",
  6: ".###./#..../#..../####./#...#/#...#/.###.",
  7: "#####/....#/...#./..#../.#.../.#.../.#...",
  8: ".###./#...#/#...#/.###./#...#/#...#/.###.",
  9: ".###./#...#/#...#/.####/....#/....#/.###.",
};

function textRects(text, x, y, scale, fill, gap = scale) {
  let cursor = x;
  let out = "";
  for (const ch of text.toUpperCase()) {
    if (ch === " ") {
      cursor += scale * 3;
      continue;
    }
    const rows = (GLYPHS[ch] ?? "...../...../...../...../...../...../.....").split("/");
    rows.forEach((row, rowIndex) => {
      [...row].forEach((cell, colIndex) => {
        if (cell === "#") {
          out += `<rect x="${cursor + colIndex * scale}" y="${y + rowIndex * scale}" width="${scale}" height="${scale}" fill="${fill}"/>`;
        }
      });
    });
    cursor += scale * 5 + gap;
  }
  return out;
}

const categories = [
  { slug: "venue-guide", label: "VENUE GUIDE", bg: "#0f2a43", accent: "#5fb3d9" },
  { slug: "wedding-tips", label: "WEDDING TIPS", bg: "#4a2338", accent: "#e6a5b8" },
  { slug: "corporate-events", label: "CORPORATE EVENTS", bg: "#1d3340", accent: "#7bc4b8" },
  { slug: "travel-stays", label: "TRAVEL AND STAYS", bg: "#23402f", accent: "#a8d5a2" },
  { slug: "host-guide", label: "HOST GUIDE", bg: "#3a2c1b", accent: "#e3bd7a" },
  { slug: "platform-updates", label: "PLATFORM UPDATES", bg: "#1f2850", accent: "#9faee8" },
  { slug: "city-spotlights", label: "CITY SPOTLIGHTS", bg: "#3d281f", accent: "#e8a47c" },
  { slug: "journal", label: "CITIVISER JOURNAL", bg: "#24303a", accent: "#b7c5d1" },
];

const variants = 4;
const outDir = path.join(process.cwd(), "public", "journal");
await mkdir(outDir, { recursive: true });

for (const category of categories) {
  for (let variant = 0; variant < variants; variant += 1) {
    const cx = 900 + ((variant * 37) % 110);
    const cy = 160 + ((variant * 53) % 150);
    const r = 90 + variant * 16;
    const lineY = 410 + variant * 14;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${category.bg}"/>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${category.accent}" stroke-width="2" opacity="0.55"/>
  <circle cx="${120 + variant * 28}" cy="${520 - variant * 18}" r="${54 + variant * 10}" fill="${category.accent}" opacity="0.16"/>
  <path d="M 0 ${lineY} L 1200 ${lineY - 90 + variant * 24}" stroke="${category.accent}" stroke-width="2" opacity="0.35"/>
  <rect x="72" y="72" width="1056" height="486" rx="18" fill="none" stroke="${category.accent}" stroke-width="1" opacity="0.35"/>
  ${textRects("CITIVISER JOURNAL", 104, 112, 3, category.accent)}
  ${textRects(category.label, 104, 212, 8, "#ffffff")}
  ${textRects(`EDITORIAL PLACEHOLDER ${variant + 1} 4`, 104, 316, 4, "#dbe4ec")}
  ${textRects("NOT A REAL VENUE PHOTO", 104, 486, 3, "#b9c7d4")}
</svg>`;
    const filename = `${category.slug}-${variant}.png`;
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(path.join(outDir, filename));
  }
}
console.log(`Generated ${categories.length * variants} Journal placeholders in ${outDir}`);
