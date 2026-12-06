import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:test";
import { listEnabledChannels, markStreamsUnavailableBatch, setChannelMeta, upsertChannelId, upsertMilestonesBatch, upsertStream } from "../src/db";
import { EMPTY_OVERRIDES, parseRecapOverrides } from "../src/recap/overrides";
import { parsePeriodId } from "../src/recap/period";
import {
  deleteChannelResults, ensurePeriodRows, getPeriodRow, getPrefs, getResult, listPeriodRows, listPrefs, listRecapNames, listResults,
  loadChannelRecapInput, markComputed, markPeriodsComputed, replaceResults, savePrefs, saveRecapNames, saveRecheckProgress, setPublishedAt,
} from "../src/recap/store";
import type { PeriodState } from "../src/recap/types";
import { setTwitchHistoryPermission } from "../src/twitch-db";
import type { SnapshotChannel, StreamRecord } from "../src/types";
import { CH, CH2, LATER, NOW, sampleDocument, tpe } from "./recap-helpers";

const OCT = parsePeriodId("2026-10");
const NOV = parsePeriodId("2026-11");
const target = { period: OCT, state: "open" as const };
const result = (channelId: string, anomalies: string[] = []) => ({ channelId, document: sampleDocument(target, channelId), anomalies });

beforeEach(async () => {
  // Children before parents: foreign keys are enforced, and streams and milestones do not cascade.
  await env.DB.exec(
    "DELETE FROM recap_results; DELETE FROM recap_channel_prefs; DELETE FROM recap_names; DELETE FROM recap_dirty; DELETE FROM recap_periods; "
    + "DELETE FROM twitch_stream_changes; DELETE FROM twitch_streams; DELETE FROM twitch_inbox; DELETE FROM twitch_state; DELETE FROM twitch_accounts; "
    + "DELETE FROM streams; DELETE FROM milestones; DELETE FROM channels;",
  );
  await upsertChannelId(env.DB, CH, NOW);
  await setChannelMeta(env.DB, { channelId: CH, name: "Rei Ch.", avatarUrl: "https://yt3.ggpht.com/d1", uploadsPlaylist: `UU${"a".repeat(22)}` }, NOW);
});

afterEach(() => vi.restoreAllMocks());

describe("the migration's constraints", () => {
  it("refuses values outside the checks, and rows whose period or channel is missing", async () => {
    const run = (sql: string) => env.DB.prepare(sql).run();
    await expect(run("INSERT INTO recap_periods (period_id, kind) VALUES ('2026-W1', 'week')")).rejects.toThrow(/CHECK constraint failed/);
    await expect(run("INSERT INTO recap_periods (period_id, kind, state) VALUES ('2026', 'year', 'done')")).rejects.toThrow(/CHECK constraint failed/);
    await expect(run(`INSERT INTO recap_channel_prefs (channel_id, hold, opted_out, updated_at) VALUES ('${CH}', 2, 0, '${NOW}')`)).rejects.toThrow(/CHECK constraint failed/);
    await expect(run(`INSERT INTO recap_channel_prefs (channel_id, hold, opted_out, updated_at) VALUES ('${CH}', 0, 2, '${NOW}')`)).rejects.toThrow(/CHECK constraint failed/);
    await expect(replaceResults(env.DB, "2026-10", [result(CH)], NOW, "all")).rejects.toThrow(/FOREIGN KEY constraint failed/); // no period row yet
    await ensurePeriodRows(env.DB, [OCT]);
    await expect(replaceResults(env.DB, "2026-10", [result(CH2)], NOW, "all")).rejects.toThrow(/FOREIGN KEY constraint failed/); // CH2 is not a tracked channel
    await expect(savePrefs(env.DB, { channelId: CH2, hold: false, optedOut: false, hiddenCards: [] }, NOW)).rejects.toThrow(/FOREIGN KEY constraint failed/);
    await expect(saveRecapNames(env.DB, [{ channelId: CH2, name: "汐月ミナ" }], NOW)).rejects.toThrow(/FOREIGN KEY constraint failed/);
    expect(await listResults(env.DB, "2026-10")).toEqual([]);
  });
  it("deleting a channel or a period takes its recap rows along", async () => {
    await upsertChannelId(env.DB, CH2, NOW);
    await ensurePeriodRows(env.DB, [OCT, NOV]);
    await replaceResults(env.DB, "2026-10", [result(CH), result(CH2)], NOW, "all");
    await savePrefs(env.DB, { channelId: CH2, hold: true, optedOut: false, hiddenCards: [] }, NOW);
    await saveRecapNames(env.DB, [{ channelId: CH2, name: "汐月ミナ" }], NOW);
    await env.DB.prepare("DELETE FROM channels WHERE channel_id = ?1").bind(CH2).run();
    expect((await listResults(env.DB, "2026-10")).map((r) => r.channelId)).toEqual([CH]);
    expect((await listPrefs(env.DB)).size).toBe(0);
    expect((await listRecapNames(env.DB)).size).toBe(0);
    await env.DB.prepare("DELETE FROM recap_periods WHERE period_id = '2026-10'").run();
    expect(await listResults(env.DB, "2026-10")).toEqual([]);
    expect((await listPeriodRows(env.DB)).map((p) => p.periodId)).toEqual(["2026-11"]);
  });
});

