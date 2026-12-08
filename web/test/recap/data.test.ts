import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpStatusError } from "@/lib/data-cache";
import {
  BOTH_SEGMENT_MIN_SHARE, RECAP_FIRST_YEAR, SHARE_SIZES, SITE_COVERAGE, SITE_MONTH_COVERAGE, STREAK_HEADLINE_MIN_DAYS,
  TYPICAL_START_MIN_SHARE, recapHashtag,
} from "@/lib/recap/config";
import {
  EMPTY_RECAP_INDEX, fetchRecapDocument, fetchRecapIndex, findPeriod, listsChannel, parseMonthParam,
  parseRecapDocument, parseRecapIndex, periodIdOf, recapBaseUrl, recapDocumentUrl, recapIndexUrl,
} from "@/lib/recap/data";
import { coverageText } from "@/lib/recap/format";
import { MINA_ID, MINA_SLUG, RULES, monthDocument, recapIndex, yearDocument } from "../fixtures/recap";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const INDEX_URL = "https://d/recap/index.json";
const DOCUMENT_URL = `https://d/recap/2026/channels/${MINA_ID}.json`;

const json = (body: unknown) => new Response(JSON.stringify(body));
const failure = (status: number) => new Response("failed", { status });

/** The one entry data-cache.ts has stored. */
function storedEntry(): { savedAt: number; expiresAt: number; priority: number } {
  expect(localStorage.length).toBe(1);
  return JSON.parse(localStorage.getItem(localStorage.key(0)!)!);
}

describe("recap URLs", () => {
  it("puts recap/ next to the snapshot, whatever follows the file name", () => {
    expect(recapBaseUrl("https://data.oshi.tw/streams/v1/snapshot.json?x=1")).toBe("https://data.oshi.tw/streams/v1/recap/");
    expect(recapBaseUrl("https://data.oshi.tw/streams/v1/snapshot.json#top")).toBe("https://data.oshi.tw/streams/v1/recap/");
    expect(recapBaseUrl("/streams-sample.json")).toBe("/recap/");
  });

  it("names the index and a channel's document inside it", () => {
    expect(recapIndexUrl("https://d/recap/")).toBe("https://d/recap/index.json");
    expect(recapDocumentUrl("https://d/recap/", "2026-11", MINA_ID)).toBe(`https://d/recap/2026-11/channels/${MINA_ID}.json`);
    expect(recapDocumentUrl("https://d/recap/", "2026", MINA_ID)).toBe(DOCUMENT_URL);
  });

  describe("from the configured snapshot URL", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.resetModules();
    });

    it("defaults to the production snapshot and its recap/ directory", async () => {
      vi.stubEnv("NEXT_PUBLIC_SNAPSHOT_URL", undefined);
      vi.resetModules();
      const { SNAPSHOT_URL } = await import("@/lib/snapshot");
      const { RECAP_BASE_URL } = await import("@/lib/recap/data");
      expect(SNAPSHOT_URL).toBe("https://data.oshi.tw/streams/v1/snapshot.json");
      expect(RECAP_BASE_URL).toBe("https://data.oshi.tw/streams/v1/recap/");
    });

    it("follows NEXT_PUBLIC_SNAPSHOT_URL", async () => {
      vi.stubEnv("NEXT_PUBLIC_SNAPSHOT_URL", "/streams-sample.json");
      vi.resetModules();
      const { SNAPSHOT_URL } = await import("@/lib/snapshot");
      const { RECAP_BASE_URL } = await import("@/lib/recap/data");
      expect(SNAPSHOT_URL).toBe("/streams-sample.json");
      expect(RECAP_BASE_URL).toBe("/recap/");
    });
  });
});

