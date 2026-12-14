import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { upsertChannelId, upsertStream, upsertStreamsBatch } from "../src/db";
import worker from "../src/index";
import { deleteRecapObjects, listRecapKeys, RECAP_INDEX_KEY, SNAPSHOT_KEY, writeSnapshot } from "../src/r2";
import { RECAP_SCHEDULE, type RecapSchedule } from "../src/recap/config";
import { computePeriods, RecapLeaseLostError, recomputePeriod, runRecapJob, withRecapLock, type RecapDeps } from "../src/recap/job";
import { EMPTY_OVERRIDES, parseRecapOverrides } from "../src/recap/overrides";
import { parsePeriodId, RecapInputError } from "../src/recap/period";
import { publishPeriod, syncChannelPublication } from "../src/recap/publish";
import { ensurePeriodRows, getPeriodRow, getResult, listPeriodRows, listRecapNames, listResults, savePrefs } from "../src/recap/store";
import type { Period, PeriodTarget, RecapDocument, RecapIndex } from "../src/recap/types";
import { acquireTwitchLease, releaseTwitchLease } from "../src/twitch-db";
import { addDays } from "../src/time";
import type { Snapshot, StreamRecord } from "../src/types";
import type { TwVtuber } from "../src/twvtuber";
import { CH, CH2, LATER, NOW, tpe, video } from "./recap-helpers";

/** A run before any period is due to freeze, and the first run at which 2026-10 is: 72 hours after it ended. */
const BEFORE_FREEZE = "2026-11-02T00:00:00.000Z";
const FREEZE_DUE = "2026-11-03T16:00:00.000Z";
const OCT_OBJECT = `streams/v1/recap/2026-10/channels/${CH}.json`;
const RECAP_PREFIX = "streams/v1/recap/";

/** An ended YouTube stream of `channelId` on `date`, from 21:00 to 23:00 Taipei time. */
const stream = (id: string, date: string, channelId = CH): StreamRecord => ({
  videoId: id, channelId, status: "ended", title: "雜談", thumbnailUrl: null, scheduledStart: null,
  actualStart: new Date(tpe(`${date} 21:00`)).toISOString(), actualEnd: new Date(tpe(`${date} 23:00`)).toISOString(), concurrentViewers: null,
});
const octStream = stream("oct-1", "2026-10-01");
/** A session on 10-20, 20:00 to 22:00, written the way YouTube writes timestamps. */
const lateStream: StreamRecord = { ...octStream, videoId: "oct-late", actualStart: "2026-10-20T12:00:00Z", actualEnd: "2026-10-20T14:00:00Z" };

const vtuber = (youtubeId: string | null, name: string): TwVtuber => ({
  id: "1", name, youtube_id: youtubeId, group_name: null, nationality: null, youtube_subs: null, img_url: null, debut_date: null, graduate_date: null,
});

/** The shipped schedule with no early year, so that a year is counted whole. A test that counts one to a cutoff sets its own. */
const NO_EARLY_YEARS: RecapSchedule = { ...RECAP_SCHEDULE, earlyYears: {} };

const deps = (over: Partial<RecapDeps> = {}): RecapDeps => ({
  fetchRoster: async () => [vtuber(CH, "澪Rei")],
  fetchVideoDetails: async (ids) => ids.map(video),
  now: () => NOW,
  overrides: EMPTY_OVERRIDES,
  schedule: NO_EARLY_YEARS,
  ...over,
});

let consoleLog: MockInstance<typeof console.log>;
/** The lines the runs logged, parsed. */
const logged = () => consoleLog.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown);