describe("period rows", () => {
  it("ensure is idempotent, frozen keeps its first frozen time, rules are stored", async () => {
    await ensurePeriodRows(env.DB, [parsePeriodId("2026-10")]);
    await ensurePeriodRows(env.DB, [parsePeriodId("2026-10")]);
    await markComputed(env.DB, "2026-10", "frozen", "2026-11-03T20:40:00.000Z");
    await markComputed(env.DB, "2026-10", "frozen", "2026-11-09T00:00:00.000Z");
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ kind: "month", state: "frozen", frozenAt: "2026-11-03T20:40:00.000Z",
      computedAt: "2026-11-09T00:00:00.000Z", publishedAt: null, rules: { archetype: { minDays: 56 } } });
  });
  it("ensure adds only the missing periods, and a period that is not there is null", async () => {
    await ensurePeriodRows(env.DB, []);
    await ensurePeriodRows(env.DB, [OCT]);
    await markComputed(env.DB, "2026-10", "frozen", NOW);
    await ensurePeriodRows(env.DB, [parsePeriodId("2026"), OCT, NOV]);
    const empty = { state: "open", rules: null, computedAt: null, frozenAt: null, publishedAt: null, recheckCursor: null, recheckedAt: null };
    expect(await listPeriodRows(env.DB)).toEqual([
      { periodId: "2026", kind: "year", ...empty },
      { ...empty, periodId: "2026-10", kind: "month", state: "frozen", frozenAt: NOW, computedAt: NOW, rules: expect.objectContaining({ lifetime: expect.anything() }) },
      { periodId: "2026-11", kind: "month", ...empty },
    ]);
    expect(await getPeriodRow(env.DB, "2027-01")).toBeNull();
  });
  it("markComputed clears the frozen time when the period is open", async () => {
    await ensurePeriodRows(env.DB, [OCT]);
    await markComputed(env.DB, "2026-10", "frozen", NOW);
    await markComputed(env.DB, "2026-10", "open", LATER);
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "open", frozenAt: null, computedAt: LATER });
    await markComputed(env.DB, "2026-10", "frozen", "2026-12-09T00:00:00.000Z");
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "frozen", frozenAt: "2026-12-09T00:00:00.000Z" });
  });
  it("markPeriodsComputed marks every period in one batch, each as markComputed would", async () => {
    await ensurePeriodRows(env.DB, [OCT, NOV]);
    await markComputed(env.DB, "2026-10", "frozen", NOW);
    const batch = vi.spyOn(env.DB, "batch");
    await markPeriodsComputed(env.DB, [{ periodId: "2026-10", state: "frozen" }, { periodId: "2026-11", state: "open" }], LATER);
    expect(batch).toHaveBeenCalledOnce();
    expect(batch.mock.calls[0]![0]).toHaveLength(2);
    const rules = { archetype: { minDays: 56 } };
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ state: "frozen", frozenAt: NOW, computedAt: LATER, rules }); // it keeps its first frozen time
    expect(await getPeriodRow(env.DB, "2026-11")).toMatchObject({ state: "open", frozenAt: null, computedAt: LATER, rules });
  });
  it("markPeriodsComputed changes every period or none", async () => {
    await ensurePeriodRows(env.DB, [OCT, NOV]);
    const before = await listPeriodRows(env.DB);
    // The table refuses the second period's state, and the batch takes the first period's change back with it.
    const marks = [{ periodId: "2026-10", state: "frozen" as const }, { periodId: "2026-11", state: "done" as PeriodState }];
    await expect(markPeriodsComputed(env.DB, marks, NOW)).rejects.toThrow(/CHECK constraint failed/);
    expect(await listPeriodRows(env.DB)).toEqual(before);
  });
  it("markPeriodsComputed sends nothing for no periods", async () => {
    const batch = vi.spyOn(env.DB, "batch");
    await markPeriodsComputed(env.DB, [], NOW);
    expect(batch).not.toHaveBeenCalled();
  });
  it("publication time and recheck progress are set and cleared, and computing leaves them alone", async () => {
    await ensurePeriodRows(env.DB, [OCT, NOV]);
    await setPublishedAt(env.DB, "2026-10", NOW);
    await saveRecheckProgress(env.DB, "2026-10", "v49", null);
    await markComputed(env.DB, "2026-10", "frozen", LATER);
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ publishedAt: NOW, recheckCursor: "v49", recheckedAt: null });
    await saveRecheckProgress(env.DB, "2026-10", "v99", LATER);
    await setPublishedAt(env.DB, "2026-10", null);
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ publishedAt: null, recheckCursor: "v99", recheckedAt: LATER });
    await saveRecheckProgress(env.DB, "2026-10", null, null);
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ recheckCursor: null, recheckedAt: null });
    expect(await getPeriodRow(env.DB, "2026-11")).toMatchObject({ publishedAt: null, recheckCursor: null, recheckedAt: null }); // another period is not touched
  });
});

