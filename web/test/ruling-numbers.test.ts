// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseSync } from "rolldown/utils";
import { describe, expect, it } from "vitest";

// A review numbers its rulings and findings in a ledger: a capital letter and a number, and at times a second number or a small letter after
// it. The ledgers are notes that are not in the repository, so such a number in a comment points at nothing that a reader of the code can
// open, and one number names a rule in one ledger and another rule in the next. A comment says the rule in words instead. This looks for such
// a number in the comments of the code, of the tests and of the styles, this file's own included, which is why its comments give none. A
// string is not a comment, so the paths of an SVG and the shapes of a name that a test writes out are not read.
const RULING = /\b[LMOPRY]\d+(?:-\d+)?[a-z]?\b/g;

const WEB = join(import.meta.dirname, "..");
const FOLDERS = ["app", "lib", "scripts", "test"];
const SOURCE = /\.(?:ts|tsx|mjs|css)$/;

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFiles(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

/** A string of the styles, which is read past whole, or a block comment. A string that is not closed ends with its line, a comment with the text. */
const STRING_OR_COMMENT = /"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?|\/\*[\s\S]*?(?:\*\/|$)/g;

/**
 * The comments of a file, each with the offset it starts at. The code's files are read by Oxc's parser, the one that Rolldown, the bundler of
 * Vite, uses. It reads strings, template literals, patterns, and the text and the attributes of the JSX, the way a compiler does, so none of
 * them is taken for a comment; a comment between the attributes of a tag, or in a `{…}` of the JSX, is one. A file that does not parse throws,
 * naming the file, rather than pass with the comments that the parser found before it gave up. The styles have block comments alone, which a
 * pattern reads past their strings.
 */
function commentsOf(file: string, text: string): { start: number; text: string }[] {
  if (file.endsWith(".css")) {
    return [...text.matchAll(STRING_OR_COMMENT)]
      .filter((match) => match[0].startsWith("/*"))
      .map((match) => ({ start: match.index, text: match[0] }));
  }
  const { comments, errors } = parseSync(file, text);
  const [error] = errors;
  if (error) throw new Error(`${file}: ${error.message}`);
  return comments.map(({ start, end }) => ({ start, text: text.slice(start, end) }));
}

/** `file:line` and the number, for each ruling number in the comments of the text, which is what a person needs to find it. */
function rulingNumbers(file: string, text: string): string[] {
  return commentsOf(file, text).flatMap((comment) =>
    [...comment.text.matchAll(RULING)].map((match) => {
      const line = text.slice(0, comment.start + match.index).split("\n").length;
      return `${file}:${line} ${match[0]}`;
    }));
}

describe("the comments", () => {
  it("find a ruling number in a comment of each kind, and none in a string, a template, a pattern, the code or the text of the JSX", () => {
    const text = [
      "// R19: the longest name that is published is whole.",
      "const path = \"M44 8 L7 2\"; // the star (Y7)",
      "/* A block, as in the styles, across",
      "   two lines (R6-1). */",
      "const shape = `W5 _ ${\"P\"} _ L7`; const re = /\\/\\/ R2 \\/* O7/u; const half = width / 2; // Ruling R5a",
      "const page = <p>{/* L311 */}{`${`R12`}` /* M15 */}</p>;",
      "const slash = \"// R40\"; const star = '/* P16 */'; const step = a / b / c; // and none here: R2D2, Y2K, M3u8, P2P",
      "const quote = <p>It's safe {/* R19 */}</p>;",
      "const link = <p>https://example.com/R19 and /* Y7 */ are text</p>;",
      "const tag = <a title=\"it's // R40\" href='https://x.test/P16' /* M15 */ />;",
    ].join("\n");
    expect(rulingNumbers("x.tsx", text)).toEqual([
      "x.tsx:1 R19",
      "x.tsx:2 Y7",
      "x.tsx:4 R6-1",
      "x.tsx:5 R5a",
      "x.tsx:6 L311",
      "x.tsx:6 M15",
      "x.tsx:8 R19",
      "x.tsx:10 M15",
    ]);
    expect(rulingNumbers("x.css", "/* The city (R26). */\n.recap-night { content: \"// Y3\"; }")).toEqual(["x.css:1 R26"]);
  });

  it("fail on a file that does not parse, naming it", () => {
    expect(() => rulingNumbers("broken.tsx", "const page = <p>;")).toThrow("broken.tsx");
  });

  it("carry no ruling number, in the code, the tests or the styles", () => {
    const files = FOLDERS.flatMap((folder) => sourceFiles(join(WEB, folder))).map((path) => relative(WEB, path));
    // The scan has read the code of each kind and of each folder, and not an empty one.
    expect(files).toEqual(expect.arrayContaining([
      "app/components/recap/cards/SeriesCard.tsx",
      "app/globals.css",
      "lib/recap/views/content.ts",
      "scripts/lib/recap-palettes.mjs",
      "test/recap/views-labels.test.ts",
    ]));
    expect(files.flatMap((file) => rulingNumbers(file, readFileSync(join(WEB, file), "utf8")))).toEqual([]);
  });
});
