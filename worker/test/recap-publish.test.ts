import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:test";
import { upsertChannelId } from "../src/db";
import {
  RECAP_INDEX_KEY, deleteRecapObjects, listRecapKeys, recapChannelKey, recapPeriodPrefix, writeRecapJson,
} from "../src/r2";
import { rulesSnapshot } from "../src/recap/config";
import { parsePeriodId } from "../src/recap/period";
import {
  publishPeriod, RecapStateError, removeChannelRecaps, storedPeriod, syncChannelPublication, unpublishPeriod, writeRecapIndex,
} from "../src/recap/publish";
import { ensurePeriodRows, getPeriodRow, getResult, markComputed, replaceResults, savePrefs, setPublishedAt } from "../src/recap/store";
import type { Period, RecapDocument, RecapIndex } from "../src/recap/types";
import { CH, CH2, CH3, LATER, NOW, sampleDocument } from "./recap-helpers";

const YEAR = parsePeriodId("2026");
const OCT = parsePeriodId("2026-10");
const NOV = parsePeriodId("2026-11");
const DEC = parsePeriodId("2026-12");
const key = (p: string, c: string) => `streams/v1/recap/${p}/channels/${c}.json`;
/** Five minutes, and never stale after that, even when the origin fails: a removal, hold, opt-out or hidden card is gone from caches by then. */
const CACHE_CONTROL = "public, max-age=300, must-revalidate";

/** Deletes everything under `streams/v1/recap/` with the raw bucket, so the cleanup does not rely on the code under test. */
async function clearRecapObjects(): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await env.DATA_PUBLIC.list({ prefix: "streams/v1/recap/", cursor });
    if (page.objects.length > 0) await env.DATA_PUBLIC.delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
}

const results = (period: Period, state: "open" | "frozen", channelIds: string[]) =>
  channelIds.map((channelId) => ({ channelId, document: sampleDocument({ period, state }, channelId), anomalies: [] }));

/** A period that is frozen, and has a result for each of the channels, but is not published. */
async function freezePeriod(period: Period, channelIds: string[]): Promise<void> {
  await ensurePeriodRows(env.DB, [period]);
  await markComputed(env.DB, period.id, "frozen", NOW);
  await replaceResults(env.DB, period.id, results(period, "frozen", channelIds), NOW, "all");
}

/**
 * An open year with a result for each channel it is given, each document counted to the day it is paired with, as
 * `computePeriods` stores a year that is cut early. The year is not published.
 */
async function openYear(documents: [channelId: string, to: string][]): Promise<void> {
  await ensurePeriodRows(env.DB, [YEAR]);
  await markComputed(env.DB, "2026", "open", NOW);
  await replaceResults(env.DB, "2026", documents.map(([channelId, to]) => (
    { channelId, document: sampleDocument({ period: { ...YEAR, to }, state: "open" }, channelId), anomalies: [] }
  )), NOW, "all");
}

const readIndex = async () => (await env.DATA_PUBLIC.get(RECAP_INDEX_KEY))!.json<RecapIndex>();
const readDoc = async (periodId: string, channelId: string) => (await env.DATA_PUBLIC.get(key(periodId, channelId)))!.json<RecapDocument>();
const allKeys = () => listRecapKeys(env.DATA_PUBLIC, "streams/v1/recap/");

beforeEach(async () => {
  await env.DB.exec("DELETE FROM recap_results; DELETE FROM recap_channel_prefs; DELETE FROM recap_names; DELETE FROM recap_dirty; DELETE FROM recap_periods;");
  await clearRecapObjects();
  for (const id of [CH, CH2, CH3]) await upsertChannelId(env.DB, id, NOW);
  await freezePeriod(OCT, [CH, CH2, CH3]);
  await ensurePeriodRows(env.DB, [NOV]);
  await markComputed(env.DB, "2026-11", "open", NOW);
  await replaceResults(env.DB, "2026-11", results(NOV, "open", [CH]), NOW, "all");
});

afterEach(() => vi.restoreAllMocks());

