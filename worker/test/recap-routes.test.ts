import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { env } from "cloudflare:test";
import { upsertChannelId, upsertStreamsBatch } from "../src/db";
import worker, { recapDepsFrom } from "../src/index";
import { RECAP_INDEX_KEY, deleteRecapObjects, listRecapKeys, SNAPSHOT_KEY } from "../src/r2";
import { RECAP_SCHEDULE } from "../src/recap/config";
import { runRecapJob, type RecapDeps, type RecapRunReport } from "../src/recap/job";
import { EMPTY_OVERRIDES } from "../src/recap/overrides";
import { parsePeriodId } from "../src/recap/period";
import { handleRecapRequest } from "../src/recap/routes";
import {
  ensurePeriodRows, getPeriodRow, getPrefs, getResult, listPeriodRows, markComputed, replaceResults, savePrefs, setPublishedAt,
} from "../src/recap/store";
import type { Period, RecapDocument, RecapIndex } from "../src/recap/types";
import { acquireTwitchLease, releaseTwitchLease } from "../src/twitch-db";
import type { StreamRecord } from "../src/types";
import type { TwVtuber } from "../src/twvtuber";
import { CH, CH2, CH3, LATER, NOW, sampleDocument, tpe, video } from "./recap-helpers";

const adminEnv = { ...env, MANUAL_TRIGGER_TOKEN: "test-token" };
const OCT = parsePeriodId("2026-10");
const NOV = parsePeriodId("2026-11");
const RECAP_PREFIX = "streams/v1/recap/";
/** A well-formed channel id that no channel row has. */
const UNKNOWN = `UC${"z".repeat(22)}`;
const key = (period: string, channelId: string) => `${RECAP_PREFIX}${period}/channels/${channelId}.json`;

/** An ended YouTube stream of `channelId` on `date`, from 21:00 to 23:00 Taipei time. */
const stream = (id: string, date: string, channelId = CH): StreamRecord => ({
  videoId: id, channelId, status: "ended", title: "雜談", thumbnailUrl: null, scheduledStart: null,
  actualStart: new Date(tpe(`${date} 21:00`)).toISOString(), actualEnd: new Date(tpe(`${date} 23:00`)).toISOString(), concurrentViewers: null,
});
/** Six October days for CH, so a recompute of 2026-10 has something to compute. */
const OCTOBER = [1, 2, 3, 4, 5, 6].map((day) => stream(`oct-${day}`, `2026-10-0${day}`));

const vtuber = (youtubeId: string | null, name: string): TwVtuber => ({
  id: "1", name, youtube_id: youtubeId, group_name: null, nationality: null, youtube_subs: null, img_url: null, debut_date: null, graduate_date: null,
});

/** The Task 12 stub deps, except that `now()` is `LATER`: a document the routes recompute then differs from the `sampleDocument` ones, which carry `NOW`. */
const deps = (over: Partial<RecapDeps> = {}): RecapDeps => ({
  fetchRoster: async () => [vtuber(CH, "澪Rei")],
  fetchVideoDetails: async (ids) => ids.map(video),
  now: () => LATER,
  overrides: EMPTY_OVERRIDES,
  schedule: { ...RECAP_SCHEDULE, earlyYears: {} },
  ...over,
});

const callRaw = (method: string, path: string, body?: string, over: Partial<RecapDeps> = {}): Promise<Response> =>
  handleRecapRequest(new Request(`https://worker.example${path}`, body === undefined ? { method } : { method, body }), env, deps(over));
const call = (method: string, path: string, body?: unknown, over: Partial<RecapDeps> = {}): Promise<Response> =>
  callRaw(method, path, body === undefined ? undefined : JSON.stringify(body), over);

const results = (period: Period, state: "open" | "frozen", channelIds: string[]) =>
  channelIds.map((channelId) => ({ channelId, document: sampleDocument({ period, state }, channelId), anomalies: [] }));

/** A period that is frozen and has a result for each of the channels, but is not published. */
async function freezePeriod(period: Period, channelIds: string[]): Promise<void> {
  await ensurePeriodRows(env.DB, [period]);
  await markComputed(env.DB, period.id, "frozen", NOW);
  await replaceResults(env.DB, period.id, results(period, "frozen", channelIds), NOW, "all");
}

/** Holds the recap lease the way a running job does. Returns what releases it. */
async function holdLock(): Promise<() => Promise<void>> {
  const owner = await acquireTwitchLease(env.DB, "recap-lock", LATER, 600);
  if (owner === null) throw new Error("the recap lock was already held");
  return () => releaseTwitchLease(env.DB, "recap-lock", owner);
}

const readIndex = async () => (await env.DATA_PUBLIC.get(RECAP_INDEX_KEY))!.json<RecapIndex>();
const readDoc = async (period: string, channelId: string) => (await env.DATA_PUBLIC.get(key(period, channelId)))!.json<RecapDocument>();
const allKeys = () => listRecapKeys(env.DATA_PUBLIC, RECAP_PREFIX);
const prefsRows = () => env.DB.prepare("SELECT COUNT(*) AS n FROM recap_channel_prefs").first("n");

/**
 * Sends `first` and, from inside its first R2 write, `second`: whatever lock `first` takes is held then. Returns
 * the two responses. The index is written last by every route that writes, so that write always happens.
 */
async function overlap(first: () => Promise<Response>, second: () => Promise<Response>): Promise<[Response, Response]> {
  const put = env.DATA_PUBLIC.put.bind(env.DATA_PUBLIC);
  let intruder: Response | undefined;
  let intruding = false;
  const spy = vi.spyOn(env.DATA_PUBLIC, "put").mockImplementation(async (name, value, options) => {
    if (!intruding) {
      intruding = true; // a second request that got in would write too: it must not start a third
      intruder = await second();
    }
    return put(name, value, options);
  });
  try {
    const response = await first();
    if (!intruder) throw new Error("the first request never wrote to R2");
    return [response, intruder];
  } finally {
    spy.mockRestore();
  }
}

let consoleError: MockInstance<typeof console.error>;

beforeEach(async () => {
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  // Children before parents: foreign keys are enforced, and streams and milestones do not cascade.
  await env.DB.exec(
    "DELETE FROM recap_results; DELETE FROM recap_channel_prefs; DELETE FROM recap_names; DELETE FROM recap_dirty; DELETE FROM recap_periods; "
    + "DELETE FROM twitch_stream_changes; DELETE FROM twitch_streams; DELETE FROM twitch_inbox; DELETE FROM twitch_state; DELETE FROM twitch_accounts; "
    + "DELETE FROM streams; DELETE FROM milestones; DELETE FROM channels;",
  );
  await deleteRecapObjects(env.DATA_PUBLIC, await allKeys());
  await env.DATA_PUBLIC.delete(SNAPSHOT_KEY);
  for (const id of [CH, CH2, CH3]) await upsertChannelId(env.DB, id, NOW);
  await freezePeriod(OCT, [CH, CH2, CH3]);
  await ensurePeriodRows(env.DB, [NOV]);
  await markComputed(env.DB, "2026-11", "open", NOW);
  await replaceResults(env.DB, "2026-11", results(NOV, "open", [CH]), NOW, "all");
  await upsertStreamsBatch(env.DB, OCTOBER, NOW);
});