describe("recap config", () => {
  it("fixes the first year and the three thresholds", () => {
    expect([RECAP_FIRST_YEAR, TYPICAL_START_MIN_SHARE, STREAK_HEADLINE_MIN_DAYS, BOTH_SEGMENT_MIN_SHARE]).toEqual([2026, 0.2, 3, 0.01]);
  });

  it("sizes the share images", () => {
    expect(SHARE_SIZES).toEqual({
      story: { width: 1080, height: 1920 }, post: { width: 1080, height: 1350 }, landscape: { width: 1200, height: 630 },
    });
  });

  it("makes the hashtag from the year", () => {
    expect(recapHashtag(2026)).toBe("#2026直播回顧");
    expect(recapHashtag(2027)).toBe("#2027直播回顧");
  });

  it("words the site's coverage for 2026 only", () => {
    expect(SITE_COVERAGE[2026]).toBe("YouTube 全年 · Twitch 10/1 起");
    expect(SITE_COVERAGE[2027]).toBeUndefined();
  });

  it("words the coverage of any month as whole on both platforms, as the pill of a cover does", () => {
    const november = { id: "2026-11", kind: "month", from: "2026-11-01", to: "2026-11-30" } as const;
    const bothFromTheFirst = { youtube: { from: november.from }, twitch: { from: november.from }, twitchAccountNotCovered: false };
    expect(SITE_MONTH_COVERAGE).toBe("YouTube 和 Twitch 全月");
    expect(SITE_MONTH_COVERAGE).toBe(coverageText(bothFromTheFirst, november));
  });
});

describe("period ids", () => {
  it("writes a year and a month the way the Worker does", () => {
    expect(periodIdOf(2026, null)).toBe("2026");
    expect(periodIdOf(2026, 1)).toBe("2026-01");
    expect(periodIdOf(2026, 11)).toBe("2026-11");
  });

  it("reads ?month= as a month number, or null when it is absent", () => {
    expect(parseMonthParam(null)).toBeNull();
    expect(parseMonthParam("11")).toBe(11);
    expect(parseMonthParam("01")).toBe(1);
    for (let month = 1; month <= 12; month++) expect(parseMonthParam(String(month))).toBe(month);
  });

  it("calls anything else invalid", () => {
    for (const bad of ["13", "0", "", "1.5", "011", "x", " 1", "+1", "-1", "１"]) expect(parseMonthParam(bad)).toBe("invalid");
  });
});

describe("parseRecapIndex", () => {
  it("accepts the index the Worker writes, with its periods in the same order", () => {
    const parsed = parseRecapIndex(JSON.parse(JSON.stringify(recapIndex())));
    expect(parsed).toEqual(recapIndex());
    expect(parsed.periods.map((period) => period.id)).toEqual(["2026", "2026-12", "2026-11", "2026-10"]);
  });

  it("rejects anything that is not a version 1 index with a periods array", () => {
    expect(() => parseRecapIndex({ version: "2.0.0", periods: [] })).toThrow("invalid recap index");
    for (const bad of [null, undefined, "index", [], { periods: [] }, { version: "1.0.0" }, { version: "1.0.0", periods: {} }]) {
      expect(() => parseRecapIndex(bad)).toThrow("invalid recap index");
    }
  });

  it("fills a missing generated_at", () => {
    expect(parseRecapIndex({ version: "1.0.0", periods: [] })).toEqual(EMPTY_RECAP_INDEX);
  });

  it("skips a period whose id, kind or channels are not valid, and keeps the others in order", () => {
    const [year, december, november, october] = recapIndex().periods;
    const invalid: unknown[] = [
      { ...year, id: "2026-13" }, { ...year, id: "2026-00" }, { ...year, id: "2026-1" }, { ...year, id: "26" },
      { ...year, id: "2026-11-01" }, { ...year, id: 2026 }, { ...year, kind: "week" }, { ...year, kind: undefined },
      { ...year, channels: undefined }, { ...year, channels: "mina" }, { ...year, channels: { id: MINA_ID } },
      { ...year, channels: [{ id: MINA_ID }] }, { ...year, channels: [{ displayName: "汐月ミナ" }] },
      { ...year, channels: [{ id: MINA_ID, displayName: "汐月ミナ" }, null] },
      null, "2026", 2026, [],
    ];
    const parsed = parseRecapIndex({
      version: "1.0.0",
      generated_at: "2027-01-05T04:00:00Z",
      periods: [...invalid.slice(0, 9), october, ...invalid.slice(9), december, november],
    });
    expect(parsed.periods.map((period) => period.id)).toEqual(["2026-10", "2026-12", "2026-11"]);
    expect(parsed.generated_at).toBe("2027-01-05T04:00:00Z");
  });

  it("keeps a period that lists no channel", () => {
    const index = recapIndex();
    index.periods[0]!.channels = [];
    expect(parseRecapIndex(index).periods[0]?.channels).toEqual([]);
  });
});

