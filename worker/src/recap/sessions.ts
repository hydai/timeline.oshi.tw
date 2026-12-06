import { taipeiDate } from "../time";
import type { RecapOverrides } from "./overrides";
import { classifyRecord } from "./rules";
import type { Platform, RecapRecord } from "./types";

/**
 * One stretch of a channel being live: the records that overlap, on either platform, merged
 * into one, so a stream shown on both platforms at once is a single session.
 */
export interface RecapSession {
  startMs: number;
  endMs: number;
  /** The union of the record intervals, in milliseconds: a moment covered twice counts once. */
  ms: number;
  /** In start order, then end, then id. */
  records: RecapRecord[];
  /** The record intervals with the overlaps merged, in time order. */
  intervals: [number, number][];
  platforms: ReadonlySet<Platform>;
  /** Where the title, thumbnail and link come from: the earliest YouTube record, else the earliest record. */
  lead: RecapRecord;
}

/**
 * Sorts a channel's records into the kinds the metrics treat differently (data doc §6.2):
 * live records form sessions, premieres are counted on their own, anomalies are listed for the
 * operator. Excluded ids and shorts are dropped, and every list keeps the order of `records`.
 */
export function classifyAll(
  records: RecapRecord[],
  overrides: RecapOverrides,
): { live: RecapRecord[]; premieres: RecapRecord[]; anomalies: RecapRecord[] } {
  const live: RecapRecord[] = [];
  const premieres: RecapRecord[] = [];
  const anomalies: RecapRecord[] = [];
  for (const record of records) {
    if (overrides.excludeVideos.has(record.id)) continue;
    // A forced kind beats every rule, the 24-hour one included, but not the need for a length:
    // a record that ends when it starts has no time to count, and one that ends before it
    // starts would take time off the totals. Those stay anomalies.
    const forced = record.endMs > record.startMs ? overrides.forceKind.get(record.id) : undefined;
    switch (classifyRecord(record, forced)) {
      case "live": live.push(record); break;
      case "premiere": premieres.push(record); break;
      case "anomaly": anomalies.push(record); break;
      case "short": break; // ignored altogether
    }
  }
  return { live, premieres, anomalies };
}

/** Start, then end, then id, so the same records always make the same sessions. */
function byStartEndId(a: RecapRecord, b: RecapRecord): number {
  if (a.startMs !== b.startMs) return a.startMs - b.startMs;
  if (a.endMs !== b.endMs) return a.endMs - b.endMs;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The records of one session, with the latest end among them. */
interface Group { records: [RecapRecord, ...RecapRecord[]]; endMs: number }

function toSession({ records, endMs }: Group): RecapSession {
  // A record that starts no later than the last interval ends extends it. A session only ever
  // takes in overlapping records, so this leaves one interval; it stays a list for a looser rule.
  const intervals: [number, number][] = [];
  for (const record of records) {
    const last = intervals.at(-1);
    if (last && record.startMs <= last[1]) last[1] = Math.max(last[1], record.endMs);
    else intervals.push([record.startMs, record.endMs]);
  }
  return {
    startMs: records[0].startMs,
    endMs,
    ms: intervals.reduce((sum, [from, to]) => sum + (to - from), 0),
    records,
    intervals,
    platforms: new Set(records.map((record) => record.platform)),
    lead: records.find((record) => record.platform === "youtube") ?? records[0],
  };
}

/**
 * Merges one channel's live records, both platforms together, into sessions sorted by start.
 * A record joins the session while it starts before the session ends, so back-to-back
 * records stay apart. `live` is what `classifyAll` returned: every record has a positive
 * length. It is not changed.
 */
export function buildSessions(live: RecapRecord[]): RecapSession[] {
  const groups: Group[] = [];
  for (const record of [...live].sort(byStartEndId)) {
    const group = groups.at(-1);
    if (group && record.startMs < group.endMs) {
      group.records.push(record);
      group.endMs = Math.max(group.endMs, record.endMs);
    } else {
      groups.push({ records: [record], endMs: record.endMs });
    }
  }
  return groups.map(toSession);
}

/**
 * The sessions whose start falls on a Taipei date from `from` to `to`, both ends inclusive.
 * Dates are `YYYY-MM-DD`, which sort as plain strings. A session belongs to the period it
 * started in even if it runs past the end, so `sessions` must come from the channel's whole
 * history, merged first.
 */
export function sessionsBetween(sessions: RecapSession[], from: string, to: string): RecapSession[] {
  return sessions.filter((session) => {
    const date = taipeiDate(session.startMs);
    return date >= from && date <= to;
  });
}
