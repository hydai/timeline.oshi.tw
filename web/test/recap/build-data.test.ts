import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildYears, readRecapBuildData, recapName, taipeiYear } from "@/lib/recap/build-data";
import { EMPTY_RECAP_INDEX, recapBaseUrl } from "@/lib/recap/data";
import { resolveRecapBase, snapshotRecapData } from "../../scripts/lib/recap-build-data.mjs";
import { MINA_ID, monthDocument, recapIndex, yearDocument } from "../fixtures/recap";

const BASE = "https://data.example.test/streams/v1/recap/";
const OTHER_ID = "UCotherFictional00000000";
const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "recap-build-data.mjs");
const execFileAsync = promisify(execFile);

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

  /** Runs the script in `cwd` with the given snapshot URL, and says how it ended. */
  async function run(cwd: string, snapshotUrl: string): Promise<{ code: number; stdout: string; stderr: string }> {
    const env = { ...process.env, NEXT_PUBLIC_SNAPSHOT_URL: snapshotUrl };
    try {
      return { code: 0, ...(await execFileAsync(process.execPath, [SCRIPT], { cwd, env, encoding: "utf8" })) };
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
