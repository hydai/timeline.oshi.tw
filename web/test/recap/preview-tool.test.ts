import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { channelProfiles } from "@/lib/channel-aliases";
import { parseRecapIndex } from "@/lib/recap/data";
import { recapPath } from "@/lib/recap/views/context";
import {
  PreviewError, parsePeriodList, periodBounds, previewIndex, previewLines, readToken, redactToken, resolveInside, startPreview,
  tokenFilePath,
} from "../../scripts/lib/recap-preview.mjs";
import { MINA_ID, RULES, monthDocument, partialYearDocument, partialYearIndex, recapIndex, yearDocument } from "../fixtures/recap";

const OTHER_ID = "UCotherFictional00000000";
const HELD_ID = "UCheldFictional000000000";
const WORKER = "https://worker.example.test";
const SNAPSHOT_URL = "https://data.example.test/streams/v1/snapshot.json";
const ARCHIVE_URL = "https://data.example.test/streams/v1/archive/index.json";
const SNAPSHOT_BODY = '{"version":"1.0.0","channels":{}}';
const ARCHIVE_BODY = '{"version":"1.0.0","months":[]}';
const TOKEN = "tok-3f9a1c7e5b2d4086";
const NOW = "2026-12-08T00:00:00.000Z"; // what `new Date(NOW).toISOString()` gives back
const REPO_ROOT = join(import.meta.dirname, "..", "..", "..");

const tempDirs: string[] = [];

/** A new, empty directory, removed again after the test. */
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "recap-preview-test-"));
  tempDirs.push(dir);
  return dir;
}

/** The files under `dir`, as paths relative to it, sorted. Directories are left out. */
const filesUnder = (dir: string) =>
  readdirSync(dir, { recursive: true }).map(String).filter((name) => statSync(join(dir, name)).isFile()).sort();

describe("periodBounds", () => {
  it("is the whole calendar year for a year", () => {
    expect(periodBounds("2026")).toEqual({ id: "2026", kind: "year", from: "2026-01-01", to: "2026-12-31" });
  });

  it("ends a month on its last day, February of a leap year on the 29th", () => {
    expect(periodBounds("2028-02")).toMatchObject({ kind: "month", from: "2028-02-01", to: "2028-02-29" });
  });

  it.each([
    ["2026-01", "31"], ["2026-02", "28"], ["2026-03", "31"], ["2026-04", "30"], ["2026-05", "31"], ["2026-06", "30"],
    ["2026-07", "31"], ["2026-08", "31"], ["2026-09", "30"], ["2026-10", "31"], ["2026-11", "30"], ["2026-12", "31"],
    ["2024-02", "29"], ["2100-02", "28"], ["2000-02", "29"],
  ])("ends %s on the %sth", (id, last) => {
    expect(periodBounds(id)).toEqual({ id, kind: "month", from: `${id}-01`, to: `${id}-${last}` });
  });

  it.each(["", "26", "20260", "2026-1", "2026-00", "2026-13", "2026-11-05", " 2026", "2026\n", "../2026", "2026/11", "all"])(
    "refuses %j, which is neither YYYY nor YYYY-MM",
    (id) => {
      expect(() => periodBounds(id)).toThrow("period id must be YYYY or YYYY-MM");
    },
  );
});

describe("previewIndex", () => {
  it("lists the latest period first, and on the same last day the year before the month", () => {
    const index = previewIndex({
      periods: [{ id: "2026-11", channels: [] }, { id: "2026", channels: [] }, { id: "2026-12", channels: [] }],
      rules: RULES,
      nowIso: "2026-12-08T00:00:00Z",
    });
    expect(index.periods.map((p) => p.id)).toEqual(["2026", "2026-12", "2026-11"]);
    expect(index.periods[0]).toMatchObject({ publishedAt: "2026-12-08T00:00:00Z", rules: RULES });
  });

  it("orders by the last day, so that a later month comes before an earlier year", () => {
    const periods = ["2026-02", "2025", "2027-01", "2026", "2026-12"].map((id) => ({ id, channels: [] }));
    const index = previewIndex({ periods, rules: RULES, nowIso: NOW });
    expect(index.periods.map((p) => p.id)).toEqual(["2027-01", "2026", "2026-12", "2026-02", "2025"]);
  });

  it("lists a period with the dates its documents give, and an early year before the month it ends with", () => {
    const channels = [{ id: MINA_ID, displayName: "汐月ミナ" }];
    const index = previewIndex({
      periods: [{ id: "2026-11", channels }, { id: "2026", from: "2026-01-01", to: "2026-11-30", channels }],
      rules: RULES,
      nowIso: NOW,
    });
    expect(index.periods[0]).toMatchObject({ id: "2026", kind: "year", from: "2026-01-01", to: "2026-11-30" });
    expect(index.periods[1]).toMatchObject({ id: "2026-11", kind: "month", from: "2026-11-01", to: "2026-11-30" });
  });

  it("orders by the dates it was given, so that an early year comes after a month that ends later", () => {
    const periods = [{ id: "2026", from: "2026-01-01", to: "2026-11-30", channels: [] }, { id: "2026-12", channels: [] }];
    const index = previewIndex({ periods, rules: RULES, nowIso: NOW });
    expect(index.periods.map((p) => p.id)).toEqual(["2026-12", "2026"]);
  });

  // The web's tests read the early year through `partialYearIndex()`, and the preview shows the real one, so the two list its periods alike. The
  // preview dates every period's publication to its own run, so that is left out.
  it("lists the early year and its months with the dates and in the order of the fixture's index of the early year", () => {
    const channels = [{ id: MINA_ID, displayName: "汐月ミナ" }];
    const index = previewIndex({
      periods: [{ id: "2026-10", channels }, { id: "2026-11", channels }, { id: "2026", from: "2026-01-01", to: "2026-11-30", channels }],
      rules: RULES,
      nowIso: NOW,
    });
    const dates = (periods: { id: string; kind: string; from: string; to: string }[]) => periods.map(({ id, kind, from, to }) => ({ id, kind, from, to }));
    expect(dates(index.periods)).toEqual(dates(partialYearIndex().periods));
  });

  it("lists the channels of a period by channel id, with the two fields an index holds", () => {
    const channels = [
      { id: OTHER_ID, displayName: "別の誰か", extra: "dropped" },
      { id: MINA_ID, displayName: "汐月ミナ" },
    ];
    const index = previewIndex({ periods: [{ id: "2026", channels }], rules: RULES, nowIso: NOW });
    expect(index.periods[0]!.channels).toEqual([{ id: MINA_ID, displayName: "汐月ミナ" }, { id: OTHER_ID, displayName: "別の誰か" }]);
  });

  it("is the index the Worker publishes, field for field", () => {
    const channels = [{ id: MINA_ID, displayName: "汐月ミナ" }];
    const periods = ["2026-10", "2026-11", "2026-12", "2026"].map((id) => ({ id, channels }));
    const index = previewIndex({ periods, rules: RULES, nowIso: "2027-01-05T04:00:00Z" });
    expect(index).toEqual(recapIndex());
  });

  it("is an index that the page reads in full", () => {
    const periods = [{ id: "2026", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }] }, { id: "2026-11", channels: [] }];
    const index = previewIndex({ periods, rules: RULES, nowIso: NOW });
    expect(parseRecapIndex(JSON.parse(JSON.stringify(index)))).toEqual(index);
  });

  it("refuses a period id that is not one", () => {
    expect(() => previewIndex({ periods: [{ id: "2026-13", channels: [] }], rules: RULES, nowIso: NOW })).toThrow("period id");
  });
});