beforeEach(async () => {
  // Every run logs one line.
  consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});
  // Children before parents: foreign keys are enforced, and streams and milestones do not cascade.
  await env.DB.exec(
    "DELETE FROM recap_results; DELETE FROM recap_channel_prefs; DELETE FROM recap_names; DELETE FROM recap_dirty; DELETE FROM recap_periods; "
    + "DELETE FROM twitch_stream_changes; DELETE FROM twitch_streams; DELETE FROM twitch_inbox; DELETE FROM twitch_state; DELETE FROM twitch_accounts; "
    + "DELETE FROM streams; DELETE FROM milestones; DELETE FROM channels;",
  );
  await deleteRecapObjects(env.DATA_PUBLIC, await listRecapKeys(env.DATA_PUBLIC, RECAP_PREFIX));
  await env.DATA_PUBLIC.delete(SNAPSHOT_KEY);
  await upsertChannelId(env.DB, CH, NOW);
  const days = [1, 2, 3, 4, 5, 6].map((d) => String(d).padStart(2, "0"));
  await upsertStreamsBatch(env.DB, days.flatMap((d) => [stream(`oct-${Number(d)}`, `2026-10-${d}`), stream(`nov-${Number(d)}`, `2026-11-${d}`)]), NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("runRecapJob", () => {
  it("computes open periods into D1 and leaves R2 alone", async () => {
    const report = await runRecapJob(env, deps({ now: () => BEFORE_FREEZE }));
    expect(report).toMatchObject({ busy: false, namesUpdated: true });
    expect(report.periods.map((p) => [p.id, p.state, p.action])).toEqual([["2026", "open", "computed"], ["2026-10", "open", "computed"], ["2026-11", "open", "computed"]]);
    expect(report.periods.map((p) => [p.channels, p.published])).toEqual([[1, false], [1, false], [1, false]]);
    expect((await getResult(env.DB, "2026-10", CH))!.document.channel.displayName).toBe("澪Rei");
    expect(await listRecapKeys(env.DATA_PUBLIC, RECAP_PREFIX)).toEqual([]);
  });
  it("freezes 72 hours after the period ends, after the recheck", async () => {
    const asked: string[] = [];
    const report = await runRecapJob(env, deps({ now: () => FREEZE_DUE, fetchVideoDetails: async (ids) => { asked.push(...ids); return ids.map(video); } }));
    expect(report.periods.find((p) => p.id === "2026-10")).toMatchObject({ state: "frozen", action: "frozen", published: false });
    expect(asked).toContain("oct-1");
    expect((await getResult(env.DB, "2026-10", CH))!.document.period.state).toBe("frozen");
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "frozen", frozenAt: FREEZE_DUE, computedAt: FREEZE_DUE });
  });
  it("judges a year's archetype up to the day of the run, in Taipei time", async () => {
    // 15 sessions from January make the year eligible: 27 sessions over more than 56 days
    await upsertStreamsBatch(env.DB, Array.from({ length: 15 }, (_, i) => stream(`early-${i}`, addDays("2026-01-05", 14 * i))), NOW);
    await runRecapJob(env, deps({ now: () => "2026-11-02T20:40:00.000Z" })); // 2026-11-03 04:40 in Taipei
    expect((await getResult(env.DB, "2026", CH))!.document.archetype).toMatchObject({ window: { from: "2026-01-05", to: "2026-11-03" } });
  });
  it("does not freeze a period one millisecond before the 72 hours are up", async () => {
    const fetchVideoDetails = vi.fn(async (ids: string[]) => ids.map(video));
    const report = await runRecapJob(env, deps({ now: () => "2026-11-03T15:59:59.999Z", fetchVideoDetails }));
    expect(report.periods.find((p) => p.id === "2026-10")).toMatchObject({ state: "open", action: "computed" });
    expect(fetchVideoDetails).not.toHaveBeenCalled();
  });
  it("never recomputes a frozen period", async () => {
    await runRecapJob(env, deps({ now: () => FREEZE_DUE }));
    await upsertStream(env.DB, { ...octStream, videoId: "oct-late", actualStart: "2026-10-20T12:00:00Z", actualEnd: "2026-10-20T14:00:00Z" }, NOW);
    const report = await runRecapJob(env, deps({ now: () => "2026-11-04T20:40:00.000Z" }));
    expect(report.periods.map((p) => p.id)).toEqual(["2026", "2026-11"]); // the frozen month is not in the report
    expect((await getResult(env.DB, "2026-10", CH))!.document.totals.sessions).toBe(6);
  });
  it("auto-publishes months from autoPublishMonthsFrom", async () => {
    const report = await runRecapJob(env, deps({ now: () => FREEZE_DUE, schedule: { ...NO_EARLY_YEARS, autoPublishMonthsFrom: "2026-10" } }));
    expect(report.periods.find((p) => p.id === "2026-10")).toMatchObject({ state: "frozen", published: true });
    expect(await env.DATA_PUBLIC.get(`streams/v1/recap/2026-10/channels/${CH}.json`)).not.toBeNull();
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBe(FREEZE_DUE);
  });
  it.each([
    { name: "a month before autoPublishMonthsFrom", schedule: NO_EARLY_YEARS },
    { name: "a run with autoPublishMonthsFrom null", schedule: { ...NO_EARLY_YEARS, autoPublishMonthsFrom: null } },
  ])("publishes nothing for $name", async ({ schedule }) => {
    const report = await runRecapJob(env, deps({ now: () => FREEZE_DUE, schedule }));
    expect(report.periods.find((p) => p.id === "2026-10")).toMatchObject({ state: "frozen", published: false });
    expect(await listRecapKeys(env.DATA_PUBLIC, RECAP_PREFIX)).toEqual([]);
  });
  it("publishes months by themselves and never a year, even one that is past autoPublishMonthsFrom as a string", async () => {
    // 2027-01-04 04:40 Taipei: the year 2026 and the months 2026-10 to 2026-12 all freeze in this run. "2026" > "2025-01".
    await upsertStream(env.DB, { ...octStream, videoId: "dec-1", actualStart: "2026-12-10T13:00:00Z", actualEnd: "2026-12-10T15:00:00Z" }, NOW);
    const report = await runRecapJob(env, deps({ now: () => "2027-01-03T20:40:00.000Z", schedule: { ...NO_EARLY_YEARS, autoPublishMonthsFrom: "2025-01" } }));
    expect(report.periods.filter((p) => p.state === "frozen").map((p) => [p.id, p.published])).toEqual([["2026", false], ["2026-10", true], ["2026-11", true], ["2026-12", true]]);
    expect((await listRecapKeys(env.DATA_PUBLIC, `${RECAP_PREFIX}2026/`))).toEqual([]);
    expect((await getPeriodRow(env.DB, "2026"))!.publishedAt).toBeNull();
  });
  it("logs a failed automatic publish with its period and the remedy, and goes on to publish the next month (R23)", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const put = env.DATA_PUBLIC.put.bind(env.DATA_PUBLIC);
    vi.spyOn(env.DATA_PUBLIC, "put").mockImplementation(async (name, value, options) => {
      if (name.startsWith(`${RECAP_PREFIX}2026-10/`)) throw new Error("R2 is down");
      return put(name, value, options);
    });
    // 2026-12-04 08:00 Taipei: 2026-10 and 2026-11 both freeze in this run, and both publish when they freeze.
    const now = "2026-12-04T00:00:00.000Z";
    const report = await runRecapJob(env, deps({ now: () => now, schedule: { ...NO_EARLY_YEARS, autoPublishMonthsFrom: "2026-10" } }));
    expect(report.periods.filter((p) => p.state === "frozen").map((p) => [p.id, p.published, p.error])).toEqual([
      ["2026-10", false, "R2 is down"], ["2026-11", true, undefined],
    ]);
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("POST /recap/publish?period=2026-10"));
    expect(JSON.parse(String(consoleError.mock.calls[0]![0]))).toMatchObject({ period: "2026-10", error: "R2 is down" });
    expect(logged()).toEqual([expect.objectContaining({ periods: expect.arrayContaining([expect.objectContaining({ id: "2026-10", error: "R2 is down" })]) })]);
    // The month stays frozen and unpublished, with nothing public, and no later run retries it: the operator publishes it.
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "frozen", publishedAt: null });
    expect(await getPeriodRow(env.DB, "2026-11")).toMatchObject({ state: "frozen", publishedAt: now });
    expect(await listRecapKeys(env.DATA_PUBLIC, RECAP_PREFIX)).toEqual([`${RECAP_PREFIX}2026-11/channels/${CH}.json`, `${RECAP_PREFIX}index.json`]);
  });
  it("a failing recheck keeps the period open and tombstones nothing (Review Focus 4)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const report = await runRecapJob(env, deps({ now: () => FREEZE_DUE, fetchVideoDetails: async () => { throw new Error("videos.list failed (403)"); } }));
    expect(report.periods.find((p) => p.id === "2026-10")).toMatchObject({ state: "open", action: "rechecking", error: expect.stringContaining("403") });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM streams WHERE availability='unavailable'").first("n")).toBe(0);
    expect((await getPeriodRow(env.DB, "2026-10"))!.state).toBe("open");
    expect((await getResult(env.DB, "2026-10", CH))!.document.period.state).toBe("open"); // still computed, as open
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("2026-10"));
  });
  it("stops asking YouTube for the rest of the run after a recheck fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchVideoDetails = vi.fn(async (_ids: string[]): Promise<StreamRecord[]> => { throw new Error("videos.list failed (403)"); });
    const report = await runRecapJob(env, deps({ now: () => "2026-12-04T00:00:00.000Z", fetchVideoDetails }));
    expect(report.periods.map((p) => [p.id, p.state, p.action])).toEqual([
      ["2026", "open", "computed"], ["2026-10", "open", "rechecking"], ["2026-11", "open", "rechecking"], ["2026-12", "open", "computed"],
    ]);
    expect(report.periods[1]).toMatchObject({ error: expect.stringContaining("403") });
    expect(report.periods[2]).toMatchObject({ recheck: { done: false, checked: 0, missing: 0 } });
    expect(report.periods[2]!.error).toBeUndefined();
    expect(fetchVideoDetails).toHaveBeenCalledTimes(1);
  });
  it("leaves a video the recheck finds gone out of the frozen recap", async () => {
    await runRecapJob(env, deps({ now: () => FREEZE_DUE, fetchVideoDetails: async (ids) => ids.filter((id) => id !== "oct-3").map(video) }));
    expect((await getResult(env.DB, "2026-10", CH))!.document.totals.sessions).toBe(5);
    expect(await env.DB.prepare("SELECT availability FROM streams WHERE video_id = 'oct-3'").first("availability")).toBe("unavailable");
  });

  describe("the recheck budget", () => {
    /** 60 more October videos, so 2026-10 has 66 ids to recheck: these and oct-1 to oct-6. nov-1 starts a session of its own. */
    const bulk = Array.from({ length: 60 }, (_, i) => stream(`bulk-${String(i).padStart(2, "0")}`, "2026-10-15"));
    const sorted = [...bulk.map((s) => s.videoId), "oct-1", "oct-2", "oct-3", "oct-4", "oct-5", "oct-6"];

    it("keeps a period open until its recheck has covered it, and the next run resumes from the cursor", async () => {
      await upsertStreamsBatch(env.DB, bulk, NOW);
      const asked: string[][] = [];
      const small = (now: string) => deps({
        now: () => now, schedule: { ...NO_EARLY_YEARS, recheckMaxCallsPerRun: 1 },
        fetchVideoDetails: async (ids) => { asked.push(ids); return ids.map(video); },
      });

      const first = await runRecapJob(env, small(FREEZE_DUE));
      expect(first.periods.find((p) => p.id === "2026-10")).toMatchObject({ state: "open", action: "rechecking", recheck: { done: false, checked: 50, missing: 0 } });
      expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "open", recheckCursor: "bulk-49", recheckedAt: null });

      const second = await runRecapJob(env, small("2026-11-04T20:40:00.000Z"));
      expect(second.periods.find((p) => p.id === "2026-10")).toMatchObject({ state: "frozen", action: "frozen", recheck: { done: true, checked: 16, missing: 0 } });
      expect(asked.map((ids) => ids.length)).toEqual([50, 16]);
      expect(asked.flat()).toEqual(sorted); // every id was asked once, in order
      expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "frozen", recheckCursor: null, recheckedAt: "2026-11-04T20:40:00.000Z" });
    });
    it("shares one budget between the periods that are due, in period order", async () => {
      const fetchVideoDetails = vi.fn(async (ids: string[]) => ids.map(video));
      // 2026-12-04 08:00 Taipei: 2026-10 and 2026-11 are both due
      const report = await runRecapJob(env, deps({ now: () => "2026-12-04T00:00:00.000Z", fetchVideoDetails, schedule: { ...NO_EARLY_YEARS, recheckMaxCallsPerRun: 1 } }));
      expect(report.periods.map((p) => [p.id, p.state, p.action])).toEqual([
        ["2026", "open", "computed"], ["2026-10", "frozen", "frozen"], ["2026-11", "open", "rechecking"], ["2026-12", "open", "computed"],
      ]);
      expect(report.periods[1]!.recheck).toEqual({ done: true, checked: 6, missing: 0 });
      expect(report.periods[2]!.recheck).toEqual({ done: false, checked: 0, missing: 0 });
      expect(fetchVideoDetails).toHaveBeenCalledTimes(1);
    });
  });

  describe("an early year", () => {
    const EARLY_YEAR: RecapSchedule = { ...RECAP_SCHEDULE, earlyYears: { "2026": "2026-11-30" } };

    // The setup's twelve sessions, the first six days of October and of November, are inside the cutoff, and a year
    // shows its calendar from ten sessions. These two are added: one on 11/29, inside it, and one on 12/05, after it.
    // The default stub answers every id the recheck of the due months asks about. One it left out would be marked taken
    // down, and would empty a month and the year for a reason that has nothing to do with the cutoff.
    beforeEach(async () => {
      await upsertStreamsBatch(env.DB, [
        { ...octStream, videoId: "nov-29", actualStart: "2026-11-29T12:00:00Z", actualEnd: "2026-11-29T14:00:00Z" },
        { ...octStream, videoId: "dec-5", actualStart: "2026-12-05T12:00:00Z", actualEnd: "2026-12-05T14:00:00Z" },
      ], NOW);
    });

    it("counts an open year that may publish early to its cutoff, and leaves it open and unrechecked (Review Focus 1)", async () => {
      // 2026-12-14 12:00 Taipei: 2026-11 ended more than 72 hours ago, so it is due. The year's real end is not.
      const report = await runRecapJob(env, deps({ now: () => "2026-12-14T04:00:00.000Z", schedule: EARLY_YEAR }));
      expect(report.periods.find((p) => p.id === "2026")).toMatchObject({ state: "open", action: "computed" });
      expect(await getPeriodRow(env.DB, "2026")).toMatchObject({ state: "open", recheckCursor: null, recheckedAt: null });
      const { document } = (await getResult(env.DB, "2026", CH))!;
      expect(document).toMatchObject({ period: { to: "2026-11-30", state: "open" }, totals: { sessions: 13 } });
      expect(document.calendar?.dayMinutes).toHaveLength(334);
    });
    it("freezes an early year at the real end of the year and computes it whole", async () => {
      // 2027-01-04 00:00 Taipei: 72 hours after 2026-12-31 ended.
      const report = await runRecapJob(env, deps({ now: () => "2027-01-03T16:00:00.000Z", schedule: EARLY_YEAR }));
      expect(report.periods.find((p) => p.id === "2026")).toMatchObject({ state: "frozen", action: "frozen" });
      const { document } = (await getResult(env.DB, "2026", CH))!;
      expect(document).toMatchObject({ period: { to: "2026-12-31", state: "frozen" }, totals: { sessions: 14 } });
    });

    describe("once it is published", () => {
      /** 2026-12-14 12:00 Taipei: the run freezes 2026-10 and 2026-11 and counts the year to 11/30, which is then published. */
      const RELEASED = "2026-12-14T04:00:00.000Z";
      const YEAR_OBJECT = `${RECAP_PREFIX}2026/channels/${CH}.json`;
      const readText = async (key: string) => (await env.DATA_PUBLIC.get(key))!.text();
      const readIndex = async () => (await env.DATA_PUBLIC.get(RECAP_INDEX_KEY))!.json<RecapIndex>();

      beforeEach(async () => {
        await runRecapJob(env, deps({ now: () => RELEASED, schedule: EARLY_YEAR }));
        await publishPeriod(env, "2026", RELEASED);
      });

      it("leaves a published early year as it was published, and lists no channel that joined after it", async () => {
        const row = await getPeriodRow(env.DB, "2026");
        const results = await listResults(env.DB, "2026");
        const listed = async () => (await readIndex()).periods.find((p) => p.id === "2026")!.channels;
        const published = await listed();

        // A channel that joins after the release, with a session before the cutoff.
        await upsertChannelId(env.DB, CH2, NOW);
        await upsertStreamsBatch(env.DB, [stream("two-1", "2026-11-10", CH2)], NOW);
        const report = await runRecapJob(env, deps({ now: () => "2026-12-15T04:00:00.000Z", schedule: EARLY_YEAR }));
        expect(await getResult(env.DB, "2026", CH2)).toBeNull();
        expect(report.periods.find((p) => p.id === "2026")).toEqual({ id: "2026", state: "open", action: "kept", channels: 0, published: false });
        expect(await listResults(env.DB, "2026")).toEqual(results);
        expect(await getPeriodRow(env.DB, "2026")).toEqual(row); // its rules, and when it was computed

        // Another channel's preference change rewrites the index from D1, and the year still lists the channels it was published with.
        const changed = "2026-12-16T04:00:00.000Z";
        await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: ["calendar"] }, changed);
        await syncChannelPublication(env, CH, changed);
        expect((await readIndex()).generated_at).toBe(changed);
        expect(await listed()).toEqual(published);
      });
      it("keeps a published early year as it was published while its January recheck is unfinished", async () => {
        const row = await getPeriodRow(env.DB, "2026");
        const results = await listResults(env.DB, "2026");

        // A channel that joins after the release, with a session before the cutoff.
        await upsertChannelId(env.DB, CH2, NOW);
        await upsertStreamsBatch(env.DB, [stream("two-1", "2026-11-10", CH2)], NOW);
        // 2027-01-04 00:00 Taipei: the year is due, but with no call to spend its recheck covers none of its ids, so it stays open.
        const report = await runRecapJob(env, deps({ now: () => "2027-01-03T16:00:00.000Z", schedule: { ...EARLY_YEAR, recheckMaxCallsPerRun: 0 } }));
        expect(report.periods.find((p) => p.id === "2026")).toEqual({
          id: "2026", state: "open", action: "rechecking", channels: 0, published: false, recheck: { done: false, checked: 0, missing: 0 },
        });
        expect(await getResult(env.DB, "2026", CH2)).toBeNull();
        expect(await listResults(env.DB, "2026")).toEqual(results);
        expect(await getPeriodRow(env.DB, "2026")).toEqual(row); // its rules, and when it was computed
      });
      it("keeps a published early year's public copy and index as they are when it freezes", async () => {
        const object = await readText(YEAR_OBJECT);
        const index = await readText(RECAP_INDEX_KEY);
        // 2027-01-04 00:00 Taipei: 72 hours after 2026-12-31 ended. The stub answers every id, so the year's recheck finishes in this run.
        const frozen = "2027-01-03T16:00:00.000Z";
        const report = await runRecapJob(env, deps({ now: () => frozen, schedule: EARLY_YEAR }));
        expect(report.periods.find((p) => p.id === "2026")).toMatchObject({ state: "frozen", action: "frozen", published: false, recheck: { done: true } });
        expect(await getPeriodRow(env.DB, "2026")).toMatchObject({ state: "frozen", frozenAt: frozen, publishedAt: RELEASED });
        expect((await getResult(env.DB, "2026", CH))!.document.period).toMatchObject({ to: "2026-12-31", state: "frozen" });
        // A year is not published when it freezes: its public copy and the index stay at 11/30 until the operator publishes it again.
        expect(await readText(YEAR_OBJECT)).toBe(object);
        expect(await readText(RECAP_INDEX_KEY)).toBe(index);
      });
      it("recomputes a published early year to its cutoff and republishes it", async () => {
        // A session before the cutoff that the release did not count. The one on 12/05 stays out.
        await upsertStreamsBatch(env.DB, [{ ...octStream, videoId: "nov-20", actualStart: "2026-11-20T12:00:00Z", actualEnd: "2026-11-20T14:00:00Z" }], NOW);
        const recomputed = "2026-12-15T04:00:00.000Z";
        const report = await recomputePeriod(env, deps({ now: () => recomputed, schedule: EARLY_YEAR }), "2026", { recheck: true });
        expect(report).toMatchObject({ done: true, state: "open", channels: 1, published: true, recheck: { done: true } });
        expect(await getPeriodRow(env.DB, "2026")).toMatchObject({ state: "open", publishedAt: RELEASED });
        const { document } = (await getResult(env.DB, "2026", CH))!;
        expect(document).toMatchObject({ generated_at: recomputed, period: { to: "2026-11-30", state: "open" }, totals: { sessions: 14 } });
        expect(JSON.parse(await readText(YEAR_OBJECT))).toEqual(document);
        expect((await readIndex()).periods.find((p) => p.id === "2026")).toMatchObject({ from: "2026-01-01", to: "2026-11-30" });
      });
    });
  });

  describe("names and channels", () => {
    it("skips opted-out channels and keeps cached names when the roster fails", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await runRecapJob(env, deps({ now: () => BEFORE_FREEZE }));
      const again = await runRecapJob(env, deps({ now: () => "2026-11-02T01:00:00.000Z", fetchRoster: async () => { throw new Error("roster down"); } }));
      expect(again.namesUpdated).toBe(false);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("roster down"));
      expect((await getResult(env.DB, "2026-10", CH))!.document.channel.displayName).toBe("澪Rei");
      await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: true, hiddenCards: [] }, NOW);
      await runRecapJob(env, deps({ now: () => "2026-11-02T02:00:00.000Z" }));
      expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
    });
    it("still computes a held channel: a hold hides its recap and does not stop it", async () => {
      await savePrefs(env.DB, { channelId: CH, hold: true, optedOut: false, hiddenCards: [] }, NOW);
      await runRecapJob(env, deps({ now: () => BEFORE_FREEZE }));
      expect(await getResult(env.DB, "2026-10", CH)).not.toBeNull();
    });
    it("caches the twvtuber name of each enabled channel the roster lists, and no other, on every run", async () => {
      await upsertChannelId(env.DB, CH2, NOW);
      await env.DB.prepare("UPDATE channels SET enabled = 0 WHERE channel_id = ?1").bind(CH2).run();
      const roster = [vtuber(CH, "澪Rei"), vtuber(CH2, "停用"), vtuber(`UC${"z".repeat(22)}`, "沒追蹤"), vtuber(null, "沒有頻道")];
      expect(await runRecapJob(env, deps({ now: () => BEFORE_FREEZE, fetchRoster: async () => roster }))).toMatchObject({ namesUpdated: true });
      expect([...await listRecapNames(env.DB)]).toEqual([[CH, "澪Rei"]]);
      await runRecapJob(env, deps({ now: () => "2026-11-02T01:00:00.000Z", fetchRoster: async () => [vtuber(CH, "澪 Rei")] }));
      expect([...await listRecapNames(env.DB)]).toEqual([[CH, "澪 Rei"]]);
      expect((await getResult(env.DB, "2026-10", CH))!.document.channel.displayName).toBe("澪 Rei");
    });
    it("computes only enabled channels, and drops the results of one that was disabled", async () => {
      await upsertChannelId(env.DB, CH2, NOW);
      await upsertStreamsBatch(env.DB, [stream("two-1", "2026-10-02", CH2)], NOW);
      await runRecapJob(env, deps({ now: () => BEFORE_FREEZE }));
      expect(await getResult(env.DB, "2026-10", CH2)).not.toBeNull();
      await env.DB.prepare("UPDATE channels SET enabled = 0 WHERE channel_id = ?1").bind(CH2).run();
      await runRecapJob(env, deps({ now: () => "2026-11-02T01:00:00.000Z" }));
      expect(await getResult(env.DB, "2026-10", CH2)).toBeNull();
      expect(await getResult(env.DB, "2026-10", CH)).not.toBeNull();
    });
    it("takes the channel's title, avatar and group from the published snapshot", async () => {
      const snapshot: Snapshot = {
        version: "1.0.0", generated_at: NOW, heavy_refreshed_at: NOW, groups: ["子午計畫"], live: [], upcoming: [], recent: [], milestones: [],
        channels: { [CH]: { name: "澪 Rei Channel", handle: "@rei", avatar: "https://yt3.ggpht.com/rei", group: "子午計畫", nationality: "TW", youtube_subs: 1000, twvtuber_id: "1" } },
      };
      await writeSnapshot(env.DATA_PUBLIC, snapshot);
      await runRecapJob(env, deps({ now: () => BEFORE_FREEZE }));
      expect((await getResult(env.DB, "2026-10", CH))!.document.channel).toMatchObject({
        name: "澪 Rei Channel", avatar: "https://yt3.ggpht.com/rei", group: "子午計畫", displayName: "澪Rei",
      });
    });
    it("applies the overrides: the operator's display name beats the twvtuber name", async () => {
      const overrides = parseRecapOverrides({ excludeVideos: ["oct-6"], forceKind: {}, channels: { [CH]: { displayName: "覆寫名" } } });
      await runRecapJob(env, deps({ now: () => BEFORE_FREEZE, overrides }));
      expect((await getResult(env.DB, "2026-10", CH))!.document).toMatchObject({ channel: { displayName: "覆寫名" }, totals: { sessions: 5 } });
    });
  });

  it("does nothing while another run holds the lock", async () => {
    const owner = await acquireTwitchLease(env.DB, "recap-lock", "2026-11-02T00:00:00.000Z", 600);
    expect(await runRecapJob(env, deps({ now: () => "2026-11-02T00:00:00.000Z" }))).toEqual({ busy: true, namesUpdated: false, periods: [] });
    expect(await listPeriodRows(env.DB)).toEqual([]);
    await releaseTwitchLease(env.DB, "recap-lock", owner!);
  });
  it("computes, freezes and publishes nothing when its lease ran out during the recheck and another writer took it", async () => {
    let other: string | null = null;
    // The run's lease, 600 seconds from FREEZE_DUE, runs out while YouTube answers, and another writer takes it.
    const slow = deps({ now: () => FREEZE_DUE, fetchVideoDetails: async (ids) => {
      other = await acquireTwitchLease(env.DB, "recap-lock", "2026-11-03T16:10:00.000Z", 600);
      return ids.map(video);
    } });
    await expect(runRecapJob(env, slow)).rejects.toBeInstanceOf(RecapLeaseLostError);
    expect(other).not.toBeNull();
    expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "open", computedAt: null });
    expect(await env.DATA_PUBLIC.get(OCT_OBJECT)).toBeNull();
    expect(await env.DB.prepare("SELECT value FROM twitch_state WHERE key = 'recap-lock'").first("value")).toBe(other); // left to its new holder
  });

  describe("the run's log line (R23)", () => {
    it("is one JSON line: busy, the names, and each period's action, state, recheck counts and publication", async () => {
      await runRecapJob(env, deps({ now: () => FREEZE_DUE, schedule: { ...NO_EARLY_YEARS, autoPublishMonthsFrom: "2026-10" } }));
      expect(logged()).toEqual([{
        message: "recap run", busy: false, namesUpdated: true, periods: [
          { id: "2026", action: "computed", state: "open", published: false },
          { id: "2026-10", action: "frozen", state: "frozen", checked: 6, missing: 0, published: true },
          { id: "2026-11", action: "computed", state: "open", published: false },
        ],
      }]);
    });
    it("carries a failed recheck's error with its period", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runRecapJob(env, deps({ now: () => FREEZE_DUE, fetchVideoDetails: async () => { throw new Error("videos.list failed (403)"); } }));
      expect(logged()).toEqual([{
        message: "recap run", busy: false, namesUpdated: true, periods: [
          { id: "2026", action: "computed", state: "open", published: false },
          { id: "2026-10", action: "rechecking", state: "open", published: false, error: "videos.list failed (403)" },
          { id: "2026-11", action: "computed", state: "open", published: false },
        ],
      }]);
    });
    it("is logged on the busy path too", async () => {
      const owner = await acquireTwitchLease(env.DB, "recap-lock", BEFORE_FREEZE, 600);
      await runRecapJob(env, deps({ now: () => BEFORE_FREEZE }));
      expect(logged()).toEqual([{ message: "recap run", busy: true, namesUpdated: false, periods: [] }]);
      await releaseTwitchLease(env.DB, "recap-lock", owner!);
    });
  });

  describe("a channel that fails fails the whole run and leaves every stored result as it was (R17)", () => {
    const failures = [
      {
        name: "its D1 read fails",
        error: "D1 read failed",
        inject: () => {
          const batch = env.DB.batch.bind(env.DB);
          let loads = 0;
          vi.spyOn(env.DB, "batch").mockImplementation((statements) => {
            // loadChannelRecapInput reads a channel in one batch of four statements. The second channel's read fails.
            if (statements.length === 4 && ++loads === 2) return Promise.reject(new Error("D1 read failed"));
            return batch(statements);
          });
        },
      },
      {
        name: "the core throws on its data",
        error: "Invalid time value",
        inject: () => env.DB.prepare("UPDATE streams SET actual_start = 'not a time' WHERE video_id = 'two-2'").run(),
      },
    ];

    it.each(failures)("when $name", async ({ error, inject }) => {
      await upsertChannelId(env.DB, CH2, NOW);
      await upsertStreamsBatch(env.DB, [stream("two-1", "2026-10-02", CH2), stream("two-2", "2026-10-03", CH2)], NOW);
      const run = (now: string) => runRecapJob(env, deps({ now: () => now }));
      const stored = async () => ({
        results: await Promise.all(["2026", "2026-10", "2026-11"].map((id) => listResults(env.DB, id))),
        periods: await listPeriodRows(env.DB),
      });
      await run(BEFORE_FREEZE);
      const before = await stored();
      expect(before.results.map((rows) => rows.map((row) => row.channelId))).toEqual([[CH, CH2], [CH, CH2], [CH]]);
      await upsertStream(env.DB, lateStream, NOW); // a recompute would now change CH's October

      await inject();
      await expect(run("2026-11-02T01:00:00.000Z")).rejects.toThrow(error);
      expect(await stored()).toEqual(before); // nothing written, nothing deleted by scope "all", no period marked computed

      vi.restoreAllMocks();
      await upsertStreamsBatch(env.DB, [stream("two-2", "2026-10-03", CH2)], NOW); // the data is right again
      const next = await run("2026-11-02T02:00:00.000Z"); // the lease was released, so this run is not busy
      expect(next.busy).toBe(false);
      expect((await getResult(env.DB, "2026-10", CH))!.document.totals.sessions).toBe(7);
      expect((await getResult(env.DB, "2026-10", CH2))!.document.totals.sessions).toBe(2);
    });
  });

  it("marks every period in one batch: a failure while marking freezes nothing, and the next run freezes again", async () => {
    await runRecapJob(env, deps({ now: () => BEFORE_FREEZE }));
    const before = await listPeriodRows(env.DB);
    expect(before.map((row) => [row.periodId, row.state])).toEqual([["2026", "open"], ["2026-10", "open"], ["2026-11", "open"]]);
    // D1 refuses to mark 2026-11, the last period a run marks: one at a time, 2026 and a frozen 2026-10 would be marked by then.
    await env.DB.prepare(
      `CREATE TRIGGER fail_marking BEFORE UPDATE OF computed_at ON recap_periods WHEN NEW.period_id = '2026-11'
       BEGIN SELECT RAISE(ABORT, 'marking failed'); END`,
    ).run();
    try {
      await expect(runRecapJob(env, deps({ now: () => FREEZE_DUE }))).rejects.toThrow("marking failed");
    } finally {
      await env.DB.prepare("DROP TRIGGER fail_marking").run();
    }
    // Every row is as it was, but for the progress the recheck saves for itself before anything is marked.
    expect(await listPeriodRows(env.DB)).toEqual(before.map((row) => (row.periodId === "2026-10" ? { ...row, recheckedAt: FREEZE_DUE } : row)));
    const next = await runRecapJob(env, deps({ now: () => "2026-11-04T20:40:00.000Z" }));
    expect(next.periods.find((p) => p.id === "2026-10")).toMatchObject({ state: "frozen", action: "frozen" });
  });
});

