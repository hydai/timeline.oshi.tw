// @vitest-environment node
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import { parseSync } from "rolldown/utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TIMELINE_FONT_FAMILY, timelineFontFace } from "@/app/components/timelineFont";
import {
  checkTimelineFont, collectTimelineText, preloadedTimelineFont, runTimelineFont, stripComments, timelineNames, timelineSourceFiles,
} from "../scripts/lib/timeline-font.mjs";
import { customPropertiesOf, GLOBALS_CSS, propertyOf } from "./recap/css";

// The step before `next build` that cuts Huninn down to the timeline's own words (scripts/timeline-font.mjs), the step at the end of the build that
// reads the exported pages for the font (scripts/verify-timeline-font.mjs), and the two small things that the page takes from the first: the
// @font-face and the rules of the type. Every name here is fictional, and Google Fonts is a fake: the repo is public, and a test must not reach it.

const execFileAsync = promisify(execFile);
const SCRIPT = join(import.meta.dirname, "..", "scripts", "timeline-font.mjs");
/** Preloaded into the script that a test runs as a child process, so that nothing can be fetched. */
const OFFLINE = "data:text/javascript,globalThis.fetch=()=>Promise.reject(new TypeError('offline'))";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A new web directory, removed again after the test, with these files in it: each is a path under the directory, and its text. */
function webDirWith(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "timeline-font-"));
  tempDirs.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

const byCodePoint = (left: string, right: string) => left.codePointAt(0)! - right.codePointAt(0)!;
/** The printable ASCII, from the space to the tilde. */
const PRINTABLE_ASCII = Array.from({ length: 95 }, (_, offset) => String.fromCharCode(0x20 + offset)).join("");
const WEB_DIR = join(import.meta.dirname, "..");

/** A file of the code as it is without its comments, which Oxc's parser finds: the one that Rolldown, the bundler of Vite, uses, and that reads a string, a template, a pattern and the text of a tag as a compiler does. */
function withoutParsedComments(file: string): string {
  const source = readFileSync(file, "utf8");
  const { comments, errors } = parseSync(file, source);
  expect(errors, relative(WEB_DIR, file)).toEqual([]);
  let kept = "";
  let at = 0;
  for (const { start, end } of [...comments].sort((left, right) => left.start - right.start)) {
    kept += source.slice(at, start);
    at = end;
  }
  return kept + source.slice(at);
}

describe("stripComments", () => {
  it("takes out the block comments and the line comments, and the lines they end on stay", () => {
    expect(stripComments("a /* b */ c // d\ne")).toBe("a  c \ne");
    expect(stripComments("/**\n * 區塊\n */\nconst a = 1; // 註解")).toBe("\nconst a = 1; ");
    expect(stripComments("{/* 註解 */}<p>正在直播</p>")).toBe("{}<p>正在直播</p>");
    // A comment that is not closed is a comment to the end of the text.
    expect(stripComments("a /* b")).toBe("a ");
  });

  it("keeps what is in a string, a template or the text of a tag, whatever it looks like", () => {
    const code = [
      `const a = "a // b";`,
      `const b = '/* c */';`,
      `const c = "a \\" // b";`,
      "const d = `e // ${\"f // g\"} /* h */`;",
      `const e = <a href="https://example.test/i">https://example.test/j</a>;`,
    ].join("\n");
    expect(stripComments(code)).toBe(code);
    expect(stripComments(`${code} // 註解`)).toBe(`${code} `);
  });

  it("reads a template inside the expression of another, and a comment inside an expression is a comment", () => {
    expect(stripComments("const a = `b ${c ? `d ${e /* 註解 */} f` : \"g\"} h // i`; // 註解")).toBe(
      "const a = `b ${c ? `d ${e } f` : \"g\"} h // i`; ",
    );
    // The braces of an object in an expression are not the end of it.
    expect(stripComments("`a ${{ b: 1 }.b /* 註解 */} // c`")).toBe("`a ${{ b: 1 }.b } // c`");
  });

  it("ends a string that is not closed with its line, so that a stray quote hides no more than the line", () => {
    expect(stripComments("<p>it's</p>\n// 註解\nconst a = 1;")).toBe("<p>it's</p>\n\nconst a = 1;");
  });

  it("takes out of the real sources of the timeline the comments that a parser finds in them, and no more", () => {
    const files = timelineSourceFiles(WEB_DIR);
    expect(files.map((file) => relative(WEB_DIR, file))).toEqual(expect.arrayContaining(["app/components/TimelinePage.tsx", "lib/snapshot.ts"]));
    for (const file of files) expect(stripComments(readFileSync(file, "utf8")), relative(WEB_DIR, file)).toBe(withoutParsedComments(file));
  });
});