describe("results", () => {
  it("replaceResults upserts and removes channels in scope that have no result", async () => {
    await upsertChannelId(env.DB, CH2, NOW);
    await ensurePeriodRows(env.DB, [parsePeriodId("2026-10")]); // results reference the period row
    const target = { period: parsePeriodId("2026-10"), state: "open" as const };
    await replaceResults(env.DB, "2026-10", [{ channelId: CH, document: sampleDocument(target), anomalies: ["x"] }, { channelId: CH2, document: sampleDocument(target, CH2), anomalies: [] }], NOW, "all");
    await replaceResults(env.DB, "2026-10", [{ channelId: CH, document: sampleDocument(target), anomalies: [] }], NOW, "all");
    expect((await listResults(env.DB, "2026-10")).map((r) => r.channelId)).toEqual([CH]);
    await replaceResults(env.DB, "2026-10", [], NOW, [CH2]);
    expect(await listResults(env.DB, "2026-10")).toHaveLength(1);
  });
  it("reads back the document, anomalies and computed time in channel order, and an upsert replaces them", async () => {
    await upsertChannelId(env.DB, CH2, NOW);
    await ensurePeriodRows(env.DB, [OCT]);
    await replaceResults(env.DB, "2026-10", [result(CH2, ["b1"]), result(CH, ["a1", "a2"])], NOW, "all");
    const rows = await listResults(env.DB, "2026-10");
    expect(rows).toEqual([
      { periodId: "2026-10", channelId: CH, document: sampleDocument(target, CH), anomalies: ["a1", "a2"], computedAt: NOW },
      { periodId: "2026-10", channelId: CH2, document: sampleDocument(target, CH2), anomalies: ["b1"], computedAt: NOW },
    ]);
    expect(await getResult(env.DB, "2026-10", CH2)).toEqual(rows[1]);
    expect(await getResult(env.DB, "2026-10", `UC${"z".repeat(22)}`)).toBeNull();
    expect(await getResult(env.DB, "2026-11", CH)).toBeNull();
    await replaceResults(env.DB, "2026-10", [{ channelId: CH, document: sampleDocument(target, CH, "澪Rei"), anomalies: [] }], LATER, [CH]);
    expect(await getResult(env.DB, "2026-10", CH)).toMatchObject({ anomalies: [], computedAt: LATER, document: { channel: { displayName: "澪Rei" } } });
    expect(await getResult(env.DB, "2026-10", CH2)).toMatchObject({ anomalies: ["b1"], computedAt: NOW }); // not given and not in scope: untouched
  });
  it("a scope list removes only the listed channels, and 'all' only the period's", async () => {
    await upsertChannelId(env.DB, CH2, NOW);
    await ensurePeriodRows(env.DB, [OCT, NOV]);
    await replaceResults(env.DB, "2026-10", [result(CH), result(CH2)], NOW, "all");
    await replaceResults(env.DB, "2026-11", [{ channelId: CH, document: sampleDocument({ period: NOV, state: "open" }), anomalies: [] }], NOW, "all");
    await replaceResults(env.DB, "2026-10", [], LATER, [CH2]); // CH2 is in scope and has no new row
    expect((await listResults(env.DB, "2026-10")).map((r) => r.channelId)).toEqual([CH]);
    await replaceResults(env.DB, "2026-10", [], LATER, []); // an empty scope is no scope
    expect(await listResults(env.DB, "2026-10")).toHaveLength(1);
    await replaceResults(env.DB, "2026-10", [], LATER, "all");
    expect(await listResults(env.DB, "2026-10")).toEqual([]);
    expect(await listResults(env.DB, "2026-11")).toHaveLength(1);
  });
  it("deleteChannelResults removes one channel from every period", async () => {
    await upsertChannelId(env.DB, CH2, NOW);
    await ensurePeriodRows(env.DB, [OCT, NOV]);
    for (const period of [OCT, NOV]) {
      await replaceResults(env.DB, period.id, [CH, CH2].map((id) => ({ channelId: id, document: sampleDocument({ period, state: "open" }, id), anomalies: [] })), NOW, "all");
    }
    await deleteChannelResults(env.DB, CH);
    expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
    expect(await getResult(env.DB, "2026-11", CH)).toBeNull();
    expect(await getResult(env.DB, "2026-10", CH2)).not.toBeNull();
    expect(await getResult(env.DB, "2026-11", CH2)).not.toBeNull();
  });
  it("writes more rows than one batch holds, and clears more channels than a query has parameters", async () => {
    const ids = Array.from({ length: 130 }, (_, i) => `UC${String(i).padStart(22, "0")}`);
    await env.DB.batch(ids.map((id) => env.DB.prepare("INSERT INTO channels (channel_id, enabled, added_at) VALUES (?1, 1, ?2)").bind(id, NOW)));
    await ensurePeriodRows(env.DB, [OCT]);
    const results = (list: string[]) => list.map((id) => result(id));
    const batch = vi.spyOn(env.DB, "batch");
    await replaceResults(env.DB, "2026-10", results(ids), NOW, "all");
    expect(batch.mock.calls.map(([statements]) => statements.length)).toEqual([50, 50, 30]); // at most 50 upserts to a batch
    expect(await listResults(env.DB, "2026-10")).toHaveLength(130);
    await replaceResults(env.DB, "2026-10", results(ids.slice(0, 120)), LATER, "all");
    expect((await listResults(env.DB, "2026-10")).map((r) => r.channelId)).toEqual(ids.slice(0, 120));
    await replaceResults(env.DB, "2026-10", results(ids.slice(0, 3)), LATER, ids.slice(0, 125)); // 117 in scope with no new row
    expect((await listResults(env.DB, "2026-10")).map((r) => r.channelId)).toEqual(ids.slice(0, 3));
  });
});