afterEach(() => vi.restoreAllMocks());

describe("the operator token", () => {
  it("requires the token on every recap route", async () => {
    for (const [method, path] of [["POST", "/recap/run"], ["POST", "/recap/publish?period=2026-10"], ["GET", `/recap/result?period=2026-10&channel=${CH}`], ["POST", "/recap/prefs"]] as const) {
      expect((await worker.fetch(new Request(`https://worker.example${path}`, { method }), adminEnv)).status).toBe(403);
    }
  });
  it("refuses a missing token, a wrong one and a Worker with no token set, each with no-store, and does nothing", async () => {
    const routes = [
      ["POST", "/recap/run"], ["POST", "/recap/recompute?period=2026-10"], ["POST", "/recap/publish?period=2026-10"],
      ["POST", "/recap/unpublish?period=2026-10"], ["GET", `/recap/result?period=2026-10&channel=${CH}`], ["POST", "/recap/prefs"], ["GET", "/recap/other"],
    ] as const;
    for (const [method, path] of routes) {
      const url = `https://worker.example${path}`;
      const attempts = [
        { name: "no token", request: new Request(url, { method }), workerEnv: adminEnv },
        { name: "a wrong token", request: new Request(url, { method, headers: { "X-Trigger-Token": "wrong" } }), workerEnv: adminEnv },
        { name: "no token set", request: new Request(url, { method, headers: { "X-Trigger-Token": "" } }), workerEnv: env },
      ];
      for (const { name, request, workerEnv } of attempts) {
        const response = await worker.fetch(request, workerEnv);
        expect([name, path, response.status]).toEqual([name, path, 403]);
        expect(response.headers.get("Cache-Control")).toBe("no-store");
      }
    }
    expect(await allKeys()).toEqual([]);
    expect((await listPeriodRows(env.DB)).map((row) => row.periodId)).toEqual(["2026-10", "2026-11"]);
  });
  it("hands a request with the token to the routes, which answer as JSON", async () => {
    const headers = { "X-Trigger-Token": "test-token" };
    const read = await worker.fetch(new Request(`https://worker.example/recap/result?period=2026-10&channel=${CH}`, { headers }), adminEnv);
    expect(read.status).toBe(200);
    expect((await read.json<RecapDocument>()).channel.id).toBe(CH);
    for (const path of ["/recap/other", "/recap/"]) {
      const missing = await worker.fetch(new Request(`https://worker.example${path}`, { headers }), adminEnv);
      expect(missing.status).toBe(404);
      expect(missing.headers.get("Cache-Control")).toBe("no-store");
      expect(await missing.json()).toEqual({ error: "not found" });
    }
  });
  it("gives the routes the Worker's own deps: its clock and its schedule", async () => {
    const before = Date.now();
    const request = new Request("https://worker.example/recap/publish?period=2026-10", { method: "POST", headers: { "X-Trigger-Token": "test-token" } });
    const response = await worker.fetch(request, adminEnv);
    expect([response.status, await response.json()]).toEqual([200, { written: 3, removed: 0 }]);
    const publishedAt = Date.parse((await getPeriodRow(env.DB, "2026-10"))!.publishedAt!);
    expect(publishedAt).toBeGreaterThanOrEqual(before);
    expect(publishedAt).toBeLessThanOrEqual(Date.now());
  });
});

