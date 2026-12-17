import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { channelProfiles } from "@/lib/channel-aliases";
import { buildYears, readRecapBuildData, recapName, taipeiYear } from "@/lib/recap/build-data";
import { EMPTY_RECAP_INDEX, recapBaseUrl } from "@/lib/recap/data";
import { DEFAULT_PALETTE, paletteFromOverride } from "@/lib/recap/palette";
import { resolveRecapBase, runBuildData, snapshotRecapData } from "../../scripts/lib/recap-build-data.mjs";
import { solid } from "../fixtures/images";
import { MINA_ID, monthDocument, recapIndex, yearDocument } from "../fixtures/recap";

const BASE = "https://data.example.test/streams/v1/recap/";
const OTHER_ID = "UCotherFictional00000000";
const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "recap-build-data.mjs");
/** Preloaded into the script, so that the palettes it computes do not fetch the avatars of the registry from their host. */
const AVATAR_HOST = pathToFileURL(join(import.meta.dirname, "..", "fixtures", "avatar-host.mjs")).href;
const execFileAsync = promisify(execFile);

/** The palette of the main colour #3BA3F5, which no avatar here has. */
const OVERRIDE_PALETTE = paletteFromOverride("#3BA3F5");
/** What a previous build's palettes.json holds for a channel whose palette came from its avatar. */
const previousEntry = (main = "#3BA3F5", palette = OVERRIDE_PALETTE) => ({ source: "avatar", status: "auto", main, palette });

const tempDirs: string[] = [];

/** A new, empty directory, removed again after the test. */
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "recap-build-data-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** The log of a run, so that a test prints nothing. */
const quiet = () => vi.fn<(message: string) => void>();

/**
 * A fetch that answers by the part of the URL after BASE. A number answers with that status and nothing else, a
 * string with itself, anything else with its JSON, and a URL that is not listed with 404. `requested` lists what
 * was asked for, in order.
 */
function fake(routes: Record<string, unknown>) {
  const requested: string[] = [];
  const fetchImpl = async (url: string): Promise<Response> => {
    const key = url.startsWith(BASE) ? url.slice(BASE.length) : url;
    requested.push(key);
    const route = routes[key];
    if (route === undefined) return new Response("not found", { status: 404 });
    if (typeof route === "number") return new Response("failed", { status: route });
    return new Response(typeof route === "string" ? route : JSON.stringify(route));
  };
  return Object.assign(fetchImpl, { requested });
}

/** The index with a second channel in the year's listing. */
function indexWithOtherChannel() {
  const index = recapIndex();
  index.periods[0]!.channels.push({ id: OTHER_ID, displayName: "別の誰か" });
  return index;
}

/** The files under `dir`, as paths relative to it, sorted. */
const filesUnder = (dir: string) => readdirSync(dir, { recursive: true }).map(String).sort();

describe("resolveRecapBase", () => {
  it("is the production recap directory while the snapshot URL is not set", () => {
    expect(resolveRecapBase({})).toBe("https://data.oshi.tw/streams/v1/recap/");
  });

  it("is the recap/ directory next to an absolute snapshot URL, whatever follows the file name", () => {
    expect(resolveRecapBase({ NEXT_PUBLIC_SNAPSHOT_URL: "http://127.0.0.1:8788/streams/v1/snapshot.json" })).toBe("http://127.0.0.1:8788/streams/v1/recap/");
    expect(resolveRecapBase({ NEXT_PUBLIC_SNAPSHOT_URL: "https://data.oshi.tw/streams/v1/snapshot.json?x=1#top" })).toBe("https://data.oshi.tw/streams/v1/recap/");
  });

  it("is the base the browser derives from the same URL", () => {
    for (const url of ["https://data.oshi.tw/streams/v1/snapshot.json", "http://127.0.0.1:8788/streams/v1/snapshot.json?x=1"]) {
      expect(resolveRecapBase({ NEXT_PUBLIC_SNAPSHOT_URL: url })).toBe(recapBaseUrl(url));
    }
  });

  it("is null for a relative URL, which only a browser can resolve", () => {
    expect(resolveRecapBase({ NEXT_PUBLIC_SNAPSHOT_URL: "/streams-sample.json" })).toBeNull();
    expect(resolveRecapBase({ NEXT_PUBLIC_SNAPSHOT_URL: "streams-sample.json" })).toBeNull();
    expect(resolveRecapBase({ NEXT_PUBLIC_SNAPSHOT_URL: "" })).toBeNull();
  });
});

