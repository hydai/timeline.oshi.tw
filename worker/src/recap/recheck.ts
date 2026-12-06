import { markStreamsUnavailableBatch } from "../db";
import type { StreamRecord } from "../types";
import { periodEndMs, periodStartMs } from "./period";
import { getPeriodRow, saveRecheckProgress } from "./store";
import type { Period } from "./types";

/*
 * The recheck before a period freezes (data doc §6.10). The routine refresh re-confirms a video only
 * for 24 hours after its stream ends, so one that went private or was deleted later is still
 * available in D1. This asks YouTube about the period's YouTube records once more and marks the ids
 * that a successful call leaves out as unavailable, the way the refresh does, so that a frozen recap
 * does not count a video nobody can open.
 *
 * A run makes at most `maxCalls` `videos.list` calls and walks the ids in order. It saves how far it
 * got once, when it ends, not after every call, and the next run starts after that id.
 */

/** What one `videos.list` call takes. The daily job counts the run's call budget in these. */
export const IDS_PER_CALL = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

// The records the recap counts, the loader's (store.ts), on both platforms, that start in a window. The
// timestamps are compared as text, so the window's bounds must be whole seconds (`periodYouTubeIds`).
const RECORDS_SQL = `SELECT video_id, channel_id, platform, actual_start, actual_end FROM timeline_streams
  WHERE status = 'ended' AND availability = 'available' AND actual_start IS NOT NULL AND actual_end IS NOT NULL
    AND actual_start >= ?1 AND actual_start < ?2`;

interface RecordRow { video_id: string; channel_id: string; platform: string; actual_start: string; actual_end: string }
interface Link { id: string; youtube: boolean; startMs: number; endMs: number }

/**
 * Groups each channel's rows into sessions the way `buildSessions` does: a record joins the session while
 * it starts before the session ends. The rows all start at or after the period's start, so a row that
 * continues a session from before the period starts one here. Returns the YouTube ids of the sessions that
 * start before `periodEnd`, sorted, and `reach`: the latest end among those sessions that no later row of
 * their channel has closed, which rows starting before it may still join.
 */
function periodSessions(rows: RecordRow[], periodEnd: number): { ids: string[]; reach: number } {
  const byChannel = new Map<string, Link[]>();
  for (const row of rows) {
    const link = { id: row.video_id, youtube: row.platform === "youtube", startMs: Date.parse(row.actual_start), endMs: Date.parse(row.actual_end) };
    const links = byChannel.get(row.channel_id);
    if (links) links.push(link);
    else byChannel.set(row.channel_id, [link]);
  }
  const ids: string[] = [];
  let reach = -Infinity;
  for (const links of byChannel.values()) {
    links.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
    let sessionEnd = -Infinity;
    let open = false;
    for (const link of links) {
      if (link.startMs >= sessionEnd) {
        open = link.startMs < periodEnd;
        if (!open) break; // this session starts after the period, and so does every later one
      }
      sessionEnd = Math.max(sessionEnd, link.endMs);
      if (link.youtube) ids.push(link.id);
    }
    if (open) reach = Math.max(reach, sessionEnd);
  }
  return { ids: ids.sort(), reach };
}

/**
 * The YouTube ids to recheck for the period, sorted: every record that starts in it, and every later record
 * that overlaps one of them, directly or through other records of the same channel on either platform. That
 * covers every session that starts in the period, however long it runs. The rows are the loader's before it
 * drops any, so an id the recap does not count, such as a premiere's, is asked about too, which costs only
 * its place in a call. The first read covers the period and the day after it. A session still going at the
 * end of what was read is followed, read after read, until it ends.
 */
async function periodYouTubeIds(db: D1Database, period: Period): Promise<string[]> {
  const periodEnd = periodEndMs(period);
  const rows: RecordRow[] = [];
  let from = periodStartMs(period);
  let until = periodEnd + DAY_MS;
  for (;;) {
    const { results } = await db.prepare(RECORDS_SQL).bind(new Date(from).toISOString(), new Date(until).toISOString()).all<RecordRow>();
    rows.push(...results);
    const { ids, reach } = periodSessions(rows, periodEnd);
    if (reach <= until) return ids;
    from = until;
    // Rounded up to a whole second, as every other bound is: against a whole second, a timestamp written as
    // "…:00Z" and one written as "…:00.000Z" compare as text the way their times compare. Against "…:00.500Z",
    // "…:00Z" would sort after it, since "Z" sorts after ".".
    until = Math.ceil(reach / 1000) * 1000;
  }
}

export interface RecheckResult {
  /** The recheck has now covered every record of the period. */
  done: boolean;
  /** The ids this run asked YouTube about. */
  checked: number;
  /** Of those, the ids YouTube left out of its answer. They are marked unavailable. */
  missing: number;
}

/**
 * Rechecks the period's YouTube records from the id after the stored cursor, within `maxCalls` calls
 * of `fetchVideoDetails` (50 ids each). With no cursor it starts at the first id, which is also where
 * it starts for a period whose recheck has finished. An id that a successful call leaves out is
 * marked unavailable. A call that throws marks nothing of its own batch: the error goes up, the
 * cursor stays after the last batch that went through, and the next run asks about the rest again.
 *
 * The records are those `periodYouTubeIds` picks: every record that starts in the period, and a
 * later one that belongs to a session started in it, however long the session runs. Each run works
 * them out again and walks the ids after the cursor.
 *
 * A run that reaches the last id is `done`: it clears the cursor and sets `rechecked_at`. A run that
 * stops at the budget, or fails, saves the cursor and clears `rechecked_at`. The period's row must
 * exist (`ensurePeriodRows`), since the progress is saved into it.
 */
export async function recheckPeriod(
  db: D1Database,
  fetchVideoDetails: (ids: string[]) => Promise<StreamRecord[]>,
  period: Period,
  nowIso: string,
  maxCalls: number,
): Promise<RecheckResult> {
  const budget = maxCalls * IDS_PER_CALL;
  let cursor = (await getPeriodRow(db, period.id))?.recheckCursor ?? null;
  const after = cursor ?? "";
  const ids = (await periodYouTubeIds(db, period)).filter((id) => id > after);

  let checked = 0;
  let missing = 0;
  let done = false;
  try {
    const walk = ids.slice(0, budget);
    for (let from = 0; from < walk.length; from += IDS_PER_CALL) {
      const chunk = walk.slice(from, from + IDS_PER_CALL);
      const returned = new Set((await fetchVideoDetails(chunk)).map((record) => record.videoId));
      const gone = chunk.filter((id) => !returned.has(id));
      await markStreamsUnavailableBatch(db, gone, nowIso);
      cursor = chunk.at(-1) ?? cursor;
      checked += chunk.length;
      missing += gone.length;
    }
    done = ids.length <= budget;
  } finally {
    await saveRecheckProgress(db, period.id, done ? null : cursor, done ? nowIso : null);
  }
  return { done, checked, missing };
}