describe("parseRecapDocument", () => {
  it("accepts a year and a month document as published", () => {
    expect(parseRecapDocument(JSON.parse(JSON.stringify(yearDocument())))).toEqual(yearDocument());
    expect(parseRecapDocument(JSON.parse(JSON.stringify(monthDocument())))).toEqual(monthDocument());
  });

  it("requires version 1, a channel id, a period id and a cards array", () => {
    expect(() => parseRecapDocument({ ...yearDocument(), cards: undefined })).toThrow("invalid recap document");
    const doc = yearDocument();
    const invalid: unknown[] = [
      null, undefined, "document", [], {},
      { ...doc, version: "2.0.0" }, { ...doc, version: undefined },
      { ...doc, channel: undefined }, { ...doc, channel: null }, { ...doc, channel: { ...doc.channel, id: "" } },
      { ...doc, channel: { ...doc.channel, id: 7 } }, { ...doc, channel: { name: "汐月ミナ Channel" } },
      { ...doc, period: undefined }, { ...doc, period: { ...doc.period, id: "" } }, { ...doc, period: { ...doc.period, id: 2026 } },
      { ...doc, cards: "cover" }, { ...doc, cards: { cover: true } },
    ];
    for (const bad of invalid) expect(() => parseRecapDocument(bad)).toThrow("invalid recap document");
  });

  it("leaves the cards and blocks alone, so a card id the page does not know stays listed", () => {
    const doc = { ...yearDocument(), cards: [...yearDocument().cards, "songs", "growth"] };
    expect(parseRecapDocument(doc).cards.slice(-2)).toEqual(["songs", "growth"]);
  });
});

describe("period lookup", () => {
  it("finds a period by its id", () => {
    expect(findPeriod(recapIndex(), "2026-11")?.kind).toBe("month");
    expect(findPeriod(recapIndex(), "2026")?.kind).toBe("year");
  });

  it("answers null for a period that is not in the index", () => {
    expect(findPeriod(recapIndex(), "2027")).toBeNull();
    expect(findPeriod(recapIndex(), "2026-09")).toBeNull();
    expect(findPeriod(EMPTY_RECAP_INDEX, "2026")).toBeNull();
  });

  it("tells whether a period lists a channel, by channel id", () => {
    const year = findPeriod(recapIndex(), "2026")!;
    expect(listsChannel(year, MINA_ID)).toBe(true);
    expect(listsChannel(year, "UCsomebodyElse0000000000")).toBe(false);
    expect(listsChannel(year, MINA_SLUG)).toBe(false);
  });
});