describe("snapshotRecapData", () => {
  it("writes the empty index, and fetches nothing else, while no index is published (404)", async () => {
    const dir = tempDir();
    const log = quiet();
    const fetchImpl = fake({ "index.json": 404 });
    const result = await snapshotRecapData({ base: BASE, dir, fetchImpl, log });
    expect(result).toEqual({ periods: 0, documents: 0, skipped: [] });
    expect(fetchImpl.requested).toEqual(["index.json"]);
    expect(readRecapBuildData(dir).index.periods).toEqual([]);
    expect(JSON.parse(readFileSync(join(dir, "index.json"), "utf8"))).toEqual(EMPTY_RECAP_INDEX);
    expect(log).toHaveBeenCalledWith("recap build data: no index published yet (404), wrote an empty snapshot");
  });

  it("fails the build when the index answers with another status, and leaves nothing of an earlier run behind", async () => {
    const dir = tempDir();
    mkdirSync(join(dir, "2026", "channels"), { recursive: true });
    writeFileSync(join(dir, "index.json"), JSON.stringify(recapIndex()));
    writeFileSync(join(dir, "2026", "channels", `${MINA_ID}.json`), JSON.stringify(yearDocument()));
    await expect(snapshotRecapData({ base: BASE, dir, fetchImpl: fake({ "index.json": 500 }), log: quiet() })).rejects.toThrow("recap index");
    expect(readdirSync(dir)).toEqual([]);
  });

  it.each([
    ["is not JSON", "<html>Service Unavailable</html>"],
    ["is another version", { version: "2.0.0", generated_at: "", periods: [] }],
    ["has no list of periods", { version: "1.0.0", generated_at: "" }],
  ])("fails the build when what the index answers %s", async (_what, body) => {
    const dir = tempDir();
    await expect(snapshotRecapData({ base: BASE, dir, fetchImpl: fake({ "index.json": body }), log: quiet() })).rejects.toThrow("recap index");
    expect(readdirSync(dir)).toEqual([]);
  });

  it("fails the build when a request gets no answer at all, for the index and for a document", async () => {
    const unreachable = new TypeError("fetch failed");
    await expect(snapshotRecapData({ base: BASE, dir: tempDir(), fetchImpl: () => Promise.reject(unreachable), log: quiet() })).rejects.toBe(unreachable);
    const answerIndexOnly = (url: string) => (url.endsWith("index.json") ? fake({ "index.json": recapIndex() })(url) : Promise.reject(unreachable));
    await expect(snapshotRecapData({ base: BASE, dir: tempDir(), fetchImpl: answerIndexOnly, log: quiet() })).rejects.toBe(unreachable);
  });

  it("writes the index and the year documents, and fetches no month document", async () => {
    const dir = tempDir();
    const log = quiet();
    const fetchImpl = fake({
      "index.json": recapIndex(),
      [`2026/channels/${MINA_ID}.json`]: yearDocument(),
      [`2026-11/channels/${MINA_ID}.json`]: monthDocument(),
    });
    const result = await snapshotRecapData({ base: BASE, dir, fetchImpl, log });
    expect(result).toMatchObject({ periods: 4, documents: 1, skipped: [] });
    expect(fetchImpl.requested).toEqual(["index.json", `2026/channels/${MINA_ID}.json`]);
    expect(readRecapBuildData(dir).index).toEqual(recapIndex());
    expect(readRecapBuildData(dir).document("2026", MINA_ID)?.totals.sessions).toBe(182);
    expect(readRecapBuildData(dir).document("2026-11", MINA_ID)).toBeNull();
    expect(log).toHaveBeenLastCalledWith("recap build data: periods 4, year documents 1, skipped 0");
  });

  it("fetches every channel of every year period, in the order the index lists them", async () => {
    const dir = tempDir();
    const index = indexWithOtherChannel();
    index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-12-31", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }] });
    const fetchImpl = fake({
      "index.json": index,
      [`2027/channels/${MINA_ID}.json`]: yearDocument(),
      [`2026/channels/${MINA_ID}.json`]: yearDocument(),
      [`2026/channels/${OTHER_ID}.json`]: yearDocument(),
    });
    const result = await snapshotRecapData({ base: BASE, dir, fetchImpl, log: quiet() });
    expect(result).toMatchObject({ periods: 5, documents: 3, skipped: [] });
    expect(fetchImpl.requested).toEqual(["index.json", `2027/channels/${MINA_ID}.json`, `2026/channels/${MINA_ID}.json`, `2026/channels/${OTHER_ID}.json`]);
    expect(filesUnder(dir)).toEqual([
      "2026", "2026/channels", `2026/channels/${MINA_ID}.json`, `2026/channels/${OTHER_ID}.json`,
      "2027", "2027/channels", `2027/channels/${MINA_ID}.json`, "index.json",
    ]);
  });

  it("takes a period for a year only when both its kind and its id say so", async () => {
    const dir = tempDir();
    const index = recapIndex();
    index.periods.push({ ...index.periods[0]!, id: "../../escape" }); // a year by kind, with an id that would leave the directory
    index.periods.push({ ...index.periods[1]!, id: "2027" }); // a month by kind, with the id of a year
    const fetchImpl = fake({ "index.json": index, [`2026/channels/${MINA_ID}.json`]: yearDocument(), [`2027/channels/${MINA_ID}.json`]: yearDocument() });
    const result = await snapshotRecapData({ base: BASE, dir, fetchImpl, log: quiet() });
    expect(result).toMatchObject({ periods: 6, documents: 1, skipped: [] });
    expect(fetchImpl.requested).toEqual(["index.json", `2026/channels/${MINA_ID}.json`]);
    expect(filesUnder(dir)).toEqual(["2026", "2026/channels", `2026/channels/${MINA_ID}.json`, "index.json"]);
  });

  it.each([404, 500])("skips a document that answers %i, says so, and goes on with the next", async (status) => {
    const dir = tempDir();
    const log = quiet();
    const fetchImpl = fake({
      "index.json": indexWithOtherChannel(),
      [`2026/channels/${MINA_ID}.json`]: status,
      [`2026/channels/${OTHER_ID}.json`]: yearDocument(),
    });
    const result = await snapshotRecapData({ base: BASE, dir, fetchImpl, log });
    expect(result).toMatchObject({ periods: 4, documents: 1, skipped: [`2026/${MINA_ID}`] });
    expect(log).toHaveBeenCalledWith(`recap build data: 2026/${MINA_ID} unreadable (${status}), using the generic preview`);
    expect(log).toHaveBeenLastCalledWith("recap build data: periods 4, year documents 1, skipped 1");
    expect(readRecapBuildData(dir).document("2026", MINA_ID)).toBeNull();
    expect(readRecapBuildData(dir).document("2026", OTHER_ID)).not.toBeNull();
  });

  it("starts from an empty directory, so a document that has gone since the last run is gone", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "notes.txt"), "left behind");
    const published = { "index.json": recapIndex(), [`2026/channels/${MINA_ID}.json`]: yearDocument() };
    await snapshotRecapData({ base: BASE, dir, fetchImpl: fake(published), log: quiet() });
    expect(readRecapBuildData(dir).document("2026", MINA_ID)).not.toBeNull();
    await snapshotRecapData({ base: BASE, dir, fetchImpl: fake({ ...published, [`2026/channels/${MINA_ID}.json`]: 404 }), log: quiet() });
    expect(readRecapBuildData(dir).document("2026", MINA_ID)).toBeNull();
    expect(filesUnder(dir)).toEqual(["index.json"]);
  });

  it("creates the directory when it is not there yet", async () => {
    const dir = join(tempDir(), "not", "yet");
    await snapshotRecapData({ base: BASE, dir, fetchImpl: fake({ "index.json": 404 }), log: quiet() });
    expect(readdirSync(dir)).toEqual(["index.json"]);
  });

  it("percent-encodes an id in the URL and in the file name, so it cannot leave the directory", async () => {
    const dir = tempDir();
    const odd = "UC odd/../id?#";
    const encoded = encodeURIComponent(odd);
    const index = recapIndex();
    index.periods[0]!.channels = [{ id: odd, displayName: "変わった名前" }];
    const fetchImpl = fake({ "index.json": index, [`2026/channels/${encoded}.json`]: yearDocument() });
    const result = await snapshotRecapData({ base: BASE, dir, fetchImpl, log: quiet() });
    expect(result).toMatchObject({ documents: 1, skipped: [] });
    expect(fetchImpl.requested).toEqual(["index.json", `2026/channels/${encoded}.json`]);
    expect(filesUnder(dir)).toEqual(["2026", "2026/channels", `2026/channels/${encoded}.json`, "index.json"]);
    expect(readRecapBuildData(dir).document("2026", odd)?.totals.sessions).toBe(182);
  });
});