describe("parsePeriodList", () => {
  it("reads the ids of --periods in the order given, each one once, and skips the blanks", () => {
    expect(parsePeriodList("2026,2026-10, 2026-11 ,2026-10,")).toEqual(["2026", "2026-10", "2026-11"]);
  });

  it.each(["", " , ", ","])("asks for a period when %j names none", (text) => {
    expect(() => parsePeriodList(text)).toThrow(PreviewError);
    expect(() => parsePeriodList(text)).toThrow("--periods");
  });

  it("names the id it cannot read", () => {
    expect(() => parsePeriodList("2026,2026-13")).toThrow('"2026-13"');
    expect(() => parsePeriodList("all")).toThrow("YYYY or YYYY-MM");
  });
});

describe("tokenFilePath", () => {
  const script = pathToFileURL(join(REPO_ROOT, "web", "scripts", "recap-preview.mjs"));

  it("is the file TIMELINE_TRIGGER_TOKEN_FILE names", () => {
    expect(tokenFilePath({ TIMELINE_TRIGGER_TOKEN_FILE: "/elsewhere/token" }, script)).toBe("/elsewhere/token");
  });

  it("is .timeline-trigger-token in the repository root, two directories above the script, when none is named", () => {
    expect(tokenFilePath({}, script)).toBe(join(REPO_ROOT, ".timeline-trigger-token"));
    expect(tokenFilePath({ TIMELINE_TRIGGER_TOKEN_FILE: "" }, script)).toBe(join(REPO_ROOT, ".timeline-trigger-token"));
  });

  it("finds that file from where the real script is", () => {
    const real = pathToFileURL(join(import.meta.dirname, "..", "..", "scripts", "recap-preview.mjs"));
    expect(tokenFilePath({}, real)).toBe(join(REPO_ROOT, ".timeline-trigger-token"));
  });
});

describe("readToken", () => {
  it("reads the token without the whitespace around it", async () => {
    const file = join(tempDir(), "token");
    writeFileSync(file, `  ${TOKEN}\n`);
    expect(await readToken(file)).toBe(TOKEN);
  });

  it("says which file is missing, and how to name another", async () => {
    const file = join(tempDir(), "missing");
    await expect(readToken(file)).rejects.toThrow(PreviewError);
    await expect(readToken(file)).rejects.toThrow(`${file} does not exist`);
    await expect(readToken(file)).rejects.toThrow("TIMELINE_TRIGGER_TOKEN_FILE");
  });

  it("says that a file with nothing but whitespace in it is empty", async () => {
    const file = join(tempDir(), "token");
    writeFileSync(file, " \n\t\n");
    await expect(readToken(file)).rejects.toThrow(`${file} is empty`);
  });

  it.each([
    ["a second line", `${TOKEN}\nanother line\n`],
    ["a control character", `${TOKEN}\u0007${TOKEN}`],
    ["a character that is not ASCII", `${TOKEN}令牌`],
  ])("does not take a file with %s for a token, and does not show what it holds", async (_what, content) => {
    const file = join(tempDir(), "token");
    writeFileSync(file, content);
    const error = await readToken(file).catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(PreviewError);
    expect((error as Error).message).toBe(`the token file ${file} must hold the token alone: one line of plain ASCII`);
    expect((error as Error).message).not.toContain(TOKEN);
  });

  it("takes a token that holds a space, which a header may", async () => {
    const file = join(tempDir(), "token");
    writeFileSync(file, "two words\n");
    expect(await readToken(file)).toBe("two words");
  });

  it("says that a file it cannot read cannot be read, whatever the reason", async () => {
    await expect(readToken(tempDir())).rejects.toThrow("cannot read the token file");
  });
});

describe("redactToken", () => {
  it("replaces every place the token appears, and leaves a text without it alone", () => {
    expect(redactToken(`a ${TOKEN} b ${TOKEN}`, TOKEN)).toBe("a [token] b [token]");
    expect(redactToken("nothing here", TOKEN)).toBe("nothing here");
    expect(redactToken("nothing here", "")).toBe("nothing here");
  });
});

describe("resolveInside", () => {
  const root = join(tmpdir(), "mirror-root");

  it("is the path under the root that a relative path names", () => {
    expect(resolveInside(root, "streams/v1/snapshot.json")).toBe(join(root, "streams", "v1", "snapshot.json"));
    expect(resolveInside(root, "./streams/../streams/v1")).toBe(join(root, "streams", "v1"));
  });

  it.each(["../outside", "streams/../../outside", "..", ".", "/etc/passwd", "streams/v1/../../../x", "a\0b"])(
    "is null for %j, which is not under the root",
    (path) => {
      expect(resolveInside(root, path)).toBeNull();
    },
  );

  it("is null for a sibling whose name starts with the root's", () => {
    expect(resolveInside(root, "../mirror-root-2/file")).toBeNull();
  });
});

describe("previewLines", () => {
  const registry = {
    [MINA_ID]: { slug: "mina", aliases: [], name: "汐月ミナ Channel", avatar: null },
    UCslugWithMark0000000000: { slug: "ひびき", aliases: [], name: "Y", avatar: null },
  };
  const lines = (periods: { id: string; channels: { id: string; displayName: string }[] }[], port = 8788) =>
    previewLines({ dir: "/tmp/recap-preview-abc", port, periods, aliases: registry });

  it("tells where the mirror is", () => {
    const text = lines([{ id: "2026", channels: [] }], 9123);
    expect(text[0]).toBe("recap preview: unpublished recaps are mirrored in /tmp/recap-preview-abc and served on http://127.0.0.1:9123");
  });

  it("tells the operator to compute the palettes before starting the site, and where the sheet is", () => {
    const text = lines([{ id: "2026", channels: [] }], 9123);
    const start = text.indexOf("Start the site against it with:");
    expect(start).toBeGreaterThan(-1);
    expect(text.slice(start, start + 3)).toEqual([
      "Start the site against it with:",
      "npm --prefix web run recap:palettes && NEXT_PUBLIC_SNAPSHOT_URL=http://127.0.0.1:9123/streams/v1/snapshot.json npm --prefix web run dev",
      "Every channel's colours: web/.recap-data/palettes.html (written by recap:palettes)",
    ]);
    // Not without the palettes: no line names the snapshot's address and leaves out the command that computes the palettes. A line that holds the
    // address among other words is found too, which a check that no line equals the bare command is not.
    expect(text.some((line) => line.includes("NEXT_PUBLIC_SNAPSHOT_URL=") && !line.includes("recap:palettes")), "a line starts the site without the palettes").toBe(false);
  });

  it("lists one URL per channel and period, a month as ?month= on its year's page", () => {
    const channels = [{ id: MINA_ID, displayName: "汐月ミナ" }];
    const text = lines([{ id: "2026", channels }, { id: "2026-11", channels }, { id: "2027-01", channels }]);
    expect(text).toContain("http://localhost:3000/recap/2026/mina");
    expect(text).toContain("http://localhost:3000/recap/2026/mina?month=11");
    expect(text).toContain("http://localhost:3000/recap/2027/mina?month=1");
  });

  it("writes the same path that the page itself makes for a recap", () => {
    const text = lines([{ id: "2026-02", channels: [{ id: "UCslugWithMark0000000000", displayName: "Y" }] }, { id: "2026", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }] }]);
    expect(text).toContain(`http://localhost:3000${recapPath("ひびき", "2026-02")}`);
    expect(text).toContain(`http://localhost:3000${recapPath("mina", "2026")}`);
  });

  it("names a channel that has no slug by its id, and says it has no page", () => {
    const text = lines([{ id: "2026", channels: [{ id: OTHER_ID, displayName: "別の誰か" }] }]);
    expect(text.some((line) => line.startsWith("http://localhost:3000/recap/"))).toBe(false);
    expect(text).toContain(`no page: ${OTHER_ID} (別の誰か) has no slug in web/data/channel-aliases.json`);
  });

  it("counts the recaps of each period, says when there is none, and warns that the page caches what it fetched", () => {
    const text = lines([
      { id: "2026", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }, { id: OTHER_ID, displayName: "別の誰か" }] },
      { id: "2026-12", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }] },
      { id: "2026-11", channels: [] },
    ]);
    expect(text).toContain("2026: 2 recaps");
    expect(text).toContain("2026-12: 1 recap");
    expect(text).toContain("2026-11: no recaps to show");
    expect(text.at(-1)).toContain("localStorage");
    expect(text.at(-1)).toContain("--port");
  });

  it("puts nothing but the URL on a URL line, so that the list can be read by a script", () => {
    const text = lines([{ id: "2026", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }] }]);
    const urls = text.filter((line) => line.startsWith("http://localhost:3000/"));
    expect(urls).toHaveLength(1);
    expect(urls[0]).not.toMatch(/\s/);
  });
});