describe("fetching", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-06T00:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("fetches and parses the index and a document", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => json(String(input) === INDEX_URL ? recapIndex() : yearDocument()));
    await expect(fetchRecapIndex(INDEX_URL)).resolves.toEqual(recapIndex());
    await expect(fetchRecapDocument(DOCUMENT_URL)).resolves.toEqual(yearDocument());
  });

  it("reads a 404 index as nothing published, and does not remember it", async () => {
    // fetchRecapIndex: a 404 means "nothing published" and is not cached, so a second call fetches again.
    const fetch404 = vi.spyOn(globalThis, "fetch").mockImplementation(async () => failure(404));
    await expect(fetchRecapIndex(INDEX_URL)).resolves.toEqual(EMPTY_RECAP_INDEX);
    await fetchRecapIndex(INDEX_URL);
    expect(fetch404).toHaveBeenCalledTimes(2);
    expect(localStorage.length).toBe(0);
  });

  it("rejects an index failure that is not a 404 with its status", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => failure(500));
    await expect(fetchRecapIndex(INDEX_URL, { force: true })).rejects.toMatchObject({ status: 500 });
    const error = await fetchRecapIndex(INDEX_URL, { force: true }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpStatusError);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ status: 500, message: "snapshot fetch failed (500)" });
    fetchMock.mockImplementation(async () => failure(403));
    await expect(fetchRecapIndex(INDEX_URL, { force: true })).rejects.toMatchObject({ status: 403 });
  });

  it("rejects an index that is not a version 1 index, and does not remember it", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({ version: "2.0.0", periods: [] }));
    await expect(fetchRecapIndex(INDEX_URL)).rejects.toThrow("invalid recap index");
    expect(localStorage.length).toBe(0);
  });

  it("rejects a document that is not there, which the viewer shows as not found", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => failure(404));
    await expect(fetchRecapDocument(DOCUMENT_URL)).rejects.toBeInstanceOf(HttpStatusError);
    await expect(fetchRecapDocument(DOCUMENT_URL)).rejects.toMatchObject({ status: 404 });
    expect(localStorage.length).toBe(0);
  });

  it("rejects a document that is not a version 1 document, and does not remember it", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({ ...yearDocument(), cards: undefined }));
    await expect(fetchRecapDocument(DOCUMENT_URL)).rejects.toThrow("invalid recap document");
    expect(localStorage.length).toBe(0);
  });

  it("hands over a cached index first, then the 404 that says nothing is published any more", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(recapIndex()));
    await fetchRecapIndex(INDEX_URL);
    vi.setSystemTime(Date.now() + 5 * MINUTE);
    fetchMock.mockImplementation(async () => failure(404));
    const onCached = vi.fn();
    await expect(fetchRecapIndex(INDEX_URL, { onCached })).resolves.toEqual(EMPTY_RECAP_INDEX);
    expect(onCached).toHaveBeenCalledWith(recapIndex());
  });

  describe("cache policy", () => {
    it("keeps an index fresh for 5 minutes, then asks again", async () => {
      const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(recapIndex()));
      await fetchRecapIndex(INDEX_URL);
      vi.setSystemTime(Date.now() + 5 * MINUTE - 1);
      await fetchRecapIndex(INDEX_URL);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      vi.setSystemTime(Date.now() + 1);
      await fetchRecapIndex(INDEX_URL);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("keeps a document fresh for an hour, then asks again", async () => {
      const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(yearDocument()));
      await fetchRecapDocument(DOCUMENT_URL);
      vi.setSystemTime(Date.now() + HOUR - 1);
      await fetchRecapDocument(DOCUMENT_URL);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      vi.setSystemTime(Date.now() + 1);
      await fetchRecapDocument(DOCUMENT_URL);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("keeps an index for a day and a document for 7 days, and evicts both before the snapshot (priority 1)", async () => {
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(recapIndex()));
      await fetchRecapIndex(INDEX_URL);
      expect(storedEntry()).toMatchObject({ priority: 0 });
      expect(storedEntry().expiresAt - storedEntry().savedAt).toBe(DAY);

      localStorage.clear();
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(yearDocument()));
      await fetchRecapDocument(DOCUMENT_URL);
      expect(storedEntry()).toMatchObject({ priority: 0 });
      expect(storedEntry().expiresAt - storedEntry().savedAt).toBe(7 * DAY);
    });
  });
});

/** Every object and array inside `value`, once for each place it is reached. */
function objectsIn(value: unknown, found: object[] = []): object[] {
  if (typeof value === "object" && value !== null) {
    found.push(value);
    for (const child of Object.values(value)) objectsIn(child, found);
  }
  return found;
}