describe("readRecapBuildData", () => {
  it("reads the empty index when there is no directory, or nothing in it", () => {
    for (const dir of [join(tempDir(), "missing"), tempDir()]) {
      const data = readRecapBuildData(dir);
      expect(data.index).toEqual(EMPTY_RECAP_INDEX);
      expect(data.document("2026", MINA_ID)).toBeNull();
    }
  });

  it("reads .recap-data under the working directory unless it is given another", () => {
    const cwd = tempDir();
    mkdirSync(join(cwd, ".recap-data"));
    writeFileSync(join(cwd, ".recap-data", "index.json"), JSON.stringify(recapIndex()));
    vi.spyOn(process, "cwd").mockReturnValue(cwd);
    expect(readRecapBuildData().index.periods.map((period) => period.id)).toEqual(["2026", "2026-12", "2026-11", "2026-10"]);
  });

  it("reads a document that is not a recap document as null, and says so once, by its channel and period and not by what it holds", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dir = tempDir();
    mkdirSync(join(dir, "2026", "channels"), { recursive: true });
    writeFileSync(join(dir, "2026", "channels", `${MINA_ID}.json`), "{ not json");
    writeFileSync(join(dir, "2026", "channels", `${OTHER_ID}.json`), JSON.stringify({ version: "2.0.0", note: "what it holds" }));
    const data = readRecapBuildData(dir);
    expect(data.document("2026", MINA_ID)).toBeNull();
    expect(data.document("2026", OTHER_ID)).toBeNull();
    expect(data.document("2026", "UCnotDownloaded000000000")).toBeNull(); // no file: the download step said why
    expect(data.document("2026", MINA_ID)).toBeNull(); // every image and every page asks again
    expect(readRecapBuildData(dir).document("2026", OTHER_ID)).toBeNull();
    expect(warn.mock.calls).toEqual([
      [`recap build data: the document of channel ${MINA_ID} in 2026 is not JSON, so its page gets the generic link preview`],
      [`recap build data: the document of channel ${OTHER_ID} in 2026 is not a version 1.0.0 recap document, so its page gets the generic link preview`],
    ]);
  });

  it("reads an index that is not a recap index as an error", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "index.json"), JSON.stringify({ version: "2.0.0", periods: [] }));
    expect(() => readRecapBuildData(dir)).toThrow("is not a recap index");
  });

  it.each([
    ["a period", (index: ReturnType<typeof recapIndex>) => { (index.periods as unknown[]).push({}); }, "1 of the 5 periods"],
    ["a channel of a period", (index: ReturnType<typeof recapIndex>) => { (index.periods[1]!.channels as unknown[]).push({ id: OTHER_ID }); }, "1 of the 4 periods"],
  ])("stops at an index with %s that cannot be read, which the browser's reader would leave out without a word", (_, damage, count) => {
    const dir = tempDir();
    const index = recapIndex();
    damage(index);
    writeFileSync(join(dir, "index.json"), JSON.stringify(index));
    expect(() => readRecapBuildData(dir)).toThrow(
      `recap build data: ${count} in ${join(dir, "index.json")} cannot be read as recap periods, and the build stops instead of leaving them out`,
    );
  });

  describe("palette", () => {
    const writePalettes = (dir: string, body: unknown) => writeFileSync(join(dir, "palettes.json"), typeof body === "string" ? body : JSON.stringify(body));

    it("gives a channel's palette, and the default for a channel the file does not list or when there is no file", () => {
      const dir = tempDir();
      expect(readRecapBuildData(dir).palette(MINA_ID)).toEqual(DEFAULT_PALETTE); // a directory with no palettes.json
      expect(readRecapBuildData(join(dir, "missing")).palette(MINA_ID)).toEqual(DEFAULT_PALETTE); // no directory at all
      writePalettes(dir, { version: 1, palettes: { [MINA_ID]: previousEntry() } });
      const data = readRecapBuildData(dir);
      expect(data.palette(MINA_ID)).toEqual(OVERRIDE_PALETTE);
      expect(data.palette(OTHER_ID)).toEqual(DEFAULT_PALETTE);
      for (const odd of ["constructor", "__proto__", "toString", ""]) expect(data.palette(odd), JSON.stringify(odd)).toEqual(DEFAULT_PALETTE);
    });

    it("lists the palettes of the palettes file, and no default", () => {
      const dir = tempDir();
      expect(readRecapBuildData(dir).listedPalettes()).toEqual({}); // a directory with no palettes.json
      expect(readRecapBuildData(join(dir, "missing")).listedPalettes()).toEqual({}); // no directory at all
      writePalettes(dir, { version: 1, palettes: { [MINA_ID]: previousEntry() } });
      const data = readRecapBuildData(dir);
      const listed = data.listedPalettes();
      expect(listed).toEqual({ [MINA_ID]: OVERRIDE_PALETTE });
      // palette() gives the default for a channel the file does not list, and the list does not.
      expect(data.palette(OTHER_ID)).toEqual(DEFAULT_PALETTE);
      expect(Object.hasOwn(listed, OTHER_ID)).toBe(false);
      // Plain objects are all that a server page can send to the timeline.
      expect(Object.getPrototypeOf(listed)).toBe(Object.prototype);
    });

    it("reads palettes.json once for each read of the build data", () => {
      const dir = tempDir();
      writePalettes(dir, { version: 1, palettes: { [MINA_ID]: previousEntry() } });
      const data = readRecapBuildData(dir);
      writePalettes(dir, { version: 1, palettes: { [MINA_ID]: previousEntry("#D33086", DEFAULT_PALETTE) } });
      expect(data.palette(MINA_ID)).toEqual(OVERRIDE_PALETTE);
      expect(readRecapBuildData(dir).palette(MINA_ID)).toEqual(DEFAULT_PALETTE);
    });

    it("reads the palettes and the index of a directory independently of each other", () => {
      const dir = tempDir();
      writePalettes(dir, { version: 1, palettes: { [MINA_ID]: previousEntry() } });
      writeFileSync(join(dir, "index.json"), JSON.stringify(recapIndex()));
      const data = readRecapBuildData(dir);
      expect(data.index.periods.map((period) => period.id)).toEqual(["2026", "2026-12", "2026-11", "2026-10"]);
      expect(data.palette(MINA_ID)).toEqual(OVERRIDE_PALETTE);
    });

    it.each([
      ["is not JSON", "{ not json"],
      ["is another version", { version: 2, palettes: {} }],
      ["has no palettes", { version: 1 }],
      ["lists its palettes as an array", { version: 1, palettes: [previousEntry()] }],
      ["is null", null],
      ["has an entry that is not an object", { version: 1, palettes: { [MINA_ID]: "#3BA3F5" } }],
      ["has an entry with no palette", { version: 1, palettes: { [MINA_ID]: { source: "avatar" } } }],
      ["has a palette with a colour in lower case", { version: 1, palettes: { [MINA_ID]: previousEntry("#3BA3F5", { ...OVERRIDE_PALETTE, base: "#0079c4" }) } }],
      ["has a palette with a role missing", { version: 1, palettes: { [MINA_ID]: previousEntry("#3BA3F5", { ...OVERRIDE_PALETTE, sky: undefined as unknown as string }) } }],
    ])("reads a palettes file that %s as an error, as it does an index that is not one", (_what, body) => {
      const dir = tempDir();
      writePalettes(dir, body);
      expect(() => readRecapBuildData(dir)).toThrow(`recap build data: ${join(dir, "palettes.json")} is not a recap palettes file`);
    });
  });

  describe("timelineFont", () => {
    const FILE = "/fonts/timeline-huninn-0123456789.woff2";
    const writeManifest = (dir: string, body: unknown) =>
      writeFileSync(join(dir, "timeline-font.json"), typeof body === "string" ? body : JSON.stringify(body));
    const manifest = (file: unknown, extra: object = {}) => ({ version: 1, file, characters: 1234, bytes: 75_000, ...extra });

    it("reads the timeline's font from its manifest", () => {
      const dir = tempDir();
      writeManifest(dir, manifest(FILE));
      expect(readRecapBuildData(dir).timelineFont()).toBe(FILE);
      // A hash is ten digits of hex, whichever of the sixteen.
      writeManifest(dir, manifest("/fonts/timeline-huninn-09abcdef12.woff2"));
      expect(readRecapBuildData(dir).timelineFont()).toBe("/fonts/timeline-huninn-09abcdef12.woff2");
    });

    it("reads the manifest once for each read of the build data, and independently of the rest of the directory", () => {
      const dir = tempDir();
      writeManifest(dir, manifest(FILE));
      writeFileSync(join(dir, "index.json"), JSON.stringify(recapIndex()));
      const data = readRecapBuildData(dir);
      writeManifest(dir, manifest(null));
      expect(data.timelineFont()).toBe(FILE);
      expect(data.index.periods.map((period) => period.id)).toEqual(["2026", "2026-12", "2026-11", "2026-10"]);
      expect(readRecapBuildData(dir).timelineFont()).toBeNull();
    });

    it("has no timeline font without a manifest, with one that is not JSON, or with a file outside /fonts/", () => {
      const dir = tempDir();
      expect(readRecapBuildData(dir).timelineFont()).toBeNull(); // a directory with no manifest
      expect(readRecapBuildData(join(dir, "missing")).timelineFont()).toBeNull(); // no directory at all
      for (const [what, body] of [
        ["is not JSON", "{ not json"],
        ["is empty", ""],
        ["is null", null],
        ["is an array", [manifest(FILE)]],
        ["is another version", manifest(FILE, { version: 2 })],
        ["has no version", { file: FILE }],
        ["has no file", { version: 1 }],
        ["has no font (the build found none)", manifest(null)],
        ["has a file that is not text", manifest(7)],
        ["has a file in another folder", manifest("/elsewhere/timeline-huninn-0123456789.woff2")],
        ["has a file one folder down", manifest("/fonts/sub/timeline-huninn-0123456789.woff2")],
        ["has a file that climbs out of the folder", manifest("/fonts/../fonts/timeline-huninn-0123456789.woff2")],
        ["has a file with no slash in front", manifest("fonts/timeline-huninn-0123456789.woff2")],
        ["has a file on another site", manifest(`https://example.test${FILE}`)],
        ["has a file of another name", manifest("/fonts/other-0123456789.woff2")],
        ["has a hash that is not hex", manifest("/fonts/timeline-huninn-012345678Z.woff2")],
        ["has a hash in capitals", manifest("/fonts/timeline-huninn-ABCDEF0123.woff2")],
        ["has a hash that is too short", manifest("/fonts/timeline-huninn-012345678.woff2")],
        ["has a hash that is too long", manifest("/fonts/timeline-huninn-01234567890.woff2")],
        ["has a file with a query", manifest(`${FILE}?x=1`)],
        ["has a file of another kind", manifest("/fonts/timeline-huninn-0123456789.woff")],
        ["has a file with a line break after it", manifest(`${FILE}\n`)],
        ["has a file that closes the style that it is written in", manifest(`/fonts/timeline-huninn-0123456789.woff2"}</style><script>`)],
      ] as const) {
        writeManifest(dir, body);
        expect(() => readRecapBuildData(dir).timelineFont(), what).not.toThrow();
        expect(readRecapBuildData(dir).timelineFont(), what).toBeNull();
      }
    });

    it("has no timeline font, and does not throw, when the manifest cannot be read as a file", () => {
      const dir = tempDir();
      mkdirSync(join(dir, "timeline-font.json")); // a folder where the manifest should be
      expect(readRecapBuildData(dir).timelineFont()).toBeNull();
    });
  });
});