describe("preferences", () => {
  it("prefs default to visible and round-trip", async () => {
    expect(await getPrefs(env.DB, CH)).toEqual({ channelId: CH, hold: false, optedOut: false, hiddenCards: [] });
    await savePrefs(env.DB, { channelId: CH, hold: true, optedOut: false, hiddenCards: ["records"] }, NOW);
    expect((await listPrefs(env.DB)).get(CH)).toEqual({ channelId: CH, hold: true, optedOut: false, hiddenCards: ["records"] });
  });
  it("a later save replaces the row, other channels keep theirs, and the save time is kept", async () => {
    await upsertChannelId(env.DB, CH2, NOW);
    await savePrefs(env.DB, { channelId: CH, hold: true, optedOut: true, hiddenCards: ["records", "series"] }, NOW);
    await savePrefs(env.DB, { channelId: CH2, hold: false, optedOut: false, hiddenCards: ["badges"] }, NOW);
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: true, hiddenCards: [] }, LATER);
    expect(await getPrefs(env.DB, CH)).toEqual({ channelId: CH, hold: false, optedOut: true, hiddenCards: [] });
    expect(await getPrefs(env.DB, CH2)).toEqual({ channelId: CH2, hold: false, optedOut: false, hiddenCards: ["badges"] });
    expect(await listPrefs(env.DB)).toEqual(new Map([
      [CH, { channelId: CH, hold: false, optedOut: true, hiddenCards: [] }],
      [CH2, { channelId: CH2, hold: false, optedOut: false, hiddenCards: ["badges"] }],
    ]));
    expect((await env.DB.prepare("SELECT channel_id, updated_at FROM recap_channel_prefs ORDER BY channel_id").all()).results)
      .toEqual([{ channel_id: CH, updated_at: LATER }, { channel_id: CH2, updated_at: NOW }]);
  });
});