describe("publishing a period", () => {
  it("publishes a frozen period: one rendered object per visible channel, plus the index", async () => {
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: ["records"] }, NOW);
    await savePrefs(env.DB, { channelId: CH2, hold: true, optedOut: false, hiddenCards: [] }, NOW);
    expect(await publishPeriod(env, "2026-10", NOW)).toEqual({ written: 2, removed: 0 });
    const obj = await env.DATA_PUBLIC.get(key("2026-10", CH));
    expect(obj!.httpMetadata).toMatchObject({ contentType: "application/json", cacheControl: CACHE_CONTROL });
    const doc = await obj!.json<RecapDocument>();
    expect(doc.cards).not.toContain("records");
    expect(doc.records).toBeNull();
    expect(await env.DATA_PUBLIC.get(key("2026-10", CH2))).toBeNull();
    const index = await (await env.DATA_PUBLIC.get(RECAP_INDEX_KEY))!.json<RecapIndex>();
    expect(index.periods.map((p) => [p.id, p.channels.map((c) => c.id)])).toEqual([["2026-10", [CH, CH3]]]);
    expect(index.periods[0]!.channels[0]!.displayName).toBe("汐月ミナ");
    expect(index.periods[0]!.rules.archetype.time.night).toBe(0.35);
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBe(NOW);
  });
  it("refuses to publish an open period", async () => {
    await expect(publishPeriod(env, "2026-11", NOW)).rejects.toBeInstanceOf(RecapStateError);
  });
  it("republishing removes stale objects; unpublishing removes all of them", async () => {
    await publishPeriod(env, "2026-10", NOW);
    await replaceResults(env.DB, "2026-10", [], NOW, [CH3]);
    expect(await publishPeriod(env, "2026-10", LATER)).toEqual({ written: 2, removed: 1 });
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBe(NOW); // the first publication time stays
    expect(await unpublishPeriod(env, "2026-10", LATER)).toEqual({ removed: 2 });
    expect(await listRecapKeys(env.DATA_PUBLIC, "streams/v1/recap/2026-10/")).toEqual([]);
    expect((await (await env.DATA_PUBLIC.get(RECAP_INDEX_KEY))!.json<RecapIndex>()).periods).toEqual([]);
  });

  it("writes the index as JSON that caches must revalidate after five minutes", async () => {
    await publishPeriod(env, "2026-10", NOW);
    expect((await env.DATA_PUBLIC.get(RECAP_INDEX_KEY))!.httpMetadata).toMatchObject({ contentType: "application/json", cacheControl: CACHE_CONTROL });
  });
  it("puts only the published period in R2: an open period's results stay in D1", async () => {
    await publishPeriod(env, "2026-10", NOW);
    expect(await allKeys()).toEqual([key("2026-10", CH), key("2026-10", CH2), key("2026-10", CH3), RECAP_INDEX_KEY]);
    expect(await getResult(env.DB, "2026-11", CH)).not.toBeNull();
  });
  it("republishing after a hold or an opt-out removes that channel's object, though its result is still stored", async () => {
    await publishPeriod(env, "2026-10", NOW);
    await savePrefs(env.DB, { channelId: CH2, hold: true, optedOut: false, hiddenCards: [] }, NOW);
    await savePrefs(env.DB, { channelId: CH3, hold: false, optedOut: true, hiddenCards: [] }, NOW);
    expect(await publishPeriod(env, "2026-10", LATER)).toEqual({ written: 1, removed: 2 });
    expect(await listRecapKeys(env.DATA_PUBLIC, "streams/v1/recap/2026-10/")).toEqual([key("2026-10", CH)]);
    expect((await readIndex()).periods[0]!.channels.map((c) => c.id)).toEqual([CH]);
  });
  it("refuses a period with no row, and an id that is not a period", async () => {
    await expect(publishPeriod(env, "2027-01", NOW)).rejects.toBeInstanceOf(RecapStateError);
    await expect(publishPeriod(env, "2026-13", NOW)).rejects.toThrow(/invalid recap period id/);
    await expect(unpublishPeriod(env, "../x", NOW)).rejects.toThrow(/invalid recap period id/);
    expect(await allKeys()).toEqual([]);
  });
  it("what must no longer be public is removed before anything is written", async () => {
    await publishPeriod(env, "2026-10", NOW);
    await savePrefs(env.DB, { channelId: CH2, hold: true, optedOut: false, hiddenCards: [] }, NOW);
    vi.spyOn(env.DATA_PUBLIC, "put").mockRejectedValueOnce(new Error("R2 is down"));
    await expect(publishPeriod(env, "2026-10", LATER)).rejects.toThrow("R2 is down");
    expect(await env.DATA_PUBLIC.get(key("2026-10", CH2))).toBeNull();
  });

  describe("an open year cut early", () => {
    it("publishes an open year whose documents end on the last day of a frozen month", async () => {
      await freezePeriod(NOV, [CH]);
      await openYear([[CH, "2026-11-30"], [CH2, "2026-11-30"]]);
      expect(await publishPeriod(env, "2026", NOW)).toEqual({ written: 2, removed: 0 });
      expect(await listRecapKeys(env.DATA_PUBLIC, "streams/v1/recap/2026/")).toEqual([key("2026", CH), key("2026", CH2)]);
      expect(await readDoc("2026", CH)).toMatchObject({ period: { to: "2026-11-30", state: "open" } });
      expect(await getPeriodRow(env.DB, "2026")).toMatchObject({ state: "open", publishedAt: NOW }); // publishing does not freeze it
      expect((await readIndex()).periods).toMatchObject([{ id: "2026", kind: "year", from: "2026-01-01", to: "2026-11-30" }]);
    });

    // Each case has everything the rule asks for but the one thing it names.
    const refusals: { name: string; setup: () => Promise<void> }[] = [
      {
        name: "its documents run to 2026-12-31",
        setup: async () => {
          await freezePeriod(NOV, [CH]);
          await freezePeriod(DEC, [CH]); // a frozen month ends on that day too, but it is the year's own last day
          await openYear([[CH, "2026-12-31"], [CH2, "2026-12-31"]]);
        },
      },
      {
        name: "they run to 2026-11-30 and 2026-11 is open",
        setup: () => openYear([[CH, "2026-11-30"], [CH2, "2026-11-30"]]),
      },
      {
        name: "they run to 2026-11-30 and there is no 2026-11 row",
        setup: async () => {
          await env.DB.prepare("DELETE FROM recap_periods WHERE period_id = '2026-11'").run();
          await openYear([[CH, "2026-11-30"], [CH2, "2026-11-30"]]);
        },
      },
      {
        name: "they run to 2026-11-15 and 2026-11 is frozen",
        setup: async () => {
          await freezePeriod(NOV, [CH]);
          await openYear([[CH, "2026-11-15"], [CH2, "2026-11-15"]]);
        },
      },
      {
        name: "one runs to 2026-11-30 and one to 2026-10-31, both months frozen",
        setup: async () => {
          await freezePeriod(NOV, [CH]); // 2026-10 is frozen already
          await openYear([[CH, "2026-11-30"], [CH2, "2026-10-31"]]);
        },
      },
      {
        name: "it has no documents",
        setup: async () => {
          await freezePeriod(NOV, [CH]);
          await openYear([]);
        },
      },
    ];

    it.each(refusals)("refuses an open year when $name", async ({ setup }) => {
      await setup();
      await expect(publishPeriod(env, "2026", NOW)).rejects.toBeInstanceOf(RecapStateError);
      expect(await allKeys()).toEqual([]);
      expect((await getPeriodRow(env.DB, "2026"))!.publishedAt).toBeNull();
    });
    it("says what an open year needs in its refusal, and leaves the refusal of any other period as it was", async () => {
      await openYear([[CH, "2026-12-31"]]);
      await expect(publishPeriod(env, "2026", NOW)).rejects.toHaveProperty(
        "message", "recap period 2026 is not frozen, so it cannot be published; an open year needs documents that all end on the last day of a frozen month",
      );
      // An open month and a year with no row keep the message they had.
      await expect(publishPeriod(env, "2026-11", NOW)).rejects.toHaveProperty("message", "recap period 2026-11 is not frozen, so it cannot be published");
      await expect(publishPeriod(env, "2027", NOW)).rejects.toHaveProperty("message", "recap period 2027 is not frozen, so it cannot be published");
    });
  });
});