describe("runBuildData", () => {
  const ID = "UCpaletteFictional000000";
  const AVATAR = "https://yt3.ggpht.com/x=s800-c";
  const CHANNELS = [{ id: ID, name: "汐月ミナ", avatar: AVATAR }];
  const RELATIVE = { NEXT_PUBLIC_SNAPSHOT_URL: "/streams/v1/snapshot.json" }; // the empty snapshot, which empties the directory
  const ABSOLUTE = { NEXT_PUBLIC_SNAPSHOT_URL: "https://data.example.test/streams/v1/snapshot.json" };
  const wait = () => vi.fn(async (_ms: number): Promise<void> => {});
  const writePrevious = (dir: string, entry: object = previousEntry()) =>
    writeFileSync(join(dir, "palettes.json"), JSON.stringify({ version: 1, palettes: { [ID]: entry } }));
  const readPalettes = (dir: string) => JSON.parse(readFileSync(join(dir, "palettes.json"), "utf8"));
  /** The data host and the avatar host in one fetch: what is under BASE is answered as `fake` does, and an avatar with its bytes. */
  function hosts(routes: Record<string, unknown>) {
    const published = fake(routes);
    const fetchImpl = vi.fn(async (url: string, _init?: { signal: AbortSignal }): Promise<Response> =>
      (url.startsWith("https://yt3.ggpht.com/") ? new Response("an avatar") : published(url)));
    return Object.assign(fetchImpl, { published });
  }

  it("keeps the previous build's palette when the avatar fetch fails, though the snapshot empties the directory", async () => {
    const dir = tempDir();
    writePrevious(dir);
    writeFileSync(join(dir, "stray.txt"), "left by the last build");
    const spy = wait();
    const fetchImpl = vi.fn(async (_url: string, _init?: { signal: AbortSignal }) => new Response("slow down", { status: 429 }));
    await runBuildData({ dir, env: RELATIVE, fetchImpl, log: quiet(), palettes: { channels: CHANNELS, overrides: {}, wait: spy } });
    expect(readdirSync(dir).sort()).toEqual(["index.json", "palettes.html", "palettes.json"]); // the stray file is gone
    expect(readPalettes(dir)).toEqual({ version: 1, palettes: { [ID]: { ...previousEntry(), source: "previous" } } });
    expect(readRecapBuildData(dir).palette(ID)).toEqual(OVERRIDE_PALETTE);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual(Array(3).fill("https://yt3.ggpht.com/x=s240-c"));
    expect(spy.mock.calls).toEqual([[1000], [3000]]);
  });

  it("keeps it in the other branch too, where the snapshot is downloaded", async () => {
    const dir = tempDir();
    writePrevious(dir);
    const fetchImpl = hosts({ "index.json": recapIndex(), [`2026/channels/${MINA_ID}.json`]: yearDocument() });
    const failing = vi.fn(async (url: string) => (url.startsWith("https://yt3.ggpht.com/") ? new Response("no", { status: 500 }) : fetchImpl(url)));
    await runBuildData({ dir, env: ABSOLUTE, fetchImpl: failing, log: quiet(), palettes: { channels: CHANNELS, overrides: {}, wait: wait() } });
    expect(readPalettes(dir).palettes[ID]).toEqual({ ...previousEntry(), source: "previous" });
    expect(readRecapBuildData(dir).document("2026", MINA_ID)?.totals.sessions).toBe(182); // and the snapshot is there
  });

  it("computes the palettes after the snapshot is downloaded, which does not remove them", async () => {
    const dir = tempDir();
    const log = quiet();
    const fetchImpl = hosts({ "index.json": recapIndex(), [`2026/channels/${MINA_ID}.json`]: yearDocument() });
    const decode = vi.fn(async () => solid("#6A58E0"));
    await runBuildData({ dir, env: ABSOLUTE, fetchImpl, log, palettes: { channels: CHANNELS, overrides: {}, decode, wait: wait() } });
    expect(filesUnder(dir)).toEqual([
      "2026", "2026/channels", `2026/channels/${MINA_ID}.json`, "index.json", "palettes.html", "palettes.json",
    ]);
    expect(readPalettes(dir).palettes[ID]).toMatchObject({ source: "avatar", status: "auto", main: "#6A58E0" });
    expect(readRecapBuildData(dir).palette(ID)).not.toEqual(DEFAULT_PALETTE);
    expect(readRecapBuildData(dir).document("2026", MINA_ID)).not.toBeNull();
    expect(log.mock.calls.map(([line]) => line)).toEqual([
      "recap build data: periods 4, year documents 1, skipped 0",
      "recap palettes: 1 channels: 1 auto, 0 weak, 0 lowChroma, 0 override, 0 previous, 0 default",
    ]);
  });

  it("computes them when there is no snapshot to download, and says why there is none", async () => {
    const dir = tempDir();
    const log = quiet();
    const decode = vi.fn(async () => solid("#6A58E0"));
    await runBuildData({
      dir, env: RELATIVE, fetchImpl: hosts({}), log, palettes: { channels: CHANNELS, overrides: {}, decode, wait: wait() },
    });
    expect(log.mock.calls[0]![0]).toContain('NEXT_PUBLIC_SNAPSHOT_URL is "/streams/v1/snapshot.json", which is not an absolute URL');
    expect(log.mock.calls.at(-1)![0]).toContain("recap palettes: 1 channels: 1 auto");
    expect(readRecapBuildData(dir).index).toEqual(EMPTY_RECAP_INDEX);
    expect(readRecapBuildData(dir).palette(ID)).not.toEqual(DEFAULT_PALETTE);
  });

  it("takes the avatar's new palette over the previous one when the fetch works", async () => {
    const dir = tempDir();
    writePrevious(dir, previousEntry("#D33086", DEFAULT_PALETTE));
    const decode = vi.fn(async () => solid("#6A58E0"));
    await runBuildData({ dir, env: RELATIVE, fetchImpl: hosts({}), log: quiet(), palettes: { channels: CHANNELS, overrides: {}, decode, wait: wait() } });
    expect(readPalettes(dir).palettes[ID]).toMatchObject({ source: "avatar", main: "#6A58E0" });
  });

  it("stops when the snapshot fails, without fetching an avatar, and puts the previous build's palettes back for the next build", async () => {
    const dir = tempDir();
    writePrevious(dir);
    const fetchImpl = hosts({ "index.json": 500 });
    await expect(runBuildData({ dir, env: ABSOLUTE, fetchImpl, log: quiet(), palettes: { channels: CHANNELS, overrides: {}, wait: wait() } })).rejects.toThrow("recap index");
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([`${BASE}index.json`]);
    expect(readdirSync(dir)).toEqual(["palettes.json"]);
    expect(readPalettes(dir)).toEqual({ version: 1, palettes: { [ID]: previousEntry() } });
    expect(readRecapBuildData(dir).palette(ID)).toEqual(OVERRIDE_PALETTE);
  });

  it("puts them back too when the palettes fail after the snapshot emptied the directory", async () => {
    const dir = tempDir();
    writePrevious(dir);
    const palettes = { channels: CHANNELS, overrides: { [ID]: { main: "not a colour" } }, wait: wait() };
    await expect(runBuildData({ dir, env: RELATIVE, fetchImpl: hosts({}), log: quiet(), palettes })).rejects.toThrow(ID);
    expect(readdirSync(dir).sort()).toEqual(["index.json", "palettes.json"]);
    expect(readPalettes(dir)).toEqual({ version: 1, palettes: { [ID]: previousEntry() } });
  });

  it("writes no palettes when it fails and the last build left none", async () => {
    const dir = tempDir();
    const fetchImpl = hosts({ "index.json": 500 });
    await expect(runBuildData({ dir, env: ABSOLUTE, fetchImpl, log: quiet(), palettes: { channels: CHANNELS, overrides: {}, wait: wait() } })).rejects.toThrow("recap index");
    expect(readdirSync(dir)).toEqual([]);
  });

  it("stops before it touches the directory when the palettes it finds there are not a version 1 palettes file", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "palettes.json"), JSON.stringify({ version: 2, palettes: {} }));
    writeFileSync(join(dir, "stray.txt"), "left by the last build");
    const fetchImpl = hosts({ "index.json": recapIndex() });
    await expect(runBuildData({ dir, env: ABSOLUTE, fetchImpl, log: quiet(), palettes: { channels: CHANNELS, overrides: {} } })).rejects.toThrow(join(dir, "palettes.json"));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(readdirSync(dir).sort()).toEqual(["palettes.json", "stray.txt"]);
  });

  it("takes the overrides it is given, without fetching the avatar", async () => {
    const dir = tempDir();
    const fetchImpl = hosts({});
    await runBuildData({ dir, env: RELATIVE, fetchImpl, log: quiet(), palettes: { channels: CHANNELS, overrides: { [ID]: { main: "#3BA3F5" } }, wait: wait() } });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(readRecapBuildData(dir).palette(ID)).toEqual(OVERRIDE_PALETTE);
  });
});

