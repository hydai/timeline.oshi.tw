// Acceptance check of the recap compute core against the reference implementation (data doc
// Appendix C, plan decision 12). Runs the core on the archive files the reference read and
// compares each channel's 2026 figures with the values the reference wrote. It only reads the
// files named on the command line.
//
// Usage: npx tsx scripts/recap-acceptance.ts <inputs-dir> <twitch-consents.json> <expected.json>
//   <inputs-dir> is the unpacked inputs archive: streams/v1/archive/20*.json,
//   streams/v1/snapshot.json and vod/snapshot.json.
//
// Prints one line per mismatch and per rounding difference, then a summary line.
// Exits with 1 on any mismatch.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { computeChannelMetrics } from "../src/recap/document";
import { EMPTY_OVERRIDES } from "../src/recap/overrides";
import { parsePeriodId } from "../src/recap/period";
import type { Archetype, ChannelRecapInput, Content, Platform, RecapMetrics, RecapRecord, StreamRef } from "../src/recap/types";
import { TAIPEI_OFFSET_MS, taipeiDate } from "../src/time";

/** The run the expected values describe: the 2026 recap, with data through 2026-12-06. */
const YEAR = parsePeriodId("2026");
const CUTOFF_DATE = "2026-12-06";

/**
 * Both sides round sessions per week to 2 decimals and the shares to 3, the reference half to even
 * and the core half up, so a figure may be one unit off in its last decimal.
 */
const PER_WEEK_DECIMALS = 2;
const SHARE_DECIMALS = 3;

const BANDS = ["morning", "afternoon", "prime", "night"] as const;

/** A channel as the month files and the snapshot list it. Only the name is read. */
interface ChannelEntry { name?: string | null }

/** What this check reads of a month file, `streams/v1/archive/YYYY-MM.json`. */
interface MonthFile {
  channels: Record<string, ChannelEntry>;
  streams: {
    videoId: string;
    channelId: string;
    platform?: Platform | null;
    title?: string | null;
    thumbnail?: string | null;
    actualStart?: string | null;
    actualEnd?: string | null;
    estimatedEnd?: string | null;
  }[];
  milestones: ({ channelId: string } & ChannelRecapInput["milestones"][number])[];
}

/** `streams/v1/snapshot.json`: only its channels are read. */
interface SnapshotFile { channels: Record<string, ChannelEntry> }

/** prism's `vod/snapshot.json`: which streamers have a Twitch link on file. */
interface PrismFile { streamers: { youtubeChannelId: string; socialLinks?: { twitch?: string | null } | null }[] }

/** `seed/twitch-consents.json`. */
interface ConsentsFile { confirmedAt: string; accounts: { channelId: string; login: string }[] }

/** One channel's row in the reference's expected values (recap_rules.py, its `row`). */
interface ExpectedChannel {
  sessions: number;
  minutes: number;
  activeDays: number;
  premieres: number;
  karaokeSessions: number;
  streak: { days: number; from: string; to: string };
  longest: { videoId: string; minutes: number; date: string };
  latestSignOff: { videoId: string; date: string; end: string } | null;
  busiestDay: { date: string; minutes: number; sessions: number };
  first: { videoId: string; date: string };
  last: { videoId: string; date: string };
  byPlatform: Record<Platform, { sessions: number; minutes: number }> & { bothMinutes: number };
  coverage: { youtube: string; twitch: string | null; twitchAccountNotCovered: boolean };
  series: [string, number][];
  archetype: {
    time: string;
    cadence: string;
    window: [string, string];
    sessions: number;
    perWeek: number;
    shares: Record<(typeof BANDS)[number], number>;
  } | null;
  lifetimeCrossed: [string, number, string][];
}

interface ExpectedFile { year: number; cutoff: string; channels: Record<string, ExpectedChannel> }

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

function push<T>(map: Map<string, T[]>, key: string, item: T): void {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}

/**
 * One input per channel that has a record, built the way recap_rules.py reads the same files
 * (its lines 246–272). Records come from the month files only: each stream is in exactly one of
 * them, so nothing is counted twice. Categories are not compared, so there are none.
 */