describe("routing", () => {
  const requests = [
    { method: "POST", path: "/recap/run", status: 200 },
    { method: "POST", path: "/recap/recompute?period=2026-10", status: 200 },
    { method: "POST", path: "/recap/recompute?period=2026-13", status: 400 },
    { method: "POST", path: "/recap/publish?period=2026-10", status: 200 },
    { method: "POST", path: "/recap/publish?period=2026-12", status: 404 },
    { method: "POST", path: "/recap/publish?period=2026-11", status: 409 },
    { method: "POST", path: "/recap/unpublish?period=2026-10", status: 200 },
    { method: "GET", path: `/recap/result?period=2026-10&channel=${CH}`, status: 200 },
    { method: "GET", path: "/recap/result?period=2026-10", status: 200 },
    { method: "POST", path: "/recap/prefs", body: { channelId: CH, hold: true }, status: 200 },
    { method: "POST", path: "/recap/prefs", body: { channelId: UNKNOWN, hold: true }, status: 404 },
    { method: "POST", path: "/recap/prefs", body: { channelId: CH }, status: 400 },
    { method: "GET", path: "/recap/run", status: 405 },
    { method: "GET", path: "/recap/nothing-here", status: 404 },
  ];
  it.each(requests)("$method $path answers $status as JSON with no-store, and is not logged as a failure", async ({ method, path, body, status }) => {
    const response = await call(method, path, body);
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toMatch(/^application\/json/);
    expect(typeof await response.json()).toBe("object");
    expect(consoleError).not.toHaveBeenCalled();
  });

  it.each([
    { method: "GET", path: "/recap/run", allow: "POST" },
    { method: "GET", path: "/recap/recompute?period=2026-10", allow: "POST" },
    { method: "GET", path: "/recap/publish?period=2026-10", allow: "POST" },
    { method: "PUT", path: "/recap/unpublish?period=2026-10", allow: "POST" },
    { method: "DELETE", path: "/recap/prefs", allow: "POST" },
    { method: "POST", path: "/recap/result?period=2026-10", allow: "GET" },
    { method: "HEAD", path: "/recap/result?period=2026-10", allow: "GET" },
  ])("answers $method $path with 405 and says which method is allowed", async ({ method, path, allow }) => {
    const response = await call(method, path);
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe(allow);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await allKeys()).toEqual([]); // the wrong method did nothing
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBeNull();
  });

  it.each(["/recap/", "/recap/other", "/recap/run/", "/recap/RUN", "/recap/result/x", "/recap/run/extra"])("answers %s with 404", async (path) => {
    const response = await call("POST", path);
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "not found" });
  });

  it("rejects malformed input before touching storage (Review Focus 5)", async () => {
    expect((await call("POST", "/recap/publish?period=2026-13")).status).toBe(400);
    expect((await call("GET", "/recap/result?period=../x")).status).toBe(400);
    expect((await call("GET", "/recap/result?period=2026-10&channel=UCshort")).status).toBe(400);
    expect((await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["cover"] })).status).toBe(400);
    expect((await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["nope"] })).status).toBe(400);
    expect((await call("POST", "/recap/prefs", { channelId: CH })).status).toBe(400);
    expect((await call("POST", "/recap/recompute?period=2025")).status).toBe(400);
    expect(await listRecapKeys(env.DATA_PUBLIC, "streams/v1/recap/")).toEqual([]);
  });

  describe("ids that would build a bad R2 key", () => {
    const badPeriods = ["", "2026-13", "2026-00", "2026-1", "20260", "26", "../x", "2026/../x", "2026-10/", "2026-10\n", "２０２６", "2026-10&x=1", " 2026", "2026-10 ", "2026-10,2026-11", "latest"];
    const badChannels = ["", "UCshort", `${CH}x`, CH.slice(0, -1), `${CH}\n`, `uc${"a".repeat(22)}`, `UC${"ａ".repeat(22)}`, `${CH}/../x`, `UC${"a".repeat(21)}/`];

    it.each([
      ["POST", "/recap/publish"], ["POST", "/recap/unpublish"], ["POST", "/recap/recompute"], ["GET", "/recap/result"],
    ])("answers %s %s with 400 for a period id that is not YYYY or YYYY-MM, and for a missing one", async (method, path) => {
      for (const period of badPeriods) {
        const response = await call(method, `${path}?period=${encodeURIComponent(period)}`);
        expect([period, response.status]).toEqual([period, 400]);
        expect(response.headers.get("Cache-Control")).toBe("no-store");
      }
      expect((await call(method, path)).status).toBe(400);
      expect(await allKeys()).toEqual([]);
      expect((await listPeriodRows(env.DB)).map((row) => row.periodId)).toEqual(["2026-10", "2026-11"]);
    });
    it("answers GET /recap/result with 400 for a channel id that is not a YouTube channel id, and for an empty one", async () => {
      for (const channel of badChannels) {
        const response = await call("GET", `/recap/result?period=2026-10&channel=${encodeURIComponent(channel)}`);
        expect([channel, response.status]).toEqual([channel, 400]);
      }
    });
    it("answers POST /recap/prefs with 400 for a channel id that is not a YouTube channel id, and for a missing one", async () => {
      for (const channelId of badChannels) expect([channelId, (await call("POST", "/recap/prefs", { channelId, hold: true })).status]).toEqual([channelId, 400]);
      expect((await call("POST", "/recap/prefs", { hold: true })).status).toBe(400);
      expect(await prefsRows()).toBe(0);
    });
    it("reads and writes neither D1 nor R2 for any input it refuses", async () => {
      const spies = [
        vi.spyOn(env.DB, "prepare"), vi.spyOn(env.DB, "batch"), vi.spyOn(env.DB, "exec"),
        vi.spyOn(env.DATA_PUBLIC, "get"), vi.spyOn(env.DATA_PUBLIC, "put"), vi.spyOn(env.DATA_PUBLIC, "delete"), vi.spyOn(env.DATA_PUBLIC, "list"),
      ];
      const refused: [method: string, path: string, body?: unknown][] = [
        ["POST", "/recap/publish?period=2026-13"], ["POST", "/recap/unpublish?period=../x"], ["POST", "/recap/recompute?period=2025"],
        ["POST", "/recap/recompute?period=2027-01"], ["POST", "/recap/recompute?period=2026-10&recheck=yes"],
        ["GET", "/recap/result?period=2026-10&channel=UCshort"], ["GET", "/recap/result"],
        ["POST", "/recap/prefs", { channelId: "UCshort", hold: true }], ["POST", "/recap/prefs", { channelId: CH, hiddenCards: ["cover"] }],
        ["POST", "/recap/prefs", { channelId: CH }], ["POST", "/recap/prefs"],
      ];
      for (const [method, path, body] of refused) expect([method, path, (await call(method, path, body)).status]).toEqual([method, path, 400]);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    });
  });
});

describe("POST /recap/run", () => {
  it("runs the daily job and answers with its report", async () => {
    const response = await call("POST", "/recap/run");
    expect(response.status).toBe(200);
    const report = await response.json<RecapRunReport>();
    expect(report).toMatchObject({ busy: false, namesUpdated: true });
    // 2026-10 is frozen already and is left out; 2026-11 is 72 hours past its end at LATER and freezes now
    expect(report.periods.map((p) => [p.id, p.state, p.action, p.channels])).toEqual([
      ["2026", "open", "computed", 1], ["2026-11", "frozen", "frozen", 0], ["2026-12", "open", "computed", 0],
    ]);
    expect(await getPeriodRow(env.DB, "2026-11")).toMatchObject({ state: "frozen", frozenAt: LATER });
  });
  it("answers 409 busy while another run holds the lease, and does nothing", async () => {
    const release = await holdLock();
    const response = await call("POST", "/recap/run");
    expect([response.status, await response.json()]).toEqual([409, { error: "busy" }]);
    expect((await listPeriodRows(env.DB)).map((row) => row.periodId)).toEqual(["2026-10", "2026-11"]);
    await release();
  });
  it("answers a run that fails with a JSON 500, logs it, and frees the lease", async () => {
    await env.DB.prepare("UPDATE streams SET actual_start = 'not a time' WHERE video_id = 'oct-6'").run();
    const response = await call("POST", "/recap/run");
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Invalid time value" });
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Invalid time value"));
    await upsertStreamsBatch(env.DB, [OCTOBER[5]!], NOW); // the data is right again
    expect((await call("POST", "/recap/run")).status).toBe(200); // and the lease was released, so the run is not busy
  });
});