describe("timelineSourceFiles", () => {
  it("lists the components but the recap's, the files of lib, and the three files of the recap that the timeline reads", () => {
    const webDir = webDirWith({
      "app/components/A.tsx": "",
      "app/components/usePopover.ts": "",
      "app/components/nested/B.tsx": "",
      "app/components/recap/C.tsx": "",
      "app/components/recap/cards/D.tsx": "",
      "app/components/notes.md": "",
      "app/page.tsx": "",
      "lib/x.ts": "",
      "lib/y.tsx": "",
      "lib/data.json": "{}",
      "lib/recap/config.ts": "",
      "lib/recap/entries.ts": "",
      "lib/recap/other.ts": "",
      "lib/recap/views/context.ts": "",
      "lib/recap/views/other.ts": "",
    });
    expect(timelineSourceFiles(webDir).map((file) => relative(webDir, file).split("\\").join("/"))).toEqual([
      "app/components/A.tsx",
      "app/components/nested/B.tsx",
      "app/components/usePopover.ts",
      "lib/recap/config.ts",
      "lib/recap/entries.ts",
      "lib/recap/views/context.ts",
      "lib/x.ts",
    ]);
  });

  it("lists nothing of what is not there", () => {
    expect(timelineSourceFiles(webDirWith())).toEqual([]);
    const webDir = webDirWith({ "lib/recap/entries.ts": "" });
    expect(timelineSourceFiles(webDir)).toEqual([join(webDir, "lib", "recap", "entries.ts")]);
  });
});

describe("collectTimelineText", () => {
  it("collects the printable ASCII, the timeline's own words and the names, and nothing from comments or the recap's own components", () => {
    const webDir = webDirWith({
      "app/components/A.tsx": 'export const a = "正在直播"; // 註解\n',
      "lib/x.ts": '/* 區塊 */ export const b = "接下來";\n',
      "lib/recap/entries.ts": 'export const c = "去看看";\n',
      "lib/recap/views/context.ts": 'export const d = "月回顧";\n',
      "app/components/recap/B.tsx": 'export const e = "專屬卡片";\n',
    });
    const text = collectTimelineText({ webDir, names: ["汐月ミナ", "星海"] });
    for (const character of "正在直播接下來去看看月回顧汐月ミナ星海") expect(text, character).toContain(character);
    for (let code = 0x20; code <= 0x7e; code += 1) expect(text, `U+${code.toString(16)}`).toContain(String.fromCharCode(code));
    for (const character of "註解區塊專屬卡片") expect(text, character).not.toContain(character);
    // The printable ASCII comes first, whole.
    expect(text.slice(0, 95)).toBe(PRINTABLE_ASCII);
  });

  it("keeps each character once, by code point", () => {
    const webDir = webDirWith({
      "app/components/A.tsx": 'export const a = "直播直播 直播 🌙🌙 🌙";\n',
      "lib/x.ts": 'export const b = "直播" + "ナミ" + "ナ";\n',
    });
    const text = collectTimelineText({ webDir, names: ["直播", "星海星海", "🌙", "ナミ"] });
    const characters = [...text];
    expect(characters).toEqual([...new Set(text)].sort(byCodePoint));
    // An astral character is one character, and it sorts by its code point: after every character of the planes before it.
    expect(characters.at(-1)).toBe("🌙");
    expect(characters.filter((character) => character === "🌙")).toHaveLength(1);
    expect(characters.filter((character) => character === "直")).toHaveLength(1);
  });

  it("leaves out the control characters of the sources, the newlines and the tabs among them, and those of a name", () => {
    const webDir = webDirWith({ "lib/x.ts": 'export const a = [\r\n\t"接下來",\r\n];\n\u0007\u007f\u0085' });
    const text = collectTimelineText({ webDir, names: ["星\n海\t", "\u0000\u009f"] });
    expect([...text].every((character) => {
      const code = character.codePointAt(0)!;
      return code >= 0x20 && !(code >= 0x7f && code <= 0x9f);
    })).toBe(true);
    for (const character of "接下來星海") expect(text, character).toContain(character);
  });

  it("is the printable ASCII alone for a directory with no sources and no names", () => {
    expect(collectTimelineText({ webDir: webDirWith(), names: [] })).toBe(PRINTABLE_ASCII);
  });

  it("holds every character that the real sources of the timeline have outside their comments", () => {
    const collected = new Set(collectTimelineText({ webDir: WEB_DIR, names: [] }));
    const missing = new Set<string>();
    for (const file of timelineSourceFiles(WEB_DIR)) {
      for (const character of withoutParsedComments(file)) {
        const code = character.codePointAt(0)!;
        if (code >= 0x20 && !(code >= 0x7f && code <= 0x9f) && !collected.has(character)) missing.add(character);
      }
    }
    expect([...missing].join("")).toBe("");
  });
});

