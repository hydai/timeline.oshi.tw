// Cuts Huninn down to the characters that the timeline sets in it, and writes the subset where the site serves it (site redesign §6.1). The timeline's
// words are Chinese and Japanese, and the whole of Huninn is far too large for a first load, so Google Fonts' `text=` makes a file that holds
// only the characters of the site's own words and of the names of the VTubers. scripts/timeline-font.mjs runs this after the recap data (whose
// index lists the recap names) and before `next build`. It writes `public/fonts/timeline-huninn-<hash>.woff2` and, beside the build data,
// `timeline-font.json`, which lib/recap/build-data.ts reads for the page. Stream titles and Twitch categories are not in the subset: they are
// the data's, and stay in the font of the system.
//
// A character that the subset misses is drawn by the next font of the page, glyph by glyph, so the subset may be a little short. A failure of
// any kind never fails the build either: the timeline then keeps the fonts of the system, which it names after the subset in any case.
//
// A build without the network thus goes out in the fonts of the system, with one line in a long log to say so. The build ends with a look at what
// came of it: scripts/verify-timeline-font.mjs reads the exported pages (`checkTimelineFont`) and says again, loudly, when they do not all preload
// the subset. That does not fail the build either (site redesign §19).
//
// This file cannot import TypeScript and is not bundled, so the text of the timeline is read from the sources as they are.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

/** The snapshot URL when none is set: the default of SNAPSHOT_URL in lib/snapshot.ts, and of scripts/lib/recap-build-data.mjs. */
const DEFAULT_SNAPSHOT_URL = "https://data.oshi.tw/streams/v1/snapshot.json";

/** The stylesheet that Google Fonts makes for a family and the text of a page. */
const GOOGLE_FONTS_CSS = "https://fonts.googleapis.com/css2";

/**
 * A desktop Chrome's User-Agent, in the form that Chrome sends since it freezes all but its major version. Google Fonts chooses the format of a
 * file by the client: a browser that it knows gets woff2, and a client that it does not know, such as Node's `fetch`, gets TrueType, which a
 * page cannot use as the subset is cut. It names nothing of this machine or of this project.
 */
const BROWSER_USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";

/** How long a request may take. A request that gets no answer would otherwise hold the build for good. */
const FETCH_TIMEOUT_MS = 20_000;

/** The files of the subset, which this step owns: every file of `public/fonts/` that starts so is made by it, and is taken away by it. */
const SUBSET_PREFIX = "timeline-huninn-";

/** The manifest, in the directory of the build data: { "version": 1, "file": "/fonts/timeline-huninn-<10 hex>.woff2" | null, "characters": n, "bytes": b }. */
const MANIFEST_FILE = "timeline-font.json";

/**
 * The part of `fetch` that is used, so that a test can pass a fake. The data host's text and Google's, and the bytes of the file.
 * @typedef {(url: string, init?: { headers?: Record<string, string>, signal?: AbortSignal }) => Promise<{ ok: boolean, status: number, text(): Promise<string>, arrayBuffer(): Promise<ArrayBuffer> }>} Fetch
 */

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

// ---- The text of the timeline ----

/** The end of the string that starts at `start`: after its closing quote, or where its line ends when it has none (a stray quote in the text of a tag). */
function endOfString(source, start) {
  const quote = source[start];
  let at = start + 1;
  while (at < source.length && source[at] !== quote && source[at] !== "\n") at += source[at] === "\\" ? 2 : 1;
  return source[at] === quote ? at + 1 : Math.min(at, source.length);
}

/**
 * The source of a TypeScript or TSX file without its block comments and its line comments, which hold words that the page never shows. What is not a
 * comment is kept as it is: a string, a template, the text of a tag, and so a `//` or a `/* … *\/` in any of them, and the two slashes of `://`.
 * The newline that ends a line comment stays. A regular expression is not told from a division, so a quote in one opens a string, and `//` in one
 * a comment, that goes on to the end of its line, and a word after one on the same line may be lost. test/timeline-font.test.ts reads the real
 * sources against a parser, so that a source that has one is found.
 * @param {string} source
 * @returns {string}
 */