describe("buildYears", () => {
  it("names the year in Taipei, where the new year starts eight hours before it does in UTC", () => {
    expect(taipeiYear(Date.UTC(2026, 11, 31, 15, 59))).toBe(2026);
    expect(taipeiYear(Date.UTC(2026, 11, 31, 16, 0))).toBe(2027);
    expect(buildYears(Date.UTC(2026, 11, 31, 15, 59))).toEqual([2026]); // 12/31 23:59 Taipei
    expect(buildYears(Date.UTC(2026, 11, 31, 16, 0))).toEqual([2026, 2027]); // 1/1 00:00 Taipei
  });

  it("runs from the first year with a recap to the build year", () => {
    expect(buildYears(Date.UTC(2026, 0, 1))).toEqual([2026]);
    expect(buildYears(Date.UTC(2028, 5, 1))).toEqual([2026, 2027, 2028]);
    expect(buildYears(Date.UTC(2025, 5, 1))).toEqual([]);
  });
});

describe("recapName", () => {
  it("falls back to the name in the channel registry for a channel no recap lists", () => {
    const emptyDir = tempDir();
    expect(recapName(readRecapBuildData(emptyDir), "UC2mtxQezpgWjqMXF6WkuMiw")).toBe("実Hitomi Channel");
  });

  it("falls back to the channel ID when nobody knows the channel", () => {
    expect(recapName(readRecapBuildData(tempDir()), OTHER_ID)).toBe(OTHER_ID);
  });

  it("takes a name only from a period that lists the channel, and not from what every object has", () => {
    const data = readRecapBuildData(tempDir());
    for (const odd of ["constructor", "__proto__", "toString", "hasOwnProperty"]) expect(recapName(data, odd), odd).toBe(odd);
  });

  it("is the display name the index lists the channel under", async () => {
    const dir = tempDir();
    await snapshotRecapData({ base: BASE, dir, fetchImpl: fake({ "index.json": recapIndex() }), log: quiet() });
    expect(recapName(readRecapBuildData(dir), MINA_ID)).toBe("汐月ミナ");
  });

  it("is the name in the latest period that lists the channel, whatever the older periods call it", () => {
    const dir = tempDir();
    const index = recapIndex();
    const named = (periodId: string, displayName: string | null) => {
      const period = index.periods.find(({ id }) => id === periodId)!;
      period.channels = displayName === null ? [] : [{ id: MINA_ID, displayName }];
    };
    named("2026", "年の名前");
    named("2026-12", null); // the channel has no recap in December
    named("2026-11", "十一月の名前");
    named("2026-10", "十月の名前");
    writeFileSync(join(dir, "index.json"), JSON.stringify(index));
    expect(recapName(readRecapBuildData(dir), MINA_ID)).toBe("年の名前");
    index.periods.shift(); // without the year, the latest period that lists the channel is November
    writeFileSync(join(dir, "index.json"), JSON.stringify(index));
    expect(recapName(readRecapBuildData(dir), MINA_ID)).toBe("十一月の名前");
  });
});

