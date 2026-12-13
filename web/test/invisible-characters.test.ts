// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// A character that an editor shows as nothing, or as a plain space, must not be typed into a line of code, of a test or of the styles as itself:
// the next person to edit the line cannot see it, and a formatter or a paste may change it for good. It is written as an escape where it is a
// character of a string or of a pattern, and by its name where it is in a comment. These are the ones that the recap's code and its tests handle,
// NoBreakUnits and the tests of it above all. They are listed by code point, so that this file has none of them in it either.
const INVISIBLE = new Map<number, string>([
  [0x00a0, "no-break space"],
  [0x200b, "zero-width space"],
  [0x200c, "zero-width non-joiner"],
  [0x200d, "zero-width joiner"],
  [0x2060, "word joiner"],
  [0xfeff, "zero-width no-break space"],
  [0x3000, "ideographic space"],
]);

const WEB = join(import.meta.dirname, "..");
/** The folders of the web's own code and tests; the files at the web's root that are code are read too. */
const FOLDERS = ["app", "lib", "scripts", "test"];
/**
 * What is read: code and styles. The data is not: `public/streams-sample.json` and `test/fixtures/snapshot.json` hold the stream titles as the
 * platforms gave them, with zero-width spaces and ideographic spaces in them, and they are JSON.
 */
const SOURCE = /\.(?:ts|tsx|mjs|css)$/;

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFiles(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

/** `file:line U+00A0 no-break space` for each of the characters in the text, which is what a person needs to find it. */
function rawCharacters(file: string, text: string): string[] {
  return text.split("\n").flatMap((line, index) =>
    [...line].flatMap((character) => {
      const code = character.codePointAt(0)!;
      const name = INVISIBLE.get(code);
      return name === undefined ? [] : [`${file}:${index + 1} U+${code.toString(16).toUpperCase().padStart(4, "0")} ${name}`];
    }));
}

describe("the source", () => {
  it("finds each of the characters it looks for, by its line, and nothing next to them", () => {
    const next = String.fromCodePoint(0x200a, 0x200e, 0x2061, 0x205f, 0x00ad, 0xfefe, 0x3001, 0x2014);
    const text = ["plain text, with spaces\tand a tab", ...[...INVISIBLE.keys()].map((code) => `a${String.fromCodePoint(code)}b`), `${next} 「中文」😀`].join("\n");
    expect(rawCharacters("x.ts", text)).toEqual([
      "x.ts:2 U+00A0 no-break space",
      "x.ts:3 U+200B zero-width space",
      "x.ts:4 U+200C zero-width non-joiner",
      "x.ts:5 U+200D zero-width joiner",
      "x.ts:6 U+2060 word joiner",
      "x.ts:7 U+FEFF zero-width no-break space",
      "x.ts:8 U+3000 ideographic space",
    ]);
  });

  it("holds no invisible character as itself, in a line of code, of a test or of the styles", () => {
    const files = [
      ...FOLDERS.flatMap((folder) => sourceFiles(join(WEB, folder))),
      ...readdirSync(WEB).filter((name) => SOURCE.test(name)).map((name) => join(WEB, name)),
    ].map((path) => relative(WEB, path));
    // The scan has read the code of each kind and of each folder, and not an empty one.
    expect(files).toEqual(expect.arrayContaining([
      "app/components/recap/NoBreakUnits.tsx",
      "app/globals.css",
      "lib/recap/palette.ts",
      "scripts/lib/recap-palettes.mjs",
      "test/recap/no-break-units.test.tsx",
      "vitest.config.ts",
    ]));
    expect(files.flatMap((file) => rawCharacters(file, readFileSync(join(WEB, file), "utf8")))).toEqual([]);
  });
});