describe("timelineNames", () => {
  const recapIndex = {
    version: "1.0.0",
    periods: [
      { id: "2026", channels: [{ id: "c01", displayName: "測試用名字" }, { id: "c02", displayName: "" }, { id: "c03" }, null, { id: "c04", displayName: 7 }] },
      { id: "2026-11", channels: [{ id: "c01", displayName: "舊的名字" }] },
      { id: "2026-10" },
    ],
  };
  const snapshot = {
    channels: { c01: { name: "Test Ch. c01", group: "星見企劃" }, c02: { name: "頻道零二", group: null }, c03: { name: 7 }, c04: null },
    groups: ["星見企劃", "獨立", "", 3],
  };
  const registry = { UCfictionalA: { name: "登錄的名字" }, UCfictionalB: { name: "もう一人" }, UCfictionalC: {}, UCfictionalD: null };
  const RECAP = ["測試用名字", "舊的名字"];
  const SNAPSHOT = ["Test Ch. c01", "星見企劃", "頻道零二", "獨立"];
  const REGISTRY = ["登錄的名字", "もう一人"];

  it("names every channel, group and recap name it can find, and goes on without the ones it cannot", () => {
    expect(timelineNames({ recapIndex, snapshot, registry }).sort()).toEqual([...RECAP, ...SNAPSHOT, ...REGISTRY].sort());
    // Each input missing in turn: the names of the others are all it has.
    expect(timelineNames({ snapshot, registry }).sort()).toEqual([...SNAPSHOT, ...REGISTRY].sort());
    expect(timelineNames({ recapIndex, registry }).sort()).toEqual([...RECAP, ...REGISTRY].sort());
    expect(timelineNames({ recapIndex, snapshot }).sort()).toEqual([...RECAP, ...SNAPSHOT].sort());
    expect(timelineNames({})).toEqual([]);
    // An input of a shape that is not the one each is, as a file that went wrong would be, gives none and throws nothing.
    expect(timelineNames({ recapIndex: "x", snapshot: [1], registry: 5 })).toEqual([]);
    expect(timelineNames({ recapIndex: { periods: "x" }, snapshot: { channels: 1, groups: "x" }, registry: [] })).toEqual([]);
    expect(timelineNames({ recapIndex: null, snapshot: null, registry: null })).toEqual([]);
  });

  it("names each once, however many places name it", () => {
    const names = timelineNames({
      recapIndex: { periods: [{ channels: [{ id: "c01", displayName: "星海" }] }, { channels: [{ id: "c01", displayName: "星海" }] }] },
      snapshot: { channels: { c01: { name: "星海", group: "星海" } }, groups: ["星海"] },
      registry: { UCfictionalA: { name: "星海" } },
    });
    expect(names).toEqual(["星海"]);
  });
});