describe("POST /recap/recompute", () => {
  it("recomputes the period as it is, and answers 200 with the report", async () => {
    const response = await call("POST", "/recap/recompute?period=2026-10");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ done: true, state: "frozen", channels: 1, published: false });
    expect(await getResult(env.DB, "2026-10", CH)).toMatchObject({ computedAt: LATER, document: { generated_at: LATER, totals: { sessions: 6 } } });
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "frozen", frozenAt: NOW, computedAt: LATER });
  });
  it("recomputes a published, frozen period, keeps it frozen and rewrites its object", async () => {
    await call("POST", "/recap/publish?period=2026-10");
    const res = await call("POST", "/recap/recompute?period=2026-10");
    expect(await res.json()).toMatchObject({ done: true, state: "frozen", published: true });
    const doc = await (await env.DATA_PUBLIC.get(`streams/v1/recap/2026-10/channels/${CH}.json`))!.json<RecapDocument>();
    expect(doc.generated_at).toBe(LATER);
  });

  describe("the recheck flag", () => {
    it("asks YouTube again only when recheck=1, and puts the result in the report", async () => {
      const fetchVideoDetails = vi.fn(async (ids: string[]) => ids.map(video));
      const plain = await call("POST", "/recap/recompute?period=2026-10", undefined, { fetchVideoDetails });
      expect(await plain.json()).not.toHaveProperty("recheck");
      expect(fetchVideoDetails).not.toHaveBeenCalled();

      const response = await call("POST", "/recap/recompute?period=2026-10&recheck=1", undefined, { fetchVideoDetails });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ done: true, state: "frozen", channels: 1, published: false, recheck: { done: true, checked: 6, missing: 0 } });
      expect(fetchVideoDetails).toHaveBeenCalledExactlyOnceWith(OCTOBER.map((s) => s.videoId));
    });
    it.each(["0", "true", "yes", "", "2", "01", "1 "])("answers 400 for recheck=%j, before anything is asked or computed", async (value) => {
      const fetchVideoDetails = vi.fn(async (ids: string[]) => ids.map(video));
      const response = await call("POST", `/recap/recompute?period=2026-10&recheck=${encodeURIComponent(value)}`, undefined, { fetchVideoDetails });
      expect(response.status).toBe(400);
      expect(fetchVideoDetails).not.toHaveBeenCalled();
      expect((await getPeriodRow(env.DB, "2026-10"))!.computedAt).toBe(NOW);
    });
  });

  describe("a recheck that does not finish in one run", () => {
    const bulk = Array.from({ length: 60 }, (_, i) => stream(`bulk-${String(i).padStart(2, "0")}`, "2026-10-15"));
    const small = { schedule: { ...RECAP_SCHEDULE, earlyYears: {}, recheckMaxCallsPerRun: 1 } };

    it("answers 202 with done false and computes nothing, and the next call resumes and answers 200", async () => {
      await upsertStreamsBatch(env.DB, bulk, NOW);
      const first = await call("POST", "/recap/recompute?period=2026-10&recheck=1", undefined, small);
      expect(first.status).toBe(202);
      expect(await first.json()).toMatchObject({ done: false, recheck: { done: false, checked: 50, missing: 0 } });
      expect((await getResult(env.DB, "2026-10", CH))!.computedAt).toBe(NOW);

      const second = await call("POST", "/recap/recompute?period=2026-10&recheck=1", undefined, small);
      expect(second.status).toBe(200);
      expect(await second.json()).toMatchObject({ done: true, recheck: { done: true, checked: 16, missing: 0 } });
      expect((await getResult(env.DB, "2026-10", CH))!.document.totals.sessions).toBe(7);
    });
  });

  it.each(["2025", "2026-09", "2026-13", "2027", "2027-01", "../x"])("answers 400 for %j and creates nothing", async (period) => {
    const response = await call("POST", `/recap/recompute?period=${period}`);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: expect.any(String) });
    expect((await listPeriodRows(env.DB)).map((row) => row.periodId)).toEqual(["2026-10", "2026-11"]);
  });
  it("answers 409 busy while another run holds the lease, and does nothing", async () => {
    const release = await holdLock();
    const response = await call("POST", "/recap/recompute?period=2026-10&recheck=1");
    expect([response.status, await response.json()]).toEqual([409, { error: "busy" }]);
    expect((await getPeriodRow(env.DB, "2026-10"))!.computedAt).toBe(NOW);
    await release();
  });
  it("answers a failure of the recompute with a JSON 500 and the error's message, logs it, and frees the lease", async () => {
    const fetchVideoDetails = async (): Promise<StreamRecord[]> => { throw new Error("videos.list failed (500)"); };
    const response = await call("POST", "/recap/recompute?period=2026-10&recheck=1", undefined, { fetchVideoDetails });
    expect(response.status).toBe(500);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "videos.list failed (500)" });
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("videos.list failed (500)"));
    expect((await call("POST", "/recap/recompute?period=2026-10")).status).toBe(200); // the lease is free again
  });
});

describe("POST /recap/publish", () => {
  it("publishes only frozen periods", async () => {
    expect((await call("POST", "/recap/publish?period=2026-11")).status).toBe(409);
    const ok = await call("POST", "/recap/publish?period=2026-10");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Cache-Control")).toBe("no-store");
  });
  it("writes one rendered object per visible channel and the index, and answers what it wrote and removed", async () => {
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: ["records"] }, NOW);
    const response = await call("POST", "/recap/publish?period=2026-10");
    expect(await response.json()).toEqual({ written: 3, removed: 0 });
    expect(await allKeys()).toEqual([key("2026-10", CH), key("2026-10", CH2), key("2026-10", CH3), RECAP_INDEX_KEY]);
    expect((await readDoc("2026-10", CH)).records).toBeNull();
    expect((await readDoc("2026-10", CH2)).records).not.toBeNull();
    expect((await readIndex()).periods.map((p) => [p.id, p.channels.map((c) => c.id)])).toEqual([["2026-10", [CH, CH2, CH3]]]);
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBe(LATER);
  });
  it("publishes the same period again without moving its first publication time", async () => {
    await call("POST", "/recap/publish?period=2026-10", undefined, { now: () => NOW });
    const again = await call("POST", "/recap/publish?period=2026-10");
    expect([again.status, await again.json()]).toEqual([200, { written: 3, removed: 0 }]);
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBe(NOW);
  });
  it("answers 409 for an open period and writes nothing", async () => {
    const response = await call("POST", "/recap/publish?period=2026-11");
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: expect.stringContaining("not frozen") });
    expect(await allKeys()).toEqual([]);
  });
  it("answers 404 for a period that has no row, and writes nothing", async () => {
    for (const period of ["2027-01", "2026-12", "2026"]) {
      const response = await call("POST", `/recap/publish?period=${period}`);
      expect([period, response.status]).toEqual([period, 404]);
      expect(await response.json()).toEqual({ error: expect.stringContaining(period) });
    }
    expect(await allKeys()).toEqual([]);
    expect((await listPeriodRows(env.DB)).map((row) => row.periodId)).toEqual(["2026-10", "2026-11"]);
  });
  it("answers 409 busy while another run holds the lease, and writes nothing", async () => {
    const release = await holdLock();
    const response = await call("POST", "/recap/publish?period=2026-10");
    expect([response.status, await response.json()]).toEqual([409, { error: "busy" }]);
    expect(await allKeys()).toEqual([]);
    await release();
  });
  it("answers a published period with no stored rules with a logged 500, not a 409, and takes the publication back", async () => {
    await ensurePeriodRows(env.DB, [parsePeriodId("2026")]); // never computed, so it has no rules
    await setPublishedAt(env.DB, "2026", NOW);
    const response = await call("POST", "/recap/publish?period=2026-10");
    expect([response.status, await response.json()]).toEqual([500, { error: "recap period 2026 is published but has no stored rules" }]);
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("no stored rules"));
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBeNull();
    expect(await allKeys()).toEqual([]);
  });
});