/** What a fake fetch was asked for, and with which token and redirect mode. */
interface Call { url: string; token: string | null; redirect: RequestRedirect | undefined }

type Handler = (url: URL) => Response | Promise<Response>;

/** A fetch that answers by `handler`, and records every request. */
function fakeFetch(handler: Handler) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init: RequestInit = {}): Promise<Response> => {
    calls.push({ url, token: new Headers(init.headers).get("X-Trigger-Token"), redirect: init.redirect });
    return handler(new URL(url));
  };
  return Object.assign(fetchImpl, { calls });
}

/**
 * What a result in the Worker's answer looks like: the document is the public form, the rest is for the operator. The document is the
 * year's unless another is given: the result of a month needs the month's, since a document says which period it was counted for.
 */
function entry(channelId: string, displayName: string, hold = false, document = yearDocument()) {
  document.channel = { ...document.channel, id: channelId, displayName };
  return { channelId, hold, hiddenCards: ["growth"], anomalies: [{ note: "operator only" }], document };
}

/** The public data host, and a Worker whose `/recap/result` answers by period from `byPeriod` and says 404 for a period it does not know. */
function network(byPeriod: Record<string, unknown[]>): Handler {
  return (url) => {
    if (url.origin + url.pathname === SNAPSHOT_URL) return new Response(SNAPSHOT_BODY);
    if (url.href === ARCHIVE_URL) return new Response(ARCHIVE_BODY);
    if (url.origin === WORKER && url.pathname === "/recap/result") {
      const period = url.searchParams.get("period") ?? "";
      const results = byPeriod[period];
      return results === undefined
        ? Response.json({ error: `recap period ${period} does not exist` }, { status: 404 })
        : Response.json({ period: { periodId: period, state: "frozen" }, results });
    }
    return new Response("not found", { status: 404 });
  };
}

/** Two periods: the year has a channel that is held and one that has no slug; the month has the channel that has. */
const defaultResults = () => ({
  "2026": [entry(MINA_ID, "汐月ミナ"), entry(HELD_ID, "止めてある人", true), entry(OTHER_ID, "別の誰か")],
  "2026-11": [entry(MINA_ID, "汐月ミナ", false, monthDocument())],
});

type StartOptions = Partial<Parameters<typeof startPreview>[0]>;

const previews: { close(): Promise<void> }[] = [];

/** `startPreview` with the options a test rarely changes: a fake network, a temp directory for the mirror, and any port. */
function start(handler: Handler = network(defaultResults()), options: StartOptions = {}) {
  const tmpRoot = tempDir();
  const fetchImpl = fakeFetch(handler);
  const log = vi.fn<(message: string) => void>();
  const started = startPreview({
    workerUrl: WORKER, token: TOKEN, periods: ["2026", "2026-11"], port: 0, rules: RULES, snapshotUrl: SNAPSHOT_URL,
    fetchImpl, now: () => new Date(NOW), tmpRoot, log, ...options,
  }).then((preview) => {
    previews.push(preview);
    return preview;
  });
  return { started, fetchImpl, log, tmpRoot };
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(previews.splice(0).map((preview) => preview.close()));
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

type Preview = Awaited<ReturnType<typeof start>["started"]>;

const urlOf = (preview: Preview, path: string) => `http://127.0.0.1:${preview.port}${path}`;
const INDEX_PATH = "/streams/v1/recap/index.json";
const documentPath = (period: string, channelId: string) => `/streams/v1/recap/${period}/channels/${channelId}.json`;

/** One request with the path exactly as given, which `fetch` would tidy up first. */
function raw(preview: Preview, path: string, method = "GET", headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port: preview.port, path, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end();
  });
}

/** The origins of the pages of this machine, which the mirror lets read it: the dev server, by any of the names of this machine. */
const LOCAL_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000", "http://localhost:4321", "http://127.0.0.1:8080", "http://[::1]:65535"];

/** What a page of another site, a page of a look-alike host and a page with no origin of its own send: none of them may read the mirror. */
const OTHER_ORIGINS = [
  "https://example.com", "http://example.com", "http://example.com:3000", "https://localhost:3000", "https://127.0.0.1:3000", "https://[::1]:3000",
  "http://localhost", "http://127.0.0.1", "http://localhost.example.com:3000", "http://127.0.0.1.example.com:3000", "http://example.com:3000/localhost:3000",
  "http://evil-localhost:3000", "http://localhost:3000.example.com", "http://localhost:3000/", "http://localhost:3000/x", "http://user@localhost:3000",
  "http://localhost:0", "http://localhost:65536", "http://localhost:99999", "http://localhost:030", "http://localhost:abc", "http://[::2]:3000",
  "http://0.0.0.0:3000", "http://127.0.0.2:3000", "http://LOCALHOST:3000", "http://localhost:3000, http://example.com", "null", "file://", "*", "",
];