describe("runTimelineFont", () => {
  const SNAPSHOT_URL = "https://data.example.test/streams/v1/snapshot.json";
  const ENV = { NEXT_PUBLIC_SNAPSHOT_URL: SNAPSHOT_URL };
  const CSS_URL = "https://fonts.googleapis.com/css2?";
  const FONT_URL = "https://fonts.gstatic.com/l/font?kit=x";
  /** What Google Fonts answers a browser with for a subset: one face, with the one file of it. */
  const FACE = `@font-face { font-family: 'Huninn'; font-style: normal; font-weight: 400; src: url(${FONT_URL}) format('woff2'); }`;
  /** The magic number of a woff2 file, and some 75 KB after it. */
  const WOFF2 = Uint8Array.from([0x77, 0x4f, 0x46, 0x32, ...new Array<number>(75_000).fill(7)]);
  const hashOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex").slice(0, 10);

  const RECAP_INDEX = { version: "1.0.0", generated_at: "", periods: [{ id: "2026", channels: [{ id: "c01", displayName: "測試用名字" }] }] };
  const SNAPSHOT = { channels: { c01: { name: "Test Ch. c01", group: "星見企劃" } }, groups: ["星見企劃"] };
  const REGISTRY = { UCfictionalA: { slug: "a", aliases: [], name: "登錄的名字", avatar: null } };

  /** A web directory the way the build leaves it before this step: sources, the registry, an index in `.recap-data`, and an older subset. */
  function webDirOfBuild() {
    return webDirWith({
      "app/components/A.tsx": 'export const a = "正在直播"; // 註解\n',
      "lib/x.ts": 'export const b = "接下來";\n',
      "data/channel-aliases.json": JSON.stringify(REGISTRY),
      ".recap-data/index.json": JSON.stringify(RECAP_INDEX),
      "public/fonts/timeline-huninn-0000000000.woff2": "an older subset",
      "public/fonts/other.txt": "not ours",
    });
  }

  type Answer = () => Response | Promise<Response>;
  /**
   * `fetch` as Google Fonts and the data host answer it, each of the three answers to be replaced; whatever else is asked for is a 404.
   * `requests` lists what was asked for, in order, with the headers it was asked with.
   */
  function fakeFetch(answers: Partial<Record<"snapshot" | "css" | "font", Answer>> = {}) {
    const requests: { url: string; headers: Record<string, string> }[] = [];
    const fetchImpl = async (url: string, init?: { headers?: Record<string, string> }): Promise<Response> => {
      requests.push({ url, headers: init?.headers ?? {} });
      if (url === SNAPSHOT_URL) return (answers.snapshot ?? (() => Response.json(SNAPSHOT)))();
      if (url.startsWith(CSS_URL)) return (answers.css ?? (() => new Response(FACE)))();
      if (url === FONT_URL) return (answers.font ?? (() => new Response(WOFF2)))();
      return new Response("not here", { status: 404 });
    };
    return Object.assign(fetchImpl, { requests });
  }
  /** A `fetch` that never gets an answer: no connection. */
  const offline = () => Object.assign(async (): Promise<Response> => { throw new TypeError("fetch failed"); }, { requests: [] });
  const kindOf = (url: string) => url === SNAPSHOT_URL ? "snapshot" : url.startsWith(CSS_URL) ? "css" : url === FONT_URL ? "font" : url;

  const manifestOf = (webDir: string) => JSON.parse(readFileSync(join(webDir, ".recap-data", "timeline-font.json"), "utf8"));
  const fontsIn = (webDir: string) => readdirSync(join(webDir, "public", "fonts")).sort();
  const run = (webDir: string, fetchImpl: ReturnType<typeof fakeFetch>, log = vi.fn<(message: string) => void>()) =>
    runTimelineFont({ webDir, dataDir: join(webDir, ".recap-data"), env: ENV, fetchImpl, log }).then((result) => ({ result, log }));

  it("writes the subset Google Fonts cuts, under a name of its bytes, and says where it is", async () => {
    const webDir = webDirOfBuild();
    const fetchImpl = fakeFetch();
    const { result, log } = await run(webDir, fetchImpl);

    const name = `timeline-huninn-${hashOf(WOFF2)}.woff2`;
    expect(result).toEqual({ file: `/fonts/${name}` });
    expect(Uint8Array.from(readFileSync(join(webDir, "public", "fonts", name)))).toEqual(WOFF2);
    // The older subset is gone, and what is not ours is as it was.
    expect(fontsIn(webDir)).toEqual(["other.txt", name]);
    expect(readFileSync(join(webDir, "public", "fonts", "other.txt"), "utf8")).toBe("not ours");

    // The data host's snapshot, then the stylesheet, then the file that the stylesheet names.
    expect(fetchImpl.requests.map(({ url }) => kindOf(url))).toEqual(["snapshot", "css", "font"]);
    const css = fetchImpl.requests[1]!;
    const url = new URL(css.url);
    expect(url.origin + url.pathname).toBe("https://fonts.googleapis.com/css2");
    expect(url.searchParams.get("family")).toBe("Huninn");
    const text = collectTimelineText({
      webDir,
      names: timelineNames({ recapIndex: RECAP_INDEX, snapshot: SNAPSHOT, registry: REGISTRY }),
    });
    expect(url.searchParams.get("text")).toBe(text);
    // The names that only the data knows are in it, and the words of the sources, but not their comments.
    for (const character of "測試用名字星見企劃登錄的名字正在直播接下來") expect(text, character).toContain(character);
    expect(text).not.toContain("註");
    // Google answers a browser it knows with woff2, and a client it does not know with TrueType: the request is a desktop Chrome's.
    expect(css.headers["user-agent"]).toMatch(/^Mozilla\/5\.0 \([^)]*\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/\d+\.\d+\.\d+\.\d+ Safari\/537\.36$/);
    expect(Object.keys(css.headers)).toEqual(["user-agent"]);

    expect(manifestOf(webDir)).toEqual({ version: 1, file: `/fonts/${name}`, characters: [...text].length, bytes: WOFF2.length });
    expect(log).toHaveBeenCalledWith(`timeline font: ${[...text].length} characters, ${(WOFF2.length / 1024).toFixed(1)} KB`);
  });

  it("goes on without the snapshot, and says so: the other names are all it loses", async () => {
    const webDir = webDirOfBuild();
    const fetchImpl = fakeFetch({ snapshot: () => new Response("busy", { status: 503 }) });
    const { result, log } = await run(webDir, fetchImpl);
    expect(result.file).toMatch(/^\/fonts\/timeline-huninn-[0-9a-f]{10}\.woff2$/);
    const text = new URL(fetchImpl.requests.find(({ url }) => kindOf(url) === "css")!.url).searchParams.get("text")!;
    // The recap's name and the registry's are there; the snapshot's group, which nothing else names, is not.
    expect(text).toContain("測");
    expect(text).toContain("登");
    expect(text).not.toContain("見");
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^timeline font: .*snapshot.*503/));

    // A snapshot that is not JSON, and one that cannot be reached, are the same.
    for (const snapshot of [() => new Response("<html>"), () => { throw new TypeError("fetch failed"); }]) {
      const other = await run(webDirOfBuild(), fakeFetch({ snapshot }));
      expect(other.result.file).not.toBeNull();
      expect(other.log).toHaveBeenCalledWith(expect.stringMatching(/^timeline font: .*snapshot/));
    }
  });

  it("reads the snapshot from the default address while none is set", async () => {
    const webDir = webDirOfBuild();
    const requests: string[] = [];
    const fetchImpl = async (url: string) => {
      requests.push(url);
      return new Response("no", { status: 404 });
    };
    await runTimelineFont({ webDir, dataDir: join(webDir, ".recap-data"), env: {}, fetchImpl, log: () => {} });
    expect(requests[0]).toBe("https://data.oshi.tw/streams/v1/snapshot.json");
  });

  it("goes on without an index or a registry that is not there or is not JSON", async () => {
    const broken = webDirWith({ "data/channel-aliases.json": "{ not json", ".recap-data/index.json": "[" });
    expect((await run(broken, fakeFetch())).result.file).not.toBeNull();
    expect(existsSync(join(broken, ".recap-data", "timeline-font.json"))).toBe(true);
    expect((await run(webDirWith(), fakeFetch())).result.file).not.toBeNull();
  });

  it.each([
    ["the fetch rejects", offline],
    ["the css answers 500", () => fakeFetch({ css: () => new Response("busy", { status: 500 }) })],
    ["the css has no url", () => fakeFetch({ css: () => new Response("@font-face { font-family: 'Huninn'; }") })],
    ["the bytes do not start with wOF2", () => fakeFetch({ font: () => new Response(Uint8Array.from([0x00, 0x01, 0x00, 0x00, 1, 2, 3])) })],
    ["the file answers 404", () => fakeFetch({ font: () => new Response("gone", { status: 404 }) })],
    ["the file is empty", () => fakeFetch({ font: () => new Response(new Uint8Array(0)) })],
    ["the file is cut short", () => fakeFetch({ font: () => new Response(Uint8Array.from([0x77, 0x4f, 0x46])) })],
  ])(
    "never fails the build: without Google Fonts, or with an answer that is not a woff2, the timeline keeps the system fonts (%s)",
    async (_what, makeFetch) => {
      const webDir = webDirOfBuild();
      const { result, log } = await run(webDir, makeFetch());
      expect(result).toEqual({ file: null });
      expect(manifestOf(webDir)).toEqual({ version: 1, file: null, characters: 0, bytes: 0 });
      // The older subset goes too: it was cut for another text, and the build keeps no file that the page does not name.
      expect(fontsIn(webDir)).toEqual(["other.txt"]);
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/^timeline font: .+; the timeline falls back to the system fonts$/));
    },
  );

  it("never fails the build, with no public folder and no data folder to begin with", async () => {
    const webDir = webDirWith();
    const { result } = await run(webDir, offline());
    expect(result).toEqual({ file: null });
    expect(manifestOf(webDir).file).toBeNull();
    expect(existsSync(join(webDir, "public", "fonts"))).toBe(false);
  });

  it("never fails the build, even when what it has to write cannot be written", async () => {
    // A file where the folder of the fonts has to be.
    const webDir = webDirWith({ public: "not a folder" });
    const { result, log } = await run(webDir, fakeFetch());
    expect(result).toEqual({ file: null });
    expect(manifestOf(webDir).file).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/system fonts$/));
  });

  it("never fails the build, as the script that the build runs: it ends well when nothing can be fetched", async () => {
    const cwd = webDirWith();
    const { stdout } = await execFileAsync(process.execPath, ["--import", OFFLINE, SCRIPT], { cwd, encoding: "utf8" });
    expect(stdout).toContain("system fonts");
    expect(manifestOf(cwd)).toMatchObject({ version: 1, file: null });
  });
});