describe("names", () => {
  it("saves and lists twvtuber names, and a later save replaces a name", async () => {
    await upsertChannelId(env.DB, CH2, NOW);
    expect(await listRecapNames(env.DB)).toEqual(new Map());
    await saveRecapNames(env.DB, [], NOW);
    await saveRecapNames(env.DB, [{ channelId: CH, name: "澪Rei" }, { channelId: CH2, name: "汐月ミナ" }], NOW);
    await saveRecapNames(env.DB, [{ channelId: CH, name: "澪" }], LATER);
    expect(await listRecapNames(env.DB)).toEqual(new Map([[CH, "澪"], [CH2, "汐月ミナ"]]));
    expect((await env.DB.prepare("SELECT channel_id, updated_at FROM recap_names ORDER BY channel_id").all()).results)
      .toEqual([{ channel_id: CH, updated_at: LATER }, { channel_id: CH2, updated_at: NOW }]);
  });
});

/** An ended YouTube broadcast of two hours, unless `extra` says otherwise. */
const ytRecord = (videoId: string, extra: Partial<StreamRecord> = {}, channelId = CH): StreamRecord => ({
  videoId, channelId, status: "ended", title: `直播 ${videoId}`, thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  scheduledStart: null, actualStart: "2026-10-02T12:00:00.000Z", actualEnd: "2026-10-02T14:00:00.000Z", concurrentViewers: null, ...extra,
});

const twitchAccount = (channelId: string, userId: string, login: string, grantedAt: string | null) => env.DB.prepare(
  `INSERT INTO twitch_accounts(channel_id,login,user_id,source,status,history_granted_at) VALUES(?1,?2,?3,'both','verified',?4)`,
).bind(channelId, login, userId, grantedAt).run();

/** An ended stream, 20:00 to 22:00 Taipei, whose first title and category differ from its last. */
const twitchStream = (streamId: string, userId: string, allowed: boolean, firstTitle: string, firstCategory: string) => env.DB.prepare(
  `INSERT INTO twitch_streams(stream_id,user_id,title,category_name,initial_title,initial_category_name,started_at,ended_at,observed_at,last_seen_at,history_allowed)
   VALUES(?1,?2,'最後的標題','Minecraft',?3,?4,'2026-10-05T12:00:00.000Z','2026-10-05T14:00:00.000Z','2026-10-05T12:00:00.000Z','2026-10-05T14:00:00.000Z',?5)`,
).bind(streamId, userId, firstTitle, firstCategory, allowed ? 1 : 0).run();

const twitchChange = (streamId: string, at: string, category: string) => env.DB.prepare(
  `INSERT INTO twitch_stream_changes(stream_id,observed_at,title,category_id,category_name) VALUES(?1,?2,'標題','1',?3)`,
).bind(streamId, at, category).run();

const snapshotChannel: SnapshotChannel = {
  name: "Rei Ch.", handle: null, avatar: "https://yt3.ggpht.com/snap", group: "箱箱", nationality: null, youtube_subs: null, twvtuber_id: "1",
};

const channelRow = async (id = CH) => (await listEnabledChannels(env.DB)).find((row) => row.channel_id === id)!;