function loadInputs(inputsDir: string, consents: ConsentsFile): ChannelRecapInput[] {
  const archiveDir = path.join(inputsDir, "streams", "v1", "archive");
  const channels = new Map<string, ChannelEntry>();
  const records = new Map<string, RecapRecord[]>();
  const milestones = new Map<string, ChannelRecapInput["milestones"]>();

  for (const name of readdirSync(archiveDir).filter((file) => /^20.*\.json$/.test(file)).sort()) {
    const month = readJson<MonthFile>(path.join(archiveDir, name));
    for (const [id, entry] of Object.entries(month.channels)) channels.set(id, entry);
    for (const { channelId, type, date } of month.milestones) push(milestones, channelId, { type, date });
    for (const stream of month.streams) {
      const end = stream.actualEnd ?? stream.estimatedEnd;
      if (!stream.actualStart || !end) continue;
      push(records, stream.channelId, {
        id: stream.videoId,
        platform: stream.platform ?? "youtube",
        title: stream.title ?? "",
        thumbnail: stream.thumbnail ?? null,
        startMs: Date.parse(stream.actualStart),
        endMs: Date.parse(end),
        category: null,
      });
    }
  }
  // The snapshot's channels are laid over the month files', as the reference does.
  const snapshot = readJson<SnapshotFile>(path.join(inputsDir, "streams", "v1", "snapshot.json"));
  for (const [id, entry] of Object.entries(snapshot.channels)) channels.set(id, entry);

  const prism = readJson<PrismFile>(path.join(inputsDir, "vod", "snapshot.json"));
  const twitchOnFile = new Set(prism.streamers.filter((streamer) => streamer.socialLinks?.twitch).map((streamer) => streamer.youtubeChannelId));
  const coveredFrom = taipeiDate(Date.parse(consents.confirmedAt));
  const logins = new Map(consents.accounts.map((account) => [account.channelId, account.login]));

  return [...records].map(([channelId, channelRecords]): ChannelRecapInput => {
    const title = channels.get(channelId)?.name ?? channelId;
    const login = logins.get(channelId);
    return {
      channelId,
      title,
      displayName: title,
      avatar: null,
      group: null,
      twitch: login === undefined
        ? { login: null, coveredFrom: null, accountKnown: twitchOnFile.has(channelId) }
        : { login, coveredFrom, accountKnown: true },
      records: channelRecords,
      categoryChanges: new Map(),
      milestones: milestones.get(channelId) ?? [],
    };
  });
}

/** The differences found so far. Each is printed when it is found; these counts go into the summary line. */
const found = { mismatches: 0, oneMinute: 0, lastDecimal: 0 };

/** The checks for one channel. Every line they print starts with the channel id and the field. */
function checker(channelId: string) {
  const print = (field: string, expected: unknown, got: unknown, note = ""): void => {
    console.log(`${channelId} ${field}: expected ${JSON.stringify(expected)} got ${JSON.stringify(got)}${note}`);
  };
  const mismatch = (field: string, expected: unknown, got: unknown): void => {
    found.mismatches++;
    print(field, expected, got);
  };
  return {
    mismatch,
    /** Equal values, arrays and objects alike. */
    exact(field: string, expected: unknown, got: unknown): void {
      if (!isDeepStrictEqual(got, expected)) mismatch(field, expected, got);
    },
    /**
     * Minutes may be 1 off (plan decision 4): the reference sums Python floats and rounds half to
     * even. Such a difference is printed and counted, but it is not a mismatch.
     */
    minutes(field: string, expected: number, got: number): void {
      const off = Math.abs(got - expected);
      if (off === 0) return;
      if (off === 1) {
        found.oneMinute++;
        print(field, expected, got, " (one-minute rounding difference)");
      } else {
        mismatch(field, expected, got);
      }
    },
    /**
     * A figure both sides round to `decimals` places may be one unit apart in the last of them. Such
     * a difference is printed and counted, like a one-minute difference, but it is not a mismatch.
     */
    rounded(field: string, expected: number, got: number, decimals: number): void {
      const units = Math.round(Math.abs(got - expected) * 10 ** decimals);
      if (units === 0) return;
      if (units === 1) {
        found.lastDecimal++;
        print(field, expected, got, " (last-decimal rounding difference)");
      } else {
        mismatch(field, expected, got);
      }
    },
  };
}

type Checker = ReturnType<typeof checker>;

/** The Taipei date a stream started, the date the reference gives a session. */
const startDate = (stream: StreamRef): string => taipeiDate(Date.parse(stream.start));

/** The Taipei clock time a stream ended, `HH:MM` with the seconds cut off, as Python's `strftime("%H:%M")`. */
const endClock = (stream: StreamRef): string => new Date(Date.parse(stream.end) + TAIPEI_OFFSET_MS).toISOString().slice(11, 16);

/**
 * The counts must match position by position. So must the tags, except where a count equals a
 * neighbour's: the reference leaves the order of tied tags to Python's set iteration.
 */
function compareSeries(check: Checker, expected: ExpectedChannel["series"], got: Content["series"]): void {
  check.exact("series.counts", expected.map(([, sessions]) => sessions), got.map((show) => show.sessions));
  expected.forEach(([tag, sessions], i) => {
    const tied = expected[i - 1]?.[1] === sessions || expected[i + 1]?.[1] === sessions;
    if (!tied) check.exact(`series[${i}].tag`, tag, got[i]?.tag);
  });
}

function compareArchetype(check: Checker, expected: ExpectedChannel["archetype"], got: Archetype | null): void {
  if (!expected || !got) {
    check.exact("archetype", expected, got); // passes only when both are null
    return;
  }
  check.exact("archetype.time", expected.time, got.time);
  check.exact("archetype.cadence", expected.cadence, got.cadence);
  check.exact("archetype.window", expected.window, [got.window.from, got.window.to]);
  check.exact("archetype.sessions", expected.sessions, got.evidence.sessions);
  check.rounded("archetype.perWeek", expected.perWeek, got.evidence.sessionsPerWeek, PER_WEEK_DECIMALS);
  for (const band of BANDS) check.rounded(`archetype.shares.${band}`, expected.shares[band], got.evidence.shares[band], SHARE_DECIMALS);
}