// The step that cuts the font never fails the build: without the network, the timeline goes out in the fonts of the system, and the one line of the
// log that says so is lost among the many of a build. So the build ends with a step that reads the exported pages and says so again, in its last
// lines. The pages are written here the way the export writes them, in the `out/` of a web directory.
describe("the check at the end of the build", () => {
  const VERIFY_SCRIPT = join(import.meta.dirname, "..", "scripts", "verify-timeline-font.mjs");
  const FONT = "/fonts/timeline-huninn-0123456789.woff2";
  const FONT_FILE = "out/fonts/timeline-huninn-0123456789.woff2";
  const ANOTHER_FONT = "/fonts/timeline-huninn-abcdef0123.woff2";

  /** The preload that a page makes of a font with `preload(file, { as: "font", type: "font/woff2", crossOrigin: "anonymous" })`, as the export writes it. */
  const preloadOf = (href: string) => `<link rel="preload" href="${href}" as="font" crossorigin="" type="font/woff2"/>`;
  /** A page as the export writes it: `links` in its head, and the payload of the router in a script. */
  const pageWith = (links: string) =>
    '<!DOCTYPE html><html lang="zh-Hant"><head><meta charSet="utf-8"/><title>a page</title>' +
    `${links}</head><body><script>self.__next_f.push([1,"a"])</script></body></html>`;
  const NO_FONT = pageWith("");

  /** The `out/` of a build whose pages all preload the font, as the files of a web directory. */
  const EXPORT: Record<string, string> = {
    "out/index.html": pageWith(preloadOf(FONT)),
    "out/recap.html": pageWith(preloadOf(FONT)),
    "out/v/a.html": pageWith(preloadOf(FONT)),
    "out/v/b.html": pageWith(preloadOf(FONT)),
    // What the export writes beside a page of a VTuber, and the pages that are not the timeline's, which set no word in the font: none is read.
    "out/v/a.txt": "the payload of the router",
    "out/v/a/__next._tree.txt": "the payload of the router",
    "out/404.html": NO_FONT,
    "out/recap/about.html": NO_FONT,
    [FONT_FILE]: "a woff2 file",
  };

  /** A web directory with the `out/` of a build, and `changes` made to it: the new text of a file, or `null` for a file that the build did not write. */
  function webDirOfExport(changes: Record<string, string | null> = {}): string {
    const files = Object.entries({ ...EXPORT, ...changes }).filter((entry): entry is [string, string] => entry[1] !== null);
    return webDirWith(Object.fromEntries(files));
  }

  /** The script, run as the build runs it, with the web directory as its working directory. */
  const verify = (cwd: string) => execFileAsync(process.execPath, [VERIFY_SCRIPT], { cwd, encoding: "utf8" });

  it("finds the font that a page preloads, in any order of the link's attributes", () => {
    // The link as the export writes it, among the preloads of the other font and of a script; and the same link the other way round.
    const nunito = preloadOf("/_next/static/media/0123abcd-s.p.woff2");
    const script = '<link rel="preload" as="script" fetchPriority="low" href="/_next/static/chunks/0123abcd.js"/>';
    expect(preloadedTimelineFont(pageWith(nunito + preloadOf(FONT) + script))).toBe(FONT);
    expect(preloadedTimelineFont(pageWith(`<link type="font/woff2" crossorigin="anonymous" as="font" href="${FONT}" rel="preload"/>`))).toBe(FONT);
  });

  it("finds none where no font of the timeline is preloaded", () => {
    const inScript = `<script>document.head.insertAdjacentHTML('beforeend','${preloadOf(FONT)}')</script>`;
    for (const links of [
      "",
      // A link that is only in a script, such as the payload of the router, is no link of the page.
      inScript,
      preloadOf("/fonts/other.woff2"),
      `<link rel="stylesheet" href="${FONT}" as="font"/>`,
      `<link rel="preload" href="${FONT}" as="fetch" crossorigin=""/>`,
    ]) {
      expect(preloadedTimelineFont(pageWith(links)), links).toBeNull();
    }
  });

  it("ends the build with the font that every page preloads", async () => {
    const { stdout, stderr } = await verify(webDirOfExport());
    // Four pages: the home page, the hub of the recaps and the two of VTubers. The payloads beside them, the recap's other pages and the not-found page are not read.
    expect(stdout.trimEnd().split("\n").at(-1)).toBe("timeline font: every page preloads /fonts/timeline-huninn-0123456789.woff2 (4 pages)");
    expect(stderr).toBe("");
  });

  it.each([
    ["index.html has no link", { "out/index.html": NO_FONT }, "out/index.html preloads no timeline font"],
    ["recap.html has no link", { "out/recap.html": NO_FONT }, "out/recap.html preloads no timeline font"],
    ["v/a.html has no link", { "out/v/a.html": NO_FONT }, "out/v/a.html preloads no timeline font"],
    ["v/b.html preloads another hash", { "out/v/b.html": pageWith(preloadOf(ANOTHER_FONT)) }, "the pages preload different timeline fonts"],
    // A page with no font comes before pages that differ, even when it is read after one of them.
    [
      "v/a.html preloads another hash and v/b.html has no link",
      { "out/v/a.html": pageWith(preloadOf(ANOTHER_FONT)), "out/v/b.html": NO_FONT },
      "out/v/b.html preloads no timeline font",
    ],
    // Pages that differ come before a font file that is missing: the file is looked for once every page names the same one.
    [
      "the font file is missing and v/b.html preloads another hash",
      { [FONT_FILE]: null, "out/v/b.html": pageWith(preloadOf(ANOTHER_FONT)) },
      "the pages preload different timeline fonts",
    ],
    ["the font file is missing", { [FONT_FILE]: null }, `${FONT_FILE} is missing`],
    ["index.html is not there", { "out/index.html": null }, "out/index.html preloads no timeline font"],
    ["recap.html is not there", { "out/recap.html": null }, "out/recap.html preloads no timeline font"],
  ])(
    "says loudly, in the last lines, that the timeline ships without its font, and still exits 0 (%s)",
    async (_what, changes, problem) => {
      // The promise rejects when the script exits with anything but 0.
      const { stdout, stderr } = await verify(webDirOfExport(changes));
      expect(stderr.trimEnd().split("\n").slice(-3)).toEqual([
        `!!! timeline font: NOT SHIPPED (${problem})`,
        "!!! The timeline falls back to the system fonts; the build still exits 0.",
        "!!! Build again with network access before you deploy.",
      ]);
      expect(stdout).not.toContain("every page preloads");
    },
  );

  it("names the first page without the font: the home page, the hub, and then the pages of the VTubers in the order of their names", () => {
    const firstProblem = (changes: Record<string, string | null>) => checkTimelineFont(join(webDirOfExport(changes), "out"));
    expect(firstProblem({ "out/v/b.html": NO_FONT, "out/v/a.html": NO_FONT })).toEqual({ problem: "out/v/a.html preloads no timeline font" });
    expect(firstProblem({ "out/v/a.html": NO_FONT, "out/recap.html": NO_FONT })).toEqual({ problem: "out/recap.html preloads no timeline font" });
    expect(firstProblem({ "out/recap.html": NO_FONT, "out/index.html": NO_FONT })).toEqual({ problem: "out/index.html preloads no timeline font" });
    expect(firstProblem({ "out/v/a.html": NO_FONT, "out/index.html": NO_FONT })).toEqual({ problem: "out/index.html preloads no timeline font" });
  });

  // A page that cannot be read is a mistake of the build and not of the font, and no more a reason to stop the build. The root user reads any file,
  // so a page cannot be made unreadable for it, and the test is skipped there.
  it.skipIf(process.getuid?.() === 0)("still exits 0 when a page cannot be read, and says what went wrong", async () => {
    const cwd = webDirOfExport();
    chmodSync(join(cwd, "out", "v", "a.html"), 0o000);
    const { stdout, stderr } = await verify(cwd);
    expect(stderr).toMatch(/^timeline font check failed: .*EACCES/);
    expect(stdout).not.toContain("every page preloads");
  });
});