describe("POST /recap/unpublish", () => {
  it("removes the period's objects and marks it unpublished, and answers what it removed", async () => {
    await call("POST", "/recap/publish?period=2026-10");
    const response = await call("POST", "/recap/unpublish?period=2026-10");
    expect([response.status, await response.json()]).toEqual([200, { removed: 3 }]);
    expect(await allKeys()).toEqual([RECAP_INDEX_KEY]);
    expect((await readIndex()).periods).toEqual([]);
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBeNull();
    expect(await getResult(env.DB, "2026-10", CH)).not.toBeNull(); // the results stay in D1
  });
  it("answers 200 with nothing removed for a period that was never published", async () => {
    const response = await call("POST", "/recap/unpublish?period=2026-11");
    expect([response.status, await response.json()]).toEqual([200, { removed: 0 }]);
  });
  it("answers 404 for a period that has no row, and removes nothing", async () => {
    await call("POST", "/recap/publish?period=2026-10");
    const response = await call("POST", "/recap/unpublish?period=2027-01");
    expect(response.status).toBe(404);
    expect(await allKeys()).toEqual([key("2026-10", CH), key("2026-10", CH2), key("2026-10", CH3), RECAP_INDEX_KEY]);
  });
  it("answers 409 busy while another run holds the lease, and removes nothing", async () => {
    await call("POST", "/recap/publish?period=2026-10");
    const release = await holdLock();
    const response = await call("POST", "/recap/unpublish?period=2026-10");
    expect([response.status, await response.json()]).toEqual([409, { error: "busy" }]);
    expect(await allKeys()).toHaveLength(4);
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBe(LATER);
    await release();
  });
});

describe("GET /recap/result", () => {
  type ResultBody = {
    period: Record<string, unknown>;
    results: { channelId: string; hold: boolean; hiddenCards: string[]; anomalies: string[]; document: RecapDocument }[];
  };

  it("reads unpublished results with hidden cards removed", async () => {
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: ["records"] }, NOW);
    const one = await (await call("GET", `/recap/result?period=2026-11&channel=${CH}`)).json<RecapDocument>();
    expect(one.records).toBeNull();
    const all = await (await call("GET", "/recap/result?period=2026-10")).json<{ results: { channelId: string }[] }>();
    expect(all.results.map((r) => r.channelId)).toEqual([CH, CH2, CH3]);
  });
  it("answers one channel's document as a public copy would be written: whole unless the channel hid cards", async () => {
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: ["records", "calendar"] }, NOW);
    const hidden = await (await call("GET", `/recap/result?period=2026-10&channel=${CH}`)).json<RecapDocument>();
    expect(hidden).toMatchObject({ records: null, calendar: null, summary: { longest: null } });
    expect(hidden.cards).not.toContain("records");
    expect((await getResult(env.DB, "2026-10", CH))!.document.records).not.toBeNull(); // D1 keeps the whole document
    const whole = await (await call("GET", `/recap/result?period=2026-10&channel=${CH2}`)).json<RecapDocument>();
    expect(whole).toEqual((await getResult(env.DB, "2026-10", CH2))!.document);
  });
  it("answers a period's results with the period row without its rules, and each channel's preferences", async () => {
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: ["records"] }, NOW);
    await savePrefs(env.DB, { channelId: CH2, hold: true, optedOut: false, hiddenCards: [] }, NOW);
    await replaceResults(env.DB, "2026-10", [{ channelId: CH3, document: sampleDocument({ period: OCT, state: "frozen" }, CH3), anomalies: ["oct-bad"] }], NOW, [CH3]);
    const response = await call("GET", "/recap/result?period=2026-10");
    expect(response.status).toBe(200);
    const body = await response.json<ResultBody>();
    expect(body.period).toEqual({
      periodId: "2026-10", kind: "month", state: "frozen", computedAt: NOW, frozenAt: NOW, publishedAt: null, recheckCursor: null, recheckedAt: null,
    });
    expect(body.results.map((r) => [r.channelId, r.hold, r.hiddenCards, r.anomalies])).toEqual([
      [CH, false, ["records"], []], [CH2, true, [], []], [CH3, false, [], ["oct-bad"]],
    ]);
    for (const result of body.results) expect(Object.keys(result).sort()).toEqual(["anomalies", "channelId", "document", "hiddenCards", "hold"]);
    expect(body.results.map((r) => r.document.channel.id)).toEqual([CH, CH2, CH3]);
    expect(body.results.map((r) => r.document.records === null)).toEqual([true, false, false]); // each document is rendered with its own channel's cards
  });
  it("lists the results in channel id order whatever order they were stored in", async () => {
    const nov = results(NOV, "open", [CH3, CH, CH2]);
    await replaceResults(env.DB, "2026-11", nov, NOW, "all");
    const body = await (await call("GET", "/recap/result?period=2026-11")).json<ResultBody>();
    expect(body.results.map((r) => r.channelId)).toEqual([CH, CH2, CH3]);
  });
  it("answers an empty list for a period that has a row and no results", async () => {
    await ensurePeriodRows(env.DB, [parsePeriodId("2026-12")]);
    const body = await (await call("GET", "/recap/result?period=2026-12")).json<ResultBody>();
    expect(body).toMatchObject({ period: { periodId: "2026-12", state: "open" }, results: [] });
  });
  it("answers 404 for a period that has no row", async () => {
    for (const path of ["/recap/result?period=2027-01", `/recap/result?period=2027-01&channel=${CH}`]) {
      const response = await call("GET", path);
      expect([path, response.status]).toEqual([path, 404]);
      expect(await response.json()).toEqual({ error: expect.stringContaining("2027-01") });
    }
  });
  it("answers 404 for a channel that has no stored result in the period", async () => {
    for (const channelId of [CH3, UNKNOWN]) {
      const response = await call("GET", `/recap/result?period=2026-11&channel=${channelId}`);
      expect([channelId, response.status]).toEqual([channelId, 404]);
      expect(await response.json()).toEqual({ error: expect.stringContaining(channelId) });
    }
  });
  it("does not take the lock", async () => {
    const release = await holdLock();
    expect((await call("GET", `/recap/result?period=2026-10&channel=${CH}`)).status).toBe(200);
    expect((await call("GET", "/recap/result?period=2026-10")).status).toBe(200);
    await release();
  });
});