/**
 * Every field the reference wrote but `name`, `ignoredShort` and `compare`, which the contract has
 * no counterpart for: `compare` is the year-over-year comparison the 2026 edition leaves out.
 */
function compareChannel(check: Checker, expected: ExpectedChannel, got: RecapMetrics): void {
  const { totals, calendar, records, coverage, content, lifetime } = got;
  check.exact("sessions", expected.sessions, totals.sessions);
  check.exact("activeDays", expected.activeDays, totals.activeDays);
  check.exact("premieres", expected.premieres, totals.premieres);
  check.exact("karaokeSessions", expected.karaokeSessions, totals.karaokeSessions);
  check.minutes("minutes", expected.minutes, totals.minutes);
  check.exact("streak", expected.streak, calendar.streak);

  check.exact("longest.videoId", expected.longest.videoId, records.longest.id);
  check.minutes("longest.minutes", expected.longest.minutes, records.longest.minutes);
  check.exact("longest.date", expected.longest.date, startDate(records.longest));
  const late = records.latestSignOff;
  check.exact("latestSignOff", expected.latestSignOff, late && { videoId: late.id, date: startDate(late), end: endClock(late) });
  check.exact("busiestDay.date", expected.busiestDay.date, records.busiestDay.date);
  check.minutes("busiestDay.minutes", expected.busiestDay.minutes, records.busiestDay.minutes);
  check.exact("busiestDay.sessions", expected.busiestDay.sessions, records.busiestDay.sessions);
  check.exact("first", expected.first, { videoId: got.first.id, date: startDate(got.first) });
  check.exact("last", expected.last, { videoId: got.last.id, date: startDate(got.last) });

  for (const platform of ["youtube", "twitch"] as const) {
    check.exact(`byPlatform.${platform}.sessions`, expected.byPlatform[platform].sessions, totals.byPlatform[platform].sessions);
    check.minutes(`byPlatform.${platform}.minutes`, expected.byPlatform[platform].minutes, totals.byPlatform[platform].minutes);
  }
  check.minutes("byPlatform.bothMinutes", expected.byPlatform.bothMinutes, totals.byPlatform.bothMinutes);

  check.exact("coverage.twitch", expected.coverage.twitch, coverage.twitch?.from ?? null);
  check.exact("coverage.twitchAccountNotCovered", expected.coverage.twitchAccountNotCovered, coverage.twitchAccountNotCovered);
  // Plan decision 5: YouTube coverage starts at the channel's first session when that is after
  // the period's start. The reference always prints the period's start.
  check.exact("coverage.youtube", lifetime.since > YEAR.from ? lifetime.since : expected.coverage.youtube, coverage.youtube.from);

  compareSeries(check, expected.series, content.series);
  compareArchetype(check, expected.archetype, got.archetype);
  check.exact("lifetimeCrossed", expected.lifetimeCrossed, lifetime.crossed.map(({ kind, value, date }) => [kind, value, date]));
}

function main(): void {
  const [inputsDir, consentsPath, expectedPath, ...extra] = process.argv.slice(2);
  if (!inputsDir || !consentsPath || !expectedPath || extra.length > 0) {
    console.error("usage: npx tsx scripts/recap-acceptance.ts <inputs-dir> <twitch-consents.json> <expected.json>");
    process.exit(2);
  }
  const expectedFile = readJson<ExpectedFile>(expectedPath);
  if (String(expectedFile.year) !== YEAR.id || expectedFile.cutoff !== CUTOFF_DATE) {
    throw new Error(`${expectedPath} describes ${expectedFile.year} through ${expectedFile.cutoff}, not ${YEAR.id} through ${CUTOFF_DATE}`);
  }
  const expected = new Map(Object.entries(expectedFile.channels));

  const ours = new Map<string, RecapMetrics>();
  for (const input of loadInputs(inputsDir, readJson<ConsentsFile>(consentsPath))) {
    const metrics = computeChannelMetrics(input, [{ period: YEAR, state: "open" }], { cutoffDate: CUTOFF_DATE, overrides: EMPTY_OVERRIDES }).get(YEAR.id);
    if (metrics) ours.set(input.channelId, metrics);
  }

  let compared = 0;
  for (const id of [...new Set([...expected.keys(), ...ours.keys()])].sort()) {
    const want = expected.get(id);
    const got = ours.get(id);
    const check = checker(id);
    if (!want || !got) {
      check.mismatch("recap", want ? "present" : "absent", got ? "present" : "absent");
      continue;
    }
    compared++;
    compareChannel(check, want, got);
  }

  console.log(
    `compared ${compared} channels: ${found.mismatches} mismatches, ${found.oneMinute} one-minute rounding differences, `
    + `${found.lastDecimal} last-decimal rounding differences`,
  );
  process.exitCode = found.mismatches > 0 ? 1 : 0;
}

main();