describe("timelineFontFace", () => {
  it("declares the family over the file, at 400, and shows the text in the fonts of the system until the file is there", () => {
    expect(TIMELINE_FONT_FAMILY).toBe("Timeline Huninn");
    expect(timelineFontFace("/fonts/timeline-huninn-0123456789.woff2")).toBe(
      '@font-face{font-family:"Timeline Huninn";src:url("/fonts/timeline-huninn-0123456789.woff2") format("woff2");font-weight:400;font-style:normal;font-display:fallback}',
    );
  });
});

describe("the type of the timeline, in globals.css", () => {
  const SYSTEM = '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

  it("sets the root in the subset and then the fonts of the system, at 400 only, with the site's own words kept whole", () => {
    expect(propertyOf(".tl-type", "font-family")).toBe(`"${TIMELINE_FONT_FAMILY}", ${SYSTEM}`);
    expect(propertyOf(".tl-type", "font-weight")).toBe("400");
    expect(propertyOf(".tl-type", "font-synthesis")).toBe("none");
    expect(propertyOf(".tl-type", "word-break")).toBe("keep-all");
  });

  // The rule is (0,2,1) in specificity, and `.tl-num` and `.tl-num-big` are (0,1,0): left to match them, it would make a
  // `<strong class="tl-num">` 400, where it asks for 800.
  it("sets the elements that default to bold to 400 by name, and leaves out the numbers, which set their own weight", () => {
    const rule = /\.tl-type\s+:is\(([^)]*)\)\s*:not\(([^)]*)\)\s*\{([^}]*)\}/.exec(GLOBALS_CSS);
    expect(rule, "No rule for the headings of .tl-type in globals.css").not.toBeNull();
    const items = (list: string) => list.split(",").map((item) => item.trim());
    expect(items(rule![1]!)).toEqual(["h1", "h2", "h3", "strong", "b"]);
    expect(items(rule![2]!)).toEqual([".tl-num", ".tl-num-big"]);
    expect(rule![3]!.replace(/\s+/g, " ").trim()).toBe("font-weight: 400;");
  });

  it("sets what comes from the data in the font of the system, and lets it break wherever it must, since a title may have no space", () => {
    expect(customPropertiesOf(":root")["--tl-system-font"]).toBe(`-apple-system, ${SYSTEM}`);
    expect(propertyOf(".tl-data", "font-family")).toBe("var(--tl-system-font)");
    expect(propertyOf(".tl-data", "word-break")).toBe("normal");
    expect(propertyOf(".tl-data", "overflow-wrap")).toBe("anywhere");
  });

  it("sets a number in Nunito, 800 for a small one and 900 for a big one, and the type of the page for what Nunito lacks", () => {
    for (const selector of [".tl-num", ".tl-num-big"]) {
      expect(propertyOf(selector, "font-family"), selector).toBe(`var(--font-nunito), "${TIMELINE_FONT_FAMILY}", ${SYSTEM}`);
    }
    expect(propertyOf(".tl-num", "font-weight")).toBe("800");
    expect(propertyOf(".tl-num-big", "font-weight")).toBe("900");
  });

  // Chromium fetches the file of a web font when it has text to draw in it. WebKit fetches it as soon as an element is styled with it, whether the element has text or none and whether it is
  // drawn or not, so a page that left DM Sans on its <html> and its <body> made Safari download a font that the timeline never draws with, on every first open. The two elements are the ones
  // that name it, for the base of Tailwind sets <html> in it and the rule for <body> sets it again, and the scripts, the hidden element that holds the metadata and the route announcer
  // inherit it from them. jsdom fetches no font, so the rules are read as text: a page that has the root of the type sets the two in the fonts of the system, and every other page, the
  // recap's other pages and the not-found page, has no such root and keeps the DM Sans of its body.
  it("sets the html and the body of a page that has the type in the fonts of the system, so that nothing outside the root has DM Sans to inherit", () => {
    for (const selector of ["html:has(.tl-type)", "body:has(.tl-type)"]) {
      expect(propertyOf(selector, "font-family"), selector).toBe("var(--tl-system-font)");
    }
    expect(propertyOf("body", "font-family")).toBe("var(--font-primary)");
  });
});