export function stripComments(source) {
  let result = "";
  /**
   * The template literals that the scan is inside, the innermost last: `null` while it is in the text of one, and else the number of `{` that are
   * open in the `${ … }` that it is in, so that the `}` that closes the expression is told from one that closes an object.
   * @type {(number | null)[]}
   */
  const templates = [];
  let at = 0;
  while (at < source.length) {
    const char = source[at];
    if (templates.at(-1) === null) {
      // The text of a template: an escape may be of a backtick or of a `${`.
      if (char === "\\") {
        result += source.slice(at, at + 2);
        at += 2;
      } else if (char === "$" && source[at + 1] === "{") {
        result += "${";
        templates[templates.length - 1] = 0;
        at += 2;
      } else {
        if (char === "`") templates.pop();
        result += char;
        at += 1;
      }
    } else if (char === "/" && source[at + 1] === "*") {
      const end = source.indexOf("*/", at + 2);
      at = end === -1 ? source.length : end + 2;
    } else if (char === "/" && source[at + 1] === "/") {
      if (source[at - 1] === ":") {
        // The two slashes of a URL.
        result += "//";
        at += 2;
      } else {
        const end = source.indexOf("\n", at);
        at = end === -1 ? source.length : end;
      }
    } else if (char === '"' || char === "'") {
      const end = endOfString(source, at);
      result += source.slice(at, end);
      at = end;
    } else {
      if (char === "`") {
        templates.push(null);
      } else if (templates.length > 0 && char === "{") {
        templates[templates.length - 1] += 1;
      } else if (templates.length > 0 && char === "}") {
        // The `}` of an expression of a template goes back to the text of it; any other closes an object or a block inside the expression.
        if (templates.at(-1) === 0) templates[templates.length - 1] = null;
        else templates[templates.length - 1] -= 1;
      }
      result += char;
      at += 1;
    }
  }
  return result;
}

/** The files under `dir`, as paths, and none when there is no such directory. Only the files of `dir` itself unless `recursive`. */
function filesUnder(dir, recursive) {
  try {
    return readdirSync(dir, { withFileTypes: true, recursive })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name));
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return [];
    throw error;
  }
}

const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/**
 * The files of the code that sets words on the timeline, as paths, sorted: the components, the hub of the recaps (`RecapHub.tsx`) among them, but not
 * the recap's own (`app/components/recap/`); the files of `lib/`; and the three files of the recap that the timeline reads: `lib/recap/entries.ts` and
 * `lib/recap/views/context.ts`, for the banner, the link into a recap and the hub, and `lib/recap/config.ts`, for the words of what the hub's periods
 * cover. A file or a folder that is not there is not listed.
 * @param {string} webDir The web directory.
 * @returns {string[]}
 */
export function timelineSourceFiles(webDir) {
  const components = join(webDir, "app", "components");
  return [
    ...filesUnder(components, true).filter((file) => /\.tsx?$/.test(file) && relative(components, file).split(sep)[0] !== "recap"),
    ...filesUnder(join(webDir, "lib"), false).filter((file) => file.endsWith(".ts")),
    ...[
      join(webDir, "lib", "recap", "config.ts"),
      join(webDir, "lib", "recap", "entries.ts"),
      join(webDir, "lib", "recap", "views", "context.ts"),
    ].filter(isFile),
  ].sort();
}

/**
 * The names that the timeline shows, from what the build has: every display name of the recap index, the name and the group of every channel of
 * the snapshot and its list of groups, and every name of the channel registry. Each is listed once. An input that is missing, or is not of the
 * shape that its file has, gives none, and so does an entry that has no name in it.
 * @param {{ recapIndex?: unknown, snapshot?: unknown, registry?: unknown }} inputs
 * @returns {string[]}
 */