describe("POST /recap/prefs", () => {
  /** The channel objects in R2, without the index. */
  const published = async () => (await allKeys()).filter((k) => k !== RECAP_INDEX_KEY).sort();

  it("saves the preferences and answers 200 with them, in the store's field names", async () => {
    const response = await call("POST", "/recap/prefs", { channelId: CH, hold: true, hiddenCards: ["records", "calendar"] });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, prefs: { channelId: CH, hold: true, optedOut: false, hiddenCards: ["records", "calendar"] } });
    expect(await getPrefs(env.DB, CH)).toEqual({ channelId: CH, hold: true, optedOut: false, hiddenCards: ["records", "calendar"] });
    expect(await env.DB.prepare("SELECT updated_at FROM recap_channel_prefs WHERE channel_id = ?1").bind(CH).first("updated_at")).toBe(LATER);
  });
  it("keeps the stored value of every field the body leaves out, and answers the merged preferences", async () => {
    await call("POST", "/recap/prefs", { channelId: CH, hold: true });
    const second = await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["records"] });
    expect((await second.json<{ prefs: unknown }>()).prefs).toEqual({ channelId: CH, hold: true, optedOut: false, hiddenCards: ["records"] });
    const third = await call("POST", "/recap/prefs", { channelId: CH, optOut: false });
    expect((await third.json<{ prefs: unknown }>()).prefs).toEqual({ channelId: CH, hold: true, optedOut: false, hiddenCards: ["records"] });
    const fourth = await call("POST", "/recap/prefs", { channelId: CH, hold: false, hiddenCards: [] });
    expect((await fourth.json<{ prefs: unknown }>()).prefs).toEqual({ channelId: CH, hold: false, optedOut: false, hiddenCards: [] });
    expect(await getPrefs(env.DB, CH2)).toEqual({ channelId: CH2, hold: false, optedOut: false, hiddenCards: [] }); // another channel is not touched
    expect(await prefsRows()).toBe(1);
  });
  it("leaves R2 alone while no period is published", async () => {
    await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["records"] });
    await call("POST", "/recap/prefs", { channelId: CH, hold: true });
    expect(await allKeys()).toEqual([]);
  });

  describe("opt-out", () => {
    it("opt-out removes public objects and stored results at once", async () => {
      await call("POST", "/recap/publish?period=2026-10");
      expect((await call("POST", "/recap/prefs", { channelId: CH, optOut: true })).status).toBe(200);
      expect(await env.DATA_PUBLIC.get(`streams/v1/recap/2026-10/channels/${CH}.json`)).toBeNull();
      expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
    });
    it("removes the channel in every period and from the index, and no other channel", async () => {
      await call("POST", "/recap/publish?period=2026-10");
      const response = await call("POST", "/recap/prefs", { channelId: CH, optOut: true });
      expect(await response.json()).toEqual({ ok: true, prefs: { channelId: CH, hold: false, optedOut: true, hiddenCards: [] } });
      expect(await getResult(env.DB, "2026-11", CH)).toBeNull();
      expect(await published()).toEqual([key("2026-10", CH2), key("2026-10", CH3)]);
      expect((await readIndex()).periods[0]!.channels.map((c) => c.id)).toEqual([CH2, CH3]);
      expect(await getResult(env.DB, "2026-10", CH2)).not.toBeNull();
    });
    it("also saves what the same request sets besides, and is still an opt-out", async () => {
      await call("POST", "/recap/publish?period=2026-10");
      const response = await call("POST", "/recap/prefs", { channelId: CH, optOut: true, hold: true, hiddenCards: ["records"] });
      expect(await response.json()).toEqual({ ok: true, prefs: { channelId: CH, hold: true, optedOut: true, hiddenCards: ["records"] } });
      expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
      expect(await env.DATA_PUBLIC.get(key("2026-10", CH))).toBeNull();
    });
    it("is not undone by a later request that leaves optOut out", async () => {
      await call("POST", "/recap/prefs", { channelId: CH, optOut: true });
      const later = await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["records"] });
      expect((await later.json<{ prefs: { optedOut: boolean } }>()).prefs.optedOut).toBe(true);
      expect((await getPrefs(env.DB, CH)).optedOut).toBe(true);
    });
    it("removes the channel again when a later request changes another preference of an opted-out channel", async () => {
      await call("POST", "/recap/publish?period=2026-10");
      await call("POST", "/recap/prefs", { channelId: CH, optOut: true });
      // what a failure halfway could have left, in a period that is not published: an object, and a stored result
      await env.DATA_PUBLIC.put(key("2026-11", CH), "{}");
      await replaceResults(env.DB, "2026-11", results(NOV, "open", [CH]), NOW, [CH]);
      expect((await call("POST", "/recap/prefs", { channelId: CH, hold: true })).status).toBe(200);
      expect(await env.DATA_PUBLIC.get(key("2026-11", CH))).toBeNull();
      expect(await getResult(env.DB, "2026-11", CH)).toBeNull();
    });
    it("is undone by optOut false, which brings back no recap until the period is recomputed", async () => {
      await call("POST", "/recap/publish?period=2026-10");
      await call("POST", "/recap/prefs", { channelId: CH, optOut: true });
      expect((await call("POST", "/recap/prefs", { channelId: CH, optOut: false })).status).toBe(200);
      expect((await call("GET", `/recap/result?period=2026-10&channel=${CH}`)).status).toBe(404);
      expect(await env.DATA_PUBLIC.get(key("2026-10", CH))).toBeNull();

      await call("POST", "/recap/recompute?period=2026-10");
      expect((await call("GET", `/recap/result?period=2026-10&channel=${CH}`)).status).toBe(200);
      expect((await readDoc("2026-10", CH)).channel.id).toBe(CH);
    });
  });

  describe("hold and hidden cards", () => {
    it("removes a held channel's public objects and keeps its results, and a release writes them again", async () => {
      await call("POST", "/recap/publish?period=2026-10");
      await call("POST", "/recap/prefs", { channelId: CH2, hold: true });
      expect(await published()).toEqual([key("2026-10", CH), key("2026-10", CH3)]);
      expect(await getResult(env.DB, "2026-10", CH2)).not.toBeNull();
      expect((await readIndex()).periods[0]!.channels.map((c) => c.id)).toEqual([CH, CH3]);

      await call("POST", "/recap/prefs", { channelId: CH2, hold: false });
      expect(await published()).toEqual([key("2026-10", CH), key("2026-10", CH2), key("2026-10", CH3)]);
      expect((await readIndex()).periods[0]!.channels.map((c) => c.id)).toEqual([CH, CH2, CH3]);
    });
    it("rewrites the channel's published objects without the hidden cards, and leaves D1 whole", async () => {
      await call("POST", "/recap/publish?period=2026-10");
      await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["records"] });
      const hidden = await readDoc("2026-10", CH);
      expect(hidden.records).toBeNull();
      expect(hidden.cards).not.toContain("records");
      expect((await readDoc("2026-10", CH2)).records).not.toBeNull();
      expect((await getResult(env.DB, "2026-10", CH))!.document.records).not.toBeNull();

      await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: [] });
      expect(await readDoc("2026-10", CH)).toEqual((await getResult(env.DB, "2026-10", CH))!.document);
    });
    it("writes a period that is not published to no one", async () => {
      await call("POST", "/recap/publish?period=2026-10");
      await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["records"] });
      expect(await published()).toEqual([key("2026-10", CH), key("2026-10", CH2), key("2026-10", CH3)]); // not 2026-11, which holds a result for CH
    });
  });

  describe("unknown channels and busy", () => {
    it("answers 404 for a channel that is well-formed and not tracked, and writes nothing", async () => {
      const response = await call("POST", "/recap/prefs", { channelId: UNKNOWN, hold: true });
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: expect.stringContaining(UNKNOWN) });
      expect(await prefsRows()).toBe(0);
      expect(await allKeys()).toEqual([]);
    });
    it("answers 409 busy while another run holds the lease, and saves nothing", async () => {
      const release = await holdLock();
      const response = await call("POST", "/recap/prefs", { channelId: CH, hold: true });
      expect([response.status, await response.json()]).toEqual([409, { error: "busy" }]);
      expect(await prefsRows()).toBe(0);
      await release();
    });
    it("answers 200 for a channel that is tracked but disabled", async () => {
      await env.DB.prepare("UPDATE channels SET enabled = 0 WHERE channel_id = ?1").bind(CH3).run();
      expect((await call("POST", "/recap/prefs", { channelId: CH3, hold: true })).status).toBe(200);
    });
  });

  describe("invalid bodies", () => {
    const ok = { channelId: CH };
    it.each([
      { name: "a hidden card that every recap has: cover", body: { ...ok, hiddenCards: ["cover"] } },
      { name: "a hidden card that every recap has: totals", body: { ...ok, hiddenCards: ["totals"] } },
      { name: "a hidden card that every recap has: summary", body: { ...ok, hiddenCards: ["summary"] } },
      { name: "a card that does not exist", body: { ...ok, hiddenCards: ["nope"] } },
      { name: "one bad card among good ones", body: { ...ok, hiddenCards: ["records", "cover"] } },
      { name: "hiddenCards that is not a list", body: { ...ok, hiddenCards: "records" } },
      { name: "a card that is not text", body: { ...ok, hiddenCards: [1] } },
      { name: "hold that is not a boolean", body: { ...ok, hold: "yes" } },
      { name: "optOut that is not a boolean", body: { ...ok, optOut: 1 } },
      { name: "no field to set", body: ok },
      { name: "fields that are all null", body: { ...ok, hold: null } },
      { name: "the store's name for optOut", body: { ...ok, optedOut: true } },
      { name: "an unknown field next to a good one", body: { ...ok, hold: true, extra: 1 } },
      { name: "no channel", body: { hold: true } },
      { name: "a channel that is not text", body: { channelId: 5, hold: true } },
      { name: "a list", body: [] },
      { name: "null", body: null },
      { name: "a string", body: "hold" },
    ])("answers 400 for $name, and saves nothing", async ({ body }) => {
      await call("POST", "/recap/publish?period=2026-10");
      const before = await allKeys();
      const response = await call("POST", "/recap/prefs", body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: expect.any(String) });
      expect(await prefsRows()).toBe(0);
      expect(await allKeys()).toEqual(before);
    });
    it.each([
      { name: "text that is not JSON", body: "{channelId:" },
      { name: "an empty body", body: "" },
    ])("answers 400 for $name", async ({ body }) => {
      expect((await callRaw("POST", "/recap/prefs", body)).status).toBe(400);
    });
    it("answers 400 for a request with no body at all", async () => {
      expect((await callRaw("POST", "/recap/prefs")).status).toBe(400);
    });
    it("answers 400 for bytes that are not UTF-8", async () => {
      const bytes = new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]);
      const request = new Request("https://worker.example/recap/prefs", { method: "POST", body: bytes });
      expect((await handleRecapRequest(request, env, deps())).status).toBe(400);
    });
    it("takes a body of 8 KB, and refuses one byte more", async () => {
      const json = JSON.stringify({ channelId: CH, hold: true });
      const exact = json + " ".repeat(8192 - json.length);
      expect((await callRaw("POST", "/recap/prefs", exact)).status).toBe(200);
      const tooLarge = await callRaw("POST", "/recap/prefs", `${exact} `);
      expect(tooLarge.status).toBe(400);
      expect(await tooLarge.json()).toEqual({ error: expect.stringContaining("8 KB") });
    });
  });

  describe("the lock and the order of writes", () => {
    beforeEach(async () => {
      await call("POST", "/recap/publish?period=2026-10");
    });

    it.each([
      { route: "prefs", first: () => call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["records"] }) },
      { route: "opt-out", first: () => call("POST", "/recap/prefs", { channelId: CH, optOut: true }) },
      { route: "publish", first: () => call("POST", "/recap/publish?period=2026-10") },
      { route: "unpublish", first: () => call("POST", "/recap/unpublish?period=2026-10") },
    ])("the $route route holds the lock while it writes to R2", async ({ first }) => {
      const other = () => call("POST", "/recap/prefs", { channelId: CH2, hold: true });
      const [response, intruder] = await overlap(first, other);
      expect(response.status).toBe(200);
      expect([intruder.status, await intruder.json()]).toEqual([409, { error: "busy" }]);
      expect((await getPrefs(env.DB, CH2)).hold).toBe(false); // the intruder saved nothing
      expect((await call("POST", "/recap/prefs", { channelId: CH2, hold: true })).status).toBe(200); // and the lease is free now
    });

    it("saves the preferences before it writes R2, so that a failed write is repaired by sending the same request again", async () => {
      vi.spyOn(env.DATA_PUBLIC, "put").mockRejectedValueOnce(new Error("R2 is down"));
      const failed = await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["records"] });
      expect(failed.status).toBe(500);
      expect(await failed.json()).toEqual({ error: "R2 is down" });
      expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("R2 is down"));
      expect((await getPrefs(env.DB, CH)).hiddenCards).toEqual(["records"]); // saved first
      expect((await readDoc("2026-10", CH)).records).not.toBeNull(); // R2 is still behind

      const retry = await call("POST", "/recap/prefs", { channelId: CH, hiddenCards: ["records"] }); // nothing changes in the preferences, and R2 is brought up to date
      expect(retry.status).toBe(200);
      expect((await readDoc("2026-10", CH)).records).toBeNull();
    });
    it("repairs an opt-out whose removal failed the same way", async () => {
      vi.spyOn(env.DATA_PUBLIC, "delete").mockRejectedValueOnce(new Error("R2 is down"));
      expect((await call("POST", "/recap/prefs", { channelId: CH, optOut: true })).status).toBe(500);
      expect((await getPrefs(env.DB, CH)).optedOut).toBe(true);
      expect(await env.DATA_PUBLIC.get(key("2026-10", CH))).not.toBeNull(); // still public

      expect((await call("POST", "/recap/prefs", { channelId: CH, optOut: true })).status).toBe(200);
      expect(await env.DATA_PUBLIC.get(key("2026-10", CH))).toBeNull();
    });
  });
});