describe("a publication that fails partway (R18)", () => {
  const octKeys = () => listRecapKeys(env.DATA_PUBLIC, "streams/v1/recap/2026-10/");
  /** Makes the write of `failing` reject, and lets every other write through. */
  const failWrite = (failing: string) => {
    const put = env.DATA_PUBLIC.put.bind(env.DATA_PUBLIC);
    vi.spyOn(env.DATA_PUBLIC, "put").mockImplementation(async (name, value, options) => {
      if (name === failing) throw new Error("R2 is down");
      return put(name, value, options);
    });
  };
  const failures = [
    { name: "an object write", failing: key("2026-10", CH2) }, // CH's object is written before CH2's fails
    { name: "the index write", failing: RECAP_INDEX_KEY },
  ];

  it.each(failures)("a first publish whose $name fails removes every object it wrote, and stays unpublished", async ({ failing }) => {
    failWrite(failing);
    await expect(publishPeriod(env, "2026-10", NOW)).rejects.toThrow("R2 is down");
    expect(await octKeys()).toEqual([]);
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBeNull();
    expect(await env.DATA_PUBLIC.get(RECAP_INDEX_KEY)).toBeNull();
  });
  it.each(failures)("a republish whose $name fails keeps its first publication time and its objects", async ({ failing }) => {
    await publishPeriod(env, "2026-10", NOW);
    failWrite(failing);
    await expect(publishPeriod(env, "2026-10", LATER)).rejects.toThrow("R2 is down");
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBe(NOW);
    expect(await octKeys()).toEqual([key("2026-10", CH), key("2026-10", CH2), key("2026-10", CH3)]);
  });
  it("a removal that fails is logged, and the period is still marked unpublished and the first error passed on", async () => {
    failWrite(RECAP_INDEX_KEY);
    vi.spyOn(env.DATA_PUBLIC, "delete").mockRejectedValue(new Error("R2 delete failed"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(publishPeriod(env, "2026-10", NOW)).rejects.toThrow("R2 is down");
    expect((await getPeriodRow(env.DB, "2026-10"))!.publishedAt).toBeNull();
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("R2 delete failed"));
    expect(JSON.parse(String(consoleError.mock.calls[0]![0]))).toMatchObject({ period: "2026-10" });
  });
  it("an object a failed first publish could not take back is removed by that channel's next hold", async () => {
    failWrite(RECAP_INDEX_KEY);
    vi.spyOn(env.DATA_PUBLIC, "delete").mockRejectedValueOnce(new Error("R2 delete failed"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(publishPeriod(env, "2026-10", NOW)).rejects.toThrow("R2 is down");
    expect(await octKeys()).toEqual([key("2026-10", CH), key("2026-10", CH2), key("2026-10", CH3)]); // left behind
    vi.restoreAllMocks();
    await savePrefs(env.DB, { channelId: CH, hold: true, optedOut: false, hiddenCards: [] }, LATER);
    await syncChannelPublication(env, CH, LATER);
    expect(await octKeys()).toEqual([key("2026-10", CH2), key("2026-10", CH3)]);
    expect(await env.DATA_PUBLIC.get(RECAP_INDEX_KEY)).toBeNull(); // nothing is published, so there is still no index
  });
});

describe("the index", () => {
  it("lists the published periods, latest first and a year before the month it ends with", async () => {
    await freezePeriod(YEAR, [CH2]);
    await freezePeriod(DEC, [CH3, CH]);
    for (const id of ["2026-10", "2026-12", "2026"]) await publishPeriod(env, id, NOW);
    const index = await readIndex();
    expect(index).toMatchObject({ version: "1.0.0", generated_at: NOW });
    expect(index.periods.map((p) => [p.id, p.kind, p.from, p.to, p.publishedAt])).toEqual([
      ["2026", "year", "2026-01-01", "2026-12-31", NOW],
      ["2026-12", "month", "2026-12-01", "2026-12-31", NOW],
      ["2026-10", "month", "2026-10-01", "2026-10-31", NOW],
    ]);
    expect(index.periods[1]!.channels.map((c) => c.id)).toEqual([CH, CH3]);
    await unpublishPeriod(env, "2026-12", LATER);
    const after = await readIndex();
    expect(after.generated_at).toBe(LATER);
    expect(after.periods.map((p) => p.id)).toEqual(["2026", "2026-10"]);
  });
  it("puts an early year before the month it ends with", async () => {
    await freezePeriod(NOV, [CH]);
    await openYear([[CH, "2026-11-30"], [CH2, "2026-11-30"]]);
    for (const id of ["2026-11", "2026"]) await publishPeriod(env, id, NOW);
    expect((await readIndex()).periods.map((p) => [p.id, p.to])).toEqual([["2026", "2026-11-30"], ["2026-11", "2026-11-30"]]);
  });
  it("dates an early year by every stored document, so that a year whose channels are all held still ends at its cutoff", async () => {
    await freezePeriod(NOV, [CH]);
    await openYear([[CH, "2026-11-30"], [CH2, "2026-11-30"]]);
    await publishPeriod(env, "2026", NOW);
    for (const channelId of [CH, CH2]) await savePrefs(env.DB, { channelId, hold: true, optedOut: false, hiddenCards: [] }, NOW);
    expect((await writeRecapIndex(env, LATER)).periods).toMatchObject([{ id: "2026", to: "2026-11-30", channels: [] }]);
  });
  it("takes a period's dates from its first stored document, or from its id when it has none", () => {
    const early = sampleDocument({ period: { ...YEAR, to: "2026-11-30" }, state: "open" });
    // Only the id, the kind and the dates: the document's own `tz` and `state` are not the index's.
    expect(storedPeriod("2026", [early])).toEqual({ id: "2026", kind: "year", from: "2026-01-01", to: "2026-11-30" });
    expect(storedPeriod("2026", [])).toEqual(YEAR);
    expect(storedPeriod("2026-10", [])).toEqual(OCT);
  });
  it("is built from D1: the rules the period was computed under, and channels whose objects R2 has lost", async () => {
    await publishPeriod(env, "2026-10", NOW);
    const current = rulesSnapshot();
    const stored = { ...current, archetype: { ...current.archetype, time: { ...current.archetype.time, night: 0.4 } } };
    await env.DB.prepare("UPDATE recap_periods SET rules = ?1 WHERE period_id = '2026-10'").bind(JSON.stringify(stored)).run();
    await env.DATA_PUBLIC.delete(key("2026-10", CH3));
    const index = await writeRecapIndex(env, LATER);
    expect(index.periods[0]!.rules.archetype.time.night).toBe(0.4);
    expect(index.periods[0]!.channels.map((c) => c.id)).toEqual([CH, CH2, CH3]);
    expect(await readIndex()).toEqual(index);
  });
  it("is empty while nothing is published", async () => {
    expect(await writeRecapIndex(env, NOW)).toEqual({ version: "1.0.0", generated_at: NOW, periods: [] });
  });
  it("refuses a published period that has no stored rules, with a plain error that names it", async () => {
    await ensurePeriodRows(env.DB, [YEAR]); // never computed, so it has no rules
    await setPublishedAt(env.DB, "2026", NOW);
    const failure = writeRecapIndex(env, NOW);
    await expect(failure).rejects.toThrow("recap period 2026 is published but has no stored rules");
    // A broken invariant, not the state of the period being published: the routes answer it with a logged 500.
    await expect(failure).rejects.not.toBeInstanceOf(RecapStateError);
  });
});

describe("one channel's publication", () => {
  it("writes nothing to R2 while no period is published", async () => {
    await syncChannelPublication(env, CH, NOW);
    expect(await listRecapKeys(env.DATA_PUBLIC, "streams/v1/recap/")).toEqual([]);
  });
  it("removes the channel's object from every period that is not published, and rewrites it in the published ones", async () => {
    await freezePeriod(DEC, [CH]);
    await publishPeriod(env, "2026-12", NOW);
    await env.DATA_PUBLIC.put(key("2026-10", CH), "{}"); // under a frozen period that is not published
    await env.DATA_PUBLIC.put(key("2026-11", CH), "{}"); // and under an open one
    await env.DATA_PUBLIC.put(key("2026-10", CH2), "{}"); // another channel's object is not this sync's to remove
    await syncChannelPublication(env, CH, LATER);
    expect(await allKeys()).toEqual([key("2026-10", CH2), key("2026-12", CH), RECAP_INDEX_KEY]);
    expect(await readDoc("2026-12", CH)).toEqual((await getResult(env.DB, "2026-12", CH))!.document);
    expect((await readIndex()).generated_at).toBe(LATER);
  });
  it("hold and release touch only that channel", async () => {
    await publishPeriod(env, "2026-10", NOW);
    await savePrefs(env.DB, { channelId: CH, hold: true, optedOut: false, hiddenCards: [] }, NOW);
    await syncChannelPublication(env, CH, NOW);
    expect(await env.DATA_PUBLIC.get(key("2026-10", CH))).toBeNull();
    expect(await env.DATA_PUBLIC.get(key("2026-10", CH2))).not.toBeNull();
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: [] }, NOW);
    await syncChannelPublication(env, CH, NOW);
    expect(await env.DATA_PUBLIC.get(key("2026-10", CH))).not.toBeNull();
  });
  it("opt-out deletes stored results and public objects in every period", async () => {
    await publishPeriod(env, "2026-10", NOW);
    await removeChannelRecaps(env, CH, NOW);
    expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
    expect(await getResult(env.DB, "2026-11", CH)).toBeNull();
    expect(await env.DATA_PUBLIC.get(key("2026-10", CH))).toBeNull();
    expect((await (await env.DATA_PUBLIC.get(RECAP_INDEX_KEY))!.json<RecapIndex>()).periods[0]!.channels.map((c) => c.id)).toEqual([CH2, CH3]);
  });

  it("hold and release reach every published period, and never write one that is not published", async () => {
    await freezePeriod(DEC, [CH]);
    await publishPeriod(env, "2026-10", NOW);
    await publishPeriod(env, "2026-12", NOW);
    await savePrefs(env.DB, { channelId: CH, hold: true, optedOut: false, hiddenCards: [] }, NOW);
    await syncChannelPublication(env, CH, LATER);
    expect(await allKeys()).toEqual([key("2026-10", CH2), key("2026-10", CH3), RECAP_INDEX_KEY]);
    expect((await readIndex()).periods.map((p) => [p.id, p.channels.map((c) => c.id)])).toEqual([["2026-12", []], ["2026-10", [CH2, CH3]]]);
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: [] }, NOW);
    await syncChannelPublication(env, CH, LATER);
    // CH has a result in the open 2026-11 too, and it stays out of R2
    expect(await allKeys()).toEqual([key("2026-10", CH), key("2026-10", CH2), key("2026-10", CH3), key("2026-12", CH), RECAP_INDEX_KEY]);
  });
  it("hiding and showing a card rewrites that channel's objects at once, and leaves the stored documents whole", async () => {
    await freezePeriod(DEC, [CH, CH2]);
    await publishPeriod(env, "2026-10", NOW);
    await publishPeriod(env, "2026-12", NOW);
    const put = vi.spyOn(env.DATA_PUBLIC, "put");
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: ["records", "calendar"] }, NOW);
    await syncChannelPublication(env, CH, LATER);
    expect(put.mock.calls.map(([k]) => k).sort()).toEqual([RECAP_INDEX_KEY, key("2026-10", CH), key("2026-12", CH)].sort());
    for (const period of ["2026-10", "2026-12"]) {
      expect(await readDoc(period, CH)).toMatchObject({ records: null, calendar: null, summary: { longest: null } });
      expect((await readDoc(period, CH)).cards).not.toContain("records");
      expect((await getResult(env.DB, period, CH))!.document.records).not.toBeNull(); // D1 keeps the whole document
      expect((await readDoc(period, CH2)).records).not.toBeNull();
    }
    await savePrefs(env.DB, { channelId: CH, hold: false, optedOut: false, hiddenCards: [] }, NOW);
    await syncChannelPublication(env, CH, LATER);
    for (const period of ["2026-10", "2026-12"]) {
      expect(await readDoc(period, CH)).toEqual((await getResult(env.DB, period, CH))!.document);
    }
  });
  it("an opt-out removes the channel's object from every period the table has, published or not", async () => {
    await publishPeriod(env, "2026-10", NOW);
    await env.DATA_PUBLIC.put(key("2026-11", CH), "{}"); // an object under a period that is not published
    await removeChannelRecaps(env, CH, LATER);
    expect(await allKeys()).toEqual([key("2026-10", CH2), key("2026-10", CH3), RECAP_INDEX_KEY]);
  });
  it("an opt-out with a bad channel id changes nothing", async () => {
    await publishPeriod(env, "2026-10", NOW);
    await expect(removeChannelRecaps(env, "UCshort", LATER)).rejects.toThrow(/invalid recap channel id/);
    expect(await getResult(env.DB, "2026-10", CH)).not.toBeNull();
    expect(await allKeys()).toHaveLength(4);
  });
});