interface Stream { id: string; platform: string; start: string; end: string; minutes: number; url: string | null; thumbnail: string | null }
const isStream = (object: object): object is Stream => "platform" in object && "start" in object && "end" in object;
const dayIndex = (date: string) => (Date.parse(date) - Date.parse("2026-01-01")) / DAY;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
/** Each run of consecutive days with a stream: the index of its first day and its length. */
function runsOf(dayMinutes: number[]): { start: number; days: number }[] {
  const runs: { start: number; days: number }[] = [];
  dayMinutes.forEach((minutes, day) => {
    if (minutes === 0) return;
    const last = runs.at(-1);
    if (last && last.start + last.days === day) last.days += 1;
    else runs.push({ start: day, days: 1 });
  });
  return runs;
}
/** The index of the largest value, which must be the only one that large. */
function uniqueMaxIndex(values: number[]): number {
  const max = Math.max(...values);
  expect(values.filter((value) => value === max)).toHaveLength(1);
  return values.indexOf(max);
}

describe("the fictional fixtures", () => {
  it.each(Object.entries({ yearDocument, monthDocument, recapIndex }))(
    "%s returns objects nothing else shares: not another call, not RULES, not another place in the same value",
    (_name, make) => {
      const first = objectsIn(make());
      expect(new Set(first).size).toBe(first.length);
      const second = new Set(objectsIn(make()));
      expect(first.filter((object) => second.has(object))).toEqual([]);
      const rules = new Set(objectsIn(RULES));
      expect(first.filter((object) => rules.has(object))).toEqual([]);
    },
  );

  it("gives the archetype and the index the same rules as RULES", () => {
    expect(yearDocument().archetype?.rules).toEqual({ time: RULES.archetype.time, cadence: RULES.archetype.cadence });
    expect(recapIndex().periods.map((period) => period.rules)).toEqual([RULES, RULES, RULES, RULES]);
  });

  it("makes the year document's blocks add up to its totals", () => {
    const doc = yearDocument();
    const { totals } = doc;
    const rhythm = doc.rhythm!;
    const calendar = doc.calendar!;
    const records = doc.records!;
    expect(totals.sessions).toBe(totals.byPlatform.youtube.sessions + totals.byPlatform.twitch.sessions);
    expect(totals.minutes).toBe(totals.byPlatform.youtube.minutes + totals.byPlatform.twitch.minutes - totals.byPlatform.bothMinutes);

    expect(rhythm.byHour).toHaveLength(24);
    expect(sum(rhythm.byHour)).toBe(totals.minutes);
    expect(uniqueMaxIndex(rhythm.byHour)).toBe(22);
    expect(rhythm.byHour[22]).toBe(6120);
    expect(rhythm.byWeekday).toHaveLength(7);
    expect(sum(rhythm.byWeekday)).toBe(totals.sessions);
    expect(uniqueMaxIndex(rhythm.byWeekday)).toBe(3);

    expect(calendar.dayMinutes).toHaveLength(365);
    expect(sum(calendar.dayMinutes)).toBe(totals.minutes);
    expect(calendar.dayMinutes.filter((minutes) => minutes > 0)).toHaveLength(totals.activeDays);
    expect(calendar.dayMinutes[dayIndex("2026-03-01")]).toBe(0);
    expect(calendar.dayMinutes[dayIndex("2026-03-05")]).toBe(252);
    expect(calendar.dayMinutes[dayIndex("2026-03-16")]).toBe(0);
    expect(calendar.dayMinutes[dayIndex("2026-08-15")]).toBe(792);
    expect(uniqueMaxIndex(calendar.dayMinutes)).toBe(dayIndex(records.busiestDay.date));
    // The streak is the one run of 14 days, 3/2 to 3/15, and no other run reaches 14.
    expect(runsOf(calendar.dayMinutes).filter(({ days }) => days >= 14)).toEqual([{ start: dayIndex("2026-03-02"), days: 14 }]);
    expect(calendar.streak).toEqual({ days: 14, from: "2026-03-02", to: "2026-03-15" });

    const byMonth = calendar.byMonth!;
    expect(byMonth.map(([sessions]) => sessions)).toEqual([12, 13, 15, 14, 16, 15, 14, 17, 16, 22, 14, 14]);
    expect(sum(byMonth.map(([sessions]) => sessions))).toBe(totals.sessions);
    expect(sum(byMonth.map(([, minutes]) => minutes))).toBe(totals.minutes);
    expect(uniqueMaxIndex(byMonth.map(([sessions]) => sessions))).toBe(9);
    expect(uniqueMaxIndex(byMonth.map(([, minutes]) => minutes))).toBe(9);
    // A month's minutes are its days' minutes.
    const monthStarts = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
    byMonth.forEach(([, minutes], month) => {
      expect(sum(calendar.dayMinutes.slice(monthStarts[month], monthStarts[month + 1]))).toBe(minutes);
    });
  });

  it("gives the year document's streams the lengths the specs print", () => {
    const doc = yearDocument();
    expect(doc.records?.longest).toMatchObject({ platform: "youtube", id: "minaLong001", minutes: 696 });
    expect(doc.records?.latestSignOff).toMatchObject({ platform: "twitch", id: "twitch:1001", minutes: 576 });
    expect(doc.first).toMatchObject({ platform: "youtube", minutes: 132 });
    expect(doc.last).toMatchObject({ platform: "twitch", id: "twitch:1002", minutes: 270 });
    expect(doc.milestones?.[0]?.stream).toMatchObject({ platform: "youtube", minutes: 180 });
    expect(doc.lifetime?.crossed[0]?.stream.platform).toBe("youtube");
    expect(doc.summary.longest).toEqual(doc.records?.longest);
    expect(doc.summary.highlight).toBeNull();
  });

  it("gives every stream its own length, and a url and thumbnail only on YouTube", () => {
    const streams = [yearDocument(), monthDocument()].flatMap((doc) => objectsIn(doc).filter(isStream));
    expect(streams.length).toBeGreaterThanOrEqual(13);
    expect(new Set(streams.map(({ platform }) => platform))).toEqual(new Set(["youtube", "twitch"]));
    for (const stream of streams) {
      expect(stream.minutes).toBe((Date.parse(stream.end) - Date.parse(stream.start)) / MINUTE);
      if (stream.platform === "twitch") expect([stream.url, stream.thumbnail]).toEqual([null, null]);
      else expect([stream.url, stream.thumbnail]).toEqual([`https://www.youtube.com/watch?v=${stream.id}`, `https://i.ytimg.com/vi/${stream.id}/hqdefault.jpg`]);
    }
  });

  it("makes the month document's calendar add up to its totals", () => {
    const doc = monthDocument();
    const calendar = doc.calendar!;
    expect(doc.cards).toEqual(["cover", "totals", "calendar", "records", "bookends", "summary"]);
    expect(calendar.byMonth).toBeNull();
    expect(calendar.dayMinutes).toHaveLength(30);
    expect(sum(calendar.dayMinutes)).toBe(doc.totals.minutes);
    expect(calendar.dayMinutes.filter((minutes) => minutes > 0)).toHaveLength(doc.totals.activeDays);
    expect(uniqueMaxIndex(calendar.dayMinutes)).toBe(21); // 11/22, the busiest day
    expect(calendar.dayMinutes[21]).toBe(doc.records?.busiestDay.minutes);
    // 11/14 to 11/21 is the streak, and 11/13 is the day before it.
    expect(calendar.dayMinutes.slice(13, 21).every((minutes) => minutes > 0)).toBe(true);
    expect(calendar.dayMinutes[12]).toBe(0);
    expect(doc.totals.sessions).toBe(doc.totals.byPlatform.youtube.sessions + doc.totals.byPlatform.twitch.sessions);
    expect(doc.totals.minutes).toBe(doc.totals.byPlatform.youtube.minutes + doc.totals.byPlatform.twitch.minutes);
    expect(doc.records?.longest).toMatchObject({ platform: "twitch", minutes: 480 });
    expect(doc.records?.latestSignOff).toEqual(doc.records?.longest);
    expect(doc.summary.longest).toEqual(doc.records?.longest);
    expect(doc.summary.highlight).toMatchObject({ type: "crossed", kind: "sessions", value: 500, date: "2026-11-24" });
    // A block whose card the document does not list is null.
    for (const block of ["rhythm", "content", "songs", "platforms", "milestones", "lifetime", "growth", "archetype", "badges"] as const) {
      expect(doc[block]).toBeNull();
    }
  });
});