/** CH's history: YouTube records the filter must sort out, and Twitch streams with and without permission. */
async function seedHistory(): Promise<void> {
  await upsertStream(env.DB, ytRecord("yt-ok"), NOW);
  await upsertStream(env.DB, ytRecord("yt-gone"), NOW);
  await markStreamsUnavailableBatch(env.DB, ["yt-gone"], NOW);
  await upsertStream(env.DB, ytRecord("yt-live", { status: "live" }), NOW); // it has both times, so only its status keeps it out
  await upsertStream(env.DB, ytRecord("yt-upload", { actualStart: null }), NOW);
  await upsertStream(env.DB, ytRecord("yt-noend", { actualEnd: null }), NOW);
  await twitchAccount(CH, "42", "rei", "2026-10-01T00:00:00.000Z");
  await twitchStream("500", "42", true, "初始標題", "Just Chatting");
  await twitchStream("501", "42", false, "沒有同意的直播", "Just Chatting");
  await twitchChange("500", "2026-10-05T12:05:00.000Z", "Just Chatting");
  await twitchChange("500", "2026-10-05T13:00:00.000Z", "Minecraft");
  await twitchChange("501", "2026-10-05T12:05:00.000Z", "Just Chatting");
}

describe("loadChannelRecapInput", () => {
  it("loads only ended, available, timed records, and Twitch only with consent", async () => {
    await seedHistory();
    const row = (await listEnabledChannels(env.DB))[0]!;
    const input = await loadChannelRecapInput(env.DB, row, { twvtuberName: "澪Rei", overrides: EMPTY_OVERRIDES,
      snapshotChannel: { name: "Rei Ch.", handle: null, avatar: "https://yt3.ggpht.com/snap", group: "箱箱", nationality: null, youtube_subs: null, twvtuber_id: "1" } });
    expect(input.records.map((r) => r.id).sort()).toEqual(["twitch:500", "yt-ok"]);
    expect(input.records.find((r) => r.id === "twitch:500")).toMatchObject({ platform: "twitch", title: "初始標題", category: "Just Chatting", thumbnail: null });
    expect(input.categoryChanges.get("twitch:500")!.map((c) => c.category)).toEqual(["Just Chatting", "Minecraft"]);
    expect(input.twitch).toEqual({ login: "rei", coveredFrom: "2026-10-01", accountKnown: true });
    expect(input).toMatchObject({ displayName: "澪Rei", title: "Rei Ch.", avatar: "https://yt3.ggpht.com/snap", group: "箱箱" });
  });
  it("maps a row to a record: epoch milliseconds, the platform, and a category only for Twitch", async () => {
    await seedHistory();
    const input = await loadChannelRecapInput(env.DB, await channelRow(), { overrides: EMPTY_OVERRIDES });
    expect(input.channelId).toBe(CH);
    expect(input.records.find((r) => r.id === "yt-ok")).toEqual({
      id: "yt-ok", platform: "youtube", title: "直播 yt-ok", thumbnail: "https://i.ytimg.com/vi/yt-ok/hqdefault.jpg",
      startMs: tpe("2026-10-02 20:00"), endMs: tpe("2026-10-02 22:00"), category: null,
    });
    expect(input.records.find((r) => r.id === "twitch:500")).toEqual({
      id: "twitch:500", platform: "twitch", title: "初始標題", thumbnail: null,
      startMs: tpe("2026-10-05 20:00"), endMs: tpe("2026-10-05 22:00"), category: "Just Chatting",
    });
    expect(input.categoryChanges.get("twitch:500")).toEqual([
      { atMs: tpe("2026-10-05 20:05"), category: "Just Chatting" },
      { atMs: tpe("2026-10-05 21:00"), category: "Minecraft" },
    ]);
    expect([...input.categoryChanges.keys()]).toEqual(["twitch:500"]); // 501 has no permission
  });
  it("display name falls back from override to twvtuber name to title", async () => {
    const row = (await listEnabledChannels(env.DB))[0]!;
    const overrides = parseRecapOverrides({ excludeVideos: [], forceKind: {}, channels: { [CH]: { displayName: "澪" } } });
    expect((await loadChannelRecapInput(env.DB, row, { twvtuberName: "澪Rei", overrides })).displayName).toBe("澪");
    expect((await loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES })).displayName).toBe("Rei Ch.");
  });
  it("title, avatar and group come from the snapshot first, then from the channel row", async () => {
    const row = await channelRow();
    const named = { ...snapshotChannel, name: "澪Rei / Rei Ch." }; // the snapshot's name differs from the row's: the title must be the snapshot's
    expect(await loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES, snapshotChannel: named }))
      .toMatchObject({ title: "澪Rei / Rei Ch.", displayName: "澪Rei / Rei Ch.", avatar: "https://yt3.ggpht.com/snap", group: "箱箱" });
    expect(await loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES, snapshotChannel: { ...named, avatar: null, group: null } }))
      .toMatchObject({ title: "澪Rei / Rei Ch.", avatar: "https://yt3.ggpht.com/d1", group: null });
    expect(await loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES }))
      .toMatchObject({ title: "Rei Ch.", displayName: "Rei Ch.", avatar: "https://yt3.ggpht.com/d1", group: null });
    expect(await loadChannelRecapInput(env.DB, { ...row, name: null, avatar_url: null }, { overrides: EMPTY_OVERRIDES }))
      .toMatchObject({ title: CH, displayName: CH, avatar: null });
  });
  it("a revoked account is known but not covered; a pending one is not known", async () => {
    const row = (await listEnabledChannels(env.DB))[0]!;
    const twitchOf = async () => (await loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES })).twitch;
    // the way setTwitchHistoryPermission(granted=false) leaves the account: status 'disabled', history_granted_at NULL
    await twitchAccount(CH, "42", "rei", NOW);
    expect(await setTwitchHistoryPermission(env.DB, "42", false, "withdrawn", NOW)).toBe(true);
    expect(await env.DB.prepare("SELECT status, history_granted_at FROM twitch_accounts WHERE channel_id=?1").bind(CH).first())
      .toEqual({ status: "disabled", history_granted_at: null });
    expect(await twitchOf()).toEqual({ login: null, coveredFrom: null, accountKnown: true });
    await env.DB.prepare("UPDATE twitch_accounts SET status='pending' WHERE channel_id=?1").bind(CH).run();
    expect((await twitchOf()).accountKnown).toBe(false);
  });
  it("covers Twitch only from a verified account that has a consent date, as a Taipei date", async () => {
    const row = await channelRow();
    const twitchOf = async () => (await loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES })).twitch;
    expect(await twitchOf()).toEqual({ login: null, coveredFrom: null, accountKnown: false }); // no account row at all
    await twitchAccount(CH, "42", "rei", null); // verified, but nobody has consented
    expect(await twitchOf()).toEqual({ login: null, coveredFrom: null, accountKnown: true });
    await env.DB.prepare("UPDATE twitch_accounts SET history_granted_at='2026-10-01T17:00:00.000Z' WHERE channel_id=?1").bind(CH).run();
    expect(await twitchOf()).toEqual({ login: "rei", coveredFrom: "2026-10-02", accountKnown: true }); // 01:00 on the 2nd in Taipei
    for (const status of ["conflict", "missing", "pending"]) { // the consent date stays on the row, but the account is not one we can vouch for
      await env.DB.prepare("UPDATE twitch_accounts SET status=?2 WHERE channel_id=?1").bind(CH, status).run();
      expect(await twitchOf()).toEqual({ login: null, coveredFrom: null, accountKnown: false });
    }
  });
  it("a withdrawal takes Twitch out of the input: its records, its categories and its login", async () => {
    await seedHistory();
    const row = await channelRow();
    const before = await loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES });
    expect(before.records.map((r) => r.id).sort()).toEqual(["twitch:500", "yt-ok"]);
    expect(before.categoryChanges.size).toBe(1);
    await setTwitchHistoryPermission(env.DB, "42", false, "withdrawn", LATER);
    const after = await loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES });
    expect(after.records.map((r) => r.id)).toEqual(["yt-ok"]);
    expect(after.categoryChanges.size).toBe(0);
    expect(after.twitch).toEqual({ login: null, coveredFrom: null, accountKnown: true });
  });
  // The view leaves a Twitch stream out unless its account is verified and has a consent date. The category
  // changes must follow it, or a row of an account nobody consented for would reach the input with no record.
  it.each(["conflict", "missing", "pending"])("a %s account that kept its consent date gives no Twitch record and no category change", async (status) => {
    await seedHistory(); // stream 500 has history_allowed = 1 and two changes
    const row = await channelRow();
    const load = () => loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES });
    expect((await load()).categoryChanges.size).toBe(1); // while the account is verified, the changes are there
    await env.DB.prepare("UPDATE twitch_accounts SET status=?2 WHERE channel_id=?1").bind(CH, status).run();
    const input = await load();
    expect(input.records.map((r) => r.id)).toEqual(["yt-ok"]);
    expect(input.categoryChanges.size).toBe(0);
  });
  it("a verified account with no consent date gives no Twitch record and no category change", async () => {
    await seedHistory();
    const row = await channelRow();
    const load = () => loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES });
    expect((await load()).categoryChanges.size).toBe(1);
    await env.DB.prepare("UPDATE twitch_accounts SET history_granted_at=NULL WHERE channel_id=?1").bind(CH).run();
    const input = await load();
    expect(input.records.map((r) => r.id)).toEqual(["yt-ok"]);
    expect(input.categoryChanges.size).toBe(0);
  });
  it("loads only the given channel's rows", async () => {
    await upsertChannelId(env.DB, CH2, NOW);
    await upsertStream(env.DB, ytRecord("mine"), NOW);
    await upsertStream(env.DB, ytRecord("theirs", {}, CH2), NOW);
    await upsertMilestonesBatch(env.DB, [
      { channelId: CH, type: "debut", date: "2024-03-01" },
      { channelId: CH, type: "graduate", date: "2026-11-30" },
      { channelId: CH2, type: "debut", date: "2023-05-05" },
    ], NOW);
    await twitchAccount(CH, "42", "rei", NOW);
    await twitchAccount(CH2, "43", "other", NOW);
    await twitchStream("500", "42", true, "我的直播", "Just Chatting");
    await twitchStream("600", "43", true, "別人的直播", "Minecraft");
    await twitchChange("500", "2026-10-05T12:05:00.000Z", "Just Chatting");
    await twitchChange("600", "2026-10-05T12:05:00.000Z", "Minecraft");
    const mine = await loadChannelRecapInput(env.DB, await channelRow(CH), { overrides: EMPTY_OVERRIDES });
    expect(mine.records.map((r) => r.id).sort()).toEqual(["mine", "twitch:500"]);
    expect([...mine.categoryChanges.keys()]).toEqual(["twitch:500"]);
    expect([...mine.milestones].sort((a, b) => a.date.localeCompare(b.date))).toEqual([{ type: "debut", date: "2024-03-01" }, { type: "graduate", date: "2026-11-30" }]);
    expect(mine.twitch.login).toBe("rei");
    const theirs = await loadChannelRecapInput(env.DB, await channelRow(CH2), { overrides: EMPTY_OVERRIDES });
    expect(theirs.records.map((r) => r.id).sort()).toEqual(["theirs", "twitch:600"]);
    expect(theirs.milestones).toEqual([{ type: "debut", date: "2023-05-05" }]);
    expect(theirs.twitch.login).toBe("other");
  });
  it("a channel with no history has empty records, changes and milestones", async () => {
    const input = await loadChannelRecapInput(env.DB, await channelRow(), { overrides: EMPTY_OVERRIDES });
    expect(input).toMatchObject({ records: [], milestones: [], twitch: { login: null, coveredFrom: null, accountKnown: false } });
    expect(input.categoryChanges.size).toBe(0);
  });
  it("costs one D1 call per channel: its four reads go out as one batch", async () => {
    await seedHistory();
    const row = await channelRow();
    const batch = vi.spyOn(env.DB, "batch");
    const prepare = vi.spyOn(env.DB, "prepare");
    await loadChannelRecapInput(env.DB, row, { overrides: EMPTY_OVERRIDES });
    expect(prepare).toHaveBeenCalledTimes(4);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0]![0]).toHaveLength(4);
  });
});