// A page of the timeline is not to be styled with DM Sans. WebKit fetches a web font as soon as an element is styled with it, drawn or not, and DM Sans cost Safari 37 KB on every first open of a timeline
// page. DM Sans is the type of the recap and of the layout that every page shares, and Tailwind's `font-sans` is it, through `--font-sans`, `--font-primary` and `--font-dm-sans`. It is also written `DM Sans`, `DM_Sans`
// and `dmSans`. So this reads what a timeline page is made of for each of those names: the files that `timelineSourceFiles` lists, the modules of the recap's components that those import (the timeline draws with them
// too), and the three pages, the home page, a VTuber's and the hub of the recaps. The layout is not read: it names DM Sans on purpose, for the recap's pages, and the rule for <html> and <body> in globals.css, which the
// test above holds, keeps it off a page of the timeline.
describe("no DM Sans on a timeline page", () => {
  const DM_SANS = /(?<![\w-])(?:--)?font-sans(?![\w-])|--font-dm-sans|--font-primary|DM[ _]Sans|dmSans/;
  const RECAP_COMPONENTS = join(WEB_DIR, "app", "components", "recap");
  const IMPORT_SPECIFIER = /\b(?:from|import)\s*\(?\s*(["'])([^"']+)\1/g;

  /** The modules of the recap's components that a file imports, as files, whether it names them from its own folder (`./recap/…`) or from the root (`@/app/components/recap/…`). */
  function recapModulesImportedBy(file: string): string[] {
    const specifiers = [...stripComments(readFileSync(file, "utf8")).matchAll(IMPORT_SPECIFIER)].map((match) => match[2]!);
    return specifiers.flatMap((specifier) => {
      const path = specifier.startsWith("@/") ? join(WEB_DIR, specifier.slice(2)) : specifier.startsWith(".") ? join(dirname(file), specifier) : null;
      const resolved = path === null ? undefined : [".tsx", ".ts"].map((extension) => path + extension).find((candidate) => existsSync(candidate));
      return resolved?.startsWith(RECAP_COMPONENTS + sep) ? [resolved] : [];
    });
  }

  it("finds no DM Sans source in what a timeline page is made of", () => {
    const listed = timelineSourceFiles(WEB_DIR);
    const pages = [join(WEB_DIR, "app", "page.tsx"), join(WEB_DIR, "app", "v", "[slug]", "page.tsx"), join(WEB_DIR, "app", "recap", "page.tsx")];
    const scanned = [...new Set([...listed, ...listed.flatMap(recapModulesImportedBy), ...pages])].sort();

    // The scan is never empty. NightBackground is a module of the recap that the page imports, and its class is set in DM Sans, so it is in the list only while the imports are found.
    const names = scanned.map((file) => relative(WEB_DIR, file));
    expect(names, "The files that the scan reads").toEqual(expect.arrayContaining(["app/components/TimelinePage.tsx", "app/components/RecapHub.tsx", "app/components/recap/NightBackground.tsx"]));

    const found = scanned.flatMap((file) => {
      const match = DM_SANS.exec(stripComments(readFileSync(file, "utf8")));
      return match === null ? [] : [[relative(WEB_DIR, file), match[0]]];
    });
    expect(found, "Names of DM Sans in what a timeline page is made of, as [file, name]").toEqual([]);
  });
});
