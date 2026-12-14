import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { upsertChannelId, upsertStreamsBatch } from "../src/db";
import worker from "../src/index";
import { RECAP_INDEX_KEY, SNAPSHOT_KEY } from "../src/r2";
import { RECAP_SCHEDULE } from "../src/recap/config";
import { processRecapDirty, recomputePeriod, runRecapJob, type RecapDeps } from "../src/recap/job";
import { EMPTY_OVERRIDES } from "../src/recap/overrides";
import { publishPeriod } from "../src/recap/publish";
import { clearDirty, getPeriodRow, getResult, listDirty, listPeriodRows } from "../src/recap/store";
import type { RecapDocument, RecapIndex } from "../src/recap/types";
import { acquireTwitchLease, releaseTwitchLease, setTwitchHistoryPermission } from "../src/twitch-db";
import type { StreamRecord } from "../src/types";
import { CH, CH2, LATER, NOW, tpe, video } from "./recap-helpers";

const adminEnv = { ...env, MANUAL_TRIGGER_TOKEN: "test-token" };
/** The first run at which 2026-10 is due to freeze: 72 hours after it ended. */
const FREEZE_DUE = "2026-11-03T16:00:00.000Z";

/** `"2026-10-01 21:00"`, read as Taipei time, as an ISO timestamp. */
const iso = (local: string): string => new Date(tpe(local)).toISOString();

/** An ended YouTube stream of `channelId` on `date`, from 21:00 to 23:00 Taipei time. */
const youtubeStream = (id: string, date: string, channelId = CH): StreamRecord => ({
  videoId: id, channelId, status: "ended", title: "雜談", thumbnailUrl: null, scheduledStart: null,
  actualStart: iso(`${date} 21:00`), actualEnd: iso(`${date} 23:00`), concurrentViewers: null,
});

/** A verified Twitch account of `channelId`, with consent to keep its history from 2026-10-01. */
const twitchAccount = (channelId: string, login: string, userId: string) => env.DB.prepare(
  `INSERT INTO twitch_accounts(channel_id,login,user_id,source,status,history_granted_at)
   VALUES(?1,?2,?3,'both','verified','2026-10-01T00:00:00.000Z')`,
).bind(channelId, login, userId).run();

/** An ended stream of Twitch user `userId` on `date`, from 18:00 to 20:00 Taipei time, recorded under its consent. */
const twitchStream = (streamId: string, date: string, userId = "42") => env.DB.prepare(
  `INSERT INTO twitch_streams(stream_id,user_id,title,category_name,started_at,ended_at,observed_at,last_seen_at,history_allowed)
   VALUES(?1,?2,'來玩遊戲','Minecraft',?3,?4,?3,?4,1)`,
).bind(streamId, userId, iso(`${date} 18:00`), iso(`${date} 20:00`)).run();

const deps = (over: Partial<RecapDeps> = {}): RecapDeps => ({
  fetchRoster: async () => [],
  fetchVideoDetails: async (ids) => ids.map(video),
  now: () => NOW,
  overrides: EMPTY_OVERRIDES,
  schedule: { ...RECAP_SCHEDULE, earlyYears: {} },
  ...over,
});

const readPublished = async () => (await env.DATA_PUBLIC.get(`streams/v1/recap/2026-10/channels/${CH}.json`))!.json<RecapDocument>();
/** The channels `index.json` lists in each published period. */
const indexedChannels = async () => (await (await env.DATA_PUBLIC.get(RECAP_INDEX_KEY))!.json<RecapIndex>()).periods
  .map((period) => [period.id, period.channels.map((channel) => channel.id)]);
const revoke = () => worker.fetch(new Request("https://worker.example/twitch/history", { method: "POST", headers: { "X-Trigger-Token": "test-token" },
  body: JSON.stringify({ userId: "42", granted: false, evidence: "Broadcaster withdrawal" }) }), adminEnv);

/** Makes every load of a channel's recap input fail: it is the only batch of four statements on these paths. */
const failChannelLoads = () => {
  const batch = env.DB.batch.bind(env.DB);
  return vi.spyOn(env.DB, "batch").mockImplementation((statements) =>
    statements.length === 4 ? Promise.reject(new Error("D1 read failed")) : batch(statements));
};

