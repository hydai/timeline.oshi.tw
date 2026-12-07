import { computeChannelDocuments } from "../src/recap/document";
import { EMPTY_OVERRIDES } from "../src/recap/overrides";
import type { ChannelRecapInput, PeriodTarget, RecapDocument, RecapRecord } from "../src/recap/types";
import { addDays } from "../src/time";
import type { StreamRecord } from "../src/types";

/** Three channel ids that satisfy `^UC[\w-]{22}$`. */
export const CH = `UC${"a".repeat(22)}`;
export const CH2 = `UC${"b".repeat(22)}`;
export const CH3 = `UC${"c".repeat(22)}`;

export const HOUR = 3_600_000;

/** The timestamps the store and the publisher record: a run, and a later run. */
export const NOW = "2026-12-07T00:00:00.000Z";
export const LATER = "2026-12-08T00:00:00.000Z";

/** `"2026-03-02 21:00"` or `"2026-03-02 21:00:30"`, read as Taipei time, as epoch milliseconds. */
export function tpe(local: string): number {
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})(?::(\d{2}))?$/.exec(local);
  if (!match) throw new Error(`tpe() reads "YYYY-MM-DD HH:mm[:ss]", got ${JSON.stringify(local)}`);
  const seconds = match[3] ?? "00";
  const ms = Date.parse(`${match[1]}T${match[2]}:${seconds}+08:00`);
  // V8 rolls 02-30 over to 03-02 instead of rejecting it, so check the date reads back as typed.
  const readBack = Number.isNaN(ms) ? "" : new Date(ms + 8 * HOUR).toISOString().slice(0, 19);
  if (readBack !== `${match[1]}T${match[2]}:${seconds}`) throw new Error(`tpe() got an impossible time: ${local}`);
  return ms;
}

/**
 * One record. `start` is Taipei local time. `end` is Taipei local time too, or, as a
 * number, the length in minutes. A Twitch record has no thumbnail unless `extra` gives one.
 */
export function rec(id: string, start: string, end: string | number, extra: Partial<RecapRecord> = {}): RecapRecord {
  const platform = extra.platform ?? "youtube";
  const startMs = tpe(start);
  return {
    id,
    platform,
    title: "雜談",
    thumbnail: platform === "twitch" ? null : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    startMs,
    endMs: typeof end === "number" ? startMs + end * 60_000 : tpe(end),
    category: null,
    ...extra,
  };
}

/** One channel's input with no Twitch account, no category changes and no milestones. */
export function channelInput(records: RecapRecord[], extra: Partial<ChannelRecapInput> = {}): ChannelRecapInput {
  return {
    channelId: CH,
    title: "汐月ミナ / Mina Shiotsuki",
    displayName: "汐月ミナ",
    avatar: null,
    group: null,
    twitch: { login: null, coveredFrom: null, accountKnown: false },
    records,
    categoryChanges: new Map(),
    milestones: [],
    ...extra,
  };
}

/**
 * A recap document for one channel and period, made by the real pipeline from 12 sessions of 120
 * minutes at 21:00, two days apart from the period's first day, and generated at `NOW`. Twelve
 * sessions give a month the records card and a year the calendar and records cards, so a test has
 * a card it can hide.
 */
export function sampleDocument(target: PeriodTarget, channelId = CH, displayName = "汐月ミナ"): RecapDocument {
  const records = Array.from({ length: 12 }, (_, i) => rec(`s${i}`, `${addDays(target.period.from, 2 * i)} 21:00`, 120));
  const computed = computeChannelDocuments(
    channelInput(records, { channelId, displayName }),
    [target],
    { cutoffDate: target.period.to, overrides: EMPTY_OVERRIDES, generatedAt: NOW },
  ).get(target.period.id);
  if (!computed) throw new Error(`sampleDocument() found no sessions in ${target.period.id}`);
  return computed.document;
}

/** A `videos.list` result for one id. A recheck asks only whether YouTube returned the id, so the rest is empty. */
export const video = (id: string): StreamRecord => ({ videoId: id, channelId: CH, status: "ended", title: "", thumbnailUrl: null, scheduledStart: null, actualStart: null, actualEnd: null, concurrentViewers: null });