describe("scripts/recap-build-data.mjs", () => {
  const RECAP_PATH = "/streams/v1/recap/";
  const routes = new Map<string, unknown>();
  let server: Server;
  let origin = "";

  beforeAll(async () => {
    server = createServer((request, response) => {
      const route = routes.get(request.url ?? "");
      if (route === undefined) {
        response.statusCode = 404;
        response.end("not found");
      } else if (typeof route === "number") {
        response.statusCode = route;
        response.end("failed");
      } else {
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify(route));
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  afterEach(() => routes.clear());

  /** Runs the script in `cwd` with the given snapshot URL, and says how it ended. The avatars it fetches are the stub's (see AVATAR_HOST). */
  async function run(cwd: string, snapshotUrl: string): Promise<{ code: number; stdout: string; stderr: string }> {
    const env = { ...process.env, NEXT_PUBLIC_SNAPSHOT_URL: snapshotUrl };
    try {
      return { code: 0, ...(await execFileAsync(process.execPath, ["--import", AVATAR_HOST, SCRIPT], { cwd, env, encoding: "utf8" })) };
    } catch (error) {
      const { code, stdout, stderr } = error as { code: number; stdout: string; stderr: string };
      return { code, stdout, stderr };
    }
  }

  it("writes .recap-data under the working directory", async () => {
    const cwd = tempDir();
    routes.set(`${RECAP_PATH}index.json`, recapIndex());
    routes.set(`${RECAP_PATH}2026/channels/${MINA_ID}.json`, yearDocument());
    const result = await run(cwd, `${origin}/streams/v1/snapshot.json`);
    expect(result).toMatchObject({ code: 0, stderr: "" });
    expect(result.stdout).toContain("recap build data: periods 4, year documents 1, skipped 0");
    expect(readRecapBuildData(join(cwd, ".recap-data")).document("2026", MINA_ID)?.totals.sessions).toBe(182);
  });

  it("computes the palettes of the registry's channels after the snapshot, whether it is downloaded or not", async () => {
    const ids = Object.keys(channelProfiles);
    routes.set(`${RECAP_PATH}index.json`, recapIndex());
    for (const snapshotUrl of [`${origin}/streams/v1/snapshot.json`, "/streams-sample.json"]) {
      const cwd = tempDir();
      const result = await run(cwd, snapshotUrl);
      expect(result, snapshotUrl).toMatchObject({ code: 0, stderr: "" });
      expect(result.stdout.trimEnd().split("\n").at(-1), snapshotUrl).toMatch(new RegExp(`^recap palettes: ${ids.length} channels: `));
      const data = readRecapBuildData(join(cwd, ".recap-data"));
      expect(data.index.periods.length > 0, snapshotUrl).toBe(snapshotUrl !== "/streams-sample.json");
      expect(ids.some((id) => data.palette(id).base === DEFAULT_PALETTE.base), snapshotUrl).toBe(false); // each has the palette of the stub's avatar
    }
  });

  it("finishes with the empty index while nothing is published", async () => {
    const cwd = tempDir();
    const result = await run(cwd, `${origin}/streams/v1/snapshot.json`);
    expect(result).toMatchObject({ code: 0, stderr: "" });
    expect(result.stdout).toContain("no index published yet (404)");
    expect(readRecapBuildData(join(cwd, ".recap-data")).index).toEqual(EMPTY_RECAP_INDEX);
  });

  it("writes the empty index, and says why, when the snapshot URL is relative", async () => {
    const cwd = tempDir();
    const result = await run(cwd, "/streams-sample.json");
    expect(result).toMatchObject({ code: 0, stderr: "" });
    expect(result.stdout).toContain('NEXT_PUBLIC_SNAPSHOT_URL is "/streams-sample.json", which is not an absolute URL');
    expect(result.stdout).toContain("wrote an empty snapshot");
    expect(readRecapBuildData(join(cwd, ".recap-data")).index).toEqual(EMPTY_RECAP_INDEX);
  });

  it("exits with 1 when the index cannot be read, so the build stops", async () => {
    const cwd = tempDir();
    routes.set(`${RECAP_PATH}index.json`, 500);
    const result = await run(cwd, `${origin}/streams/v1/snapshot.json`);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("recap index");
    expect(readdirSync(join(cwd, ".recap-data"))).toEqual([]);
  });
});