describe("an overrides seed that does not parse", () => {
  /** A seed the file's schema refuses: it has a key the file does not have. */
  const BAD_SEED = { excludeVideos: [], forceKind: {}, channels: {}, extra: 1 };

  /**
   * The Worker's own deps for `seed`, with the clock and the network of the other tests. Assigning the three stubs
   * keeps the overrides as the Worker builds them; a spread would read them.
   */
  const workerDeps = (seed: unknown): RecapDeps => {
    const { fetchRoster, fetchVideoDetails, now } = deps();
    return Object.assign(recapDepsFrom(env, seed), { fetchRoster, fetchVideoDetails, now });
  };
  const callWith = (withDeps: RecapDeps, method: string, path: string, body?: unknown): Promise<Response> =>
    handleRecapRequest(new Request(`https://worker.example${path}`, body === undefined ? { method } : { method, body: JSON.stringify(body) }), env, withDeps);

  it("is read when the overrides are first needed, and not before; a good seed is parsed once", () => {
    const bad = recapDepsFrom(env, BAD_SEED);
    expect(() => bad.overrides).toThrow(/extra/);
    expect(() => bad.overrides).toThrow(/extra/); // and it is still refused the next time

    const good = recapDepsFrom(env, { excludeVideos: ["oct-6"], forceKind: {}, channels: {} });
    expect(good.overrides.excludeVideos.has("oct-6")).toBe(true);
    expect(good.overrides).toBe(good.overrides);
  });

  it("leaves hold, publish, unpublish and the results working", async () => {
    const bad = workerDeps(BAD_SEED);
    expect(await (await callWith(bad, "POST", "/recap/publish?period=2026-10")).json()).toEqual({ written: 3, removed: 0 });

    const held = await callWith(bad, "POST", "/recap/prefs", { channelId: CH2, hold: true });
    expect([held.status, await held.json()]).toEqual([200, { ok: true, prefs: { channelId: CH2, hold: true, optedOut: false, hiddenCards: [] } }]);
    expect(await env.DATA_PUBLIC.get(key("2026-10", CH2))).toBeNull();
    expect((await readIndex()).periods[0]!.channels.map((c) => c.id)).toEqual([CH, CH3]);

    const one = await callWith(bad, "GET", `/recap/result?period=2026-10&channel=${CH}`);
    expect([one.status, (await one.json<RecapDocument>()).channel.id]).toEqual([200, CH]);
    const all = await callWith(bad, "GET", "/recap/result?period=2026-10");
    expect([all.status, (await all.json<{ results: { channelId: string }[] }>()).results.map((r) => r.channelId)]).toEqual([200, [CH, CH2, CH3]]);

    const unpublished = await callWith(bad, "POST", "/recap/unpublish?period=2026-10");
    expect([unpublished.status, await unpublished.json()]).toEqual([200, { removed: 2 }]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("still opts a channel out, which removes its results and its public objects", async () => {
    const bad = workerDeps(BAD_SEED);
    await callWith(bad, "POST", "/recap/publish?period=2026-10");
    const response = await callWith(bad, "POST", "/recap/prefs", { channelId: CH, optOut: true });
    expect([response.status, await response.json()]).toEqual([200, { ok: true, prefs: { channelId: CH, hold: false, optedOut: true, hiddenCards: [] } }]);
    expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
    expect(await getResult(env.DB, "2026-11", CH)).toBeNull();
    expect(await env.DATA_PUBLIC.get(key("2026-10", CH))).toBeNull();
    expect((await readIndex()).periods[0]!.channels.map((c) => c.id)).toEqual([CH2, CH3]);
    expect(await getResult(env.DB, "2026-10", CH2)).not.toBeNull(); // the other channels keep theirs
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("fails a run with a JSON 500 that names the bad key, logs it, freezes nothing, and frees the lease", async () => {
    const bad = workerDeps(BAD_SEED);
    const response = await callWith(bad, "POST", "/recap/run");
    expect(response.status).toBe(500);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toMatch(/^application\/json/);
    expect(await response.json()).toEqual({ error: expect.stringContaining("extra") });
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("extra"));
    expect((await getPeriodRow(env.DB, "2026-11"))!.state).toBe("open"); // it was due to freeze, and the next run will freeze it
    expect((await callWith(bad, "POST", "/recap/prefs", { channelId: CH, hold: true })).status).toBe(200); // the lease is free
  });

  it("fails a recompute the same way, and keeps the stored results", async () => {
    const bad = workerDeps(BAD_SEED);
    const response = await callWith(bad, "POST", "/recap/recompute?period=2026-10");
    expect(response.status).toBe(500);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toMatch(/^application\/json/);
    expect(await response.json()).toEqual({ error: expect.stringContaining("extra") });
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("extra"));
    expect((await getResult(env.DB, "2026-10", CH))!.computedAt).toBe(NOW);
    expect((await callWith(bad, "POST", "/recap/prefs", { channelId: CH, hold: true })).status).toBe(200); // the lease is free
  });

  it("rejects the daily run, which the cron hands to waitUntil, and frees the lease", async () => {
    await expect(runRecapJob(env, workerDeps(BAD_SEED))).rejects.toThrow(/extra/);
    await (await holdLock())(); // holdLock throws when the run kept the lease
  });

  it("uses the seed it is given when a recompute does need the overrides", async () => {
    const seeded = workerDeps({ excludeVideos: ["oct-6"], forceKind: {}, channels: {} });
    expect((await callWith(seeded, "POST", "/recap/recompute?period=2026-10")).status).toBe(200);
    expect((await getResult(env.DB, "2026-10", CH))!.document.totals.sessions).toBe(5); // six without the override
  });
});

describe("a failure the routes do not expect", () => {
  it("answers a JSON 500 with no-store, logs the message and the path, and never the token", async () => {
    vi.spyOn(env.DB, "prepare").mockImplementation(() => { throw new Error("D1 is down"); });
    const response = await worker.fetch(
      new Request("https://worker.example/recap/result?period=2026-10", { headers: { "X-Trigger-Token": "test-token" } }), adminEnv,
    );
    expect(response.status).toBe(500);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "D1 is down" });
    expect(consoleError).toHaveBeenCalledOnce();
    const logged = String(consoleError.mock.calls[0]![0]);
    expect(JSON.parse(logged)).toMatchObject({ error: "D1 is down", path: "/recap/result" });
    expect(logged).not.toContain("test-token");
  });
  it("does not log a failure the operator caused", async () => {
    await call("POST", "/recap/publish?period=nope");
    await call("POST", "/recap/publish?period=2027-01");
    await call("POST", "/recap/publish?period=2026-11");
    await call("POST", "/recap/prefs", { channelId: CH });
    expect(consoleError).not.toHaveBeenCalled();
  });
});