describe("recomputePeriod", () => {
  it("recomputes a period no run has seen yet, as open, and again when the data changed", async () => {
    const options = { recheck: false };
    expect(await recomputePeriod(env, deps({ now: () => BEFORE_FREEZE }), "2026-10", options)).toEqual({ done: true, state: "open", channels: 1, published: false });
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "open", computedAt: BEFORE_FREEZE, frozenAt: null });
    expect((await listPeriodRows(env.DB)).map((p) => p.periodId)).toEqual(["2026-10"]); // only the period asked for
    await upsertStream(env.DB, lateStream, NOW);
    await recomputePeriod(env, deps({ now: () => LATER }), "2026-10", options);
    expect((await getResult(env.DB, "2026-10", CH))!.document.totals.sessions).toBe(7);
  });
  it("recomputes a frozen period as frozen, and rewrites its public objects when it is published", async () => {
    await runRecapJob(env, deps({ now: () => FREEZE_DUE, schedule: { ...NO_EARLY_YEARS, autoPublishMonthsFrom: "2026-10" } }));
    await upsertStream(env.DB, lateStream, NOW);
    expect(await recomputePeriod(env, deps({ now: () => LATER }), "2026-10", { recheck: false })).toEqual({ done: true, state: "frozen", channels: 1, published: true });
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "frozen", frozenAt: FREEZE_DUE, computedAt: LATER, publishedAt: FREEZE_DUE });
    expect((await getResult(env.DB, "2026-10", CH))!.document).toMatchObject({ period: { state: "frozen" }, totals: { sessions: 7 } });
    expect(await (await env.DATA_PUBLIC.get(OCT_OBJECT))!.json<RecapDocument>()).toMatchObject({ generated_at: LATER, period: { state: "frozen" }, totals: { sessions: 7 } });
  });
  it("leaves R2 alone when the period is not published", async () => {
    await runRecapJob(env, deps({ now: () => FREEZE_DUE }));
    expect(await recomputePeriod(env, deps({ now: () => LATER }), "2026-10", { recheck: false })).toEqual({ done: true, state: "frozen", channels: 1, published: false });
    expect(await listRecapKeys(env.DATA_PUBLIC, RECAP_PREFIX)).toEqual([]);
  });
  it("does not freeze an open period that is due: only the daily run does", async () => {
    await runRecapJob(env, deps({ now: () => BEFORE_FREEZE }));
    expect(await recomputePeriod(env, deps({ now: () => LATER }), "2026-10", { recheck: false })).toMatchObject({ done: true, state: "open" });
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "open", frozenAt: null });
  });
  it.each(["2025", "2026-09", "2027", "2026-12", "2026-13", "../x", ""])("refuses %j before it takes the lock or touches anything", async (id) => {
    const owner = await acquireTwitchLease(env.DB, "recap-lock", BEFORE_FREEZE, 600); // a busy lock would otherwise answer "busy"
    await expect(recomputePeriod(env, deps({ now: () => BEFORE_FREEZE }), id, { recheck: true })).rejects.toBeInstanceOf(RecapInputError);
    await releaseTwitchLease(env.DB, "recap-lock", owner!);
    expect(await listPeriodRows(env.DB)).toEqual([]);
  });
  it.each(["2026", "2026-10", "2026-11"])("accepts %j once it has started", async (id) => {
    expect(await recomputePeriod(env, deps({ now: () => BEFORE_FREEZE }), id, { recheck: false })).toMatchObject({ done: true });
  });
  it("accepts a period at the first instant it has started", async () => {
    // 2026-12-01 00:00 Taipei is 2026-11-30T16:00:00Z
    expect(await recomputePeriod(env, deps({ now: () => "2026-11-30T16:00:00.000Z" }), "2026-12", { recheck: false })).toMatchObject({ done: true, channels: 0 });
    await expect(recomputePeriod(env, deps({ now: () => "2026-11-30T15:59:59.999Z" }), "2026-12", { recheck: false })).rejects.toBeInstanceOf(RecapInputError);
  });
  it("answers busy while another run holds the lock, and changes nothing", async () => {
    const owner = await acquireTwitchLease(env.DB, "recap-lock", BEFORE_FREEZE, 600);
    expect(await recomputePeriod(env, deps({ now: () => BEFORE_FREEZE }), "2026-10", { recheck: true })).toBe("busy");
    expect(await listPeriodRows(env.DB)).toEqual([]);
    await releaseTwitchLease(env.DB, "recap-lock", owner!);
  });
  it("releases the lock when the recompute fails", async () => {
    await expect(recomputePeriod(env, deps({ now: () => BEFORE_FREEZE, fetchVideoDetails: async () => { throw new Error("videos.list failed (500)"); } }), "2026-10", { recheck: true }))
      .rejects.toThrow("videos.list failed");
    expect(await recomputePeriod(env, deps({ now: () => BEFORE_FREEZE }), "2026-10", { recheck: false })).toMatchObject({ done: true });
  });
  it("computes nothing when its lease ran out during the recheck and another writer took it", async () => {
    const slow = deps({ now: () => BEFORE_FREEZE, fetchVideoDetails: async (ids) => {
      await acquireTwitchLease(env.DB, "recap-lock", "2026-11-02T00:10:00.000Z", 600);
      return ids.map(video);
    } });
    await expect(recomputePeriod(env, slow, "2026-10", { recheck: true })).rejects.toBeInstanceOf(RecapLeaseLostError);
    expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ computedAt: null });
  });

  describe("with a recheck", () => {
    it("leaves out a video YouTube no longer lists, which is how a takedown reported after freeze gets in", async () => {
      await runRecapJob(env, deps({ now: () => BEFORE_FREEZE }));
      const gone = deps({ now: () => "2026-11-02T01:00:00.000Z", fetchVideoDetails: async (ids) => ids.filter((id) => id !== "oct-3").map(video) });
      expect(await recomputePeriod(env, gone, "2026-10", { recheck: true })).toEqual({
        done: true, state: "open", channels: 1, published: false, recheck: { done: true, checked: 6, missing: 1 },
      });
      expect((await getResult(env.DB, "2026-10", CH))!.document.totals.sessions).toBe(5);
    });
    it("clears the finished mark first when no recheck is unfinished, and starts at the first id", async () => {
      const seen: (string | null)[] = [];
      const probe = (now: string) => deps({
        now: () => now,
        fetchVideoDetails: async (ids) => { seen.push((await getPeriodRow(env.DB, "2026-10"))!.recheckedAt); return ids.map(video); },
      });
      await recomputePeriod(env, probe(BEFORE_FREEZE), "2026-10", { recheck: true });
      expect((await getPeriodRow(env.DB, "2026-10"))!.recheckedAt).toBe(BEFORE_FREEZE);
      await recomputePeriod(env, probe(LATER), "2026-10", { recheck: true });
      expect(seen).toEqual([null, null]); // the second recheck started with its mark cleared
      expect((await getPeriodRow(env.DB, "2026-10"))!.recheckedAt).toBe(LATER);
    });
    it("resumes an unfinished recheck from its cursor and does not ask the first ids again (R5)", async () => {
      await upsertStreamsBatch(env.DB, Array.from({ length: 60 }, (_, i) => stream(`bulk-${String(i).padStart(2, "0")}`, "2026-10-15")), NOW);
      const asked: string[][] = [];
      const small = deps({
        now: () => BEFORE_FREEZE, schedule: { ...NO_EARLY_YEARS, recheckMaxCallsPerRun: 1 },
        fetchVideoDetails: async (ids) => { asked.push(ids); return ids.map(video); },
      });

      // 66 ids and a budget of one call: the first run stops after 50 and computes nothing
      expect(await recomputePeriod(env, small, "2026-10", { recheck: true })).toEqual({
        done: false, state: "open", channels: 0, published: false, recheck: { done: false, checked: 50, missing: 0 },
      });
      expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
      expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ recheckCursor: "bulk-49", computedAt: null });

      expect(await recomputePeriod(env, small, "2026-10", { recheck: true })).toEqual({
        done: true, state: "open", channels: 1, published: false, recheck: { done: true, checked: 16, missing: 0 },
      });
      expect(asked).toHaveLength(2);
      expect(asked[1]).toEqual([...Array.from({ length: 10 }, (_, i) => `bulk-${50 + i}`), "oct-1", "oct-2", "oct-3", "oct-4", "oct-5", "oct-6"]);
      expect(asked[1]!.some((id) => asked[0]!.includes(id))).toBe(false);
      expect((await getResult(env.DB, "2026-10", CH))!.document.totals.sessions).toBe(7);
    });
    it("keeps a frozen period frozen, and its stored recap as it was, while its recheck is unfinished", async () => {
      await runRecapJob(env, deps({ now: () => FREEZE_DUE }));
      await upsertStreamsBatch(env.DB, Array.from({ length: 60 }, (_, i) => stream(`bulk-${String(i).padStart(2, "0")}`, "2026-10-15")), NOW);
      const before = await getResult(env.DB, "2026-10", CH);
      const small = deps({ now: () => LATER, schedule: { ...NO_EARLY_YEARS, recheckMaxCallsPerRun: 1 } });
      expect(await recomputePeriod(env, small, "2026-10", { recheck: true })).toMatchObject({ done: false, state: "frozen", channels: 0 });
      expect(await getResult(env.DB, "2026-10", CH)).toEqual(before);
      expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "frozen", frozenAt: FREEZE_DUE, computedAt: FREEZE_DUE });
    });
  });
});

