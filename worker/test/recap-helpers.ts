import type { ChannelRecapInput, RecapRecord } from "../src/recap/types";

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