export function timelineNames({ recapIndex, snapshot, registry }) {
  const names = new Set();
  const add = (value) => {
    if (typeof value === "string" && value !== "") names.add(value);
  };
  if (isRecord(recapIndex) && Array.isArray(recapIndex.periods)) {
    for (const period of recapIndex.periods) {
      if (!isRecord(period) || !Array.isArray(period.channels)) continue;
      for (const channel of period.channels) if (isRecord(channel)) add(channel.displayName);
    }
  }
  if (isRecord(snapshot)) {
    if (isRecord(snapshot.channels)) {
      for (const channel of Object.values(snapshot.channels)) {
        if (!isRecord(channel)) continue;
        add(channel.name);
        add(channel.group);
      }
    }
    if (Array.isArray(snapshot.groups)) snapshot.groups.forEach(add);
  }
  if (isRecord(registry)) {
    for (const profile of Object.values(registry)) if (isRecord(profile)) add(profile.name);
  }
  return [...names];
}

/** Whether a character is one that a subset may hold: not a control character, which no font draws and which Google Fonts has no use for. */
const isDrawn = (character) => {
  const code = character.codePointAt(0);
  return code >= 0x20 && !(code >= 0x7f && code <= 0x9f);
};

/**
 * The text that the subset is cut for, one character after another, each once, in the order of their code points: the printable ASCII (U+0020
 * to U+007E) whole, and then every other character of the sources, comments stripped (`timelineSourceFiles`), and of the names. The control
 * characters, the newlines and tabs of the sources among them, are left out.
 * @param {{ webDir: string, names: readonly string[] }} options
 * @returns {string}
 */
export function collectTimelineText({ webDir, names }) {
  const characters = new Set();
  const take = (text) => {
    for (const character of text) if (isDrawn(character)) characters.add(character);
  };
  take(Array.from({ length: 0x7e - 0x20 + 1 }, (_, offset) => String.fromCharCode(0x20 + offset)).join(""));
  for (const file of timelineSourceFiles(webDir)) take(stripComments(readFileSync(file, "utf8")));
  for (const name of names) take(name);
  return [...characters].sort((left, right) => left.codePointAt(0) - right.codePointAt(0)).join("");
}

// ---- The subset ----

/** Why a request failed, in a few words for the log: what went wrong, with its error code when it has one. Never the address. */
function reasonOf(error) {
  if (!(error instanceof Error)) return String(error);
  const code = error.cause?.code;
  return typeof code === "string" ? `${error.message}, ${code}` : error.message;
}

/**
 * One request, and its answer when it is OK. Any other answer, and a request that gets none, throws an error that says what it was for.
 * @param {Fetch} fetchImpl
 * @param {string} url
 * @param {{ headers?: Record<string, string> }} init
 * @param {string} what What the request is for, as the log says it: "the snapshot", say.
 */
async function request(fetchImpl, url, init, what) {
  let response;
  try {
    response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch (error) {
    throw new Error(`${what} could not be fetched (${reasonOf(error)})`, { cause: error });
  }
  if (!response.ok) throw new Error(`${what} answered ${response.status}`);
  return response;
}

/** The JSON in a file, or null when there is no such file or it holds no JSON, which is logged: the names it would have given are left out. */
async function readJson(file, what, log) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error?.code !== "ENOENT") log(`timeline font: ${what} cannot be read (${error instanceof SyntaxError ? "it is not JSON" : reasonOf(error)}), so its names are left out`);
    return null;
  }
}

/** The snapshot, or null with a line of the log for why not: it holds names, and only names, that the build data does not have. */
async function readSnapshot(url, fetchImpl, log) {
  try {
    return JSON.parse(await (await request(fetchImpl, url, {}, "the snapshot")).text());
  } catch (error) {
    log(`timeline font: ${error instanceof SyntaxError ? "the snapshot is not JSON" : reasonOf(error)}, so its names are left out`);
    return null;
  }
}