describe("withRecapLock", () => {
  const lease = () => env.DB.prepare("SELECT value, expires_at FROM twitch_state WHERE key = 'recap-lock'").first<{ value: string; expires_at: string }>();

  it("runs fn under the recap-lock lease for the given seconds, and releases it", async () => {
    const held = await withRecapLock(env, NOW, 600, async () => lease());
    expect(held).toMatchObject({ expires_at: "2026-12-07T00:10:00.000Z" });
    expect(await lease()).toBeNull();
  });
  it("answers busy without running fn while the lease is held, and leaves the lease alone", async () => {
    const owner = await acquireTwitchLease(env.DB, "recap-lock", NOW, 600);
    const fn = vi.fn(async () => "ran");
    expect(await withRecapLock(env, NOW, 600, fn)).toBe("busy");
    expect(fn).not.toHaveBeenCalled();
    expect((await lease())!.value).toBe(owner);
    await releaseTwitchLease(env.DB, "recap-lock", owner!);
  });
  it("takes over a lease that has expired", async () => {
    await acquireTwitchLease(env.DB, "recap-lock", NOW, 600);
    expect(await withRecapLock(env, "2026-12-07T00:10:00.000Z", 600, async () => "ran")).toBe("ran");
  });
  it("releases the lease when fn throws, and passes the error on", async () => {
    await expect(withRecapLock(env, NOW, 600, async () => { throw new Error("job failed"); })).rejects.toThrow("job failed");
    expect(await lease()).toBeNull();
    expect(await withRecapLock(env, NOW, 600, async () => "ran")).toBe("ran");
  });
  it("lets fn renew the lease for the given seconds from a later time, even once it has run out, while nobody took it", async () => {
    const renewed = await withRecapLock(env, NOW, 600, async (held) => {
      await held.renew("2026-12-07T00:12:00.000Z");
      return lease();
    });
    expect(renewed).toMatchObject({ expires_at: "2026-12-07T00:22:00.000Z" });
  });
  it("refuses to renew once another writer has taken the lease, and leaves that writer's lease alone", async () => {
    let other: string | null = null;
    await expect(withRecapLock(env, NOW, 600, async (held) => {
      other = await acquireTwitchLease(env.DB, "recap-lock", "2026-12-07T00:10:00.000Z", 600);
      await held.renew("2026-12-07T00:10:30.000Z");
    })).rejects.toBeInstanceOf(RecapLeaseLostError);
    expect(other).not.toBeNull();
    expect((await lease())!.value).toBe(other);
  });
  it("refuses to renew once another writer has taken the lease and released it", async () => {
    await expect(withRecapLock(env, NOW, 600, async (held) => {
      const other = await acquireTwitchLease(env.DB, "recap-lock", "2026-12-07T00:10:00.000Z", 600);
      await releaseTwitchLease(env.DB, "recap-lock", other!);
      await held.renew("2026-12-07T00:10:30.000Z");
    })).rejects.toBeInstanceOf(RecapLeaseLostError);
    expect(await lease()).toBeNull();
  });
});