/** Makes every write of the timeline snapshot fail, and lets every other write through. */
const failSnapshotWrites = () => {
  const put = env.DATA_PUBLIC.put.bind(env.DATA_PUBLIC);
  return vi.spyOn(env.DATA_PUBLIC, "put").mockImplementation(async (...args) => {
    if (args[0] === SNAPSHOT_KEY) throw new Error("R2 unavailable");
    return put(...args);
  });
};

/** Deletes everything under `streams/` with the raw bucket: the recap objects, and the snapshot and archive a withdrawal publishes. */
async function clearPublicObjects(): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await env.DATA_PUBLIC.list({ prefix: "streams/", cursor });
    if (page.objects.length > 0) await env.DATA_PUBLIC.delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
}

let consoleError: MockInstance<typeof console.error>;
let consoleLog: MockInstance<typeof console.log>;

beforeEach(async () => {
  // The Worker's entry points read the clock: the withdrawals land a month after the setup's run.
  vi.setSystemTime(new Date(NOW));
  // A 503 logs its error, and the five-minute cron warns about every RSS feed it cannot fetch.
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  // A run, and a drain that has work, each log a line.
  consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});
  // Children before parents: foreign keys are enforced, and streams and milestones do not cascade.
  await env.DB.exec(
    "DELETE FROM recap_results; DELETE FROM recap_channel_prefs; DELETE FROM recap_names; DELETE FROM recap_dirty; DELETE FROM recap_periods; "
    + "DELETE FROM twitch_stream_changes; DELETE FROM twitch_streams; DELETE FROM twitch_inbox; DELETE FROM twitch_state; DELETE FROM twitch_accounts; "
    + "DELETE FROM streams; DELETE FROM milestones; DELETE FROM channels;",
  );
  await clearPublicObjects();

  // CH streams on YouTube and, with consent from 2026-10-01, on Twitch as `rei` (user 42), all in October.
  await upsertChannelId(env.DB, CH, NOW);
  await upsertStreamsBatch(env.DB, ["01", "02", "03"].map((day) => youtubeStream(`oct-${day}`, `2026-10-${day}`)), NOW);
  await twitchAccount(CH, "rei", "42");
  await twitchStream("500", "2026-10-10");
  await twitchStream("501", "2026-10-12");
  await runRecapJob(env, deps({ now: () => FREEZE_DUE })); // freezes 2026-10
  await publishPeriod(env, "2026-10", FREEZE_DUE);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a Twitch consent withdrawal", () => {
  it("revoking consent marks the channel for a recap recompute", async () => {
    await setTwitchHistoryPermission(env.DB, "42", false, "withdrawn", NOW);
    expect((await listDirty(env.DB)).map((d) => d.channelId)).toEqual([CH]);
  });
  it("a revocation rewrites the published recap without Twitch data (Review Focus 2)", async () => {
    expect((await readPublished()).totals.byPlatform.twitch.sessions).toBe(2);
    expect((await revoke()).status).toBe(200);
    const after = await readPublished();
    expect(after.totals.byPlatform.twitch).toEqual({ sessions: 0, minutes: 0 });
    expect(after.coverage).toMatchObject({ twitch: null, twitchAccountNotCovered: true });
    expect(after.channel.twitchUrl).toBeNull();
    expect(after.period.state).toBe("frozen");
    expect(await listDirty(env.DB)).toEqual([]);
  });
  it("answers 503 while the recap lock is held, and the five-minute cron finishes the job", async () => {
    const owner = await acquireTwitchLease(env.DB, "recap-lock", new Date().toISOString(), 600);
    const res = await revoke();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ permissionSaved: true, publicationPending: true });
    await releaseTwitchLease(env.DB, "recap-lock", owner!);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("upstream unavailable"));
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: "*/5 * * * *" }), adminEnv, ctx);
    await waitOnExecutionContext(ctx);
    expect(await listDirty(env.DB)).toEqual([]);
    expect((await readPublished()).totals.byPlatform.twitch.sessions).toBe(0);
  });
  it("answers 503 when the recompute fails, and the five-minute cron logs the failure and goes on", async () => {
    failChannelLoads();
    const res = await revoke();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ permissionSaved: true, publicationPending: true });
    consoleError.mockClear();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("upstream unavailable"));
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: "*/5 * * * *" }), adminEnv, ctx);
    await waitOnExecutionContext(ctx); // the failed recompute does not reject the cron
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("D1 read failed"));
    expect(fetchSpy).toHaveBeenCalled(); // the light refresh, after the recompute, still ran
    expect((await listDirty(env.DB)).map((d) => d.channelId)).toEqual([CH]);
  });
  it("rewrites the recap even when the snapshot cannot be published, and still answers 503", async () => {
    failSnapshotWrites();
    const res = await revoke();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ permissionSaved: true, publicationPending: true });
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("R2 unavailable"));
    expect((await readPublished()).totals.byPlatform.twitch).toEqual({ sessions: 0, minutes: 0 });
    expect(await listDirty(env.DB)).toEqual([]);
  });
  it("the five-minute cron rewrites the recap even when its retry of the snapshot publication fails, and still fails", async () => {
    await setTwitchHistoryPermission(env.DB, "42", false, "Broadcaster withdrawal", NOW); // leaves the publication pending and CH marked
    failSnapshotWrites();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("upstream unavailable"));
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: "*/5 * * * *" }), adminEnv, ctx);
    await expect(waitOnExecutionContext(ctx)).rejects.toThrow("R2 unavailable");
    expect(await listDirty(env.DB)).toEqual([]);
    expect((await readPublished()).totals.byPlatform.twitch.sessions).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled(); // the failed retry still ends the run before the refreshes, as it did before the drain
  });
});

