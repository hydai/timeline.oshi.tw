import { beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:test";
import { markStreamsUnavailableBatch, upsertChannelId, upsertStreamsBatch } from "../src/db";
import { parsePeriodId } from "../src/recap/period";
import { recheckPeriod } from "../src/recap/recheck";
import { ensurePeriodRows, getPeriodRow } from "../src/recap/store";
import type { StreamRecord } from "../src/types";
import { CH, CH2, HOUR, LATER, NOW, tpe, video } from "./recap-helpers";

/** An ended record that started at `start` (Taipei local time) and ran `hours` hours, with the timestamps written as YouTube writes them. */
function span(id: string, start: string, hours: number, channelId = CH): StreamRecord {
  const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");
  return { ...video(id), channelId, actualStart: iso(tpe(start)), actualEnd: iso(tpe(start) + hours * HOUR) };
}

/** An hour-long ended record on `CH`. */
const ended = (id: string, start: string): StreamRecord => span(id, start, 1);

/** A verified Twitch account of `CH` (user 1001) with consent from 2026-10-01, and one ended stream of it, from `start` to `end` (ISO timestamps). */
async function consentedTwitchStream(id: string, start: string, end: string): Promise<void> {
  await env.DB.prepare("INSERT INTO twitch_accounts(channel_id,login,user_id,source,status,history_granted_at) VALUES(?1,'mina','1001','both','verified',?2)")
    .bind(CH, "2026-10-01T00:00:00.000Z").run();
  await env.DB.prepare(`INSERT INTO twitch_streams(stream_id,user_id,title,category_name,initial_title,initial_category_name,started_at,ended_at,observed_at,last_seen_at,history_allowed)
    VALUES(?1,'1001','雜談','Just Chatting','雜談','Just Chatting',?2,?3,?2,?3,1)`).bind(id, start, end).run();
}

/** `v00` to `v74`, in the order the recheck walks them. */
const OCTOBER_IDS = Array.from({ length: 75 }, (_, i) => `v${String(i).padStart(2, "0")}`);
const seedOctober = (count = OCTOBER_IDS.length) =>
  upsertStreamsBatch(env.DB, OCTOBER_IDS.slice(0, count).map((id) => ended(id, "2026-10-15 20:00")), NOW);

const availability = async (id: string) =>
  (await env.DB.prepare("SELECT availability FROM streams WHERE video_id = ?1").bind(id).first<{ availability: string }>())!.availability;
const unavailableIds = async () =>
  (await env.DB.prepare("SELECT video_id FROM streams WHERE availability = 'unavailable' ORDER BY video_id").all<{ video_id: string }>())
    .results.map((row) => row.video_id);

beforeEach(async () => {
  await env.DB.exec("DELETE FROM recap_periods; DELETE FROM streams; DELETE FROM twitch_streams; DELETE FROM twitch_accounts;");
  await upsertChannelId(env.DB, CH, NOW);
  await upsertChannelId(env.DB, CH2, NOW);
  await ensurePeriodRows(env.DB, [parsePeriodId("2026-10")]);
});

describe("recheckPeriod", () => {
  it("tombstones ids a successful videos.list leaves out, among the records of the period's sessions", async () => {
    await upsertStreamsBatch(env.DB, [
      ended("oct-a", "2026-10-05 20:00"), ended("oct-b", "2026-10-20 21:00"), ended("nov-1-early", "2026-11-01 01:00"),
      ended("nov-3", "2026-11-03 12:00"), ended("sep-30", "2026-09-30 23:00"),
    ], NOW);
    const asked: string[] = [];
    const result = await recheckPeriod(env.DB, async (ids) => { asked.push(...ids); return ids.filter((id) => id !== "oct-b").map(video); }, parsePeriodId("2026-10"), NOW, 10);
    expect(result).toEqual({ done: true, checked: 2, missing: 1 });
    expect(asked.sort()).toEqual(["oct-a", "oct-b"]); // nov-1-early starts a session of its own, after the period
    expect(await availability("oct-b")).toBe("unavailable");
    expect(await availability("oct-a")).toBe("available");
    expect((await getPeriodRow(env.DB, "2026-10"))!.recheckedAt).toBe(NOW);
  });
  it("a failed call tombstones nothing in its batch and keeps the cursor (Review Focus 4)", async () => {
    await seedOctober();
    // 75 October ids v00…v74; the first call returns all but v10, the second throws
    let call = 0;
    await expect(recheckPeriod(env.DB, async (ids) => { if (call++ === 1) throw new Error("videos.list failed (500)"); return ids.filter((id) => id !== "v10").map(video); }, parsePeriodId("2026-10"), NOW, 10))
      .rejects.toThrow("videos.list failed");
    expect(await unavailableIds()).toEqual(["v10"]);
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ recheckCursor: "v49", recheckedAt: null });
  });
  it("stops at the call budget and resumes from the cursor", async () => {
    await seedOctober();
    // the same 75 ids, all returned
    expect(await recheckPeriod(env.DB, async (ids) => ids.map(video), parsePeriodId("2026-10"), NOW, 1)).toEqual({ done: false, checked: 50, missing: 0 });
    expect(await recheckPeriod(env.DB, async (ids) => ids.map(video), parsePeriodId("2026-10"), NOW, 1)).toEqual({ done: true, checked: 25, missing: 0 });
  });

  it("covers the period from its first instant to its last, however the timestamp is written", async () => {
    const withMillis = (id: string, start: string, channelId = CH) => ({ ...span(id, start, 1, channelId), actualStart: new Date(tpe(start)).toISOString() });
    // The records after the period are on another channel, so the session "last" starts cannot take them in.
    await upsertStreamsBatch(env.DB, [
      ended("before", "2026-09-30 23:59:59"), ended("first", "2026-10-01 00:00"), withMillis("first-ms", "2026-10-01 00:00"),
      ended("last", "2026-10-31 23:59:59"), span("after", "2026-11-01 00:00", 1, CH2), withMillis("after-ms", "2026-11-01 00:00", CH2),
    ], NOW);
    const asked: string[] = [];
    await recheckPeriod(env.DB, async (ids) => { asked.push(...ids); return ids.map(video); }, parsePeriodId("2026-10"), NOW, 10);
    expect(asked).toEqual(["first", "first-ms", "last"]);
  });
  it("follows a session past the period's end through every record that overlaps it, however long it runs", async () => {
    await upsertStreamsBatch(env.DB, [
      // 22-hour records, each starting before the one before it ends: one session, which starts on October 31
      span("c1", "2026-10-31 20:00", 22), span("c2", "2026-11-01 17:00", 22), span("c3", "2026-11-02 14:00", 22),
      span("next", "2026-11-03 12:00", 1), // starts as c3 ends, so it begins a session of its own
      span("other", "2026-11-01 18:00", 2, CH2), // overlaps in time, but on another channel
    ], NOW);
    const asked: string[] = [];
    await recheckPeriod(env.DB, async (ids) => { asked.push(...ids); return ids.map(video); }, parsePeriodId("2026-10"), NOW, 10);
    expect(asked).toEqual(["c1", "c2", "c3"]);
  });
  it("asks about a record that starts in the period even when it continues a session from the period before", async () => {
    await upsertStreamsBatch(env.DB, [span("sep", "2026-09-30 22:00", 4), span("oct", "2026-10-01 01:00", 2)], NOW);
    const asked: string[] = [];
    await recheckPeriod(env.DB, async (ids) => { asked.push(...ids); return ids.map(video); }, parsePeriodId("2026-10"), NOW, 10);
    expect(asked).toEqual(["oct"]);
  });
  it("follows a session through a consented Twitch stream, and asks YouTube only about YouTube ids", async () => {
    await consentedTwitchStream("t1", new Date(tpe("2026-11-01 05:00")).toISOString(), new Date(tpe("2026-11-02 03:00")).toISOString());
    // y1 runs into the Twitch stream, and the Twitch stream into y2, which starts more than a day after October ends
    await upsertStreamsBatch(env.DB, [span("y1", "2026-10-31 22:00", 8), span("y2", "2026-11-02 02:00", 2)], NOW);
    const asked: string[] = [];
    await recheckPeriod(env.DB, async (ids) => { asked.push(...ids); return ids.map(video); }, parsePeriodId("2026-10"), NOW, 10);
    expect(asked).toEqual(["y1", "y2"]);
  });
  it("follows a session to a record that starts less than a second before the session ends, however the timestamps are written", async () => {
    // The Twitch stream ends half a second into 02:00:00, as an observed end can. y2 starts at 02:00:00, written as YouTube writes it.
    await consentedTwitchStream("t1", new Date(tpe("2026-11-01 05:00")).toISOString(), new Date(tpe("2026-11-02 02:00") + 500).toISOString());
    await upsertStreamsBatch(env.DB, [span("y1", "2026-10-31 22:00", 8), span("y2", "2026-11-02 02:00", 1)], NOW);
    const asked: string[] = [];
    await recheckPeriod(env.DB, async (ids) => { asked.push(...ids); return ids.map(video); }, parsePeriodId("2026-10"), NOW, 10);
    expect(asked).toEqual(["y1", "y2"]);
  });
  it("asks only about ended records that are still available", async () => {
    await upsertStreamsBatch(env.DB, [
      ended("oct-a", "2026-10-05 20:00"), { ...ended("oct-live", "2026-10-05 21:00"), status: "live", actualEnd: null }, ended("oct-gone", "2026-10-05 22:00"),
    ], NOW);
    await markStreamsUnavailableBatch(env.DB, ["oct-gone"], NOW);
    const asked: string[] = [];
    const result = await recheckPeriod(env.DB, async (ids) => { asked.push(...ids); return ids.map(video); }, parsePeriodId("2026-10"), NOW, 10);
    expect(result).toEqual({ done: true, checked: 1, missing: 0 });
    expect(asked).toEqual(["oct-a"]);
  });
  it("is done at once, without a call, when the period has nothing to check", async () => {
    const fetchVideoDetails = vi.fn(async (ids: string[]) => ids.map(video));
    expect(await recheckPeriod(env.DB, fetchVideoDetails, parsePeriodId("2026-10"), NOW, 10)).toEqual({ done: true, checked: 0, missing: 0 });
    expect(fetchVideoDetails).not.toHaveBeenCalled();
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ recheckCursor: null, recheckedAt: NOW });
  });
  it.each([
    { count: 50, result: { done: true, checked: 50, missing: 0 }, row: { recheckCursor: null, recheckedAt: NOW } },
    { count: 51, result: { done: false, checked: 50, missing: 0 }, row: { recheckCursor: "v49", recheckedAt: null } },
  ])("a budget of one call with $count records is done: $result.done", async ({ count, result, row }) => {
    await seedOctober(count);
    expect(await recheckPeriod(env.DB, async (ids) => ids.map(video), parsePeriodId("2026-10"), NOW, 1)).toEqual(result);
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject(row);
  });
  it("resumes after a failed call at the saved cursor, then records that the recheck is complete", async () => {
    await seedOctober();
    let call = 0;
    await expect(recheckPeriod(env.DB, async (ids) => { if (call++ === 1) throw new Error("videos.list failed (500)"); return ids.filter((id) => id !== "v10").map(video); }, parsePeriodId("2026-10"), NOW, 10))
      .rejects.toThrow("videos.list failed");
    const asked: string[] = [];
    const result = await recheckPeriod(env.DB, async (ids) => { asked.push(...ids); return ids.map(video); }, parsePeriodId("2026-10"), LATER, 10);
    expect(result).toEqual({ done: true, checked: 25, missing: 0 });
    expect(asked).toEqual(OCTOBER_IDS.slice(50));
    expect(await unavailableIds()).toEqual(["v10"]);
    expect(await getPeriodRow(env.DB, "2026-10")).toMatchObject({ recheckCursor: null, recheckedAt: LATER });
  });
});