describe("startPreview", () => {
  it("mirrors the public data, every recap that is not held, and the index, where the page looks for them", async () => {
    const { started, tmpRoot } = start();
    const preview = await started;
    expect(readdirSync(tmpRoot)).toEqual([preview.dir.slice(tmpRoot.length + 1)]);
    expect(preview.dir.startsWith(join(tmpRoot, "recap-preview-"))).toBe(true);
    expect(filesUnder(preview.dir)).toEqual([
      "streams/v1/archive/index.json",
      `streams/v1/recap/2026-11/channels/${MINA_ID}.json`,
      `streams/v1/recap/2026/channels/${MINA_ID}.json`,
      `streams/v1/recap/2026/channels/${OTHER_ID}.json`,
      "streams/v1/recap/index.json",
      "streams/v1/snapshot.json",
    ]);
  });

  it("serves them, the documents as the Worker gave them and without what only the operator sees", async () => {
    const results = defaultResults();
    const preview = await start(network(results)).started;
    expect(await (await fetch(urlOf(preview, "/streams/v1/snapshot.json"))).text()).toBe(SNAPSHOT_BODY);
    expect(await (await fetch(urlOf(preview, "/streams/v1/archive/index.json"))).text()).toBe(ARCHIVE_BODY);
    const served = await fetch(urlOf(preview, documentPath("2026", MINA_ID)));
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("application/json; charset=utf-8");
    const document = await served.json();
    expect(document).toEqual(results["2026"][0]!.document);
    for (const name of filesUnder(preview.dir)) {
      const text = readFileSync(join(preview.dir, name), "utf8");
      expect(text).not.toContain("operator only");
      expect(text).not.toContain("hiddenCards");
    }
  });

  it("indexes what it mirrors, as previewIndex does, with the rules of the Worker, and without the channel that is held", async () => {
    const preview = await start().started;
    const index = await (await fetch(urlOf(preview, INDEX_PATH))).json();
    expect(index).toEqual(previewIndex({
      periods: [
        { id: "2026", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }, { id: OTHER_ID, displayName: "別の誰か" }] },
        { id: "2026-11", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }] },
      ],
      rules: RULES,
      nowIso: NOW,
    }));
    expect(index.periods.map((period: { id: string }) => period.id)).toEqual(["2026", "2026-11"]);
    expect(JSON.stringify(index)).not.toContain(HELD_ID);
    expect((await fetch(urlOf(preview, documentPath("2026", HELD_ID)))).status).toBe(404);
  });

  it("lists a year with the dates its documents were counted for, so that an early year ends at its cutoff and comes before the month it ends with", async () => {
    const results = {
      "2026": [entry(MINA_ID, "汐月ミナ", false, partialYearDocument())],
      "2026-11": [entry(MINA_ID, "汐月ミナ", false, monthDocument())],
    };
    const preview = await start(network(results), { periods: ["2026-11", "2026"] }).started;
    const index = await (await fetch(urlOf(preview, INDEX_PATH))).json();
    expect(index.periods).toMatchObject([
      { id: "2026", kind: "year", from: "2026-01-01", to: "2026-11-30" },
      { id: "2026-11", kind: "month", from: "2026-11-01", to: "2026-11-30" },
    ]);
  });

  it("dates a year by a document that is held back as well, so that a year whose channels are all held still ends at its cutoff", async () => {
    const results = {
      "2026": [entry(HELD_ID, "止めてある人", true, partialYearDocument())],
      "2026-11": [entry(MINA_ID, "汐月ミナ", false, monthDocument())],
    };
    const preview = await start(network(results)).started;
    const index = await (await fetch(urlOf(preview, INDEX_PATH))).json();
    expect(index.periods).toMatchObject([
      { id: "2026", from: "2026-01-01", to: "2026-11-30", channels: [] },
      { id: "2026-11", from: "2026-11-01", to: "2026-11-30" },
    ]);
  });

  it("lists a year with the dates its id names when its document gives none", async () => {
    const dateless = entry(MINA_ID, "汐月ミナ", false, partialYearDocument());
    // JSON leaves out what is undefined, so the answer holds a document with no dates, which the Worker never writes.
    Object.assign(dateless.document.period, { from: undefined, to: undefined });
    const preview = await start(network({ "2026": [dateless], "2026-11": [entry(MINA_ID, "汐月ミナ", false, monthDocument())] })).started;
    const index = await (await fetch(urlOf(preview, INDEX_PATH))).json();
    expect(index.periods).toMatchObject([
      { id: "2026", from: "2026-01-01", to: "2026-12-31" },
      { id: "2026-11", from: "2026-11-01", to: "2026-11-30" },
    ]);
  });

  // A period block with one date is as malformed as one with none, so both dates come from the id and none from the document. The date that each
  // document gives is not the one its id names, so a date taken from it alone would show.
  it.each([
    ["only its first day", { from: "2026-02-01", to: undefined }],
    ["only its last day", { from: undefined, to: "2026-11-30" }],
  ])("lists a year with the dates its id names when its document gives %s", async (_name, dates) => {
    const halfDated = entry(MINA_ID, "汐月ミナ", false, partialYearDocument());
    Object.assign(halfDated.document.period, dates);
    const preview = await start(network({ "2026": [halfDated], "2026-11": [entry(MINA_ID, "汐月ミナ", false, monthDocument())] })).started;
    const index = await (await fetch(urlOf(preview, INDEX_PATH))).json();
    expect(index.periods).toMatchObject([
      { id: "2026", from: "2026-01-01", to: "2026-12-31" },
      { id: "2026-11", from: "2026-11-01", to: "2026-11-30" },
    ]);
  });

  it("reports each period: what it shows, how many are held back, and the dates its documents give", async () => {
    const { started, log } = start();
    const preview = await started;
    expect(log.mock.calls.map(([message]) => message)).toEqual([
      "recap preview: 2026: 2 recaps, 1 held back",
      "recap preview: 2026-11: 1 recap",
    ]);
    expect(preview.periods).toEqual([
      { id: "2026", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }, { id: OTHER_ID, displayName: "別の誰か" }], held: 1, from: "2026-01-01", to: "2026-12-31" },
      { id: "2026-11", channels: [{ id: MINA_ID, displayName: "汐月ミナ" }], held: 0, from: "2026-11-01", to: "2026-11-30" },
    ]);
  });

  it("asks for the public data without the token, and the Worker for each period with it, never following a redirect", async () => {
    const { started, fetchImpl } = start();
    await started;
    expect(fetchImpl.calls).toEqual([
      { url: SNAPSHOT_URL, token: null, redirect: undefined },
      { url: ARCHIVE_URL, token: null, redirect: undefined },
      { url: `${WORKER}/recap/result?period=2026`, token: TOKEN, redirect: "manual" },
      { url: `${WORKER}/recap/result?period=2026-11`, token: TOKEN, redirect: "manual" },
    ]);
  });

  it("takes the archive index from next to the snapshot, whatever follows the snapshot's file name", async () => {
    const { started, fetchImpl } = start(network(defaultResults()), { snapshotUrl: `${SNAPSHOT_URL}?x=1#top` });
    await started;
    expect(fetchImpl.calls.slice(0, 2).map((call) => call.url)).toEqual([`${SNAPSHOT_URL}?x=1#top`, ARCHIVE_URL]);
  });

  it("serves on 127.0.0.1 and nowhere else", async () => {
    const preview = await start().started;
    expect(preview.host).toBe("127.0.0.1");
    expect(preview.port).toBeGreaterThan(0);
  });

  // The review of the whole branch: the mirror answered `Access-Control-Allow-Origin: *`, so any page that the browser had open
  // (a tab on any site) could read the recaps that were not published. It lets the pages of this machine read it, which are the pages
  // of the dev server that the operator checks the recaps in, and nobody else; it says whose page it let in, and that it did, by origin.
  it.each(LOCAL_ORIGINS)("lets the page of %s read what it serves, a 404 and a refusal included, so that the page tells a missing recap from a blocked one", async (origin) => {
    const preview = await start().started;
    const found = await raw(preview, INDEX_PATH, "GET", { Origin: origin });
    const missing = await raw(preview, documentPath("2026", "UCnobodyFictional00000000"), "GET", { Origin: origin });
    const refused = await raw(preview, INDEX_PATH, "POST", { Origin: origin });
    expect([found.status, missing.status, refused.status]).toEqual([200, 404, 405]);
    for (const response of [found, missing, refused]) {
      expect(response.headers["access-control-allow-origin"]).toBe(origin);
      expect(response.headers.vary).toBe("Origin");
      expect(response.headers["cache-control"]).toBe("no-store");
    }
    expect(refused.headers.allow).toBe("GET, HEAD, OPTIONS");
  });

  it.each(OTHER_ORIGINS)("lets the page of %j read nothing: no access-control header on any answer", async (origin) => {
    const preview = await start().started;
    const answers = [
      await raw(preview, INDEX_PATH, "GET", { Origin: origin }),
      await raw(preview, documentPath("2026", "UCnobodyFictional00000000"), "GET", { Origin: origin }),
      await raw(preview, INDEX_PATH, "POST", { Origin: origin }),
      await raw(preview, INDEX_PATH, "HEAD", { Origin: origin }),
      await raw(preview, INDEX_PATH, "OPTIONS", { Origin: origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "cache-control" }),
    ];
    expect(answers.map((answer) => answer.status)).toEqual([200, 404, 405, 200, 204]);
    for (const answer of answers) {
      expect(Object.keys(answer.headers).filter((name) => name.startsWith("access-control-"))).toEqual([]);
      expect(answer.headers.vary).toBe("Origin");
    }
  });

  it("sends no access-control header to a request with no origin (a script, a curl), and still says that the answer varies by origin", async () => {
    const preview = await start().started;
    for (const answer of [await raw(preview, INDEX_PATH), await raw(preview, INDEX_PATH, "OPTIONS")]) {
      expect(Object.keys(answer.headers).filter((name) => name.startsWith("access-control-"))).toEqual([]);
      expect(answer.headers.vary).toBe("Origin");
    }
  });

  it("answers a preflight from the page of this machine, with the origin, what it may ask for and for how long", async () => {
    const preview = await start().started;
    const response = await raw(preview, INDEX_PATH, "OPTIONS", {
      Origin: "http://localhost:3000", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "cache-control",
    });
    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(response.headers["access-control-allow-methods"]).toBe("GET, HEAD, OPTIONS");
    expect(response.headers["access-control-allow-headers"]).toBe("cache-control");
    expect(response.headers["access-control-max-age"]).toBe("600");
    expect(response.headers.vary).toBe("Origin");
  });

  it("answers HEAD with the headers of a GET and no body", async () => {
    const preview = await start().started;
    const get = await raw(preview, INDEX_PATH, "GET", { Origin: "http://127.0.0.1:3000" });
    const head = await raw(preview, INDEX_PATH, "HEAD", { Origin: "http://127.0.0.1:3000" });
    expect(head.status).toBe(200);
    expect(head.body).toBe("");
    expect(head.headers["content-length"]).toBe(String(Buffer.byteLength(get.body)));
    expect(head.headers["access-control-allow-origin"]).toBe("http://127.0.0.1:3000");
  });

  it("serves nothing outside the mirror, whichever way the path is written", async () => {
    const { started, tmpRoot } = start();
    const preview = await started;
    writeFileSync(join(tmpRoot, "secret.txt"), "not for the browser");
    const paths = [
      "/../secret.txt",
      "/streams/v1/../../secret.txt",
      "/streams/v1/recap/..%2F..%2F..%2F..%2Fsecret.txt",
      "/streams/v1/recap/%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2fsecret.txt",
      "/..%2fsecret.txt",
      "/streams/v1/%00",
      "//secret.txt",
      "/%",
      `/${join(tmpRoot, "secret.txt")}`,
      "http://127.0.0.1/../secret.txt",
      "/streams/v1/recap",
      "/streams/v1/recap/",
      "/",
    ];
    for (const path of paths) {
      const response = await raw(preview, path, "GET", { Origin: "http://localhost:3000" });
      expect(response.status, path).toBe(404);
      expect(response.body, path).not.toContain("not for the browser");
      expect(response.headers["access-control-allow-origin"], path).toBe("http://localhost:3000");
    }
  });

  it("stops serving, and deletes the mirror and nothing but the mirror, when it is closed", async () => {
    const { started, tmpRoot } = start();
    const preview = await started;
    writeFileSync(join(tmpRoot, "keep.txt"), "not part of the mirror");
    await (await fetch(urlOf(preview, INDEX_PATH))).arrayBuffer(); // leaves a connection open in fetch's pool
    await preview.close();
    expect(readdirSync(tmpRoot)).toEqual(["keep.txt"]);
    await expect(fetch(urlOf(preview, INDEX_PATH))).rejects.toThrow();
    await expect(preview.close()).resolves.toBeUndefined(); // closing twice is harmless
  });

  it("also deletes the mirror, at once, when the process ends before it is closed, and asks for that no longer once it is", async () => {
    const before = process.listeners("exit");
    const preview = await start().started;
    const added = process.listeners("exit").filter((listener) => !before.includes(listener));
    expect(added).toHaveLength(1);
    added[0]!(0); // what the process does as it ends, with the exit code
    expect(existsSync(preview.dir)).toBe(false);
    await preview.close();
    expect(process.listeners("exit")).toEqual(before);
  });

  it("asks for that from the moment the mirror exists, so that a failure while it is built does not leave it either", async () => {
    const before = process.listeners("exit");
    let duringBuild: unknown[] = [];
    const { started } = start((url) => {
      if (url.origin !== WORKER) return network({})(url);
      duringBuild = process.listeners("exit").filter((listener) => !before.includes(listener));
      return new Response("forbidden", { status: 403 });
    });
    await started.catch(() => undefined);
    expect(duringBuild).toHaveLength(1);
    expect(process.listeners("exit")).toEqual(before); // and a mirror that is gone asks for nothing
  });

  it("lists a period that has nothing to show, when another has something", async () => {
    const preview = await start(network({ "2026": [entry(MINA_ID, "汐月ミナ")], "2026-11": [] })).started;
    const index = await (await fetch(urlOf(preview, INDEX_PATH))).json();
    expect(index.periods.map((period: { id: string; channels: unknown[] }) => [period.id, period.channels.length])).toEqual([["2026", 1], ["2026-11", 0]]);
    // With no document to say what it was counted for, a period has the dates its id names.
    expect(index.periods[1]).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("mirrors a month's document the way a year's is", async () => {
    const document = monthDocument();
    const results = { "2026-11": [{ channelId: MINA_ID, hold: false, hiddenCards: [], anomalies: [], document }] };
    const preview = await start(network(results), { periods: ["2026-11"] }).started;
    expect(await (await fetch(urlOf(preview, documentPath("2026-11", MINA_ID)))).json()).toEqual(document);
  });

  it.each(["http://127.0.0.1:9", "http://localhost:9", "http://[::1]:9", "https://worker.example.test"])(
    "takes %s for a Worker, which is https or on this machine",
    async (workerUrl) => {
      const handler: Handler = (url) => (url.pathname === "/recap/result" ? Response.json({ results: [entry(MINA_ID, "汐月ミナ")] }) : new Response("{}"));
      const preview = await start(handler, { workerUrl, periods: ["2026"] }).started;
      expect(preview.periods).toHaveLength(1);
    },
  );
});