describe("processRecapDirty", () => {
  it("costs one D1 read, and takes no lease, when nothing is marked", async () => {
    const prepare = vi.spyOn(env.DB, "prepare");
    const batch = vi.spyOn(env.DB, "batch");
    expect(await processRecapDirty(env, deps())).toEqual({ processed: 0, pending: 0 });
    expect(prepare).toHaveBeenCalledOnce(); // a lease would take a statement of its own
    expect(prepare.mock.calls[0]![0]).toContain("recap_dirty");
    expect(batch).not.toHaveBeenCalled();
  });
  it("recomputes the channel in every stored period, each in the state its row has, and leaves the period rows alone", async () => {
    const rows = await listPeriodRows(env.DB);
    expect(rows.map((row) => [row.periodId, row.state])).toEqual([["2026", "open"], ["2026-10", "frozen"], ["2026-11", "open"]]);
    await setTwitchHistoryPermission(env.DB, "42", false, "withdrawn", NOW);
    expect(await processRecapDirty(env, deps({ now: () => LATER }))).toEqual({ processed: 1, pending: 0 });
    for (const [periodId, state] of [["2026", "open"], ["2026-10", "frozen"]] as const) {
      expect(await getResult(env.DB, periodId, CH)).toMatchObject({
        computedAt: LATER, document: { period: { state }, totals: { sessions: 3, byPlatform: { twitch: { sessions: 0, minutes: 0 } } } },
      });
    }
    expect(await listPeriodRows(env.DB)).toEqual(rows); // one channel was recomputed, not the period: no row is marked computed
  });
  it("never adds a channel to a period it has no result in, such as a published month it joined after", async () => {
    // CH2 is onboarded after October froze and was published, with October streams and a consented Twitch account.
    await upsertChannelId(env.DB, CH2, NOW);
    await upsertStreamsBatch(env.DB, ["05", "06"].map((day) => youtubeStream(`ch2-oct-${day}`, `2026-10-${day}`, CH2)), NOW);
    await twitchAccount(CH2, "mina", "43");
    expect(await indexedChannels()).toEqual([["2026-10", [CH]]]);
    await setTwitchHistoryPermission(env.DB, "43", false, "withdrawn", NOW);
    expect(await processRecapDirty(env, deps({ now: () => LATER }))).toEqual({ processed: 1, pending: 0 }); // its mark is cleared
    expect(await getResult(env.DB, "2026-10", CH2)).toBeNull();
    expect(await env.DATA_PUBLIC.get(`streams/v1/recap/2026-10/channels/${CH2}.json`)).toBeNull();
    expect(await indexedChannels()).toEqual([["2026-10", [CH]]]);
  });
  it("removes the result, the public object and the index entry of a channel whose sessions in the period were all on Twitch", async () => {
    // CH2 streamed only on Twitch in October, and the operator's recompute put it in the published month.
    await upsertChannelId(env.DB, CH2, NOW);
    await twitchAccount(CH2, "mina", "43");
    await twitchStream("600", "2026-10-15", "43");
    await twitchStream("601", "2026-10-16", "43");
    expect(await recomputePeriod(env, deps({ now: () => "2026-11-05T00:00:00.000Z" }), "2026-10", { recheck: false }))
      .toEqual({ done: true, state: "frozen", channels: 2, published: true });
    expect((await getResult(env.DB, "2026-10", CH2))!.document.totals.byPlatform).toMatchObject({ youtube: { sessions: 0 }, twitch: { sessions: 2 } });
    const object = `streams/v1/recap/2026-10/channels/${CH2}.json`;
    expect(await env.DATA_PUBLIC.get(object)).not.toBeNull();
    expect(await indexedChannels()).toEqual([["2026-10", [CH, CH2]]]);
    await setTwitchHistoryPermission(env.DB, "43", false, "withdrawn", NOW);
    expect(await processRecapDirty(env, deps({ now: () => LATER }))).toEqual({ processed: 1, pending: 0 });
    expect(await getResult(env.DB, "2026-10", CH2)).toBeNull();
    expect(await env.DATA_PUBLIC.get(object)).toBeNull();
    expect(await indexedChannels()).toEqual([["2026-10", [CH]]]);
  });
  it("keeps a published early year's public copy at its cutoff after a Twitch withdrawal (Review Focus 2)", async () => {
    // The compute and the drain both take the early schedule, since the file's `deps` count every year whole. The drain is
    // `processRecapDirty` called with it, not `revoke()`, which goes through `worker.fetch` on the production schedule.
    const EARLY_YEAR = { ...RECAP_SCHEDULE, earlyYears: { "2026": "2026-11-30" } };
    const COMPUTED = "2026-12-14T04:00:00.000Z";
    const DRAINED = "2026-12-15T04:00:00.000Z";
    const publishedYear = async () => (await env.DATA_PUBLIC.get(`streams/v1/recap/2026/channels/${CH}.json`))!.json<RecapDocument>();
    const indexedEnds = async () => (await (await env.DATA_PUBLIC.get(RECAP_INDEX_KEY))!.json<RecapIndex>()).periods.map((period) => [period.id, period.to]);

    // A session on 12/05, after the cutoff: a year counted whole would add it.
    await upsertStreamsBatch(env.DB, [youtubeStream("dec-05", "2026-12-05")], NOW);
    // 2026-11 ended more than 72 hours before, so this run freezes it, and it counts the year, still open, to 11/30.
    await runRecapJob(env, deps({ now: () => COMPUTED, schedule: EARLY_YEAR }));
    expect((await getPeriodRow(env.DB, "2026-11"))!.state).toBe("frozen");
    await publishPeriod(env, "2026", COMPUTED);
    expect(await publishedYear()).toMatchObject({
      period: { to: "2026-11-30", state: "open" }, totals: { sessions: 5, byPlatform: { twitch: { sessions: 2 } } },
    });

    await setTwitchHistoryPermission(env.DB, "42", false, "withdrawn", NOW);
    expect(await processRecapDirty(env, deps({ now: () => DRAINED, schedule: EARLY_YEAR }))).toEqual({ processed: 1, pending: 0 });
    // The Twitch sessions are gone and the year still stops at 11/30: its three sessions, without the one on 12/05.
    expect(await publishedYear()).toMatchObject({
      generated_at: DRAINED, period: { to: "2026-11-30", state: "open" }, totals: { sessions: 3, byPlatform: { twitch: { sessions: 0, minutes: 0 } } },
    });
    expect(await indexedEnds()).toEqual([["2026", "2026-11-30"], ["2026-10", "2026-10-31"]]);
  });
  it("keeps a channel marked when a revocation lands during its drain, and the next drain finishes it", async () => {
    await setTwitchHistoryPermission(env.DB, "42", false, "first withdrawal", NOW);
    const [first] = await listDirty(env.DB);
    const put = env.DATA_PUBLIC.put.bind(env.DATA_PUBLIC);
    vi.spyOn(env.DATA_PUBLIC, "put").mockImplementationOnce(async (...args) => {
      // The channel has been loaded and recomputed, and its public object is being written.
      await setTwitchHistoryPermission(env.DB, "42", false, "second withdrawal", NOW);
      return put(...args);
    });
    expect(await processRecapDirty(env, deps())).toEqual({ processed: 1, pending: 1 });
    const [second] = await listDirty(env.DB);
    expect(second).toMatchObject({ channelId: CH });
    expect(second!.marker).not.toBe(first!.marker);
    await clearDirty(env.DB, CH, first!.marker); // the old marker deletes nothing
    expect(await listDirty(env.DB)).toEqual([second]);
    expect(await processRecapDirty(env, deps())).toEqual({ processed: 1, pending: 0 });
    expect(await listDirty(env.DB)).toEqual([]);
  });
  it("leaves the channel marked, and its results as they were, when its recompute fails, and the next drain finishes it", async () => {
    await setTwitchHistoryPermission(env.DB, "42", false, "withdrawn", NOW);
    const before = await getResult(env.DB, "2026-10", CH);
    const failing = failChannelLoads();
    await expect(processRecapDirty(env, deps({ now: () => LATER }))).rejects.toThrow("D1 read failed");
    expect((await listDirty(env.DB)).map((d) => d.channelId)).toEqual([CH]);
    expect(await getResult(env.DB, "2026-10", CH)).toEqual(before);
    expect((await readPublished()).totals.byPlatform.twitch.sessions).toBe(2);
    failing.mockRestore();
    expect(await processRecapDirty(env, deps({ now: () => LATER }))).toEqual({ processed: 1, pending: 0 }); // the lease was released
    expect((await readPublished()).totals.byPlatform.twitch.sessions).toBe(0);
  });

  describe("its log line (R23)", () => {
    const logged = () => consoleLog.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown);
    beforeEach(() => consoleLog.mockClear()); // the setup's run logged its own line

    it("is silent when nothing is marked", async () => {
      expect(await processRecapDirty(env, deps())).toEqual({ processed: 0, pending: 0 });
      expect(consoleLog).not.toHaveBeenCalled();
    });
    it("says how many channels it processed", async () => {
      await setTwitchHistoryPermission(env.DB, "42", false, "withdrawn", NOW);
      await processRecapDirty(env, deps({ now: () => LATER }));
      expect(logged()).toEqual([{ message: "recap recompute after a Twitch withdrawal", processed: 1, pending: 0 }]);
    });
    it("says how many it left pending, when another holder has the lease", async () => {
      const owner = await acquireTwitchLease(env.DB, "recap-lock", NOW, 600);
      await setTwitchHistoryPermission(env.DB, "42", false, "withdrawn", NOW);
      await processRecapDirty(env, deps());
      expect(logged()).toEqual([{ message: "recap recompute after a Twitch withdrawal", processed: 0, pending: 1 }]);
      await releaseTwitchLease(env.DB, "recap-lock", owner!);
    });
  });
});

describe("runRecapJob", () => {
  it("drains first: a channel marked while the lock was busy loses its Twitch data from the frozen, published recap", async () => {
    const owner = await acquireTwitchLease(env.DB, "recap-lock", NOW, 600);
    await setTwitchHistoryPermission(env.DB, "42", false, "withdrawn", NOW);
    expect(await processRecapDirty(env, deps())).toEqual({ processed: 0, pending: 1 });
    await releaseTwitchLease(env.DB, "recap-lock", owner!);

    let markedAtNames: unknown;
    const report = await runRecapJob(env, deps({
      now: () => LATER,
      fetchRoster: async () => { markedAtNames = await listDirty(env.DB); return []; },
    }));
    expect(markedAtNames).toEqual([]); // drained before the names, the run's first step
    expect(report.periods.map((p) => p.id)).toEqual(["2026", "2026-11", "2026-12"]); // the run itself skips the frozen month
    expect(await readPublished()).toMatchObject({
      generated_at: LATER, period: { state: "frozen" }, totals: { byPlatform: { twitch: { sessions: 0, minutes: 0 } } },
    });
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "frozen", computedAt: FREEZE_DUE, publishedAt: FREEZE_DUE });
    expect(await listDirty(env.DB)).toEqual([]);
  });
});