describe("computePeriods", () => {
  const OCT = parsePeriodId("2026-10");
  const DEC = parsePeriodId("2026-12");
  const open = (...periods: Period[]): PeriodTarget[] => periods.map((period) => ({ period, state: "open" }));
  /** CH2 with two October sessions, and results stored for both channels. */
  async function twoChannels(): Promise<void> {
    await upsertChannelId(env.DB, CH2, NOW);
    await upsertStreamsBatch(env.DB, [stream("two-1", "2026-10-02", CH2), stream("two-2", "2026-10-03", CH2)], NOW);
    await ensurePeriodRows(env.DB, [OCT]);
    await computePeriods(env, deps(), open(OCT), NOW);
  }

  it("counts, for each period, the channels it computed a document for", async () => {
    await ensurePeriodRows(env.DB, [OCT, DEC]);
    expect(await computePeriods(env, deps(), open(OCT, DEC), NOW)).toEqual(new Map([["2026-10", 1], ["2026-12", 0]]));
    expect(await listResults(env.DB, "2026-12")).toEqual([]);
  });
  it("does nothing for no periods: no channel is loaded", async () => {
    const prepare = vi.spyOn(env.DB, "prepare");
    expect(await computePeriods(env, deps(), [], NOW)).toEqual(new Map());
    expect(prepare).not.toHaveBeenCalled();
  });
  it("computes only the channels it is given and leaves the others' stored results as they were", async () => {
    await twoChannels();
    await upsertStreamsBatch(env.DB, [lateStream, stream("two-3", "2026-10-04", CH2)], NOW);
    expect(await computePeriods(env, deps(), open(OCT), LATER, [CH2])).toEqual(new Map([["2026-10", 1]]));
    expect(await getResult(env.DB, "2026-10", CH2)).toMatchObject({ computedAt: LATER, document: { totals: { sessions: 3 } } });
    expect(await getResult(env.DB, "2026-10", CH)).toMatchObject({ computedAt: NOW, document: { totals: { sessions: 6 } } }); // not asked for, so not recomputed
  });
  it("removes the stored result of a channel in scope that has no document now, and only that channel's", async () => {
    await twoChannels();
    await savePrefs(env.DB, { channelId: CH2, hold: false, optedOut: true, hiddenCards: [] }, NOW);
    await computePeriods(env, deps(), open(OCT), LATER, [CH2]);
    expect(await getResult(env.DB, "2026-10", CH2)).toBeNull();
    expect(await getResult(env.DB, "2026-10", CH)).not.toBeNull();
  });
});

describe("the recap cron", () => {
  it("runs the job with the roster, the shipped overrides and the shipped schedule", async () => {
    vi.setSystemTime(new Date(BEFORE_FREEZE));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith(`${env.TWVTUBER_BASE}/v1/vtubers`)) return Response.json({ results: [vtuber(CH, "澪Rei")] });
      throw new Error(`unexpected fetch: ${url}`);
    });
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: "40 20 * * *" }), env, ctx);
    await waitOnExecutionContext(ctx);
    expect((await listPeriodRows(env.DB)).map((p) => [p.periodId, p.state])).toEqual([["2026", "open"], ["2026-10", "open"], ["2026-11", "open"]]);
    expect((await getResult(env.DB, "2026-10", CH))!.document.channel.displayName).toBe("澪Rei");
    expect(await listRecapKeys(env.DATA_PUBLIC, RECAP_PREFIX)).toEqual([]);
  });
});