describe("startPreview, when it cannot", () => {
  /** What a failed start leaves in the directory for temporary files, and the failure. */
  async function failure(handler: Handler, options: StartOptions = {}) {
    const { started, tmpRoot, fetchImpl } = start(handler, options);
    const error = await started.then(() => null, (caught: Error) => caught);
    return { error, left: readdirSync(tmpRoot), calls: fetchImpl.calls };
  }

  it.each([401, 403])("says the token was refused when the Worker answers %i, and leaves nothing behind", async (status) => {
    const { error, left } = await failure((url) => (url.origin === WORKER ? new Response("forbidden", { status }) : network({})(url)));
    expect(error).toBeInstanceOf(PreviewError);
    expect(error!.message).toBe(`the Worker refused the token (${status}): is the token file current?`);
    expect(left).toEqual([]);
  });

  it("names the period, the status and what the Worker says when a period is not there", async () => {
    const { error, left } = await failure(network({ "2026": [entry(MINA_ID, "汐月ミナ")] }), { periods: ["2026", "2026-12"] });
    expect(error!.message).toBe("period 2026-12: the Worker answered 404 (recap period 2026-12 does not exist)");
    expect(left).toEqual([]);
  });

  it("does not show a page of HTML for the Worker's answer, only the status", async () => {
    const { error } = await failure((url) => (url.origin === WORKER ? new Response("<html><body>Error 1101 Worker threw exception</body></html>", { status: 500 }) : network({})(url)));
    expect(error!.message).toBe("period 2026: the Worker answered 500");
  });

  it("does not follow a redirect, so that the token cannot go anywhere else", async () => {
    const redirect = new Response(null, { status: 302, headers: { Location: "https://elsewhere.example.test/recap/result" } });
    const { error, left, calls } = await failure((url) => (url.origin === WORKER ? redirect : network({})(url)));
    expect(error!.message).toContain("302");
    expect(error!.message).toContain("redirect");
    expect(calls.filter((call) => call.token !== null)).toHaveLength(1);
    expect(calls.some((call) => call.url.includes("elsewhere"))).toBe(false);
    expect(left).toEqual([]);
  });

  it("does not show the Worker's address, or the token, when the Worker cannot be reached", async () => {
    const unreachable = Object.assign(new TypeError("fetch failed"), {
      cause: Object.assign(new Error(`getaddrinfo ENOTFOUND ${new URL(WORKER).host}`), { code: "ENOTFOUND" }),
    });
    const { error, left } = await failure((url) => (url.origin === WORKER ? Promise.reject(unreachable) : network({})(url)));
    expect(error!.message).toBe("could not reach the Worker (ENOTFOUND)");
    expect(left).toEqual([]);
  });

  it("takes the token out of what the Worker says", async () => {
    const { error } = await failure((url) => (url.origin === WORKER ? Response.json({ error: `unknown token ${TOKEN}` }, { status: 400 }) : network({})(url)));
    expect(error!.message).toBe("period 2026: the Worker answered 400 (unknown token [token])");
  });

  it("takes the token out before it cuts what the Worker says to length, so that no piece of the token is left on the cut", async () => {
    const said = `${"x".repeat(190)}${TOKEN}`; // the token starts at 190 and the cut is at 200
    const { error } = await failure((url) => (url.origin === WORKER ? Response.json({ error: said }, { status: 400 }) : network({})(url)));
    expect(error!.message).toContain("[token]");
    expect(error!.message).not.toContain(TOKEN.slice(0, 8));
  });

  it.each([
    ["is not JSON", () => new Response("<html>nope</html>")],
    ["has no list of results", () => Response.json({ period: {} })],
    ["lists a result that is not an object", () => Response.json({ results: ["x"] })],
    ["lists a result without a hold", () => Response.json({ results: [{ ...entry(MINA_ID, "x"), hold: undefined }] })],
    ["lists a result whose document names no channel", () => Response.json({ results: [{ ...entry(MINA_ID, "x"), document: { version: "1.0.0" } }] })],
    ["lists a channel id that is not one", () => Response.json({ results: [entry("../../escape", "x")] })],
    ["lists a channel id that would leave the directory", () => Response.json({ results: [entry(`UC${"a".repeat(20)}/../`, "x")] })],
  ])("refuses an answer that %s, and leaves nothing behind", async (_what, answer) => {
    const { error, left } = await failure((url) => (url.origin === WORKER ? answer() : network({})(url)));
    expect(error).toBeInstanceOf(PreviewError);
    expect(error!.message).toMatch(/^period 2026: /);
    expect(left).toEqual([]);
  });

  it("names the public file that it cannot download, and does not ask the Worker for anything", async () => {
    const { error, left, calls } = await failure((url) => (url.href === ARCHIVE_URL ? new Response("gone", { status: 503 }) : network(defaultResults())(url)));
    expect(error!.message).toBe(`could not download ${ARCHIVE_URL} (503)`);
    expect(calls.some((call) => call.token !== null)).toBe(false);
    expect(left).toEqual([]);
  });

  it("names the public file that cannot be reached", async () => {
    const { error, left } = await failure(() => Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } })));
    expect(error!.message).toBe(`could not download ${SNAPSHOT_URL} (ECONNREFUSED)`);
    expect(left).toEqual([]);
  });

  it("stops when there is nothing to show in any period", async () => {
    const { error, left } = await failure(network({ "2026": [entry(MINA_ID, "x", true)], "2026-11": [] }));
    expect(error!.message).toBe("nothing to preview: no recap is left in 2026, 2026-11 once the held ones are out");
    expect(left).toEqual([]);
  });

  it("stops when the port is taken, and says how to pick another", async () => {
    const taken = createServer();
    await new Promise<void>((resolve) => taken.listen(0, "127.0.0.1", resolve));
    try {
      const { error, left } = await failure(network(defaultResults()), { port: (taken.address() as AddressInfo).port });
      expect(error!.message).toContain("is already in use");
      expect(error!.message).toContain("--port");
      expect(left).toEqual([]);
    } finally {
      await new Promise<void>((resolve) => taken.close(() => resolve()));
    }
  });

  it("does not send the token over plain http to a Worker that is not on this machine, and does not make a mirror", async () => {
    const { error, left, calls } = await failure(network(defaultResults()), { workerUrl: "http://worker.example.test" });
    expect(error!.message).toContain("https");
    expect(calls).toEqual([]);
    expect(left).toEqual([]);
  });

  it("does not take a Worker address that is not an address, or show it", async () => {
    const { error, calls } = await failure(network(defaultResults()), { workerUrl: "worker secret subdomain" });
    expect(error!.message).toBe("TIMELINE_WORKER_URL is not a URL");
    expect(calls).toEqual([]);
  });

  it("does not make a mirror for a period id that is not one, or for no period at all", async () => {
    for (const periods of [["2026", "2026-13"], []]) {
      const { error, left, calls } = await failure(network(defaultResults()), { periods });
      expect(error).toBeInstanceOf(PreviewError);
      expect(left).toEqual([]);
      expect(calls).toEqual([]);
    }
  });

  it("removes the mirror when it is told to stop before it has finished, and goes on to no further request", async () => {
    const controller = new AbortController();
    const { error, left, calls } = await failure((url) => {
      if (url.origin === WORKER) controller.abort();
      return network(defaultResults())(url);
    }, { signal: controller.signal });
    expect(error).not.toBeNull();
    expect(calls.filter((call) => call.token !== null)).toHaveLength(1);
    expect(left).toEqual([]);
  });

  it("removes the mirror when it is told to stop during the last request, and makes none when it is told before it starts", async () => {
    const during = new AbortController();
    const last = await failure((url) => {
      if (url.origin === WORKER) during.abort();
      return network(defaultResults())(url);
    }, { signal: during.signal, periods: ["2026"] });
    expect(last.error).not.toBeNull();
    expect(last.left).toEqual([]);

    const before = new AbortController();
    before.abort();
    const early = await failure(network(defaultResults()), { signal: before.signal });
    expect(early.error).not.toBeNull();
    expect(early.calls).toEqual([]);
    expect(early.left).toEqual([]);
  });
});