describe("keys and R2 helpers", () => {
  it("refuses keys built from bad ids (Review Focus 5)", () => {
    for (const [p, c] of [["2026-13", CH], ["../x", CH], ["2026", "UCshort"], ["2026", `${CH}/../x`]]) {
      expect(() => recapChannelKey(p!, c!)).toThrow();
    }
    expect(recapChannelKey("2026-10", CH)).toBe(key("2026-10", CH));
  });
  it("takes only strict ASCII ids: not a trailing newline, not full-width letters", () => {
    expect(recapPeriodPrefix("2026")).toBe("streams/v1/recap/2026/");
    expect(recapPeriodPrefix("2026-10")).toBe("streams/v1/recap/2026-10/");
    for (const id of ["2026-00", "2026-1", "20260", "26", "", " 2026", "2026\n", "2026-10/", "2026/../x", "２０２６"]) {
      expect(() => recapPeriodPrefix(id)).toThrow(/invalid recap period id/);
    }
    expect(recapChannelKey("2026", `UC${"a-_".repeat(7)}a`)).toBe(key("2026", `UC${"a-_".repeat(7)}a`));
    for (const id of [`${CH}\n`, `UC${"ａ".repeat(22)}`, `uc${"a".repeat(22)}`, `UC${"a".repeat(21)}`, `UC${"a".repeat(23)}`, ""]) {
      expect(() => recapChannelKey("2026", id)).toThrow(/invalid recap channel id/);
    }
  });
  it("lists past the first page and deletes 1000 keys to a call", async () => {
    const keys = Array.from({ length: 1005 }, (_, i) => key("2026-10", `UC${String(i).padStart(22, "0")}`));
    for (let i = 0; i < keys.length; i += 100) await Promise.all(keys.slice(i, i + 100).map((k) => env.DATA_PUBLIC.put(k, "{}")));
    const list = vi.spyOn(env.DATA_PUBLIC, "list");
    expect(await listRecapKeys(env.DATA_PUBLIC, "streams/v1/recap/2026-10/")).toEqual(keys);
    expect(list).toHaveBeenCalledTimes(2);
    const del = vi.spyOn(env.DATA_PUBLIC, "delete");
    await deleteRecapObjects(env.DATA_PUBLIC, keys);
    expect(del.mock.calls.map(([batch]) => (batch as string[]).length)).toEqual([1000, 5]);
    expect(await allKeys()).toEqual([]);
    del.mockClear();
    await deleteRecapObjects(env.DATA_PUBLIC, []);
    expect(del).not.toHaveBeenCalled();
  });
  it("touches only the recap prefix, and checks every key before it deletes one", async () => {
    await env.DATA_PUBLIC.put(key("2026-10", CH), "{}");
    await expect(deleteRecapObjects(env.DATA_PUBLIC, [key("2026-10", CH), "streams/v1/archive/index.json"])).rejects.toThrow(/not a recap key/);
    expect(await env.DATA_PUBLIC.get(key("2026-10", CH))).not.toBeNull();
    await expect(writeRecapJson(env.DATA_PUBLIC, "vod/x.json", {})).rejects.toThrow(/not a recap key/);
    expect(await env.DATA_PUBLIC.get("vod/x.json")).toBeNull();
    for (const prefix of ["streams/v1/", "streams/v1/recap", ""]) {
      await expect(listRecapKeys(env.DATA_PUBLIC, prefix)).rejects.toThrow(/not a recap key/);
    }
  });
});