/** The first file that a stylesheet of Google Fonts names, which for a subset is its one. */
function fontUrlOf(css) {
  const match = /url\(\s*(["']?)([^"')\s]+)\1\s*\)/.exec(css);
  if (match === null) throw new Error("the stylesheet names no font file");
  return match[2];
}

/** A woff2 file starts with the four bytes "wOF2". */
const isWoff2 = (bytes) => bytes.length >= 4 && bytes[0] === 0x77 && bytes[1] === 0x4f && bytes[2] === 0x46 && bytes[3] === 0x32;

/** Takes the files of the subset out of `fontsDir`: those of an earlier run, or all of them when the run ends without one. Nothing else in it is touched. */
async function removeSubsets(fontsDir) {
  let names;
  try {
    names = await readdir(fontsDir);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return;
    throw error;
  }
  await Promise.all(names.filter((name) => name.startsWith(SUBSET_PREFIX)).map((name) => rm(join(fontsDir, name), { force: true })));
}

async function writeManifest(dataDir, manifest) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(join(dataDir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
}

/**
 * Cuts the subset and puts it in place. The run:
 *
 *  1. reads the recap index in `dataDir` and the registry of `webDir`, and fetches the snapshot, for the names. An input that cannot be had only
 *     loses its names, and the log says so;
 *  2. asks Google Fonts for Huninn cut to the text of the timeline (`collectTimelineText`), as a desktop Chrome, which gets woff2;
 *  3. fetches the one file that the stylesheet names, and checks that it is a woff2 file;
 *  4. takes the files of an earlier subset out of `webDir/public/fonts/`, writes this one there as `timeline-huninn-<10 hex digits of the SHA-256 of
 *     its bytes>.woff2`, and writes the manifest in `dataDir`.
 *
 * When 2 or 3 fails, or what has to be written cannot be, the earlier subsets are taken away and the manifest says `file: null`, which leaves the
 * page with the fonts of the system; the log says why. This never rejects: the build goes on without the subset.
 *
 * @param {{
 *   webDir: string,
 *   dataDir: string,
 *   env: Record<string, string | undefined>,
 *   fetchImpl?: Fetch,
 *   log?: (message: string) => void,
 * }} options `webDir` is web/ and `dataDir` its `.recap-data`; `env` holds NEXT_PUBLIC_SNAPSHOT_URL.
 * @returns {Promise<{ file: string | null }>} The file as the page names it (`/fonts/…`), or null.
 */
export async function runTimelineFont({ webDir, dataDir, env, fetchImpl = fetch, log = console.log }) {
  const fontsDir = join(webDir, "public", "fonts");
  try {
    const recapIndex = await readJson(join(dataDir, "index.json"), "the recap index", log);
    const registry = await readJson(join(webDir, "data", "channel-aliases.json"), "the channel registry", log);
    const snapshot = await readSnapshot(env.NEXT_PUBLIC_SNAPSHOT_URL ?? DEFAULT_SNAPSHOT_URL, fetchImpl, log);
    const text = collectTimelineText({ webDir, names: timelineNames({ recapIndex, snapshot, registry }) });

    const stylesheetUrl = `${GOOGLE_FONTS_CSS}?${new URLSearchParams({ family: "Huninn", text })}`;
    const css = await (await request(
      fetchImpl,
      stylesheetUrl,
      { headers: { "user-agent": BROWSER_USER_AGENT } },
      `the stylesheet of Google Fonts (a URL of ${stylesheetUrl.length} characters)`,
    )).text();
    const response = await request(fetchImpl, fontUrlOf(css), {}, "the font file of Google Fonts");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!isWoff2(bytes)) throw new Error("the font file of Google Fonts is not a woff2 file");

    const name = `${SUBSET_PREFIX}${createHash("sha256").update(bytes).digest("hex").slice(0, 10)}.woff2`;
    await removeSubsets(fontsDir);
    await mkdir(fontsDir, { recursive: true });
    await writeFile(join(fontsDir, name), bytes);
    const characters = [...text].length;
    await writeManifest(dataDir, { version: 1, file: `/fonts/${name}`, characters, bytes: bytes.length });
    log(`timeline font: ${characters} characters, ${(bytes.length / 1024).toFixed(1)} KB`);
    return { file: `/fonts/${name}` };
  } catch (error) {
    // Whatever goes wrong here goes on without the subset: it leaves the page nothing to name, and the build its fonts of the system.
    let why = reasonOf(error);
    try {
      await removeSubsets(fontsDir);
      await writeManifest(dataDir, { version: 1, file: null, characters: 0, bytes: 0 });
    } catch (cleanupError) {
      why += `; and clearing up after it failed too (${reasonOf(cleanupError)})`;
    }
    log(`timeline font: ${why}; the timeline falls back to the system fonts`);
    return { file: null };
  }
}

// ---- The check at the end of the build ----

/** The href that a page preloads the subset by: the name that `runTimelineFont` gives the file, under /fonts/, as the manifest has it. */
const SUBSET_HREF = /^\/fonts\/timeline-huninn-[0-9a-f]{10}\.woff2$/;

/**
 * The file of the subset that a page preloads: the `href` of its `<link>` that has `rel="preload"` and `as="font"` and names a file of the subset, in
 * whatever order the link has its attributes. The scripts of the page are taken out first, as lib/static-shell.mjs does, so that the payload of the
 * router, which holds the text of links, is not taken for a link of the page.
 * @param {string} html The page, as the export wrote it.
 * @returns {string | null} The href, as the page has it (`/fonts/…`), or null when the page preloads none.
 */
export function preloadedTimelineFont(html) {
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
  for (const [, startTag] of markup.matchAll(/<link\b([^>]*)>/g)) {
    const attributes = new Map(Array.from(startTag.matchAll(/([^\s"'<>/=]+)\s*=\s*"([^"]*)"/g), ([, name, value]) => [name, value]));
    const href = attributes.get("href");
    if (attributes.get("rel") === "preload" && attributes.get("as") === "font" && href !== undefined && SUBSET_HREF.test(href)) return href;
  }
  return null;
}

/**
 * Whether the pages of the timeline in an export all preload one file of the subset, and the export holds it. The pages are `index.html`, the hub of
 * the recaps `recap.html`, and every `v/*.html` of `outDir`, read in that order, those of the VTubers by their names. What stands beside them in `v/`,
 * the folders and the payloads of the router, is no page; nor are the recap's other pages and the not-found page, which set no word in the subset. A
 * page that is not there preloads none.
 * @param {string} outDir The directory that `next build` exports to: `out/` of the web directory.
 * @returns {{ file: string, pages: number } | { problem: string }} The file as the pages name it (`/fonts/…`) and the number of pages read, or the first
 *   problem, as words for the log, with the paths as they are under the web directory (`out/…`). The problems come in this order: a page that
 *   preloads no font, the first one in the order of the pages; pages that preload different fonts; the font's file missing from the export.
 */
export function checkTimelineFont(outDir) {
  const pages = [
    join(outDir, "index.html"),
    join(outDir, "recap.html"),
    ...filesUnder(join(outDir, "v"), false).filter((file) => file.endsWith(".html")).sort(),
  ];
  const fonts = pages.map((page) => preloadedTimelineFont(isFile(page) ? readFileSync(page, "utf8") : ""));
  const without = fonts.indexOf(null);
  if (without !== -1) return { problem: `${join("out", relative(outDir, pages[without]))} preloads no timeline font` };
  // The home page is always one of the pages, so there is a font to compare the others with.
  const [font] = fonts;
  if (fonts.some((other) => other !== font)) return { problem: "the pages preload different timeline fonts" };
  if (!isFile(join(outDir, font))) return { problem: `${join("out", font)} is missing` };
  return { file: font, pages: pages.length };
}