// The script itself, as a child process, with one loopback server for the Worker and the data host. The child gets a
// temporary directory of its own (TMPDIR), so that what it leaves behind can be seen, and the files and the addresses of
// the tests, so that nothing reaches the real token or the real Worker.
describe("scripts/recap-preview.mjs", { timeout: 30_000 }, () => {
  const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "recap-preview.mjs");
  const CLI_TOKEN = "cli-tok-8c1d0e7a42f9";
  const USAGE = "usage: TIMELINE_WORKER_URL=<worker> npm --prefix web run recap:preview -- --periods 2026,2026-10,2026-11,2026-12 [--port 8788]";
  const [REAL_ID, REAL_PROFILE] = Object.entries(channelProfiles)[0]!; // a channel with a slug, here with a fictional document

  interface Seen { path: string; token: string | undefined }
  interface Ended { code: number | null; signal: NodeJS.Signals | null }
  interface Cli {
    child: ChildProcess;
    /** The temporary directory the script was given, where its mirror goes. */
    tmp: string;
    /** The token file it was told to read, which may not exist. */
    tokenFile: string;
    stdout(): string;
    stderr(): string;
    exit: Promise<Ended>;
    /** Waits until the output has something that matches, and gives the match. */
    output(pattern: RegExp): Promise<RegExpMatchArray>;
  }

  const seen: Seen[] = [];
  let answers: Record<string, unknown[]> = {};
  let gate: Promise<void> | null = null;
  let redirectTo: string | null = null;
  let server: Server;
  let origin = "";
  const children: ChildProcess[] = [];

  const send = (response: ServerResponse, status: number, body: string, type = "application/json") => {
    response.writeHead(status, { "Content-Type": type });
    response.end(body);
  };

  beforeAll(async () => {
    server = createServer(async (request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const token = request.headers["x-trigger-token"];
      seen.push({ path: `${url.pathname}${url.search}`, token: typeof token === "string" ? token : undefined });
      try {
        if (url.pathname === "/streams/v1/snapshot.json") return send(response, 200, SNAPSHOT_BODY);
        if (url.pathname === "/streams/v1/archive/index.json") return send(response, 200, ARCHIVE_BODY);
        if (url.pathname !== "/recap/result") return send(response, 404, "not found", "text/plain");
        if (token !== CLI_TOKEN) return send(response, 403, "forbidden", "text/plain");
        await gate;
        if (redirectTo !== null) {
          response.writeHead(302, { Location: redirectTo });
          return response.end();
        }
        const period = url.searchParams.get("period") ?? "";
        const results = answers[period];
        return results === undefined
          ? send(response, 404, JSON.stringify({ error: `recap period ${period} does not exist` }))
          : send(response, 200, JSON.stringify({ period: { periodId: period }, results }));
      } catch {
        response.destroy();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  beforeEach(() => {
    seen.length = 0;
    answers = {};
    gate = null;
    redirectTo = null;
  });

  afterEach(() => {
    for (const child of children.splice(0)) if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  });

  async function until(done: () => boolean, what: string, context: () => string = () => "") {
    const deadline = Date.now() + 20_000;
    while (!done()) {
      if (Date.now() > deadline) throw new Error(`gave up waiting for ${what}\n${context()}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  /** Starts the script. `token` is what its token file holds, and null for no such file; `env` changes the environment, and undefined removes a variable. */
  function spawnCli(args: string[], { env = {}, token = CLI_TOKEN }: { env?: Record<string, string | undefined>; token?: string | null } = {}): Cli {
    const tmp = tempDir();
    const tokenFile = join(tempDir(), "token");
    if (token !== null) writeFileSync(tokenFile, `${token}\n`);
    const environment: NodeJS.ProcessEnv = {
      ...process.env,
      TMPDIR: tmp,
      TIMELINE_WORKER_URL: origin,
      TIMELINE_SNAPSHOT_URL: `${origin}/streams/v1/snapshot.json`,
      TIMELINE_TRIGGER_TOKEN_FILE: tokenFile,
    };
    for (const [name, value] of Object.entries(env)) {
      if (value === undefined) delete environment[name];
      else environment[name] = value;
    }
    const child = spawn(process.execPath, [SCRIPT, ...args], { env: environment, stdio: ["ignore", "pipe", "pipe"] });
    children.push(child);
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
    let ended = false;
    const exit = new Promise<Ended>((resolve) => {
      child.once("close", (code, signal) => {
        ended = true;
        resolve({ code, signal });
      });
    });
    const output = async (pattern: RegExp) => {
      await until(() => pattern.test(stdout) || ended, `output matching ${pattern}`, () => `stdout: ${stdout}\nstderr: ${stderr}`);
      const match = pattern.exec(stdout);
      if (match === null) throw new Error(`the script ended before it printed ${pattern}\nstdout: ${stdout}\nstderr: ${stderr}`);
      return match;
    };
    return { child, tmp, tokenFile, stdout: () => stdout, stderr: () => stderr, exit, output };
  }

  /** A run that ends by itself: how it ended and what it printed. */
  async function finish(cli: Cli) {
    const { code } = await cli.exit;
    return { code, stdout: cli.stdout(), stderr: cli.stderr(), left: readdirSync(cli.tmp) };
  }

  /** The year has the channel with a slug, one that has none and one that is held; November has the first only. */
  function twoPeriods() {
    answers = {
      "2026": [entry(REAL_ID, "仮の名前"), entry(MINA_ID, "汐月ミナ"), entry(HELD_ID, "止めてある人", true)],
      "2026-11": [entry(REAL_ID, "仮の名前", false, monthDocument())],
    };
  }

  it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)("serves the mirror, says how to use it, and deletes the mirror on %s", async (signal) => {
    twoPeriods();
    const cli = spawnCli(["--periods", "2026,2026-11", "--port", "0"]);
    const [, dir, port] = await cli.output(/mirrored in (.+) and served on http:\/\/127\.0\.0\.1:(\d+)/) as unknown as [string, string, string];
    await cli.output(/localStorage/); // the last line of what it prints
    const out = cli.stdout();

    // Where it is: in the temporary directory it was given, and not in the repository.
    expect(dir.startsWith(join(cli.tmp, "recap-preview-"))).toBe(true);
    expect(existsSync(dir)).toBe(true);
    expect(readdirSync(cli.tmp)).toHaveLength(1);

    // What it prints: the command that computes the palettes and starts the site, where the sheet of the palettes is, then a URL for each recap.
    expect(out).toContain(`npm --prefix web run recap:palettes && NEXT_PUBLIC_SNAPSHOT_URL=http://127.0.0.1:${port}/streams/v1/snapshot.json npm --prefix web run dev`);
    expect(out).toContain("Every channel's colours: web/.recap-data/palettes.html (written by recap:palettes)");
    expect(out.split("\n").filter((line) => line.startsWith("http://localhost:3000/"))).toEqual([
      `http://localhost:3000${recapPath(REAL_PROFILE.slug, "2026")}`,
      `http://localhost:3000${recapPath(REAL_PROFILE.slug, "2026-11")}`,
    ]);
    expect(out).toContain(`no page: ${MINA_ID} (汐月ミナ) has no slug in web/data/channel-aliases.json`);
    expect(out).toContain("recap preview: 2026: 2 recaps, 1 held back");

    // What it serves: the index, which holds the rules of the Worker, in the order publish.ts writes it, without the held channel.
    const served = await fetch(`http://127.0.0.1:${port}/streams/v1/recap/index.json`);
    // Only the pages of this machine may read it: a request with no origin gets no leave, one from the dev server does.
    expect(served.headers.get("access-control-allow-origin")).toBeNull();
    expect(served.headers.get("vary")).toBe("Origin");
    const mirror = { port: Number(port) } as Preview;
    expect((await raw(mirror, "/streams/v1/recap/index.json", "GET", { Origin: "http://localhost:3000" })).headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect((await raw(mirror, "/streams/v1/recap/index.json", "GET", { Origin: "https://example.com" })).headers["access-control-allow-origin"]).toBeUndefined();
    const index = await served.json();
    expect(index.periods.map((period: { id: string; channels: { id: string }[] }) => [period.id, period.channels.map((channel) => channel.id)])).toEqual([
      ["2026", [MINA_ID, REAL_ID].sort()],
      ["2026-11", [REAL_ID]],
    ]);
    expect(index.periods[0].rules).toEqual(RULES);
    expect((await fetch(`http://127.0.0.1:${port}/streams/v1/recap/2026/channels/${REAL_ID}.json`)).status).toBe(200);
    expect((await fetch(`http://127.0.0.1:${port}/streams/v1/recap/2026/channels/${HELD_ID}.json`)).status).toBe(404);
    expect(await (await fetch(`http://127.0.0.1:${port}/streams/v1/snapshot.json`)).text()).toBe(SNAPSHOT_BODY);

    // Whom it asked, and with what: the token went to the Worker's results and to nothing else, and is nowhere in the mirror or the output.
    expect(seen.filter((request) => request.token !== undefined).map((request) => [request.path, request.token])).toEqual([
      ["/recap/result?period=2026", CLI_TOKEN],
      ["/recap/result?period=2026-11", CLI_TOKEN],
    ]);
    expect(seen.filter((request) => request.token === undefined).map((request) => request.path)).toEqual([
      "/streams/v1/snapshot.json",
      "/streams/v1/archive/index.json",
    ]);
    for (const name of filesUnder(dir)) expect(readFileSync(join(dir, name), "utf8")).not.toContain(CLI_TOKEN);

    // On the signal it stops serving and deletes the mirror, and ends the way it was asked to.
    cli.child.kill(signal);
    expect(await cli.exit).toEqual({ code: 0, signal: null });
    expect(existsSync(dir)).toBe(false);
    expect(readdirSync(cli.tmp)).toEqual([]);
    await expect(fetch(`http://127.0.0.1:${port}/streams/v1/recap/index.json`)).rejects.toThrow();
    expect(cli.stdout() + cli.stderr()).not.toContain(CLI_TOKEN);
    expect(cli.stderr()).toBe("");
  });

  it.each([
    ["the Worker's address is not set", ["--periods", "2026"], { TIMELINE_WORKER_URL: undefined }, "TIMELINE_WORKER_URL is not set"],
    ["the Worker's address is blank", ["--periods", "2026"], { TIMELINE_WORKER_URL: "  " }, "TIMELINE_WORKER_URL is not set"],
    ["the Worker's address is not an address", ["--periods", "2026"], { TIMELINE_WORKER_URL: "not an address" }, "TIMELINE_WORKER_URL is not a URL"],
    ["the Worker's address would send the token in the clear", ["--periods", "2026"], { TIMELINE_WORKER_URL: "http://worker.example.test" }, "https://"],
    ["--periods is missing", [], {}, "--periods"],
    ["--periods names nothing", ["--periods", ","], {}, "--periods needs at least one"],
    ["a period id is not one", ["--periods", "2026,2026-13"], {}, '"2026-13"'],
    ["the port is not a number", ["--periods", "2026", "--port", "eighty"], {}, "--port"],
    ["the port is too high", ["--periods", "2026", "--port", "70000"], {}, "--port"],
    ["an option is not known", ["--periods", "2026", "--bogus"], {}, "--bogus"],
    ["a word comes with no option", ["2026"], {}, "2026"],
  ] as const)("exits with 1, says why and how to use it, and does nothing else when %s", async (_what, args, env, message) => {
    const result = await finish(spawnCli([...args], { env }));
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stderr).toContain(USAGE);
    expect(result.stdout).toBe("");
    expect(result.left).toEqual([]);
    expect(seen).toEqual([]);
  });

  it("prints how to use it, and nothing else, for --help", async () => {
    const result = await finish(spawnCli(["--help"], { env: { TIMELINE_WORKER_URL: undefined } }));
    expect(result).toEqual({ code: 0, stdout: `${USAGE}\n`, stderr: "", left: [] });
    expect(seen).toEqual([]);
  });

  it.each([
    ["is not there", null, "does not exist"],
    ["is empty", "", "is empty"],
    ["holds more than a token", "first line\nsecond line", "one line"],
    ["holds what a header cannot", "令牌-0123456789", "plain ASCII"],
  ])("exits with 1 and names the token file when it %s, before it asks anything", async (_what, token, message) => {
    const cli = spawnCli(["--periods", "2026"], { token });
    const result = await finish(cli);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`recap preview: the token file ${cli.tokenFile} `);
    expect(result.stderr).toContain(message);
    expect(result.stderr).not.toContain("first line");
    expect(result.stdout).toBe("");
    expect(result.left).toEqual([]);
    expect(seen).toEqual([]);
  });

  it("exits with 1, and says the token was refused, when the Worker does not know it", async () => {
    twoPeriods();
    const result = await finish(spawnCli(["--periods", "2026"], { token: "a-token-the-worker-does-not-know" }));
    expect(result.code).toBe(1);
    expect(result.stderr).toBe("recap preview: the Worker refused the token (403): is the token file current?\n");
    expect(result.stdout + result.stderr).not.toContain("a-token-the-worker-does-not-know");
    expect(result.left).toEqual([]);
  });

  it("exits with 1, and names the period and the status, when the Worker has no such period", async () => {
    twoPeriods();
    const result = await finish(spawnCli(["--periods", "2026,2026-12"]));
    expect(result.code).toBe(1);
    expect(result.stderr).toBe("recap preview: period 2026-12: the Worker answered 404 (recap period 2026-12 does not exist)\n");
    expect(result.stdout).toContain("recap preview: 2026: 2 recaps, 1 held back"); // what was fetched before it failed
    expect(result.left).toEqual([]);
  });

  it("keeps the token out of what it prints even when a message would hold it", async () => {
    // A snapshot URL with the token in it is not something anyone does; it makes the one message that quotes an address hold it.
    const result = await finish(spawnCli(["--periods", "2026"], { env: { TIMELINE_SNAPSHOT_URL: `${origin}/${CLI_TOKEN}/streams/v1/snapshot.json` } }));
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(`recap preview: could not download ${origin}/[token]/streams/v1/snapshot.json (404)\n`);
    expect(result.stdout + result.stderr).not.toContain(CLI_TOKEN);
    expect(result.left).toEqual([]);
  });

  it("exits with 1 when nothing is left to show", async () => {
    answers = { "2026": [entry(REAL_ID, "仮の名前", true)] };
    const result = await finish(spawnCli(["--periods", "2026"]));
    expect(result.code).toBe(1);
    expect(result.stderr).toBe("recap preview: nothing to preview: no recap is left in 2026 once the held ones are out\n");
    expect(result.left).toEqual([]);
  });

  it("does not print the Worker's address when the Worker cannot be reached", async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
    const { port } = closed.address() as AddressInfo;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    const result = await finish(spawnCli(["--periods", "2026"], { env: { TIMELINE_WORKER_URL: `http://127.0.0.1:${port}` } }));
    expect(result.code).toBe(1);
    expect(result.stderr).toBe("recap preview: could not reach the Worker (ECONNREFUSED)\n");
    expect(result.stdout + result.stderr).not.toContain(`127.0.0.1:${port}`);
    expect(result.left).toEqual([]);
  });

  it("does not follow a redirect, so that the token goes nowhere but to the Worker", async () => {
    const elsewhere: Seen[] = [];
    const other = createServer((request, response) => {
      const token = request.headers["x-trigger-token"];
      elsewhere.push({ path: request.url ?? "", token: typeof token === "string" ? token : undefined });
      response.end("{}");
    });
    await new Promise<void>((resolve) => other.listen(0, "127.0.0.1", resolve));
    try {
      redirectTo = `http://127.0.0.1:${(other.address() as AddressInfo).port}/recap/result`;
      const result = await finish(spawnCli(["--periods", "2026"]));
      expect(result.code).toBe(1);
      expect(result.stderr).toContain("302");
      expect(result.stderr).toContain("redirect");
      expect(elsewhere).toEqual([]);
      expect(result.left).toEqual([]);
    } finally {
      other.closeAllConnections();
      await new Promise<void>((resolve) => other.close(() => resolve()));
    }
  });

  it("exits with 1, and leaves no mirror, when the port is taken", async () => {
    twoPeriods();
    const taken = createServer();
    await new Promise<void>((resolve) => taken.listen(0, "127.0.0.1", resolve));
    const { port } = taken.address() as AddressInfo;
    try {
      const result = await finish(spawnCli(["--periods", "2026", "--port", String(port)]));
      expect(result.code).toBe(1);
      expect(result.stderr).toBe(`recap preview: port ${port} is already in use: pick another with --port\n`);
      expect(result.left).toEqual([]);
    } finally {
      await new Promise<void>((resolve) => taken.close(() => resolve()));
    }
  });

  it("uses the port it is given", async () => {
    twoPeriods();
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const { port } = probe.address() as AddressInfo;
    await new Promise<void>((resolve) => probe.close(() => resolve()));
    const cli = spawnCli(["--periods", "2026", "--port", String(port)]);
    await cli.output(/localStorage/);
    expect(cli.stdout()).toContain(`served on http://127.0.0.1:${port}\n`);
    expect((await fetch(`http://127.0.0.1:${port}/streams/v1/recap/index.json`)).status).toBe(200);
    cli.child.kill("SIGINT");
    expect(await cli.exit).toEqual({ code: 0, signal: null });
  });

  it("stops cleanly, and deletes the mirror, when a signal comes before it has finished", async () => {
    answers = { "2026": [entry(REAL_ID, "仮の名前")] };
    let release!: () => void;
    gate = new Promise<void>((resolve) => { release = resolve; });
    try {
      const cli = spawnCli(["--periods", "2026"]);
      await until(() => seen.some((request) => request.path.startsWith("/recap/result")), "the Worker to be asked");
      expect(readdirSync(cli.tmp)).toHaveLength(1); // the mirror exists by now
      cli.child.kill("SIGINT");
      expect(await cli.exit).toEqual({ code: 0, signal: null });
      expect(readdirSync(cli.tmp)).toEqual([]);
      expect(cli.stderr()).toBe("");
      expect(cli.stdout()).not.toContain("mirrored in");
    } finally {
      release();
    }
  });
});
